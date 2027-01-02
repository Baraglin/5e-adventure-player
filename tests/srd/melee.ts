import {inspired} from './inspiration.ts'
import assert from 'node:assert/strict'
import {meleeAttack} from '../../src/domain/srd/unarmed.ts'
import {resolveSource} from '../../src/domain/srd/registry.ts'
import type {Catalog,Frame,Sight} from '../../src/domain/srd/effects.ts'

export function verifyMelee(c:Catalog,player:Frame,sight:Sight){
  const {edition}=c.index,old=edition==='2014'
  const f=structuredClone(player)
  f.units.a.size='Medium'
  const hand={actor:'a',target:'b',kind:'weapon' as const,ability:'Strength' as const,start:true,
    fearVisible:false,againstCharmer:false,canSeeInvisible:false,advantage:false,disadvantage:false,
    cover:0 as const,defenses:{immune:false,vulnerable:false,resistant:false},proficient:true,mounted:false}
  const id='event/0/weapon'
  const die=(n:number)=>({edition,id,faces:[n]})
  const dice=(...faces:number[])=>({edition,id:id+'/damage',faces})
  const get=(k:string)=>resolveSource(c.index,edition,k,c.load)
  const weapons=c.index.category.weapon.map(get).filter(r=>r.melee)
  assert.equal(weapons.length,28)
  const arm=(name:string)=>weapons.find(r=>r.name.toLowerCase()===name)!.id
  // Independent expected dice grouped by weapon, with both edition exceptions.
  const groups:[number,string][]=[
    [4,'club dagger hammer sickle whip'],[6,'handaxe javelin mace quarterstaff spear scimitar shortsword'],
    [8,'greatclub battleaxe flail longsword morningstar rapier warhammer pick'],
    [10,'glaive halberd pike'],[12,'greataxe']]
  for(const row of weapons){
    const name=row.name.toLowerCase().split(' ').at(-1)!
    const count=['greatsword','maul'].includes(name)?2:1
    const base=count===2?6:name==='trident'?old?6:8:name==='lance'?old?12:10:
      groups.find(([,names])=>names.split(' ').includes(name))![0]
    const one=!['greatclub','glaive','greataxe','greatsword','halberd','lance','maul','pike'].includes(name)
    const versatile=['quarterstaff','spear','battleaxe','longsword','trident','warhammer'].includes(name)||!old&&name==='pick'
    const far=['glaive','halberd','lance','pike','whip'].includes(name)
    const dex=['dagger','rapier','scimitar','shortsword','whip'].includes(name)
    const state=structuredClone(f)
    if(far) state.units.b.position=[10,0,0]
    for(const hands of [1,2] as const){
      const cmd={...hand,hands,weapon:row.id}
      const run=(change:Partial<Parameters<typeof meleeAttack>[4]>)=>meleeAttack(c,state,0,sight,{...cmd,...change})
      if(!one&&hands===1){
        assert.throws(()=>run({}),/WEAPON/)
        if(name==='lance') assert.equal(run({mounted:true}).kind,'roll')
        continue
      }
      const sides=hands===2&&versatile?base+2:base
      const miss=run({proof:die(5)})
      assert(miss.kind==='resolved'&&!miss.success)
      assert.equal(miss.frame.attacksLeft,1)
      assert(!miss.frame.battle.action)
      const granted=inspired(c,state,'a','weapon')
      const aided={...cmd,proof:die(5),inspiration:granted.choice}
      const roll=meleeAttack(c,granted.f,0,sight,aided)
      assert.equal(roll.kind,'damage')
      assert(granted.f.units.a.effects.some(e=>e.kind==='inspiration'))
      const completed=meleeAttack(c,granted.f,0,sight,{...aided,damageProof:dice(...Array(count).fill(1))})
      assert(completed.kind==='resolved'&&completed.success)
      assert(!completed.frame.units.a.effects.some(e=>e.kind==='inspiration'))
      assert.equal(completed.frame.units.b.health.hp,30-3-count)
      const untrained=run({proof:die(6),proficient:false})
      assert(untrained.kind==='resolved'&&!untrained.success)
      if(dex){
        const hit=run({proof:die(9),ability:'Dexterity',damageProof:dice(1)})
        assert(hit.kind==='resolved'&&hit.frame.units.b.health.hp===29)
      }else assert.throws(()=>run({ability:'Dexterity'}))
      for(const critical of [false,true]){
        const proof=die(critical?20:6)
        const faces=Array(count*(critical?2:1)).fill(sides)
        const query=run({proof})
        assert(query.kind==='damage')
        assert.deepEqual(query.request,{edition,id:id+'/damage',purpose:'damage',sides:faces})
        const hit=run({proof,damageProof:dice(...faces)})
        assert(hit.kind==='resolved'&&hit.success)
        assert.equal(hit.frame.units.b.health.hp,27-faces.length*sides)
        assert.equal(state.units.b.health.hp,30)
        assert.throws(()=>run({proof,damageProof:dice(...faces,1)}))
      }
    }
    state.units.b.position=[far?11:6,0,0]
    assert.throws(()=>meleeAttack(c,state,0,sight,{...hand,weapon:row.id,hands:2}),/TARGET/)
  }
  const penalty=(weapon:string)=>{
    const r=meleeAttack(c,f,0,sight,{...hand,weapon:arm(weapon),hands:2})
    assert(r.kind==='roll'&&'select' in r.request)
    return r.request.select
  }
  assert.equal(penalty('lance'),old?'lower':'single')
  f.units.a.size='Small'
  assert.equal(penalty('greatsword'),old?'lower':'single')
  f.units.a.size='Medium'
  f.units.a.hero!.training.scores.Strength=12
  assert.equal(penalty('greatsword'),old?'single':'lower')
}

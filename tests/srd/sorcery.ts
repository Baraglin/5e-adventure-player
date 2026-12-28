import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {character} from '../../src/domain/srd/character.ts'
import {flexibleCasting,recoverPools,Transition,augment} from '../../src/domain/srd/effects.ts'
import type {Frame,Catalog,Sight} from '../../src/domain/srd/effects.ts'

export function verifySorcery(c:Catalog,player:Frame,sight:Sight,spell:string,cases:Witnesses){
  const row=(name:string)=>c.index.progression['sorcery:'+name][0]
  cases.set(row('creation'),{family:'slotCreation',positive:['cast-created-slot'],negative:['rank-six'],expected:5})
  cases.set(row('Font of Magic'),{family:'conversion',positive:['pact','spell-slot'],negative:['spent-slot'],expected:20})
  cases.set(row('Sorcerous Restoration'),{family:'restoration',positive:['short-rest'],negative:['invalid-gain'],expected:c.index.edition==='2014'?20:5})
  const {edition,progression}=c.index
  const modern=edition==='2024'
  const classId=progression['class:Sorcerer'][0]
  function sorcerer(level:number){
    const f=structuredClone(player)
    const u=f.units.a
    const training=u.hero!.training
    training.choices=Array(level).fill({classId,hp:'fixed'})
    const {spellSlots,pact}=character(c,edition).derive(training)
    u.resources.capacity={spellSlots,pact}
    u.ready=[{spell,classId,modifier:0}]
    return f
  }
  const create=(f:Frame,rank:number)=>flexibleCasting(c,f,f.revision,'a',{kind:'create',rank})
  const sacrifice=(f:Frame,rank:number,pool:'spell'|'created'|'pact'='spell')=>
    flexibleCasting(c,f,f.revision,'a',{kind:'sacrifice',rank,pool})
  const rest=(f:Frame,kind:'short'|'long',points?:number)=>recoverPools(c,f,f.revision,'a',kind,undefined,points)
  // Printed Creating Spell Slots rows and Sorcerer class advancement columns.
  const costs=[2,3,5,6,7],minimum=[2,3,5,7,9]
  for(let level=1;level<=20;level++){
    const start=sorcerer(level)
    for(const [i,cost] of costs.entries()){
      const rank=i+1
      if(level<cost||modern&&level<minimum[i]){
        assert.throws(()=>create(start,rank),/FONT|SLOT_CREATION/)
        continue
      }
      const {frame,available}=create(start,rank)
      assert.equal(available,level-cost)
      assert.equal(frame.units.a.resources.spent.created![i],1)
      assert.equal(frame.battle.bonus,false)
      assert.equal(start.units.a.resources.spent.created,undefined)
      assert.throws(()=>create(frame,rank))
      const short=rest(frame,'short')
      assert.equal(short.units.a.resources.spent.created![i],1)
      assert.equal(short.units.a.hero!.sorcerySpent,!modern&&level===20?Math.max(0,cost-4):cost)
      const long=rest(short,'long')
      assert.equal(long.units.a.resources.spent.created,undefined)
      assert.equal(long.units.a.hero!.sorcerySpent,undefined)
      if(modern&&level>=5){
        const gain=Math.min(cost,Math.floor(level/2))
        const recovered=rest(frame,'short',gain)
        assert.equal(recovered.units.a.hero!.sorcerySpent,cost-gain)
        assert.throws(()=>rest(recovered,'short',1),/RESTORATION/)
        assert.throws(()=>rest(frame,'short',gain+1))
        assert.equal(rest(recovered,'long').units.a.hero!.restoredSorcery,undefined)
      }else assert.throws(()=>rest(frame,'short',1),/RESTORATION/)
      if(!modern) assert.throws(()=>sacrifice(frame,rank,'created'),/ACTION/)
      const t=new Transition(c,frame,frame.revision)
      t.advance(0,true)
      t.advance(0,true)
      const recycled=sacrifice(t.frame,rank,'created')
      assert.equal(recycled.available,level-cost+rank)
      assert.equal(recycled.frame.units.a.resources.spent.created![i],0)
      assert.equal(recycled.frame.battle.bonus,modern)
    }
  }
  const pact=sorcerer(5)
  pact.units.a.hero!.training.scores.Charisma=16
  const warlock=c.index.category.class.find(id=>c.load(c.index.primary[id]).values[id].name==='Warlock')!
  pact.units.a.hero!.training.choices.push({classId:warlock,hp:'fixed'})
  pact.units.a.resources.capacity.pact=character(c,edition).derive(pact.units.a.hero!.training).pact
  pact.units.a.hero!.sorcerySpent=3
  const fromPact=sacrifice(pact,1,'pact')
  assert.equal(fromPact.frame.units.a.resources.spent.pact,1)
  assert.equal(fromPact.available,3)
  assert.equal(rest(fromPact.frame,'short').units.a.resources.spent.pact,0)
  assert.throws(()=>sacrifice(pact,2,'pact'))
  const high=sorcerer(20)
  high.units.a.hero!.sorcerySpent=2
  const converted=sacrifice(high,9)
  assert.equal(converted.available,20)
  assert.equal(converted.frame.units.a.resources.spent.spell[8],1)
  assert.throws(()=>sacrifice(converted.frame,9))
  assert.throws(()=>create(high,6))
  const low=create(sorcerer(2),1).frame
  const cmd={actor:'a',spell,classId,slot:{pool:'created' as const,rank:1}}
  const result=augment(c,low,1,sight,cmd,{kind:'vitality',accept:true,
    proof:{edition,id:'event/1/falseLife/1',faces:modern?[1,1]:[1]}})
  assert.equal(result.kind,'resolved')
  assert.equal(result.frame.units.a.health.temporary,modern?6:5)
  assert.equal(result.frame.units.a.resources.spent.created![0],0)
  assert.equal(result.frame.units.a.resources.spent.spell[0],0)
}

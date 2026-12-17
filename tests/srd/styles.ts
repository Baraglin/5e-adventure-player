import assert from 'node:assert/strict'
import {resolveSource} from '../../src/domain/srd/registry.ts'
import {character} from '../../src/domain/srd/character.ts'
import {meleeAttack,rangedAttack} from '../../src/domain/srd/unarmed.ts'
import type {Catalog,Frame,Sight} from '../../src/domain/srd/effects.ts'

export function verifyStyles(c:Catalog,player:Frame,sight:Sight,verified:Map<string,string>){
  const {edition,progression,category}=c.index,old=edition==='2014'
  const get=(id:string)=>resolveSource(c.index,edition,id,c.load)
  const find=(name:string)=>category.weapon.find(k=>get(k).name===name)!
  const api=character(c,edition)
  const feature=progression['style:feature'].find(k=>api.derive(player.units.a.hero!.training).features.includes(k))!
  const style=(name:string)=>progression['style:'+name].find(k=>!old||get(k).data.owner===get(feature).data.owner)!
  function equip(name:string){
    const f=structuredClone(player)
    f.units.a.hero!.training.styles={[feature]:style(name)}
    f.units.a.size='Medium'
    return f
  }
  type Cmd=Parameters<typeof meleeAttack>[4]
  const command=(name:string,revision:number):Cmd=>{
    const id='event/'+revision+'/weapon'
    return {actor:'a',target:'b',kind:'weapon',ability:'Strength',start:revision===0,
      weapon:find(name),hands:1,hand:'left',proficient:true,mounted:false,instance:name,cover:0,
      advantage:false,disadvantage:false,fearVisible:false,againstCharmer:false,canSeeInvisible:false,
      defenses:{immune:false,vulnerable:false,resistant:false},
      proof:{edition,id,faces:[10]},damageProof:{edition,id:id+'/damage',faces:[2]}}
  }
  const second=progression['champion:Additional Fighting Style'][0]
  for(const n of [2,3,6,7,9,10,14,15,20]){
    const f=equip('Defense')
    const training=f.units.a.hero!.training
    training.choices=Array(n).fill(training.choices[0])
    f.units.b.armor=40
    for(const face of [17,18,19,20]){
      const crit=face>=(n>=15?18:n>=3?19:20)
      const strike=meleeAttack(c,f,0,sight,{...command('Mace',0),proof:{edition,id:'event/0/weapon',faces:[face]},
        damageProof:crit?{edition,id:'event/0/weapon/damage',faces:[4,5]}:undefined})
      assert(strike.kind==='resolved')
      assert.equal(strike.success,crit)
      assert.equal(strike.frame.units.b.health.hp,crit?18:30)
    }
    const add=(name:string)=>api.derive({...training,styles:{...training.styles,[second]:style(name)}})
    if(n>=(old?10:7)) assert.deepEqual(add('Archery').styles,['Defense','Archery'])
    else assert.throws(()=>add('Archery'))
    assert.throws(()=>add('Defense'))
  }
  for(const title of ['Improved Critical','Superior Critical','Additional Fighting Style'])
    verified.set(progression['champion:'+title][0],'derive')
  const twin=equip('Two-Weapon Fighting')
  const first=meleeAttack(c,twin,0,sight,command('Club',0))
  assert(first.kind==='resolved')
  const extra={...command('Dagger',1),extra:'light' as const}
  if(old) assert.throws(()=>meleeAttack(c,first.frame,1,sight,extra),/LIGHT/)
  const hit=meleeAttack(c,first.frame,1,sight,{...extra,hand:'right'})
  assert(hit.kind==='resolved')
  assert.equal(hit.frame.units.b.health.hp,20)
  assert(!hit.frame.battle.bonus)
  assert.equal(hit.frame.attacksLeft,1)
  verified.set(progression['attack:light'][0],'weaponAction')
  verified.set(style('Two-Weapon Fighting'),'meleeAttack')
  const guard=equip('Defense').units.a.hero!.training
  const armor={suit:category.armor[0],training:['Light'] as const,shield:null,speed:30,ignoreStrengthPenalty:false}
  assert.equal(api.defense(guard,null,armor).ac,12)
  assert.equal(api.defense(guard,null,{...armor,suit:null}).ac,10)
  assert.throws(()=>api.derive({...guard,styles:{[feature]:find('Mace')}}))
  verified.set(style('Defense'),'defense')
  const bow=equip('Archery')
  bow.units.a.ammunition={Arrow:1}
  const shot=rangedAttack(c,bow,0,sight,{...command('Shortbow',0),hands:2,ability:'Dexterity',
    shot:{instance:'Shortbow',threatened:false,freeHand:false},proof:{edition,id:'event/0/weapon',faces:[7]}})
  assert(shot.kind==='resolved'&&shot.success&&shot.frame.units.b.health.hp===28)
  verified.set(style('Archery'),'rangedAttack')
  const great=equip('Great Weapon Fighting')
  const strike={...command('Greatsword',0),hands:2 as const,damageProof:{edition,id:'event/0/weapon/damage',faces:[2,1]}}
  assert.throws(()=>meleeAttack(c,great,0,sight,{...strike,greatWeapon:{indices:[1,1]}}))
  const reroll={edition,id:'event/0/weapon/reroll',faces:[1,2]}
  const choice=meleeAttack(c,great,0,sight,{...strike,greatWeapon:{indices:[0,1]}})
  if(old){
    assert(choice.kind==='reroll')
    const result=meleeAttack(c,great,0,sight,{...strike,greatWeapon:{indices:[0,1],reroll}})
    assert(result.kind==='resolved'&&result.frame.units.b.health.hp===24)
    const duel=equip('Dueling')
    for(const otherWeapon of [true,false]){
      const one=meleeAttack(c,duel,0,sight,{...command('Mace',0),otherWeapon})
      assert(one.kind==='resolved'&&one.frame.units.b.health.hp===(otherWeapon?25:23))
    }
    verified.set(style('Dueling'),'meleeAttack')
  }else{
    assert(choice.kind==='resolved'&&choice.frame.units.b.health.hp===21)
    assert.throws(()=>meleeAttack(c,great,0,sight,{...strike,greatWeapon:{indices:[0,1],reroll}}))
  }
  verified.set(style('Great Weapon Fighting'),'meleeAttack')
}

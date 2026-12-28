import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {consume,Transition,project,type Catalog,type Frame} from '../../src/domain/srd/effects.ts'
import {provision} from '../../src/domain/srd/needs.ts'
import {finishRest} from '../../src/domain/srd/rest.ts'
import {meleeAttack} from '../../src/domain/srd/unarmed.ts'
import {resolveSource} from '../../src/domain/srd/registry.ts'

export function verifyPotions(c:Catalog,player:Frame,sight:Parameters<typeof meleeAttack>[3],verified:Map<string,string>,cases:Witnesses){
  const {edition,progression}=c.index
  const get=(k:string)=>resolveSource(c.index,edition,k,c.load)
  const prepare=(kind:'vitality'|'longevity'|'invulnerability')=>{
    const f=structuredClone(player)
    f.units.a.hero!.bottles.vial={kind,item:progression['dose:'+kind]?.[0]??'missing',quantity:1}
    return f
  }
  if(edition==='2014'){
    assert.throws(()=>consume(c,prepare('invulnerability'),0,'a','vial'))
    return
  }
  const age=(prior:number,years:number,faces?:number[])=>{
    const f=prepare('longevity')
    f.units.a.hero!.physicalAge=years
    f.units.a.hero!.longevityDoses=prior
    const result=consume(c,f,0,'a','vial',faces?{edition,id:'event/0',faces}:undefined)
    assert.equal(f.units.a.hero!.physicalAge,years)
    if(result.kind==='roll') return result.sides
    const h=result.frame.units.a.hero!
    assert.equal(h.longevityDoses,prior+1)
    assert(!h.bottles.vial&&!result.frame.battle.bonus)
    return h.physicalAge
  }
  assert.deepEqual(age(0,30),[6])
  assert.equal(age(0,20,[6]),13)
  assert.equal(age(0,40,[1]),33)
  for(let n=1;n<10;n++){
    assert.deepEqual(age(n,30),[100,6])
    assert.equal(age(n,30,[10*n,6]),42)
    assert.equal(age(n,30,[10*n+1,6]),18)
  }
  assert.equal(age(10,30,[6]),42)
  assert.throws(()=>age(2,30,[0,3]))
  cases.set(progression['dose:longevity'][0],{family:'longevity',positive:['age','reversal'],negative:['invalid-roll'],expected:13})
  verified.set(progression['dose:longevity'][0],'consume')
  const vigor=prepare('vitality')
  const actor=vigor.units.a
  actor.exhaustion=2
  const poison=c.index.category.condition.find(id=>get(id).name.startsWith('Poisoned'))!
  actor.effects.push({kind:'condition',owner:'b',source:poison,id:poison,until:{kind:'permanent'}})
  const dose=consume(c,vigor,0,'a','vial')
  assert(dose.kind==='resolved')
  assert.equal(dose.frame.units.a.exhaustion,0)
  assert(!project(c,dose.frame,'a').status.poisoned)
  const rest=(end:number)=>finishRest(c,{...dose.frame,time:end},1,'a',
    {kind:'short',start:end-3600,startingHP:30,segments:[{kind:'light',seconds:3600}]},{spend:[{die:10}]})
  const recovered=rest(86399)
  assert(recovered.kind==='resolved'&&recovered.frame.units.a.health.hp===42)
  assert.equal(rest(86400).kind,'roll')
  actor.nutrition={day:1,missedHalves:0,foodLocks:1,waterLocks:0}
  actor.size='Medium'
  const locked=consume(c,vigor,0,'a','vial')
  assert(locked.kind==='resolved')
  assert.equal(locked.frame.units.a.exhaustion,1)
  actor.nutrition.waterLocks=1
  const both=consume(c,vigor,0,'a','vial')
  assert(both.kind==='resolved'&&both.frame.units.a.exhaustion===2)
  const fed=provision(c,vigor,0,'a',{day:2,foodOunces:16,waterFluidOunces:128,hot:false,first:'food'})
  assert(fed.kind==='resolved')
  const clear=consume(c,fed.frame,1,'a','vial')
  assert(clear.kind==='resolved'&&clear.frame.units.a.exhaustion===0)
  cases.set(progression['dose:vitality'][0],{family:'vitality',positive:['clear-exhaustion','heal'],negative:['expired'],expected:86400})
  verified.set(progression['dose:vitality'][0],'consume')
  const ward=consume(c,prepare('invulnerability'),0,'a','vial')
  assert(ward.kind==='resolved')
  for(const time of [59,60]){
    const t=new Transition(c,ward.frame,1)
    t.advance(time,true)
    t.frame.units.b.hero=structuredClone(t.frame.units.a.hero)
    const result=meleeAttack(c,t.frame,2,sight,{actor:'b',target:'a',kind:'weapon',ability:'Strength',start:true,
      weapon:c.index.category.weapon.find(k=>get(k).name==='Mace')!,hands:1,proficient:true,mounted:false,cover:0,
      advantage:false,disadvantage:false,fearVisible:false,againstCharmer:false,canSeeInvisible:false,
      defenses:{immune:false,vulnerable:false,resistant:false},
      proof:{edition,id:'event/2/weapon',faces:[10]},damageProof:{edition,id:'event/2/weapon/damage',faces:[2]}})
    assert(result.kind==='resolved')
    assert.equal(result.frame.units.a.health.hp,time===59?28:25)
  }
  cases.set(progression['dose:invulnerability'][0],{family:'invulnerability',positive:['resist'],negative:['expired'],expected:60})
  verified.set(progression['dose:invulnerability'][0],'consume')
}

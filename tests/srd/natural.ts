import assert from 'node:assert/strict'
import {mistyStep,recoverPools,type Catalog,type Frame} from '../../src/domain/srd/effects.ts'
import {finishRest} from '../../src/domain/srd/rest.ts'
import type {Witnesses} from './evidence.ts'

export function verifyNatural(c:Catalog,player:Frame,cases:Witnesses){
  const modern=c.index.edition==='2024'
  const cls=modern?'d2bdd607b64a358b80a08d92':'54218a155c8d2802608322c6'
  const feature=modern?'1b3716db433983f11563019c':'d003caaf70952fa8df9d7afc'
  assert.deepEqual(c.index.operations.naturalRecovery,[feature])
  const f=structuredClone(player)
  f.time=3600
  const u=f.units.a,h=u.hero!
  const choice={classId:cls,hp:'fixed' as const}
  h.training.choices=Array(6).fill(choice)
  u.resources.capacity.spellSlots=[4,3,3,0,0,0,0,0,0]
  u.resources.spent.spell=[3,1,1,0,0,0,0,0,0]
  const recover=(frame:Frame,ranks:number[],communed?:true)=>finishRest(c,frame,frame.revision,'a',
    {kind:'short',start:frame.time-3600,startingHP:frame.units.a.health.hp,segments:[{kind:'light',seconds:3600}]},
    {natural:{ranks,communed}}).frame!
  // SRD 5.1 p21 and 5.2.1 p46. Six Druid levels permit three ranks.
  if(!modern) assert.throws(()=>recover(f,[3]),/NATURAL_RECOVERY/)
  for(const ranks of [[1,1,1],[1,2],[3]]){
    const after=recover(f,ranks,modern?undefined:true)
    assert.deepEqual(after.units.a.resources.spent.spell.slice(0,3),
      ranks.length===3?[0,1,1]:ranks.length===2?[2,0,1]:[3,1,0])
    after.time+=3600
    assert.throws(()=>recover(after,[1],true),/NATURAL_RECOVERY/)
    const reset=recoverPools(c,after,1,'a','long')
    assert(!reset.units.a.hero!.naturalSpent)
  }
  assert.throws(()=>recover(f,[3,1],true))
  assert.throws(()=>recover(f,[2,2],true))
  const novice=structuredClone(f)
  novice.units.a.hero!.training.choices=Array(modern?5:1).fill(choice)
  assert.throws(()=>recover(novice,[1],true),/NATURAL_FEATURE/)
  const high=structuredClone(f)
  high.units.a.hero!.training.choices=Array(20).fill(choice)
  high.units.a.resources.capacity.spellSlots[5]=1
  high.units.a.resources.spent.spell[5]=1
  assert.throws(()=>recover(high,[6],true),/RANGE/)
  const spell=c.index.names['misty step'].find(id=>c.index.spells[id]?.op==='teleportSelf')!
  const land=c.index.progression['land:'+cls].find(id=>c.index.lands[id]===(modern?'Temperate Land':'Coast'))
  assert(land&&spell)
  h.land=land
  const jump=(frame:Frame,rank=2,vacant=true)=>mistyStep(c,frame,frame.revision,
    {actor:'a',spell,classId:cls,slot:{pool:'natural',rank}},[10,0,0],{visible:()=>true,vacant:()=>vacant})
  if(modern){
    assert.throws(()=>jump(f,3),/CIRCLE_CAST/)
    assert.throws(()=>jump(f,2,false))
    assert(!h.circleSpent)
    const result=jump(f)
    assert.deepEqual(result.units.a.position,[10,0,0])
    assert.deepEqual(result.units.a.resources.spent,u.resources.spent)
    assert.equal(result.units.a.resources.turn.slotCast,false)
    assert(result.units.a.hero!.circleSpent)
    assert.throws(()=>jump(result),/CIRCLE_CAST/)
    const short=recover(result,[3])
    assert(short.units.a.hero!.circleSpent&&short.units.a.hero!.naturalSpent)
    assert(!recoverPools(c,short,2,'a','long').units.a.hero!.circleSpent)
  }else assert.throws(()=>jump(f),/CIRCLE_CAST/)
  cases.set(feature,{family:'naturalRecovery',positive:['three-ranks','mixed-ranks','long-reset',...(modern?['slotless-teleport']:[])],
    negative:['cap','level','rank-six','repeat',modern?'upcast':'foreign-free-cast'],expected:{total:3,freeCast:modern}})
}

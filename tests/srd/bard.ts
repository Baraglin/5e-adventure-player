import assert from 'node:assert/strict'
import {Transition,type Frame,type Catalog,recoverPools} from '../../src/domain/srd/effects.ts'
import {fontExchange,inspire,inspiredTest,refreshInspiration} from '../../src/domain/srd/bard.ts'
import type {Witnesses} from './evidence.ts'

export function verifyBard(c:Catalog,player:Frame,cases:Witnesses){
  const {edition}=c.index,modern=edition==='2024'
  const cls=modern?'8e1d604255094ae54c121684':'efbb240dcdb173d435479135'
  const heard={hears:true,sees:false},seen={hears:false,sees:true}
  const frame=(level:number)=>{
    const f=structuredClone(player)
    const h=f.units.a.hero!
    h.training.choices=Array(level).fill({classId:cls,hp:'fixed'})
    h.training.scores.Charisma=16
    f.units.b.position=[60,0,0]
    return new Transition(c,f,0)
  }
  // 5.1 pp12–13 and 5.2.1 pp31–33.
  const sides=[6,6,6,6,8,8,8,8,8,10,10,10,10,10,12,12,12,12,12,12]
  const window=modern?'failure':'beforeDisclosure'
  for(const [i,die] of sides.entries()){
    const n=i+1,t=frame(n)
    inspire(t,'a','b',heard)
    assert(!t.frame.battle.bonus)
    assert.equal(t.get('a').hero!.inspirationSpent,1)
    assert.throws(()=>inspire(t,'a','b',heard),/POOL/)
    const test={op:'d20' as const,id:'trial',purpose:(['ability','attack','save'] as const)[i%3],
      modifier:0,advantage:false,disadvantage:false,exhaustion:0,target:10+die}
    const roll={id:'trial',edition,faces:[10]}
    assert.throws(()=>inspiredTest(t,'b',test,roll,modern?'beforeDisclosure':'failure'),/WINDOW/)
    if(modern) assert.throws(()=>inspiredTest(t,'b',{...test,target:10},roll,window),/WINDOW/)
    const ask=inspiredTest(t,'b',test,roll,window)
    assert(ask.kind==='roll')
    assert.equal(ask.request.sides,die)
    assert.throws(()=>inspiredTest(t,'b',test,roll,window,roll),/BINDING/)
    const result=inspiredTest(t,'b',test,roll,window,{edition,id:ask.request.id,faces:[die]})
    assert(result.kind==='resolved'&&result.result.success)
    assert.throws(()=>inspiredTest(t,'b',test,roll,window),/DIE/)
    assert.equal(recoverPools(c,t.frame,1,'a','short').units.a.hero!.inspirationSpent,n<5?1:undefined)
    assert.equal(recoverPools(c,t.frame,1,'a','long').units.a.hero!.inspirationSpent,undefined)
    t.get('a').hero!.inspirationSpent=3
    refreshInspiration(t,'a','initiative')
    assert.equal(t.get('a').hero!.inspirationSpent,n>=(modern?18:20)?modern?1:2:3)
    const exchange=()=>fontExchange(t,'a',{pool:'spell',rank:1})
    if(modern&&n>=5){
      const prior=t.get('a').hero!.inspirationSpent!
      exchange()
      assert.equal(t.get('a').hero!.inspirationSpent,prior-1)
      assert.equal(t.get('a').resources.spent.spell[0],1)
    }else assert.throws(exchange,/FONT/)
  }
  const minimum=frame(1)
  minimum.get('a').hero!.training.scores.Charisma=8
  inspire(minimum,'a','b',heard)
  minimum.advance(modern?3600:600,false)
  assert.throws(()=>inspire(minimum,'a','b',heard),/POOL/)
  const timed=frame(5)
  assert.throws(()=>inspire(timed,'a','a',heard),/TARGET/)
  timed.get('b').position=[61,0,0]
  assert.throws(()=>inspire(timed,'a','b',heard),/TARGET/)
  timed.get('b').position=[60,0,0]
  if(!modern) assert.throws(()=>inspire(timed,'a','b',seen),/TARGET/)
  inspire(timed,'a','b',modern?seen:heard)
  const end=modern?3600:600
  timed.advance(end-1,false)
  assert(timed.get('b').effects.some(e=>e.kind==='inspiration'))
  timed.advance(end,false)
  assert(!timed.get('b').effects.some(e=>e.kind==='inspiration'))
  const {bardicInspiration,fontOfInspiration,superiorInspiration}=c.index.operations
  cases.set(bardicInspiration[0],{family:'bardicInspiration',positive:['level-dice','d20-add','duration'],
    negative:['window','duplicate','range','self','wrong-evidence','spent'],expected:sides})
  cases.set(fontOfInspiration[0],{family:'font',positive:['short-reset'],negative:['level-four'],expected:{level:5}})
  cases.set(superiorInspiration[0],{family:'superior',positive:['empty-pool'],negative:['below-level'],expected:modern?2:1})
}

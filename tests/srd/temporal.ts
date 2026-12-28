import assert from 'node:assert/strict'
import {Transition,type Catalog,type Effect} from '../../src/domain/srd/effects.ts'
import {duel} from './duel.ts'

export function verifyBoundary(c:Catalog){
  const f=duel(c)
  const {round}=f.battle
  const speed=(source:string,until:Effect['until']):Effect=>({kind:'speed',owner:'a',source,amount:10,until})
  f.units.a.effects=[
    speed('future',{kind:'start',actor:'b',round:round+1}),
    speed('enter',{kind:'start',actor:'b',round}),
    speed('leave',{kind:'end',actor:'a',round}),
    speed('clock',{kind:'time',at:10}),
    speed('other',{kind:'end',actor:'b',round})]
  f.units.b.berries=[{count:2,expires:10,source:c.index.operations.berries[0]}]
  f.units.a.resources.turn.slotCast=true
  const original=structuredClone(f)
  function run(turn:boolean){
    const t=new Transition(c,f,0)
    t.advance(10,turn)
    return t.frame
  }
  assert.deepEqual(run(false).units.a.effects.map(x=>x.source),['future','enter','leave','other'])
  const result=run(true)
  assert.equal(run(false).units.a.resources.turn.slotCast,true)
  assert.equal(result.units.a.resources.turn.slotCast,false)
  assert.equal(new Transition(c,result,1).view('a').speed,50)
  assert.deepEqual(result.units.a.effects.map(x=>x.source),['future','other'])
  assert.deepEqual(result.units.b.berries,[])
  assert.equal(result.units.b.inertBerries,c.index.edition==='2014'?2:undefined)
  assert.deepEqual(result,run(true))
  assert.throws(()=>new Transition(c,f,0).advance(10,true,undefined,[null]),/END_SAVES/)
  assert.deepEqual(f,original)

  // Identical spell instances on different owners must expire independently.
  const linked=duel(c)
  for(const [actor,u] of Object.entries(linked.units)){
    u.focus={source:c.index.source,effect:'shared',expiresAt:actor==='a'?5:10}
    u.effects=['a','b'].map(owner=>({...speed(owner,{kind:'time',at:60}),owner,focus:'shared'}))
  }
  const staged=new Transition(c,linked,0)
  staged.advance(5,false)
  for(const actor of ['a','b']){
    assert.deepEqual(staged.get(actor).effects.map(e=>e.owner),['b'])
    assert.equal(staged.view(actor).speed,40)
    assert.equal(linked.units[actor].effects.length,2)
  }
  const resumed=new Transition(c,staged.frame,1)
  resumed.advance(10,false)
  const simultaneous=new Transition(c,linked,0)
  simultaneous.advance(10,false)
  for(const actor of ['a','b']){
    assert.equal(resumed.view(actor).speed,30)
    assert.deepEqual(resumed.get(actor),simultaneous.get(actor))
  }
  assert.throws(()=>new Transition(c,linked,1),/STALE/)
  assert.throws(()=>new Transition(c,linked,0,'a'),/NO_BURST/)
  assert.throws(()=>new Transition(c,linked,0,undefined,'b'),/NO_RESTORATION/)
  assert.throws(()=>new Transition(c,linked,0,undefined,undefined,true),/NO_CONTACT/)
}

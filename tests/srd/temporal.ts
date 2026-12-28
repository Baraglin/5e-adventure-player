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
}

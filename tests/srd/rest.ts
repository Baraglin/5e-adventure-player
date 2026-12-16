import assert from 'node:assert/strict'
import type {Catalog,Frame} from '../../src/domain/srd/effects.ts'
import {finishRest,restWindow} from '../../src/domain/srd/rest.ts'

export function verifyRest(c:Catalog,player:Frame){
  const {edition}=c.index
  const modern=edition==='2024'
  const f=structuredClone(player)
  f.time=3600
  const h=f.units.a.hero!
  h.training.scores.Constitution=8
  const short={kind:'short',start:0,startingHP:30,segments:[{kind:'light',seconds:3600}]} as const
  assert.ok(restWindow(c,short).eligible)
  assert.equal(restWindow(c,{...short,segments:[{kind:'light',seconds:3599}]}).eligible,false)
  for(const kind of ['damage','initiative','spell','exertion'] as const)
    assert.equal(restWindow(c,{...short,segments:[...short.segments,{kind,seconds:10}]}).eligible,false)
  if(modern) assert.throws(()=>restWindow(c,{...short,startingHP:0}),/REST_START/)
  assert.equal(restWindow(c,{...short,segments:[...short.segments,{kind:'cantrip',seconds:0}]}).eligible,modern)
  assert.throws(()=>finishRest(c,f,0,'a',{...short,startingHP:1}),/REST_HP/)
  const proof=(i:number,n:number)=>({die:10,proof:{edition,id:'event/0/rest/'+i+'/10',faces:[n]}})
  const spend=[proof(0,1),proof(1,10),proof(2,5)]
  const ask=finishRest(c,f,0,'a',short,{spend:[proof(0,1),{die:10}]})
  assert.equal(ask.kind,'roll')
  assert.equal(ask.projectedHP,modern?31:30)
  assert.equal(ask.request.id,'event/0/rest/1/10')
  assert.throws(()=>finishRest(c,f,0,'a',short,{spend:[proof(0,2),proof(0,3)]}),/ROLL_BINDING/)
  assert.throws(()=>finishRest(c,f,0,'a',short,{spend:[{die:6}]}),/HIT_DIE/)
  const done=finishRest(c,f,0,'a',short,{spend})
  assert.equal(done.kind,'resolved')
  assert.equal(done.frame.units.a.health.hp,modern?44:43)
  assert.deepEqual(done.frame.units.a.hero!.spentDice,[10,10,10])
  assert.equal(h.spentDice,undefined)
  assert.throws(()=>finishRest(c,done.frame,1,'a',short),/REST_WINDOW/)
  const sleep={kind:'sleep',seconds:21600} as const
  const light={kind:'light',seconds:7200} as const
  const long={kind:'long',start:3600,startingHP:30,segments:[sleep,light]} as const
  assert.throws(()=>restWindow(c,{...long,startingHP:0}),/REST_START/)
  const interrupted={...long,segments:[sleep,{kind:'damage' as const,seconds:0},light]}
  if(modern){
    assert.throws(()=>restWindow(c,long,0),/REST_START/)
    assert.equal(restWindow(c,interrupted).eligible,false)
    assert.deepEqual(restWindow(c,interrupted).credits,[25200])
    assert.equal(restWindow(c,{...long,segments:[...interrupted.segments,{kind:'sleep',seconds:3600}]}).eligible,true)
  }else{
    assert.equal(restWindow(c,long,0).eligible,false)
    assert.equal(restWindow(c,{...long,segments:[sleep,{kind:'exertion',seconds:3600},light]}).eligible,false)
  }
  const before=done.frame
  before.time=32400
  before.units.a.exhaustion=2
  before.units.a.health.temporary=15
  const recovered=finishRest(c,before,1,'a',long,{foodAndDrink:true})
  assert.equal(recovered.kind,'resolved')
  const after=recovered.frame.units.a
  assert.equal(after.health.hp,800)
  assert.equal(after.health.temporary,0)
  assert.equal(after.exhaustion,1)
  assert.equal(after.hero!.spentDice!.length,modern?0:1)
  assert.equal(after.hero!.lastLongRest,32400)
  const dry=finishRest(c,before,1,'a',long,{foodAndDrink:false})
  assert.equal(dry.frame!.units.a.exhaustion,modern?1:2)
}

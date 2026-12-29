import assert from 'node:assert/strict'
import type {Catalog,Frame} from '../../src/domain/srd/effects.ts'
import {Transition,project} from '../../src/domain/srd/effects.ts'
import type {Witnesses} from './evidence.ts'
import {sleepInterval,finishRest,interruptRest,restWindow} from '../../src/domain/srd/rest.ts'

export function verifyRest(c:Catalog,player:Frame,cases:Witnesses){
  const {edition}=c.index
  const modern=edition==='2024'
  // Unconscious drops held objects. Worn objects remain equipped.
  const carrying=structuredClone(player)
  const gear={armor:10,hp:3,threshold:0,carriedOrWorn:true,flammable:false,burning:false,position:[9,9,9] as const}
  carrying.objects={torch:{...gear},cloak:{...gear}}
  carrying.units.a.heldObjects=['torch']
  const collapse=new Transition(c,carrying,0)
  collapse.hit('a',carrying.units.a.health.hp,false)
  assert.equal(collapse.frame.objects!.torch.carriedOrWorn,false)
  assert.deepEqual(collapse.frame.objects!.torch.position,carrying.units.a.position)
  assert.equal(collapse.frame.objects!.cloak.carriedOrWorn,true)
  assert.equal(collapse.get('a').heldObjects,undefined)
  assert(carrying.objects.torch.carriedOrWorn)
  collapse.refresh('a')
  collapse.heal('a',1)
  assert(!collapse.view('a').status.has('Unconscious')&&collapse.view('a').status.has('Prone'))
  const [unconscious]=Object.keys(c.index.conditionKeys).filter(key=>c.index.conditionKeys[key]==='Unconscious')
  assert.equal(collapse.get('a').effects.filter(e=>e.source===unconscious).length,1)
  cases.set(unconscious,{family:'collapse',positive:['held-drop','worn-retained','prone-after-healing'],
    negative:['duplicate-holder','missing-item','duplicate-posture'],expected:{held:0,prone:true}})
  const duplicate=structuredClone(carrying)
  duplicate.units.b.heldObjects=['torch']
  assert.throws(()=>new Transition(c,duplicate,0),/HELD_OBJECT/)
  duplicate.units.b.heldObjects=['missing']
  assert.throws(()=>new Transition(c,duplicate,0),/HELD_OBJECT/)
  if(modern){
    const awake=structuredClone(carrying)
    awake.units.a.focus={source:c.index.source,effect:'watch',expiresAt:null}
    const sleeping=sleepInterval(c,awake,0,'a',3600)
    assert.equal(sleeping.units.a.focus,null)
    assert(!sleeping.objects!.torch.carriedOrWorn&&sleeping.objects!.cloak.carriedOrWorn)
    const hurt=new Transition(c,sleeping,1)
    hurt.hit('a',0,false)
    assert(hurt.view('a').status.has('Unconscious'))
    hurt.hit('a',1,false)
    assert(!hurt.view('a').status.has('Unconscious')&&hurt.view('a').status.has('Prone'))
    assert(project(c,sleeping,'a').status.has('Unconscious'))
    const watch=sleepInterval(c,awake,0,'a',7200)
    const early=new Transition(c,watch,1)
    early.advance(awake.time+3599,false)
    const earlyLog={start:awake.time,kind:'long',startingHP:awake.units.a.health.hp,
      segments:[{kind:'sleep',seconds:3599},{kind:'initiative',seconds:0}]} as const
    const broken=interruptRest(c,early.frame,2,'a',earlyLog,{},'record')
    assert(broken.kind==='resolved')
    assert(!project(c,broken.frame,'a').status.has('Unconscious'))
    assert.deepEqual(broken.frame.units.a.health,awake.units.a.health)
    assert.deepEqual(broken.frame.units.a.hero!.spent,awake.units.a.hero!.spent)
    assert.throws(()=>interruptRest(c,broken.frame,3,'a',earlyLog,{},'record'),/REST_PREFIX/)
    assert.throws(()=>interruptRest(c,early.frame,2,'a',earlyLog,{spend:[]},'record'),/REST_CHOICE/)
    const extended={...earlyLog,segments:[...earlyLog.segments,{kind:'sleep',seconds:3600},{kind:'damage',seconds:0}]} as const
    const later=new Transition(c,broken.frame,3)
    later.advance(awake.time+7199,false)
    assert.throws(()=>interruptRest(c,later.frame,4,'a',{...extended,segments:[
      earlyLog.segments[0],{kind:'spell',seconds:0},...extended.segments.slice(2)]}),/REST_PREFIX/)
    assert.equal(interruptRest(c,later.frame,4,'a',extended).kind,'resolved')
    const mid=new Transition(c,watch,1)
    mid.advance(awake.time+3600,false)
    const trigger={start:awake.time,kind:'long',startingHP:awake.units.a.health.hp,
      segments:[{kind:'sleep',seconds:3600},{kind:'initiative',seconds:0}]} as const
    const receipt=interruptRest(c,mid.frame,2,'a',trigger)
    assert(receipt.kind==='resolved')
    assert(!project(c,receipt.frame,'a').status.has('Unconscious'))
    assert(project(c,receipt.frame,'a').status.has('Prone'))
    assert.throws(()=>interruptRest(c,receipt.frame,3,'a',trigger))
    assert(project(c,mid.frame,'a').status.has('Unconscious'))
    assert(awake.units.a.focus)
    assert.throws(()=>sleepInterval(c,sleeping,0,'a',1),/STALE/)
    assert.throws(()=>sleepInterval(c,sleeping,1,'a',1),/SLEEP_ACTOR/)
    assert.throws(()=>sleepInterval(c,awake,0,'a',0),/RANGE/)
    const timed=new Transition(c,sleeping,1)
    timed.advance(awake.time+3599,false)
    assert(timed.view('a').status.has('Unconscious'))
    assert.equal(timed.view('a').speed,0)
    assert.throws(()=>timed.action('a','action'))
    const end=new Transition(c,timed.frame,2)
    end.advance(awake.time+3600,false)
    const status=project(c,end.frame,'a').status
    assert(!status.has('Unconscious')&&status.has('Prone'))
    assert.deepEqual(end.frame.units.a.hero,awake.units.a.hero)
  }else assert.throws(()=>sleepInterval(c,player,0,'a',3600),/SLEEP_ACTOR/)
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
  cases.set(c.index.progression['rest:Short Rest'][0],{family:'shortRest',
    positive:['ordered-hit-dice','pending-roll','minimum-healing'],
    negative:['short-duration','duplicate-evidence','unavailable-die','reused-window'],
    expected:{spent:[10,10,10],hp:modern?44:43}})
  const sleep={kind:'sleep',seconds:21600} as const
  const light={kind:'light',seconds:7200} as const
  const long={kind:'long',start:3600,startingHP:30,segments:[sleep,light]} as const
  assert.throws(()=>restWindow(c,{...long,startingHP:0}),/REST_START/)
  const interrupted={...long,segments:[sleep,{kind:'damage' as const,seconds:0},light]}
  const prefix={...long,segments:interrupted.segments.slice(0,2)}
  const stopped=structuredClone(f)
  stopped.time=25200
  stopped.units.a.hero!.spent.wind=2
  if(!modern) assert.throws(()=>interruptRest(c,stopped,0,'a',prefix),/REST_INTERRUPT/)
  else{
    for(const seconds of [3599,3600]){
      const trial={...prefix,segments:[{kind:'light',seconds},{kind:'initiative',seconds:0}]} as const
      const settle=()=>interruptRest(c,{...stopped,time:trial.start+seconds},0,'a',trial)
      if(seconds===3599) assert.throws(settle,/REST_INTERRUPT/)
      else assert.equal(settle().kind,'resolved')
    }
    const pending=interruptRest(c,stopped,0,'a',prefix,{spend:[{die:10}]})
    assert.equal(pending.kind,'roll')
    assert.equal(stopped.units.a.hero!.spent.wind,2)
    const paid=interruptRest(c,stopped,0,'a',prefix,{spend:[proof(0,7)]})
    assert(paid.kind==='resolved')
    assert.equal(paid.frame.units.a.health.hp,36)
    assert.equal(paid.frame.units.a.hero!.spent.wind,1)
    assert.throws(()=>interruptRest(c,paid.frame,1,'a',prefix))
    const continued=structuredClone(paid.frame)
    continued.time+=3600
    const twice={...long,segments:[...prefix.segments,{kind:'sleep',seconds:3600},{kind:'initiative',seconds:0}]} as const
    assert.throws(()=>interruptRest(c,continued,1,'a',{...twice,segments:[sleep,{kind:'spell',seconds:0},...twice.segments.slice(2)]}))
    const paidAgain=interruptRest(c,continued,1,'a',twice)
    assert(paidAgain.kind==='resolved')
    assert.equal(paidAgain.frame.units.a.hero!.spent.wind,0)
    const complete={...twice,segments:[...twice.segments,light,{kind:'sleep',seconds:3600}]} as const
    const end=restWindow(c,complete).end
    continued.time=end
    assert.throws(()=>finishRest(c,continued,1,'a',complete))
    paidAgain.frame.time=end
    const done=finishRest(c,paidAgain.frame,2,'a',complete)
    assert(done.kind==='resolved')
    assert.equal(done.frame.units.a.hero!.interruptedRest,undefined)
    assert.equal(done.frame.units.a.hero!.lastLongRest,end)
    assert.equal(done.frame.units.a.health.hp,800)
  }
  if(modern){
    const exertion=restWindow(c,{...long,segments:[sleep,{kind:'exertion',seconds:3600}]})
    assert.deepEqual(exertion.credits,[28800])
    const split=restWindow(c,{...long,segments:[sleep,{kind:'exertion',seconds:1200},{kind:'exertion',seconds:2600}]})
    assert.deepEqual(split.credits,[28800])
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
  cases.set(c.index.progression['rest:Long Rest'][0],{family:'longRest',
    positive:['hp-recovery','die-restoration','exhaustion',...(modern?['sleep-expiry','focus-loss','remain-prone','damage-wake','initiative-wake','held-drop']:[])],
    negative:['zero-starting-hp',...(modern?['overlapping-sleep','stale-sleep','zero-duration','duplicate-credit','zero-damage-wake']:['foreign-sleep-rule'])],
    expected:{spentDice:modern?0:1,exhaustionWithoutFood:modern?1:2}})
}

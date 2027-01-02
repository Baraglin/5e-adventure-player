import {inspired} from './inspiration.ts'
import assert from 'node:assert/strict'
import {sensoryLoss,colorSpray,acidSplash,inflictWounds} from '../../src/domain/srd/area.ts'
import {missiles,mockery,rays} from '../../src/domain/srd/rays.ts'
import {mistyStep,project,Transition} from '../../src/domain/srd/effects.ts'
import type {Catalog,Frame,Sight,pay} from '../../src/domain/srd/effects.ts'

export function verifyRays(c:Catalog,f:Frame,sight:Sight,cmd:(name:string,rank?:number)=>Parameters<typeof pay>[1],
  next:(f:Frame)=>Frame){
  const {edition}=c.index
  const modern=edition==='2024'
  const cantrip=(name:string,level=1)=>{
    const {actor,spell,classId}=cmd(name)
    return {actor,spell,classId,level}
  }
  const defenses={immune:false,vulnerable:false,resistant:false}
  const shot={target:'b',cover:0,threatened:false,modifier:5,defenses,advantage:false,
    disadvantage:false,againstGrappler:false,againstCharmer:false,fearVisible:false,canSeeInvisible:false}
  const evidence=(id:string,faces:number[])=>({edition,id,faces})
  const ray=(i:number,faces:number[],damage?:number[],rev=0)=>({...shot,
    roll:evidence('event/'+rev+'/ray/'+i+'/attack',faces),
    damage:damage?evidence('event/'+rev+'/ray/'+i+'/damage',damage):undefined})
  const missile=cmd('Magic Missile')
  const group={target:'b',count:3,defenses}
  const response={modifier:0,advantage:false,disadvantage:false,cover:0 as const,defenses}
  const save=(n:number,i=0)=>({...response,save:evidence('event/0/save/'+i,[n])})
  const aim=modern?{edition:'2024' as const,center:[6,8,0] as const}:{edition:'2014' as const,targets:['b']}
  for(const [level,dice] of [[1,1],[4,1],[5,2],[10,2],[11,3],[16,3],[17,4],[20,4]]){
    const splash={...cantrip('Acid Splash',level),dc:15}
    for(const face of [14,15]){
      const done=acidSplash(c,f,0,splash,aim,sight.clear,new Map([['b',save(face)]]),
        face===15?undefined:evidence('event/0/damage',Array(dice).fill(5)))
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,face===15?30:30-5*dice)
      assert(!done.frame.battle.action)
      assert.deepEqual(done.frame.units.a.resources.spent,f.units.a.resources.spent)
    }
  }
  const acid={...cantrip('Acid Splash'),dc:15}
  const pair=modern?{edition:'2024' as const,center:[0,0,0] as const}:{edition:'2014' as const,targets:['b','a']}
  const both=acidSplash(c,f,0,acid,pair,sight.clear,new Map([['a',save(14)],['b',save(15,1)]]),evidence('event/0/damage',[6]))
  assert.equal(both.kind,'resolved')
  assert.equal(both.frame.units.a.health.hp,24)
  assert.equal(both.frame.units.b.health.hp,30)
  const remote=structuredClone(f)
  remote.units.b.position=[61,0,0]
  assert.throws(()=>acidSplash(c,remote,0,acid,modern?{edition,center:[61,0,0]}:pair,sight.clear,new Map()),/CENTER|ACID_TARGETS/)
  assert.throws(()=>acidSplash(c,f,0,acid,modern?{edition:'2014',targets:['b']}:{edition:'2024',center:[0,0,0]},sight.clear,new Map()),/ACID_SPLASH/)
  for(let rank=1;rank<=9;rank++){
    const cast=cmd('Inflict Wounds',rank)
    if(modern){
      for(const face of [14,15]){
        const done=inflictWounds(c,f,0,{...cast,dc:15},'b',sight,save(face),evidence('event/0/damage',Array(rank+1).fill(1)))
        assert.equal(done.kind,'resolved')
        assert.equal(done.frame.units.b.health.hp,30-Math.floor((rank+1)/(face===15?2:1)))
        assert.equal(done.frame.units.a.resources.spent.spell[rank-1],1)
      }
      assert.throws(()=>rays(c,f,0,sight,cast,[ray(0,[10])]),/RAY/)
    }else{
      for(const face of [1,10,20]){
        const count=(rank+2)*(face===20?2:1)
        const done=rays(c,f,0,sight,cast,[{...ray(0,[face],face===1?undefined:Array(count).fill(1)),threatened:true}])
        assert.equal(done.kind,'resolved')
        assert.equal(done.frame.units.b.health.hp,face===1?30:30-count)
        assert.equal(done.frame.units.a.resources.spent.spell[rank-1],1)
      }
      assert.throws(()=>inflictWounds(c,f,0,{...cast,dc:15},'b',sight,response),/WOUNDS/)
    }
  }
  const sense=structuredClone(f)
  const limit=modern?120:30
  sense.units.b.position=[limit,0,0]
  for(const condition of ['Blinded','Deafened'] as const){
    const cast={...cmd('Blindness/Deafness'),dc:14}
    const one=new Map([['b',{condition,...save(13)}]])
    const done=sensoryLoss(c,sense,0,cast,sight,one)
    assert.equal(done.kind,'resolved')
    assert(project(c,done.frame,'b').status.has(condition))
    const turn=new Transition(c,done.frame,1)
    turn.advance(0,true)
    for(const n of [null,13,14]){
      const tx=new Transition(c,turn.frame,2)
      const end=()=>tx.advance(6,true,undefined,[n===null?null:evidence('event/2/end/0',[n])])
      if(n===null&&modern) assert.throws(end,/END_SAVE/)
      else{
        end()
        assert.equal(tx.view('b').status.has(condition),n!==14)
      }
    }
    const expired=new Transition(c,turn.frame,2)
    expired.advance(60,true)
    assert(!expired.view('b').status.has(condition))
    const pair=new Map([['a',{condition,...save(14)}],['b',{condition,...save(13,1)}]])
    assert.throws(()=>sensoryLoss(c,sense,0,cast,sight,pair),/SENSE_TARGETS/)
    const two=sensoryLoss(c,sense,0,{...cmd('Blindness/Deafness',3),dc:14},sight,pair)
    assert.equal(two.kind,'resolved')
    assert(!project(c,two.frame,'a').status.has(condition))
    assert(project(c,two.frame,'b').status.has(condition))
    assert.throws(()=>sensoryLoss(c,sense,0,cast,{...sight,visible:()=>false},one),/SENSE_TARGETS/)
  }
  sense.units.b.position=[15,0,0]
  sense.units.b.health.hp=30
  for(let rank=1;rank<=9;rank++){
    const spray=cmd('Color Spray',rank)
    const use=(pass:boolean)=>colorSpray(c,sense,0,spray,[1,0,0],sight.clear,modern?
      {edition:'2024',dc:15,responses:new Map([['b',save(pass?15:14)]])}:
      {edition:'2014',order:['b'],dice:evidence('event/0/color',Array(4+rank*2).fill(pass?1:5))})
    for(const pass of [true,false]){
      const result=use(pass)
      assert.equal(result.kind,'resolved')
      assert.equal(project(c,result.frame,'b').status.has('Blinded'),!pass)
      const again=next(result.frame)
      assert.equal(project(c,again,'b').status.has('Blinded'),modern&&!pass)
      const end=new Transition(c,again,again.revision)
      end.advance(6,true)
      assert(!end.view('b').status.has('Blinded'))
    }
  }
  if(!modern){
    const pair=structuredClone(sense)
    pair.units.c=structuredClone(pair.units.b)
    pair.battle.actors.push({...pair.battle.actors[1],id:'c'})
    pair.units.c.health.hp=12
    const order=(ids:string[])=>colorSpray(c,pair,0,cmd('Color Spray'),[1,0,0],sight.clear,
      {edition:'2014',order:ids,dice:evidence('event/0/color',[5,5,5,5,5,5])})
    assert.throws(()=>order(['b','c']),/COLOR_ORDER/)
    const result=order(['c','b'])
    assert.equal(result.kind,'resolved')
    assert(project(c,result.frame,'c').status.has('Blinded'))
    assert(!project(c,result.frame,'b').status.has('Blinded'))
  }
  const step=cmd('Misty Step')
  const space={...sight,vacant:()=>true}
  const moved=mistyStep(c,f,0,step,[30,0,0],space)
  assert.deepEqual(moved.units.a.position,[30,0,0])
  assert.equal(moved.units.a.resources.spent.spell[1],1)
  assert(!moved.battle.bonus&&moved.battle.action)
  assert.equal(moved.battle.spent,0)
  assert.throws(()=>mistyStep(c,f,0,step,[31,0,0],space),/TELEPORT/)
  assert.throws(()=>mistyStep(c,f,0,step,[3,4,0],space),/TELEPORT/)
  assert.throws(()=>mistyStep(c,f,0,step,[20,0,0],{...space,visible:()=>false}),/TELEPORT/)
  assert.equal(f.units.a.resources.spent.spell[1],0)
  if(modern) for(let rank=1;rank<=9;rank++){
    const state=structuredClone(f)
    const cast=cmd('Ray of Sickness',rank)
    state.units.b.position=[61,0,0]
    assert.throws(()=>rays(c,state,0,sight,cast,[ray(0,[10])]),/TARGET/)
    state.units.b.position=[60,0,0]
    for(const face of [1,10,20]){
      const amount=(rank+1)*(face===20?2:1)
      const done=rays(c,state,0,sight,cast,[ray(0,[face],face===1?undefined:Array(amount).fill(1))])
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,face===1?30:30-amount)
      assert.equal(project(c,done.frame,'b').status.has('Poisoned'),face!==1)
      const again=next(done.frame)
      assert.equal(project(c,again,'b').status.has('Poisoned'),face!==1)
      const end=new Transition(c,again,again.revision)
      end.advance(6,true)
      assert(!end.view('b').status.has('Poisoned'))
    }
  }
  const volleys=[group]
  assert.equal(missiles(c,f,0,sight,missile,volleys).kind,'adjudication')
  assert.throws(()=>missiles(c,f,0,sight,missile,[{...group,count:2}]),/DARTS/)
  assert.throws(()=>missiles(c,f,0,{...sight,visible:()=>false},missile,volleys),/TARGET/)
  for(const rolls of ['shared','perDart'] as const) for(const source of ['volley','perDart'] as const){
    const policy={rolls,source}
    const protectedGroup={...group,shield:cmd('Shield')}
    const guarded=missiles(c,f,0,sight,missile,[protectedGroup],policy)
    assert.equal(guarded.kind,'resolved')
    assert.equal(guarded.frame.units.b.health.hp,30)
    assert.equal(guarded.frame.units.b.resources.spent.spell[0],1)
    const cast=cmd('Magic Missile',2)
    const split=[{...group,defenses:{...defenses,resistant:true}},{target:'a',count:1,defenses}]
    const ask=missiles(c,f,0,sight,cast,split,policy)
    assert.equal(ask.kind,'damage')
    assert.equal(ask.request.quantity,rolls==='shared'?1:4)
    const result=missiles(c,f,0,sight,cast,split,policy,
      evidence(ask.request.id,rolls==='shared'?[2]:[2,2,2,4]))
    assert.equal(result.kind,'resolved')
    assert.equal(result.frame.units.b.health.hp,source==='volley'?26:27)
    assert.equal(result.frame.units.a.health.hp,rolls==='shared'?27:25)
  }
  const concentrating=new Transition(c,f,0)
  concentrating.focus('b',{kind:'begin',effect:'test',expiresAt:60})
  const perDart={rolls:'shared' as const,source:'perDart' as const}
  const dartId='event/1/darts/1/shared/perDart'
  const resolveFocus=(faces:number[])=>missiles(c,concentrating.frame,1,sight,missile,
    [{...group,focus:faces.map((n,i)=>evidence(dartId+'/focus/0/'+i,[n]))}],perDart,evidence(dartId,[1]))
  assert.throws(()=>resolveFocus([20,20]),/FOCUS/)
  assert.equal(resolveFocus([20,20,20]).frame!.units.b.focus?.effect,'test')
  assert.equal(resolveFocus([20,1]).frame!.units.b.focus,null)
  assert.equal(concentrating.get('b').health.hp,30)
  const blast='Eldritch Blast'
  for(const [level,n] of [[1,1],[4,1],[5,2],[10,2],[11,3],[16,3],[17,4],[20,4]]){
    const beams=Array.from({length:n},(_,i)=>ray(i,[7],[2]))
    const fire=()=>rays(c,f,0,sight,cantrip(blast,level),beams)
    const result=fire()
    assert.equal(result.kind,'resolved')
    assert.equal(result.frame.units.b.health.hp,30-2*n)
    assert.equal(result.frame.battle.action,false)
    beams.pop()
    assert.throws(fire,/COUNT/)
    const insult=cantrip('Vicious Mockery',level)
    const input={target:'b',dc:15,modifier:0,advantage:false,disadvantage:false,defenses,audible:true,
      save:evidence('event/0/mockery',[14]),damage:evidence('event/0/damage',Array(n).fill(modern?6:4))}
    const resistance=inspired(c,f,'b','mockery')
    const savedByDie=mockery(c,resistance.f,0,sight,insult,{...input,damage:undefined,inspiration:resistance.choice})
    assert(savedByDie.kind==='resolved'&&savedByDie.frame.units.b.health.hp===30)
    assert(!savedByDie.frame.units.b.effects.some(e=>e.kind==='inspiration'))
    const mock=mockery(c,f,0,sight,insult,input)
    assert.equal(mock.kind,'resolved')
    assert.equal(mock.frame.units.b.health.hp,30-n*(modern?6:4))
    const tx=new Transition(c,mock.frame,1)
    tx.advance(0,true)
    const counter=rays(c,tx.frame,2,sight,{...cantrip(blast),actor:'b'},[
      {...ray(0,[20,1],undefined,2),target:'a'}])
    assert.equal(counter.kind,'resolved')
    assert.deepEqual(counter.hits,[false])
    assert.equal(counter.frame.units.b.effects.length,0)
    assert(!next(mock.frame).units.b.effects.some(e=>e.kind==='mocked'))
    const saved=mockery(c,f,0,sight,insult,{...input,save:evidence('event/0/mockery',[15]),damage:undefined})
    assert.equal(saved.kind,'resolved')
    assert.equal(saved.frame.units.b.health.hp,30)
    const blind={...sight,visible:()=>false}
    if(modern) assert.equal(mockery(c,f,0,blind,insult,input).kind,'resolved')
    else{
      assert.throws(()=>mockery(c,f,0,blind,insult,input),/TARGET/)
      const unheard=mockery(c,f,0,sight,insult,{...input,audible:false,save:undefined,damage:undefined})
      assert.equal(unheard.kind,'resolved')
      assert.equal(unheard.frame.units.b.health.hp,30)
    }
  }
  const obj=structuredClone(f)
  obj.objects={stone:{position:[120,0,0],hp:20,armor:12,threshold:0,burning:false,flammable:false,carriedOrWorn:false}}
  const hitObject=()=>rays(c,obj,0,sight,cantrip(blast),[{...ray(0,[20],[2,3]),target:'stone'}])
  if(modern) assert.equal(hitObject().frame!.objects!.stone.hp,15)
  else assert.throws(hitObject,/OBJECT/)
  for(let rank=2;rank<=9;rank++){
    const shots:Parameters<typeof rays>[5]=Array.from({length:rank+1},(_,i)=>ray(i,[10],[1,1]))
    shots[0]={...ray(0,[7]),reaction:cmd('Shield')}
    shots[1]=ray(1,[11])
    shots[2]=ray(2,[12],[4,4])
    for(let i=3;i<shots.length;i++) shots[i]=ray(i,[1])
    const result=rays(c,f,0,sight,cmd('Scorching Ray',rank),shots)
    assert.equal(result.kind,'resolved')
    assert.equal(result.frame.units.b.health.hp,22)
    assert.equal(result.frame.units.b.resources.spent.spell[0],1)
    assert.equal(result.frame.units.a.resources.spent.spell[rank-1],1)
    assert.deepEqual(result.hits.slice(0,3),[false,false,true])
  }
  const grant=inspired(c,f,'a','ray/1/attack')
  const aided=rays(c,grant.f,0,sight,cantrip(blast,5),[ray(0,[6]),{...ray(1,[6],[4]),inspiration:grant.choice}])
  assert(aided.kind==='resolved'&&aided.frame.units.b.health.hp===26)
  assert(!aided.frame.units.a.effects.some(e=>e.kind==='inspiration'))
  const split=rays(c,f,0,sight,cantrip(blast,5),[ray(0,[7],[2]),{...ray(1,[7],[4]),target:'a'}])
  assert.equal(split.kind,'resolved')
  assert.equal(split.frame.units.a.health.hp,26)
  assert.equal(split.frame.units.b.health.hp,28)
  assert.throws(()=>rays(c,f,0,sight,cantrip(blast,5),[ray(0,[7],[2]),ray(0,[7],[2])]),/ROLL_BINDING/)
  const bolt=cmd('Guiding Bolt',2)
  assert.equal(rays(c,f,0,sight,bolt,[shot]).kind,'attack')
  assert.equal(rays(c,f,0,sight,bolt,[ray(0,[7])]).kind,'damage')
  const lit=rays(c,f,0,sight,bolt,[ray(0,[7],[1,2,3,4,5])])
  assert.equal(lit.kind,'resolved')
  const turn=next(lit.frame)
  const follow=rays(c,turn,turn.revision,sight,cantrip(blast,5),[
    ray(0,[1,7],[3],turn.revision),ray(1,[6],undefined,turn.revision)])
  assert.equal(follow.kind,'resolved')
  assert.equal(follow.frame.units.b.health.hp,12)
  assert.equal(follow.frame.units.b.effects.length,0)
  assert.equal(next(turn).units.b.effects.length,0)
  assert.equal(f.units.b.health.hp,30)
}

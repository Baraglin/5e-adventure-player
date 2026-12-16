import assert from 'node:assert/strict'
import {missiles,mockery,rays} from '../../src/domain/srd/rays.ts'
import {Transition} from '../../src/domain/srd/effects.ts'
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

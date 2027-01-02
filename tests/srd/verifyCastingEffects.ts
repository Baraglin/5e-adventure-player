import {inspired} from './inspiration.ts'
import {supportBinding} from '../../src/domain/srd/registry.ts'
import {verifyRays} from './rays.ts'
import {augment,retreatDash} from '../../src/domain/srd/effects.ts'
import assert from 'node:assert/strict'
import {castCantrip,groupHealing,Transition,resolveSpell,incoming,project} from '../../src/domain/srd/effects.ts'
import type {Frame,Catalog,Sight} from '../../src/domain/srd/effects.ts'
import {spellFixture} from './spellFixture.ts'

export function verifyCastingEffects(c:Catalog,fixture=spellFixture(c)){
  const {boost,vitality,proofLife,faith,shield,index,edition,modern,get,spell,cond,names,offensive,base,sight,cmd,b,a,run,advance,next,permanent}=fixture
  const cureId=spell('Cure Wounds').id,wordId=spell('Healing Word').id,aidId=spell('Aid').id
  for(const [id,foreign] of [[cureId,index.healing[wordId]],[wordId,index.healing[cureId]],[aidId,index.healing[wordId]]] as const)
    assert.throws(()=>supportBinding({...index,healing:{...index.healing,[id]:foreign}},id),/HEAL_BINDING/)
  assert.throws(()=>supportBinding({...index,healing:{}},cureId),/HEAL_BINDING/)
  assert.equal(supportBinding(index,spell('Fireball').id),undefined)
  assert.equal(supportBinding(index,aidId)?.limit,3)
  assert.equal(supportBinding(index,wordId)?.visible,true)
  verifyRays(c,base,sight,cmd,next)
  const bark={kind:'barkskin' as const,target:'b',willing:true}
  assert.throws(()=>boost('Barkskin',{...bark,willing:false}),/TARGET/)
  const skin=boost('Barkskin',bark)
  assert.equal(skin.battle.action,modern)
  assert.equal(skin.battle.bonus,!modern)
  assert.equal(!!skin.units.a.focus,!modern)
  assert.equal(project(c,skin,'b').armor,modern?17:16)
  const armored=structuredClone(skin)
  armored.units.b.armor=19
  assert.equal(project(c,armored,'b').armor,19)
  assert(project(c,armored,'b').barkskin)
  assert.equal(project(c,advance(skin,3600),'b').armor,12)
  const greater={kind:'greaterInvisibility' as const,target:'b'}
  const hidden=boost('Greater Invisibility',greater)
  assert(project(c,hidden,'b').status.has('Invisible'))
  assert.equal(project(c,hidden,'b').concealsGear,!modern)
  assert(!project(c,advance(hidden,60),'b').status.has('Invisible'))
  const release=new Transition(c,hidden,1)
  release.focus('a',{kind:'release'})
  assert(!release.view('b').status.has('Invisible'))
  assert(!release.view('b').concealsGear)
  const changed=boost('Barkskin',bark,next(hidden))
  assert.equal(project(c,changed,'b').status.has('Invisible'),modern)
  const vision={kind:'vision' as const,target:'b',willing:true}
  assert.throws(()=>boost('Darkvision',{...vision,willing:false}),/TARGET/)
  assert.throws(()=>augment(c,base,0,{...sight,touch:()=>false},cmd('Darkvision'),vision),/TARGET/)
  const dark=boost('Darkvision',vision)
  assert.equal(project(c,advance(dark,28799),'b').darkvision,modern?150:60)
  assert.equal(project(c,advance(dark,28800),'b').darkvision,0)
  const seen=boost('See Invisibility',{kind:'sight'})
  assert.ok(project(c,seen,'a').etherealSight)
  assert.equal(project(c,advance(seen,3600),'a').seeInvisible,false)
  const dash={kind:'retreat' as const,dash:true}
  const sprint=boost('Expeditious Retreat',dash)
  assert.deepEqual(sprint.battle.dashes,[30])
  assert.equal(sprint.battle.bonus,false)
  assert.throws(()=>retreatDash(c,sprint,1,'a'),/ACTION/)
  const sprintTurn=next(sprint)
  assert.deepEqual(retreatDash(c,sprintTurn,sprintTurn.revision,'a').battle.dashes,[30])
  assert.throws(()=>retreatDash(c,advance(sprint,600),2,'a'),/RETREAT/)
  const skip=()=>boost('Expeditious Retreat',{...dash,dash:false})
  if(modern) assert.throws(skip,/DASH/)
  else assert.deepEqual(skip().battle.dashes,[])
  const askLife=augment(c,base,0,sight,cmd('False Life',3),vitality)
  assert.equal(askLife.kind,'roll')
  assert.equal(askLife.request.quantity,modern?2:1)
  const life=boost('False Life',{...vitality,proof:proofLife},base,3)
  assert.equal(life.units.a.health.temporary,modern?21:18)
  assert.equal(advance(life,3600).units.a.health.temporary,modern?21:0)
  const held=next(advance(life,100))
  const recast=(accept:boolean)=>boost('False Life',{...vitality,accept,proof:{...proofLife,
    id:'event/'+held.revision+'/falseLife/1',faces:modern?[1,1]:[1]}},held)
  assert.equal(advance(recast(false),3600).units.a.health.temporary,modern?21:0)
  assert.equal(advance(recast(true),3600).units.a.health.temporary,modern?6:5)
  assert.throws(()=>boost('False Life',{...vitality,proof:proofLife}),/ROLL_BINDING/)
  const aided=run(base,'Aid',[a,b],4)
  assert.equal(aided.units.a.health.maximum,815)
  assert.equal(aided.units.b.health.hp,45)
  const weaker=run(next(advance(aided,100)),'Aid')
  assert.equal(weaker.units.b.health.hp,45)
  const reduced=advance(weaker,28800)
  assert.equal(reduced.units.b.health.hp,35)
  assert.equal(reduced.units.b.health.maximum,805)
  assert.deepEqual(advance(reduced,28900).units.b.health,base.units.b.health)
  const freshTurn=next(aided)
  const wounded=new Transition(c,freshTurn,freshTurn.revision)
  wounded.hit('b',40,false)
  const dropped=advance(wounded.frame,28800)
  assert.equal(dropped.units.b.health.status,'dying')
  assert.equal(dropped.units.b.health.failures,0)
  const rescued=run(dropped,'Aid')
  assert.equal(rescued.units.b.health.hp,5)
  assert.equal(rescued.units.b.health.status,'alive')
  const beyond=structuredClone(base)
  beyond.units.b.position=[31,0,0]
  assert.throws(()=>run(beyond,'Aid',[a,b]),/TARGET/)
  assert.equal(beyond.units.a.health.hp,30)
  const fast=run(base,'Longstrider',[a,b],2)
  assert.equal(fast.battle.action,false)
  assert.equal(project(c,fast,'a').speed,40)
  assert.equal(project(c,fast,'b').speed,40)
  assert.throws(()=>run(fast,'Longstrider'),/ACTION|SLOT/)
  assert.throws(()=>run(base,'Longstrider',[a,b]))
  assert.throws(()=>run(base,'Longstrider',[b,b],2),/DUPLICATE/)
  assert.throws(()=>resolveSpell(c,fast,0,sight,cmd('Longstrider'),[b]),/STALE/)
  const again=run(advance(next(fast),1),'Longstrider')
  assert.equal(project(c,again,'b').speed,40)
  assert.equal(project(c,advance(again,3600),'b').speed,40)
  assert.equal(project(c,advance(again,3601),'b').speed,30)
  assert.equal(faith.battle.bonus,false)
  assert.equal(project(c,faith,'b').armor,14)
  assert.equal(project(c,advance(faith,600),'b').armor,12)
  const replaced=run(next(faith),'Shield of Faith',[a])
  assert.equal(project(c,replaced,'b').armor,12)
  assert.equal(project(c,replaced,'a').armor,14)
  const hit={kind:'hit' as const,total:15,critical:false}
  const defend=incoming(c,faith,1,'b',hit,9,shield)
  assert.ok(defend.blocked)
  assert.equal(defend.frame.units.b.health.hp,30)
  assert.equal(defend.frame.units.b.resources.spent.spell[0],1)
  assert.equal(project(c,defend.frame,'b').armor,19)
  assert.ok(incoming(c,defend.frame,2,'b',{kind:'magicMissile'},5).blocked)
  assert.equal(project(c,advance(defend.frame,0,true),'b').armor,14)
  assert.throws(()=>incoming(c,defend.frame,2,'b',{...hit,total:22},5,shield))
  assert.ok(incoming(c,base,0,'b',{kind:'magicMissile'},7,shield).blocked)
  assert.equal(incoming(c,base,0,'b',{...hit,critical:true},8,shield).frame.units.b.health.hp,22)
  assert.throws(()=>incoming(c,faith,1,'a',hit,10),/FOCUS_EVIDENCE/)
  for(const n of [9,10]){
    const f=incoming(c,faith,1,'a',hit,10,undefined,{edition,id:'event/1/focus',faces:[n]}).frame
    assert.equal(project(c,f,'b').armor,n===10?14:12)
  }
  const afflict=new Transition(c,faith,1)
  afflict.add('a',{...permanent,kind:'condition',id:cond('Paralyzed')})
  assert.equal(afflict.view('b').armor,12)
  for(const id of ['Blinded','Deafened','Poisoned','Paralyzed'])
    afflict.add('b',{...permanent,kind:'condition',id:cond(id)})
  afflict.add('b',{...permanent,kind:'disease',id:'sick'})
  const sick=structuredClone(base)
  sick.units.b.effects=afflict.get('b').effects
  const restored=run(sick,'Lesser Restoration',[{...b,remove:cond('Paralyzed')}])
  assert.equal(project(c,restored,'b').status.incapacitated,false)
  assert.equal(restored.battle.bonus,!modern)
  assert.equal(restored.units.b.effects.length,4)
  const cure=()=>run(sick,'Lesser Restoration',[{...b,remove:'sick'}])
  if(modern) assert.throws(cure,/RESTORATION/)
  else assert.equal(cure().units.b.effects.length,4)
  const healed=run(sick,'Heal',[b],8)
  assert.equal(healed.units.b.health.hp,120)
  const mass=run(sick,'Mass Heal',[{...a,amount:400},{...b,amount:300}])
  assert.equal(mass.units.a.health.hp,430)
  assert.equal(mass.units.b.health.hp,330)
  for(const f of [healed,mass]){
    assert.deepEqual(f.units.b.effects.map(e=>'id'in e?e.id:''),modern?[cond('Paralyzed'),'sick']:[cond('Poisoned'),cond('Paralyzed')])
  }
  assert.throws(()=>run(base,'Mass Heal',[{...a,amount:400},{...b,amount:301}]))
  const far=structuredClone(base)
  far.units.b.position=[61,0,0]
  assert.throws(()=>run(far,'Heal'),/TARGET/)
  for(const name of ['Cure Wounds','Healing Word']){
    const roll=resolveSpell(c,base,0,sight,cmd(name,2),[b])
    assert.equal(roll.kind,'roll')
    assert.equal(roll.quantity,modern?4:2)
    assert.equal(roll.sides,name==='Cure Wounds'?8:4)
    const faces=Array(roll.quantity).fill(3)
    const f=run(base,name,[b],2,faces)
    assert.equal(f.units.b.health.hp,modern?45:39)
    assert.equal(f.battle.action,name==='Healing Word')
    assert.deepEqual(run(base,name,[b],2,faces),f)
    assert.throws(()=>run(base,name,[b],2,[0]))
    const undead=structuredClone(base)
    undead.units.b.type='undead'
    assert.equal(run(undead,name,[b],2,modern?faces:undefined).units.b.health.hp,modern?45:30)
  }
  for(const name of ['Mass Healing Word','Mass Cure Wounds']){
    const sphere=name==='Mass Cure Wounds'
    const f=structuredClone(base)
    f.units.b.position=[60,0,0]
    const cast=(proof:Parameters<typeof groupHealing>[7]=[])=>groupHealing(c,f,0,sight,
      cmd(name,sphere?6:4),['a','b'],sphere?[30,0,0]:null,proof)
    const request=cast()
    assert.equal(request.kind,'rolls')
    const count=sphere?modern?6:4:modern?3:2
    assert.deepEqual(request.rolls.map(x=>[x.quantity,x.sides]),Array(2).fill([count,sphere?8:4]))
    const proof=[1,3].map((n,i)=>({edition,id:'event/0/heal/'+i,faces:Array(count).fill(n)}))
    assert.throws(()=>cast([proof[0],proof[0]]),/ROLL_BINDING/)
    const result=cast(proof)
    assert.equal(result.kind,'resolved')
    assert.equal(result.frame.units.b.health.hp,33+3*count)
    assert.equal(result.frame.units.a.health.hp,33+count)
    assert.equal(result.frame.battle.bonus,sphere)
    f.units.b.position=[61,0,0]
    assert.throws(()=>cast(),/TARGET/)
  }
  for(const name of offensive){
    const save=name==='Sacred Flame'||!modern&&name==='Poison Spray'
    const input={level:5,attackModifier:5,dc:15,reach:5,againstGrappler:false,againstCharmer:false,
      fearVisible:false,canSeeInvisible:true,threatened:false,coverAC:0,metalArmor:false,
      advantage:false,disadvantage:false,save:{base:3,cover:5,advantage:false,disadvantage:false,exhaustion:0},
      defenses:{resistant:false,vulnerable:false,immune:false}}
    const cast=(n:number,faces?:number[])=>castCantrip(c,base,0,sight,{...cmd(name),target:'b'},input,
      {test:{edition,id:'event/0/test',faces:[n]},damage:faces?{edition,id:'event/0/damage',faces}:undefined})
    const actor=save?'b':'a'
    const grant=inspired(c,base,actor,'test')
    const aided=castCantrip(c,grant.f,0,sight,{...cmd(name),target:'b'},input,{
      test:{edition,id:'event/0/test',faces:[save?11:6]},inspiration:grant.choice,
      damage:save?undefined:{edition,id:'event/0/damage',faces:[1,1]}})
    assert(aided.kind==='hit'||aided.kind==='avoided')
    assert.equal(aided.kind,save?'avoided':'hit')
    assert(!aided.frame.units[actor].effects.some(e=>e.kind==='inspiration'))
    if(name==='Fire Bolt'){
      const energy={kind:'energy' as const,target:'b',willing:true,damage:'Fire' as const}
      const protection='Protection from Energy'
      const shoot=(state:Frame)=>{
        const id='event/'+state.revision
        const hit=castCantrip(c,state,state.revision,sight,{...cmd(name),target:'b'},input,
          {test:{edition,id:id+'/test',faces:[10]},damage:{edition,id:id+'/damage',faces:[2,3]}})
        assert.equal(hit.kind,'hit')
        return hit.frame.units.b.health.hp
      }
      const iron=structuredClone(base)
      iron.units.b.statblock=index.names['iron golem'].find(id=>!!get(id).creature)!
      iron.units.b.health.hp=10
      assert.equal(shoot(iron),15)
      assert.equal(iron.units.b.health.hp,10)
      const guarded=next(boost(protection,energy))
      assert.equal(shoot(guarded),28)
      assert.equal(shoot(advance(guarded,3600)),25)
      assert.equal(shoot(next(boost(protection,{...energy,damage:'Cold'}))),25)
      assert.throws(()=>boost(protection,{...energy,willing:false}),/TARGET/)
      const haze=boost('Blur',{kind:'blur'},guarded)
      assert.equal(haze.units.b.effects.some(e=>e.kind==='energy'),false)
      const opponent=advance(haze,0,true)
      const attempt=(perception?:Sight['perception'])=>castCantrip(c,opponent,opponent.revision,
        {...sight,perception},{...cmd(name),actor:'b',target:'a'},input)
      assert.throws(()=>attempt(),/PERCEPTION/)
      for(const mode of ['sight','blindsight','truesight','nonvisual'] as const){
        const result=attempt(()=>mode)
        assert.equal(result.kind,'test')
        assert.ok("quantity" in result.test)
        assert.equal(result.test.quantity,mode==='sight'||modern&&mode==='nonvisual'?2:1)
      }
      assert.equal(advance(opponent,60).units.a.effects.some(e=>e.kind==='blur'),false)
    }
    const miss=cast(save?12:6)
    assert.equal(miss.kind,'avoided')
    assert.equal(miss.frame.battle.action,false)
    assert.equal(miss.frame.units.b.health.hp,30)
    const result=cast(save?11:7,[2,3])
    assert.equal(result.kind,'hit')
    const f=result.frame
    assert.equal(f.units.b.health.hp,25)
    assert.equal(f.battle.action,false)
    const v=project(c,f,'b')
    if(!save){
      const denied=castCantrip(c,base,0,sight,{...cmd(name),target:'b'},input,
        {test:{edition,id:'event/0/test',faces:[7]}},shield)
      assert.equal(denied.kind,'avoided')
      assert.equal(denied.frame.units.b.health.hp,30)
      assert.equal(denied.frame.units.b.resources.spent.spell[0],1)
    }
    if(name==='Fire Bolt'||name==='Chill Touch'&&modern){
      const wall={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
      const object=castCantrip(c,{...base,objects:{wall}},0,sight,{...cmd(name),target:'wall'},input,
        {test:{edition,id:'event/0/test',faces:[7]},damage:{edition,id:'event/0/damage',faces:[2,3]}})
      assert.equal(object.kind,'hit')
      assert.equal(object.frame.objects!.wall.hp,15)
      assert.equal(object.frame.objects!.wall.burning,name==='Fire Bolt')
    }
    if(name==='Ray of Frost'){
      assert.equal(v.speed,20)
      assert.equal(project(c,next(f),'b').speed,30)
    }
    if(name==='Shocking Grasp'){
      assert.equal(v.noOpportunity,true)
      assert.equal(v.noReaction,!modern)
      assert.equal(project(c,advance(f,0,true),'b').noOpportunity,false)
      const reaction=()=>incoming(c,f,1,'b',hit,3,shield)
      if(modern) assert.ok(reaction().blocked)
      else assert.throws(reaction,/REACTION/)
    }
    if(name==='Chill Touch'){
      const tx=new Transition(c,f,1)
      tx.heal('b',10)
      assert.equal(tx.get('b').health.hp,25)
      assert.equal(project(c,next(f),'b').noHealing,modern)
      assert.equal(project(c,advance(next(f),0,true),'b').noHealing,false)
    }
  }
}

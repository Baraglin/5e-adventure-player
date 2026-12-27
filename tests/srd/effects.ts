import {verifyWave} from './wave.ts'
import {verifyPotions} from './potions.ts'
import {verifyStyles} from './styles.ts'
import {verifyMasteries} from './mastery.ts'
import {verifyNet} from './net.ts'
import {verifyRanged} from './ranged.ts'
import {verifyMelee} from './melee.ts'
import {verifyCrafting,verifyWorkshop} from './crafting.ts'
import {verifyTransport} from './transport.ts'
import {verifyTraps} from './traps.ts'
import {verifyServices,verifyCoins} from './coins.ts'
import {verifyBags} from './bags.ts'
import {verifyWeather} from './weather.ts'
import {verifyObjects} from './objects.ts'
import {verifyRays} from './rays.ts'
import {verifyBerries,verifyNeeds} from './needs.ts'
import {halveAttack} from '../../src/domain/srd/strikes.ts'
import {layHands} from '../../src/domain/srd/paladin.ts'
import {verifySorcery} from './sorcery.ts'
import {hearStatement,discover,evasiveAction,reveal,gearCheck,perceive,travelBenefits,cloakHood,traverse,stealth} from '../../src/domain/srd/traverse.ts'
import {verifyRest} from './rest.ts'
import {unarmed} from '../../src/domain/srd/unarmed.ts'
import {stillness,augment,retreatDash,setRepertoire,actionSurge} from '../../src/domain/srd/effects.ts'
import {beginFall,descend} from '../../src/domain/srd/falling.ts'
import {deathThroes,saveHit,deathGlare,teleportBurst,holyBurst,clearDust,deathBurst,controlCone,wakeFromBreath,repel,wingAttack,areaSpell,exhale,thaw} from '../../src/domain/srd/area.ts'
import assert from 'node:assert/strict'
import {damageTypes} from '../../src/domain/srd/registry.ts'
import {changeShape,rollSeries,splashWater,douseElemental,contactHeat,burnObject,extinguish,heartProfile,damageHeart,mummyReturn,rebuildBody,timedReturn,preventReturn,planarRestoration,checkDestination,nextAttack,deathlessAgility,stabilize,revivify,endHold,powerWord,locomotion,detect,pounce,frightfulPresence,recoverPools,legendaryAttack,blinkBite,teleport,legendaryCost,secondWind,benefits,consume,finishStudy,creatureAttack,castCantrip,groupHealing,Transition,resolveSpell,incoming,project} from '../../src/domain/srd/effects.ts'
import type {Frame,Unit,Catalog,Sight} from '../../src/domain/srd/effects.ts'
import {opportunity,initiative} from '../../src/domain/srd/combat.ts'

export function verifyEffects(c:Catalog,maxima:Map<string,number>,lines:string[]){
  const {index,load}=c
  const {edition}=index
  const modern=edition==='2024'
  const get=(id:string)=>load(index.primary[id]).values[id]
  const spell=(name:string)=>get(index.names[name.toLowerCase()].find(k=>get(k).category==='spell')!)
  const cond=(name:string)=>index.category.condition.find(k=>get(k).name.split(' ')[0]===name)!
  const names=['Spare the Dying','Revivify','Feather Fall','Shield','Longstrider','Shield of Faith','Cure Wounds','Healing Word','Heal','Mass Heal','Lesser Restoration']
  names.push('Power Word Stun','Power Word Kill')
  if(modern) names.push('Power Word Heal')
  const boosts=['Barkskin','Greater Invisibility','Spider Climb','Blur','Protection from Energy','False Life','See Invisibility','Darkvision','Expeditious Retreat']
  names.push(...boosts,'Aid')
  const offensive=['Fire Bolt','Ray of Frost','Shocking Grasp','Sacred Flame','Poison Spray','Chill Touch']
  const areas=['Burning Hands','Lightning Bolt','Fireball','Circle of Death']
  const beams=['Eldritch Blast','Scorching Ray','Guiding Bolt']
  names.push('Thunderwave','Shatter','Cone of Cold',...areas,...beams,'Vicious Mockery','Magic Missile')
  if(modern) names.push('Ray of Sickness')
  names.push('Goodberry','Color Spray','Blindness/Deafness','Misty Step','Acid Splash','Inflict Wounds')
  names.push('Mass Healing Word','Mass Cure Wounds',...offensive)
  const ready=names.map(name=>{
    const row=spell(name)
    return {spell:row.id,classId:row.casting!.classes[0],modifier:3}
  })
  const init=initiative(c,'init',['a','b'].map(id=>({members:[id],controller:'players',
    modifier:0,advantage:false,disadvantage:false,exhaustion:0,surprised:false})),
    [14,7].map((n,i)=>({edition,id:'init/'+i,faces:[n]})))
  assert.equal(init.kind,'ready')
  const make=():Unit=>({
    health:{hp:30,maximum:800,successes:0,failures:0,temporary:0,status:'alive'},
    position:[0,0,0],type:'other',speed:30,armor:12,focus:null,effects:[],ready,
    exhaustion:0,constitutionSave:0,saveAdvantage:false,saveDisadvantage:false,
    resources:{canSpeak:true,canGesture:true,materialHand:true,blocked:false,material:'pouch',
      capacity:{spellSlots:[4,3,3,3,3,2,2,1,1],pact:{count:0,level:0}},spent:{spell:Array(9).fill(0),pact:0},
      available:{action:true,bonus:true,reaction:true},turn:{bonusSpell:false,otherThanActionCantrip:false,slotCast:false}}})
  const base:Frame={revision:0,time:0,battle:init.state,units:{a:make(),b:make()}}
  base.units.b.position=[3,4,0]
  const before=structuredClone(base)
  const sight:Sight={enlarged:()=>false,bright:()=>false,sunlit:()=>false,clear:()=>true,visible:()=>true,touch:()=>true}
  const cmd=(name:string,rank=Number(spell(name).data.level))=>({...ready[names.indexOf(name)],actor:'a',slot:{pool:'spell' as const,rank}})
  const b={target:'b'},a={target:'a'}
  const run=(f:Frame,name:string,targets:Parameters<typeof resolveSpell>[5]=[b],rank?:number,faces?:number[])=>{
    const out=resolveSpell(c,f,f.revision,sight,cmd(name,rank),targets,faces?{edition,id:'event/'+f.revision,faces}:undefined)
    assert.equal(out.kind,'resolved')
    assert.equal(out.frame.units.a.resources.spent.spell[cmd(name,rank).slot.rank-1],
      f.units.a.resources.spent.spell[cmd(name,rank).slot.rank-1]+1)
    return out.frame
  }
  function advance(f:Frame,time:number,end=false){
    const t=new Transition(c,f,f.revision)
    t.advance(time,end)
    return t.frame
  }
  const next=(f:Frame)=>advance(advance(f,f.time,true),f.time,true)
  verifyRays(c,base,sight,cmd,next)
  const boost=(name:string,choice:Parameters<typeof augment>[5],start=base,rank?:number)=>{
    const result=augment(c,start,start.revision,sight,cmd(name,rank),choice)
    assert.equal(result.kind,'resolved')
    return result.frame
  }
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
  const vitality={kind:'vitality' as const,accept:true}
  const askLife=augment(c,base,0,sight,cmd('False Life',3),vitality)
  assert.equal(askLife.kind,'roll')
  assert.equal(askLife.request.quantity,modern?2:1)
  const proofLife={edition,id:'event/0/falseLife/3',faces:modern?[4,3]:[4]}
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
  const faith=run(base,'Shield of Faith')
  assert.equal(faith.battle.bonus,false)
  assert.equal(project(c,faith,'b').armor,14)
  assert.equal(project(c,advance(faith,600),'b').armor,12)
  const replaced=run(next(faith),'Shield of Faith',[a])
  assert.equal(project(c,replaced,'b').armor,12)
  assert.equal(project(c,replaced,'a').armor,14)
  const hit={kind:'hit' as const,total:15,critical:false}
  const shield=cmd('Shield')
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
  const permanent={source:'test',owner:'b',until:{kind:'permanent'}} as const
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
  // Execute each printed attack through the state owner. Independent dice
  // maxima and modifiers come from the source witnesses in verifyStrikes.
  const verified=new Map<string,string>()
  verifyObjects(c,verified)
  verifyWeather(c,verified)
  verifyWave(c,base,cmd("Thunderwave",2),verified)
  verifyCrafting(c,verified)
  verifyWorkshop(c,verified)
  verifyTransport(c,verified)
  verifyTraps(c,base,verified)
  verifyCoins(c,verified)
  verifyServices(c,verified)
  verifyBags(c,base,sight,next,verified)
  const dying=structuredClone(base)
  dying.units.b.health={...dying.units.b.health,status:'dying',hp:0}
  const wake={edition,id:'event/0/wake',faces:[2]}
  const rescueRoll=(n:number,successes=0,failures=0)=>{
    const tx=new Transition(c,dying,0)
    tx.get('b').health.successes=successes
    tx.get('b').health.failures=failures
    tx.advance(0,true,undefined,[],{die:{edition,id:'event/0/death',faces:[n]},wake:successes===2&&n>=10&&n<20?wake:undefined})
    return tx.frame
  }
  assert.throws(()=>advance(dying,0,true),/DEATH_SAVE/)
  assert.equal(rescueRoll(1).units.b.health.failures,2)
  assert.equal(rescueRoll(1,0,1).units.b.health.status,'dead')
  assert.equal(rescueRoll(9,0,2).units.b.health.status,'dead')
  assert.equal(rescueRoll(10,1,1).units.b.health.successes,2)
  assert.equal(rescueRoll(20,2,2).units.b.health.hp,1)
  const stable=rescueRoll(10,2,2)
  assert.equal(stable.units.b.health.status,'stable')
  assert.equal(advance(stable,7199).units.b.health.hp,0)
  assert.equal(advance(stable,7200).units.b.health.hp,1)
  const againDying=new Transition(c,stable,1)
  againDying.hit('b',1,true)
  assert.equal(againDying.get('b').health.failures,2)
  assert.equal(againDying.get('b').wakeAt,undefined)
  const medicine={kind:'medicine' as const,modifier:3,advantage:false,disadvantage:false}
  assert.equal(stabilize(c,dying,0,sight,'a','b',medicine).kind,'check')
  for(const n of [6,7]){
    const done=stabilize(c,dying,0,sight,'a','b',{...medicine,check:{edition,id:'event/0/medicine',faces:[n]}},n===7?wake:undefined)
    assert.equal(done.kind,'resolved')
    assert.equal(done.frame.units.b.health.status,n===7?'stable':'dying')
    assert.equal(done.frame.battle.action,false)
  }
  const spare={...cmd('Spare the Dying'),kind:'spare' as const}
  for(const [level,feet] of [[1,15],[4,15],[5,30],[11,60],[17,120]]){
    const far=structuredClone(dying)
    far.units.b.position=[feet,0,0]
    if(modern) far.units.a.hidden={dc:15,invisible:index.progression['hide:invisible'][0]}
    const use=()=>stabilize(c,far,0,sight,'a','b',{...spare,level},wake)
    const stable=use().frame!
    assert.equal(stable.units.b.health.status,'stable')
    assert(!stable.units.a.hidden)
    far.units.b.position=[feet+1,0,0]
    if(modern) assert.throws(use,/RANGE/)
    else assert.throws(()=>stabilize(c,far,0,{...sight,touch:()=>false},'a','b',{...spare,level},wake),/RANGE/)
  }
  const undead=structuredClone(dying)
  undead.units.b.type='undead'
  assert.equal(stabilize(c,undead,0,sight,'a','b',{...spare,level:1},modern?wake:undefined).success,modern)
  const corpse=structuredClone(base)
  corpse.units.b.health={...dying.units.b.health,status:'dead'}
  corpse.units.b.diedAt=0
  corpse.time=60
  corpse.units.a.diamonds={one:150,two:150,three:300}
  const raise=(diamonds:string[],oldAge=false)=>revivify(c,corpse,0,sight,cmd('Revivify'),'b',
    {diamonds,oldAge,canReturn:true})
  assert.throws(()=>raise(['one']),/DIAMOND/)
  assert.throws(()=>raise(['three'],true),/REVIVAL/)
  if(modern) assert.throws(()=>raise(['one','two']))
  const revived=raise(modern?['three']:['one','two'])
  assert.equal(revived.units.b.health.hp,1)
  assert.equal(revived.units.b.diedAt,undefined)
  assert.equal(revived.units.a.resources.spent.spell[2],1)
  assert.deepEqual(revived.units.a.diamonds,modern?{one:150,two:150}:{three:300})
  const unknown=structuredClone(corpse)
  delete unknown.units.b.diedAt
  assert.equal(advance(unknown,1000).units.b.diedAt,undefined)
  assert.equal(rescueRoll(1,0,1).units.b.diedAt,0)
  corpse.time=61
  assert.throws(()=>raise(['three']),/TARGET/)
  verified.set(index.progression['life:death'][0],'advance')
  verified.set(index.progression['life:stable'][0],'stabilize')
  const word=(hp:number)=>{
    const start=structuredClone(base)
    start.units.b.health.hp=hp
    return start
  }
  const stun=(hp:number)=>powerWord(c,word(hp),0,sight,cmd('Power Word Stun'),'b',{kind:'stun',dc:15})
  const stunned=stun(150)
  assert.equal(stunned.kind,'resolved')
  assert.ok(project(c,stunned.frame,'b').status.incapacitated)
  const affected=advance(stunned.frame,0,true)
  assert.throws(()=>advance(affected,0,true),/END_SAVES/)
  for(const n of [14,15]){
    const end=new Transition(c,affected,2)
    end.advance(6,true,undefined,[{edition,id:'event/2/end/0',faces:[n]}])
    assert.equal(end.view('b').status.has('Stunned'),n===14)
  }
  const powerful=stun(151)
  assert.equal(powerful.kind,'resolved')
  assert.equal(project(c,powerful.frame,'b').speed,modern?0:30)
  assert.equal(project(c,next(powerful.frame),'b').speed,30)
  const kill={kind:'kill',defenses:{immune:false,vulnerable:false,resistant:false}} as const
  const victim=word(100)
  victim.units.b.health.temporary=200
  const dead=powerWord(c,victim,0,sight,cmd('Power Word Kill'),'b',kill)
  assert.equal(dead.kind,'resolved')
  assert.equal(dead.frame.units.b.health.status,'dead')
  assert.equal(dead.frame.units.a.resources.spent.spell[8],1)
  const high=powerWord(c,word(101),0,sight,cmd('Power Word Kill'),'b',kill)
  if(modern){
    assert.equal(high.kind,'damage')
    const hit=powerWord(c,word(101),0,sight,cmd('Power Word Kill'),'b',
      {...kill,damage:{edition,id:'event/0/damage',faces:Array(12).fill(8)}})
    assert.equal(hit.kind,'resolved')
    assert.equal(hit.frame.units.b.health.hp,5)
    const prone=word(3)
    prone.units.b.effects=['Charmed','Frightened','Paralyzed','Poisoned','Stunned','Prone','Blinded']
      .map(n=>({...permanent,kind:'condition',id:cond(n)}))
    for(const stand of [true,false]){
      const done=powerWord(c,prone,0,sight,cmd('Power Word Heal'),'b',{kind:'heal',stand})
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,800)
      assert.equal(done.frame.units.b.effects.length,stand?1:2)
      assert.equal(done.frame.battle.actors[1].reactionUsed,stand)
      assert.equal(project(c,done.frame,'b').status.has('Prone'),!stand)
    }
  }else{
    assert.equal(high.kind,'resolved')
    assert.equal(high.frame.units.b.health.hp,101)
  }
  const fallen=new Transition(c,base,0)
  fallen.add('a',{...permanent,kind:'condition',id:cond('Prone')})
  const crawl={kind:'segment',feet:5,destination:[0,5,0],difficult:true} as const
  const moved=locomotion(c,fallen.frame,1,'a',crawl)
  assert.equal(moved.battle.spent,15)
  assert.equal(locomotion(c,fallen.frame,1,'a',{...crawl,difficult:false}).battle.spent,10)
  assert.equal(locomotion(c,base,0,'a',{...crawl,difficult:false}).battle.spent,5)
  assert.deepEqual(moved.units.a.position,[0,5,0])
  if(modern) verified.set(index.progression['travel:Crawling'][0],'locomotion')
  const upright=locomotion(c,moved,2,'a',{kind:'stand'})
  assert.equal(upright.battle.spent,30)
  assert.equal(project(c,upright,'a').status.has('Prone'),false)
  assert.throws(()=>locomotion(c,upright,3,'a',{...crawl,destination:[0,10,0]}),/MOVEMENT/)
  fallen.add('a',{...permanent,kind:'condition',id:cond('Restrained')})
  assert.throws(()=>locomotion(c,fallen.frame,1,'a',{kind:'stand'}),/MOVEMENT/)
  verified.set(cond('Prone'),'locomotion')
  let presences=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(!row.presence) continue
    const text=lines.slice(...row.span).join(' ')
    const [range,dc]=text.match(/\d+/g)!.map(Number)
    const start=structuredClone(base)
    start.units.a.statblock=String(row.data.parent)
    start.units.b.position=[range,0,0]
    const test={advantage:false,disadvantage:false,modifier:dc-10}
    const use=(f:Frame,n?:number,aware=true)=>frightfulPresence(c,f,f.revision,'a',id,
      new Map([['b',{...test,aware,save:n?{edition,id:'event/'+f.revision+'/fear/0',faces:[n]}:undefined}]]))
    assert.throws(()=>use(start,9,false),/PRESENCE_TARGET/)
    assert.equal(use(start).kind,'saves')
    const hit=use(start,9),safe=use(start,10)
    assert.equal(hit.kind,'resolved')
    assert.equal(safe.kind,'resolved')
    assert.equal(hit.frame.battle.action,false)
    assert.ok(project(c,hit.frame,'b').status.has('Frightened'))
    assert.equal(use(next(safe.frame)).kind,'resolved')
    const turn=advance(hit.frame,0,true)
    assert.throws(()=>locomotion(c,turn,turn.revision,'b',{kind:'segment',feet:5,
      destination:[range-5,0,0],difficult:false}),/FEAR_MOVEMENT/)
    const repeat=(visible:boolean,faces:number[])=>{
      const tx=new Transition(c,turn,turn.revision)
      tx.advance(6,true,undefined,[],undefined,{fear:new Map([['a',{...test,visible,
        save:{edition,id:tx.id+'/fear-end/0',faces}}]])})
      return tx.frame
    }
    const penalty=text.includes('with disadvantage')
    assert.ok(project(c,repeat(true,penalty?[20,9]:[9]),'b').status.has('Frightened'))
    const saved=repeat(false,[10])
    assert.equal(project(c,saved,'b').status.has('Frightened'),false)
    assert.equal(use(advance(saved,86405)).kind,'resolved')
    assert.equal(use(advance(saved,86406)).kind,'saves')
    assert.equal(project(c,advance(hit.frame,59),'b').status.has('Frightened'),true)
    const expired=advance(next(hit.frame),60)
    assert.equal(project(c,expired,'b').status.has('Frightened'),false)
    assert.equal(use(expired).kind,'resolved')
    assert.equal(use(advance(expired,86460)).kind,'saves')
    start.units.b.position=[range+1,0,0]
    assert.throws(()=>use(start,10),/PRESENCE_TARGET/)
    verified.set(id,'frightfulPresence')
    presences++
  }
  assert.equal(presences,modern?0:21)
  let breaths=0,repulsions=0,controls=0,slows=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(row.slowing){
      const text=lines.slice(...row.span).join(' ').split('Slowing Breath. ')[1]
      const [x,y]=text.match(/\d+/g)!.map(Number)
      const dc=modern?x:y,length=modern?y:x
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[length,0,0]
      start.units.b.constitutionSave=dc-10
      const use=(face:number)=>controlCone(c,start,0,'a',id,[1,0,0],sight.clear,
        new Map([['b',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false},
          save:{id:'event/0/save/0',edition,faces:[face]}}]]))
      const hit=use(9),safe=use(10)
      assert.equal(hit.kind,'resolved')
      assert.equal(safe.kind,'resolved')
      assert.equal(project(c,safe.frame,'b').speed,30)
      assert.equal(project(c,hit.frame,'b').speed,15)
      assert.equal(hit.frame.units.a.discharged,modern?undefined:id)
      const own=advance(hit.frame,0,true)
      const tx=()=>new Transition(c,own,own.revision)
      assert.throws(()=>tx().action('b','reaction'),/REACTION/)
      for(const cost of ['action','bonus'] as const){
        const test=tx()
        test.action('b',cost)
        assert.throws(()=>test.action('b',cost==='action'?'bonus':'action'),/SLOWED_ACTION/)
      }
      const attacks=tx()
      attacks.countAttacks('b')
      if(modern){
        attacks.countAttacks('b')
        const end=advance(own,6,true)
        assert.equal(project(c,end,'b').speed,30)
        assert.equal(project(c,end,'b').noReaction,false)
      }else{
        assert.throws(()=>attacks.countAttacks('b'),/SLOWED_ATTACK/)
        assert.throws(()=>tx().countAttacks('b',2),/SLOWED_ATTACK/)
        for(const face of [9,10]){
          const test=tx()
          test.advance(6,true,{edition,id:test.id+'/recharge',faces:[6]},[],undefined,
            {breathSaves:new Map([[0,{edition,id:test.id+'/breath/0',faces:[face]}]])})
          assert.equal(test.view('b').speed,face===9?15:30)
        }
        assert.equal(project(c,advance(own,60),'b').speed,30)
      }
      verified.set(id,'controlCone')
      slows++
    }
    if(row.controlBreath){
      const text=lines.slice(...row.span).join(' ').split(/(?:Sleep|Paralyzing) Breath\. /).at(-1)!
      const [x,y]=text.match(/\d+/g)!.map(Number)
      const dc=modern?x:y,length=modern?y:x
      const sleep=/unconscious/i.test(text)
      const duration=sleep?Number(/for (\d+) minute/.exec(text)![1])*60:60
      const name=sleep?'Unconscious':'Paralyzed'
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[length,0,0]
      start.units.b.constitutionSave=dc-10
      const use=(face?:number)=>controlCone(c,start,0,'a',id,[1,0,0],sight.clear,
        new Map([['b',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false},
          save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined}]]))
      assert.equal(use().kind,'saves')
      const hit=use(9),safe=use(10)
      assert.equal(hit.kind,'resolved')
      assert.equal(safe.kind,'resolved')
      assert.ok(!project(c,safe.frame,'b').status.incapacitated)
      assert.equal(hit.frame.units.a.discharged,modern?undefined:id)
      assert.equal(hit.frame.battle.action,false)
      assert.equal(project(c,hit.frame,'b').status.has(name),!modern)
      assert.ok(project(c,hit.frame,'b').status.incapacitated)
      const ending=(frame:Frame,face?:number)=>{
        const turn=advance(frame,frame.time,true)
        const tx=new Transition(c,turn,turn.revision)
        const recharge=modern?undefined:{edition,id:tx.id+'/recharge',faces:[6]}
        const breathSaves=face?new Map([[0,{edition,id:tx.id+'/breath/0',faces:[face]}]]):undefined
        tx.advance(frame.time+6,true,recharge,[],undefined,{breathSaves})
        return tx.frame
      }
      if(modern){
        assert.throws(()=>ending(hit.frame),/BREATH_SAVE/)
        assert.ok(!project(c,ending(hit.frame,10),'b').status.incapacitated)
      }
      const affected=modern?ending(hit.frame,9):hit.frame
      assert.ok(project(c,affected,'b').status.has(name))
      const expires=affected.time+duration
      assert.ok(project(c,advance(affected,expires-1),'b').status.has(name))
      assert.ok(!project(c,advance(affected,expires),'b').status.has(name))
      if(sleep){
        const tx=new Transition(c,affected,affected.revision)
        tx.hit('b',0,false)
        assert.ok(tx.view('b').status.has(name))
        tx.hit('b',1,false)
        assert.ok(!tx.view('b').status.has(name))
        assert.ok(tx.view('b').status.has('Prone'))
        const ready=modern?affected:ending(affected)
        const wake=()=>wakeFromBreath(c,ready,ready.revision,'a','b',true)
        if(modern) assert.throws(wake,/WAKE_TARGET/)
        ready.units.b.position=[5,0,0]
        const awake=wake()
        assert.equal(awake.battle.action,false)
        assert.ok(!project(c,awake,'b').status.has(name))
        assert.ok(project(c,awake,'b').status.has('Prone'))
      }else{
        assert.ok(project(c,ending(affected,9),'b').status.has(name))
        assert.ok(!project(c,ending(affected,10),'b').status.has(name))
        if(!modern) assert.ok(project(c,ending(affected),'b').status.has(name))
      }
      start.units.b.position=[length+1,0,0]
      assert.throws(()=>use(9),/RESPONSES/)
      verified.set(id,'controlCone')
      controls++
    }
    if(row.repulsion){
      const text=lines.slice(...row.span).join(' ').split('Repulsion Breath. ')[1]
      const [a,b,feet]=text.match(/\d+/g)!.map(Number)
      const dc=modern?a:b,length=modern?b:a
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[length,0,0]
      const use=(face?:number,amount=feet,block=false)=>repel(c,start,0,'a',id,[1,0,0],{
        clear:sight.clear,push:()=>({feet:amount,path:block?
          {kind:'ruling',reference:'wall',destination:[length+1,0,0]}:{kind:'clear'}})},
        new Map([['b',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false},
          save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined}]]))
      assert.equal(use().kind,'saves')
      assert.throws(()=>use(9,feet+1))
      const pushed=use(9),saved=use(10),blocked=use(9,feet,true)
      assert.equal(pushed.kind,'resolved')
      assert.equal(saved.kind,'resolved')
      assert.equal(blocked.kind,'resolved')
      assert.equal(blocked.rulings[0].reference,'wall')
      assert.equal(blocked.frame.units.b.position[0],length+1)
      assert.equal(pushed.frame.units.b.position[0],length+feet)
      assert.equal(saved.frame.units.b.position[0],length)
      assert.equal(project(c,pushed.frame,'b').status.has('Prone'),modern)
      assert.equal(project(c,saved.frame,'b').status.has('Prone'),false)
      assert.equal(pushed.frame.battle.action,false)
      assert.equal(pushed.frame.units.a.discharged,modern?undefined:id)
      if(modern){
        const stationary=use(9,0)
        assert.equal(stationary.kind,'resolved')
        assert.equal(stationary.frame.units.b.position[0],length)
        assert.ok(project(c,stationary.frame,'b').status.has('Prone'))
      }else{
        assert.throws(()=>use(9,0))
        assert.throws(()=>exhale(c,pushed.frame,1,'a',id,[1,0,0],sight.clear,new Map()),/BREATH/)
      }
      start.units.b.position=[length+1,0,0]
      assert.throws(()=>use(9),/RESPONSES/)
      verified.set(id,'repel')
      repulsions++
    }
    if(!row.breath) continue
    const text=lines.slice(...row.span).join(' ')
    const numbers=text.split('). ').slice(1).join(' ').match(/\d+/g)!.map(Number)
    const dc=Number(text.split('DC ')[1].match(/^\d+/)![0])
    const [count,sides]=text.match(/(\d+)d(\d+)/)!.slice(1).map(Number)
    const length=numbers[modern?1:0]
    const line=/\bline\b/i.test(text)
    const width=line?numbers[modern?2:1]:null
    assert.deepEqual([row.breath.dc,row.breath.length,row.breath.width,row.breath.count,row.breath.sides],
      [dc,length,width,count,sides])
    assert.equal(row.breath.ability,text.includes('Dexterity')?'Dex':'Con')
    assert.ok(text.toLowerCase().replaceAll('- ','').includes(row.breath.damage.toLowerCase()+' damage'))
    const start=structuredClone(base)
    start.units.a.statblock=String(row.data.parent)
    start.units.b.position=[length,(width??length)/2,0]
    start.units.b.health.hp=800
    const response={modifier:dc-10,cover:0 as const,advantage:false,disadvantage:false,
      defenses:{resistant:false,immune:false,vulnerable:false}}
    const use=(face?:number,roll=false,submerged=false)=>exhale(c,start,0,'a',id,[1,0,0],sight.clear,
      new Map([['b',{...response,submerged,save:face?{edition,id:'event/0/save/0',faces:[face]}:undefined}]]),
      roll?{edition,id:'event/0/damage',faces:Array(count).fill(sides)}:undefined)
    assert.equal(use().kind,'saves')
    assert.equal(use(9).kind,'damage')
    for(const n of [9,10]){
      const done=use(n,true)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,800-Math.floor(count*sides/(n===9?1:2)))
      assert.equal(done.frame.battle.action,false)
      if(row.breath.damage==='Fire'){
        const wet=use(n,true,true)
        assert.equal(wet.kind,'resolved')
        const amount=800-done.frame.units.b.health.hp
        assert.equal(wet.frame.units.b.health.hp,800-(text.includes('underwater')?amount:Math.floor(amount/2)))
      }
      const slowed=n===9&&text.includes('Speed decreases')
      assert.equal(project(c,done.frame,'b').speed,slowed?20:30)
      for(const rest of ['short','long'] as const){
        assert.equal(recoverPools(c,done.frame,1,'a',rest).units.a.discharged,undefined)
        assert.equal(done.frame.units.a.discharged,id)
      }
      const other=advance(done.frame,0,true)
      const threshold=text.includes('(Recharge 6)')?6:5
      for(const face of [4,5,6]){
        const tx=new Transition(c,other,2)
        tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
        assert.equal(tx.get('a').discharged,face<threshold?id:undefined)
        if(slowed){
          assert.equal(project(c,tx.frame,'b').speed,20)
          assert.equal(project(c,advance(tx.frame,6,true),'b').speed,30)
        }
        const retry=()=>exhale(c,tx.frame,3,'a',id,[-1,0,0],sight.clear,new Map())
        if(face<threshold) assert.throws(retry,/BREATH/)
        else assert.equal(retry().kind,'resolved')
      }
    }
    start.units.b.position=[length,(width??length)/2+1,0]
    assert.throws(()=>use(),/RESPONSES/)
    if(row.name.startsWith('Acid Spray')){
      start.units.b.position=[5,0,0]
      start.units.b.effects.push({kind:'condition',owner:'a',source:id,id:cond('Grappled'),until:{kind:'permanent'},
        hold:{key:'jaw',reach:5,dc:13}})
      if(modern) assert.equal(use().kind,'saves')
      else assert.throws(()=>use(),/GRAPPLING/)
    }
    verified.set(id,'exhale')
    breaths++
  }
  assert.equal(repulsions,4)
  assert.equal(slows,4)
  assert.equal(controls,8)
  assert.equal(breaths,modern?50:47)
  const defenses=Object.fromEntries(damageTypes.map(k=>[k,{resistant:false,immune:false,vulnerable:false}]))
  const source={magic:false,attack:true,weapon:true,silvered:false,adamantine:false,
    good:false,blessed:false,spell:false}
  const move={actor:'a',target:'b',defenses,source,allies:[],advantage:false,disadvantage:false,
    againstGrappler:false,againstCharmer:false,fearVisible:false,canSeeInvisible:true,coverAC:0}
  assert.equal(index.category.legendaryBudget.length,30)
  let wings=0,legendaryHits=0,detections=0
  for(const id of index.category.legendaryBudget){
    const row=get(id)
    const description=lines.slice(...row.span).join(' ')
    const lair=description.includes('4 in Lair')?4:3
    const owner=String(row.data.parent)
    const parts=(get(owner).data.parts as string[]).map(get).filter(p=>p.legendary)
    const start=structuredClone(base)
    start.units.b.statblock=owner
    start.units.a.armor=1
    start.units.a.health.hp=800
    for(const option of parts){
      const cost=Number(option.name.match(/Costs (\d+)/)?.[1]??1)
      for(const inLair of [false,true]){
        const maximum=inLair?lair:3
        const tx=new Transition(c,start,0)
        tx.get('b').legendary={round:0,turn:1,spent:maximum-cost}
        legendaryCost(tx,'b',option.id,inLair)
        assert.equal(tx.get('b').legendary!.spent,maximum)
        assert.throws(()=>legendaryCost(tx,'b',option.id,inLair),/WINDOW/)
        const exhausted=new Transition(c,tx.frame,1)
        exhausted.get('b').legendary!.round=0
        assert.throws(()=>legendaryCost(exhausted,'b',option.id,inLair),/COST/)
        tx.advance(0,true,undefined,[],undefined,!modern&&get(owner).name==="Vampire"?{vampire:{sunlight:false,runningWater:false}}:{})
        assert.equal(tx.get('b').legendary,undefined)
        assert.throws(()=>legendaryCost(tx,'b',option.id,inLair),/WINDOW/)
      }
      if(option.legendary!.wing){
        const text=lines.slice(...option.span).join(' ')
        const [,radius,dc,average]=text.match(/\d+/g)!.map(Number)
        const speed=parseInt(String(get(owner).data.speed).split('fly ')[1])
        const frame=structuredClone(start)
        frame.units.b.position=[0,0,0]
        frame.units.a.position=[radius,0,0]
        const flight=(feet:number)=>({destination:[0,0,feet] as const,cost:()=>feet})
        const use=(face?:number,roll=false,feet?:number)=>wingAttack(c,frame,0,'b',option.id,sight.clear,
          new Map([['a',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
            defenses:{resistant:false,immune:false,vulnerable:false},
            save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined}]]),
          roll?{id:'event/0/damage',edition,faces:[3,4]}:undefined,feet?flight(feet):undefined)
        assert.equal(use().kind,'saves')
        assert.equal(use(9).kind,'damage')
        const safe=use(10)
        assert.equal(safe.kind,'resolved')
        assert.equal(safe.frame.units.a.health.hp,800)
        assert.ok(!project(c,safe.frame,'a').status.has('Prone'))
        assert.throws(()=>use(9,true,speed/2+1))
        const hit=use(9,true,speed/2)
        assert.equal(hit.kind,'resolved')
        assert.equal(hit.frame.units.a.health.hp,800-average)
        assert.ok(project(c,hit.frame,'a').status.has('Prone'))
        assert.equal(hit.frame.units.b.legendary!.spent,2)
        assert.equal(hit.frame.units.b.position[2],speed/2)
        assert.equal(frame.units.a.health.hp,800)
        frame.units.a.position=[radius+1,0,0]
        assert.throws(()=>use(10),/RESPONSES/)
        assert.equal(wingAttack(c,frame,0,'b',option.id,sight.clear,new Map()).kind,'resolved')
        verified.set(option.id,'wingAttack')
        wings++
      }
      if(option.legendary!.skill){
        const attrs=get(owner).data.attributes as Record<string,string>
        const bonus=parseInt(attrs.Skills.split('Perception ')[1])
        const test={dc:10+bonus,light:'bright' as const,reliesOn:[],advantage:false,disadvantage:false}
        assert.equal(detect(c,start,0,'b',option.id,test).kind,'roll')
        for(const n of [9,10]){
          const done=detect(c,start,0,'b',option.id,test,{edition,id:'event/0',faces:[n]})
          assert.equal(done.kind,'resolved')
          assert.equal(done.success,n===10)
          assert.equal(done.frame.units.b.legendary!.spent,1)
        }
        verified.set(option.id,'detect')
        detections++
      }
      const key=option.legendary!.attack
      if(!key) continue
      const attack=get(key)
      assert.equal(attack.name,modern?'Rend':'Tail')
      const proof={attack:{edition,id:'event/0/attack',faces:[15]},damage:attack.strike!.components
        .filter(x=>x.dice).map((x,i)=>({edition,id:'event/0/damage/'+i,faces:Array(x.dice!.count).fill(x.dice!.sides)}))}
      const path={destination:[0,0,0] as const,cost:()=>5}
      const command={...move,actor:'b',target:'a',option:option.id,inLair:false}
      assert.throws(()=>legendaryAttack(c,start,0,sight,{...command,path:{...path,cost:()=>9999}},proof))
      const landed=legendaryAttack(c,start,0,sight,{...command,path:modern?path:undefined},proof)
      assert.equal(landed.kind,'hit')
      assert.equal(landed.frame.units.a.health.hp,800-maxima.get(key)!)
      assert.equal(landed.frame.units.b.legendary!.spent,1)
      assert.equal(landed.frame.battle.action,true)
      if(modern) assert.deepEqual(landed.frame.units.b.position,path.destination)
      verified.set(option.id,'legendaryAttack')
      legendaryHits++
    }
    assert.ok(parts.length)
    verified.set(id,'legendaryCost')
  }
  assert.equal(wings,modern?0:20)
  assert.equal(detections,modern?0:21)
  assert.equal(legendaryHits,modern?18:20)
  let interrupted=false,charges=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(row.chargeAttack&&row.name!=='Charge'){
      const text=lines.slice(...row.span).join(' ')
      const feet=parseInt(text.split('at least ')[1])
      const dc=parseInt(text.split('DC ')[1])
      const action=row.chargeAttack
      const bonus=get(action).strike!.charge!.legacy!.bonus!
      assert.ok(text.split('can make ')[1].includes(get(bonus).name.toLowerCase()))
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.strengthSave=dc-10
      start.units.b.armor=1
      start.units.b.health.hp=800
      start.units.b.position=[feet+1,0,0]
      const running=locomotion(c,start,0,'a',{kind:'segment',feet,destination:[feet,0,0],difficult:false})
      const damage=(key:string,prefix:string)=>get(key).strike!.components.filter(v=>v.dice)
        .map((v,i)=>({edition,id:prefix+'/damage/'+i,faces:Array(v.dice!.count).fill(v.dice!.sides)}))
      const use=(n:number)=>creatureAttack(c,running,1,sight,{...move,start:action,action},{
        attack:{edition,id:'event/1/0/attack',faces:[15]},damage:damage(action,'event/1/0'),
        save:{edition,id:'event/1/strength',faces:[n]}})
      const success=use(10),fail=use(9)
      assert.equal(success.kind,'hit')
      assert.equal(fail.kind,'hit')
      const cmd={...move,action:bonus}
      assert.throws(()=>pounce(c,success.frame,2,sight,cmd),/POUNCE/)
      assert.throws(()=>pounce(c,fail.frame,2,sight,{...cmd,target:'a'}),/POUNCE/)
      assert.equal(advance(fail.frame,0,true).pounce,undefined)
      const done=pounce(c,fail.frame,2,sight,cmd,{attack:{edition,id:'event/2/attack',faces:[1,15]},
        damage:damage(bonus,'event/2')})
      assert.equal(done.kind,'hit')
      assert.equal(done.frame.units.b.health.hp,800-maxima.get(action)!-maxima.get(bonus)!)
      assert.equal(done.frame.battle.bonus,false)
      assert.throws(()=>pounce(c,done.frame,3,sight,cmd),/POUNCE/)
      verified.set(id,'pounce')
      charges++
    }else if(row.chargeAttack){
      const text=lines.slice(...row.span).join(' ')
      const feet=parseInt(text.split('at least ')[1])
      const [count,sides]=text.split('(')[1].match(/\d+/g)!.map(Number)
      const dc=parseInt(text.split('DC ')[1])
      const push=text.includes('pushed up to')
      const action=row.chargeAttack
      const attack=get(action)
      assert.ok(text.includes(attack.name.toLowerCase()+' attack'))
      assert.equal(attack.strike!.charge!.legacy!.source,id)
      const die=attack.strike!.components[0].dice!
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.strengthSave=dc?dc-10:0
      start.units.b.position=[feet+1,0,0]
      start.units.b.health.hp=800
      start.units.b.armor=1
      const use=(length:number,face:number,offset?:number)=>{
        const run=locomotion(c,start,0,'a',{kind:'segment',destination:[length,0,0],feet:length,difficult:false})
        const hit=length>=feet
        const faces=Array(die.count).fill(die.sides)
        if(hit) faces.push(...Array(count).fill(sides))
        return creatureAttack(c,run,1,sight,{...move,start:action,action,
          pushTo:offset===undefined?undefined:[feet+1+offset,0,0]},{
          attack:{edition,id:'event/1/0/attack',faces:[15]},
          damage:[{edition,id:'event/1/0/damage/0',faces}],
          save:hit&&dc?{edition,id:'event/1/strength',faces:[face]}:undefined})
      }
      const ordinary=use(feet-1,9)
      assert.equal(ordinary.kind,'hit')
      assert.equal(ordinary.frame.units.b.health.hp,800-maxima.get(action)!)
      for(const face of [9,10]){
        const hit=use(feet,face,push?10:undefined)
        assert.equal(hit.kind,'hit')
        assert.equal(hit.frame.units.b.health.hp,800-maxima.get(action)!-count*sides)
        assert.equal(project(c,hit.frame,'b').status.has('Prone'),!!dc&&face===9)
        assert.equal(hit.frame.units.b.position[0],feet+1+(push&&face===9?10:0))
        assert.equal(advance(hit.frame,0,true).chargeTargets,undefined)
      }
      if(push){
        assert.throws(()=>use(feet,9),/CHARGE_PUSH_CHOICE/)
        assert.throws(()=>use(feet,9,11),/CHARGE_PUSH/)
        assert.throws(()=>use(feet,9,-1),/CHARGE_PUSH/)
        assert.equal(use(feet,9,0).kind,'hit')
      }
      verified.set(id,'creatureAttack')
      charges++
    }
    if(['Deathly Teleport','Radiant Teleport'].includes(row.name)) assert(row.legendary?.flash)
    if(row.saveHit){
      const start=structuredClone(base)
      const block=String(row.data.parent)
      start.units.a.statblock=block
      const victim=start.units.b
      victim.health.hp=100
      const trample=row.name==='Trample'
      const lightning=row.name==='Lightning Strike'
      const text=lines.slice(...row.span).join(' ')
      const [dc,,count,sides,bonus=0]=text.match(/\d+/g)!.map(Number).filter((_,i)=>!(i===1&&(trample||lightning)))
      const use=(face:number)=>saveHit(c,start,0,'a',id,'b',sight,{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
        defenses:{resistant:false,immune:false,vulnerable:false},save:{edition,id:'event/0/save/0',faces:[face]}},
        {edition,id:'event/0/damage',faces:Array(count).fill(sides)})
      if(!lightning){
        assert.throws(()=>use(9),/SAVE_TARGET/)
        victim.effects.push({kind:'condition',owner:'a',source:id,id:cond(trample?'Prone':'Grappled'),until:{kind:'permanent'},
          ...(!trample?{hold:{key:'claw',reach:10,dc:17}}:{})})
      }
      const limit=lightning?120:trample?5:10
      victim.position=[limit+1,0,0]
      assert.throws(()=>use(9),/SAVE_TARGET/)
      victim.position=[limit,0,0]
      for(const face of [9,10]){
        const done=use(face)
        assert.equal(done.kind,'resolved')
        assert.equal(done.frame.units.b.health.hp,100-Math.floor((count*sides+bonus)/(face===9?1:2)))
        assert.equal(done.frame.battle.action,trample)
        assert.equal(done.frame.battle.bonus,!trample)
      }
      verified.set(id,'saveHit')
    }
    if(row.glare){
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      const victim=start.units.b
      const response={modifier:0,cover:0 as const,advantage:false,disadvantage:false,
        defenses:{resistant:false,immune:false,vulnerable:false}}
      const use=(face?:number,roll=false,mutual=true)=>deathGlare(c,start,0,'a',id,'b',
        {...sight,visible:actor=>actor==='a'||mutual},
        {...response,save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined},
        roll?{id:'event/0/damage',edition,faces:[2,4,7]}:undefined)
      assert.throws(()=>use(),/GLARE_TARGET/)
      victim.effects.push({kind:'condition',owner:'a',id:cond('Frightened'),source:id,until:{kind:'permanent'}})
      victim.position=[31,0,0]
      assert.throws(()=>use(),/GLARE_TARGET/)
      victim.position=[30,0,0]
      assert.equal(use(undefined,false,false).kind,modern?'saves':'resolved')
      assert.equal(use().kind,'saves')
      const pass=use(11)
      assert.equal(pass.kind,'resolved')
      assert.equal(pass.frame.units.b.health.hp,30)
      assert(!pass.frame.battle.action)
      if(modern){
        const other=advance(pass.frame,0,true)
        for(const face of [4,5]){
          const tx=new Transition(c,other,2)
          tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
          assert.equal(tx.get('a').discharged,face===4?id:undefined)
        }
      }
      for(const hp of [20,21]){
        victim.health.hp=hp
        victim.health.temporary=3
        const hurt=modern&&hp>20
        if(hurt) assert.equal(use(10).kind,'damage')
        const fail=use(10,hurt)
        assert.equal(fail.kind,'resolved')
        const h=fail.frame.units.b.health
        assert.equal(h.hp,hurt?11:0)
        assert.equal(h.temporary,hurt?0:3)
        assert.equal(h.status,hurt?'alive':'dying')
        assert.equal(victim.health.hp,hp)
      }
      verified.set(id,'deathGlare')
    }
    if(row.shape){
      const start=structuredClone(base)
      const block=String(row.data.parent)
      const name=get(block).name
      const natural=name==='Oni'?'Large':['Imp','Quasit'].includes(name)?'Tiny':'Medium'
      const original=name.startsWith('Were')?'Humanoid':name==='Succubus/Incubus'?'Fiend':name
      const expected:Record<string,string[]>={
        Imp:['Rat Tiny','Raven Tiny','Spider Tiny'],Quasit:['Bat Tiny','Centipede Tiny','Toad Tiny'],
        Oni:['Humanoid Small','Humanoid Medium','Giant Large'],
        Mimic:['Object Small','Object Medium'],Werebear:['Hybrid Large','Bear Large'],
        Wereboar:['Hybrid Medium','Boar Small'],Wererat:['Hybrid Medium','Rat Small'],
        Weretiger:['Hybrid Large','Tiger Large'],Werewolf:['Hybrid Large','Wolf Medium']}
      if(!modern){
        expected.Mimic=['Object Medium']
        expected.Werewolf=['Hybrid Medium','Wolf Medium']
        expected.Wereboar=['Hybrid Medium','Boar Medium']
        expected.Weretiger=['Hybrid Medium','Tiger Large']
      }
      const forms=expected[name]??['Humanoid Small','Humanoid Medium']
      assert.deepEqual(row.shape.forms.map(parts=>parts.slice(0,2).join(' ')),forms)
      assert.throws(()=>changeShape(c,start,0,'a',id,{kind:'return'}),/SHAPE_BINDING/)
      start.units.a.statblock=block
      start.units.a.size=natural
      assert.throws(()=>changeShape(c,start,0,'a',id,{kind:'assume',form:'Dragon',size:'Large'}),/SHAPE_FORM/)
      for(const [form,size] of row.shape.forms){
        if(!modern&&name==='Doppelganger')
          assert.throws(()=>changeShape(c,start,0,'a',id,{kind:'assume',form,size}),/UNSEEN_FORM/)
        const next=changeShape(c,start,0,'a',id,{kind:'assume',form,size,likeness:'known'},(_,key)=>key==='known')
        if(!modern&&name.startsWith('Were')){
          const changed=project(c,next,'a')
          assert.equal(changed.armor,start.units.a.armor+(['Werebear','Wereboar','Werewolf'].includes(name)?1:0))
          assert.equal(changed.speed,name==='Wererat'||form==='Hybrid'&&name!=='Werebear'?30:40)
          assert.equal(project(c,next,'a','climb').speed,name==='Werebear'?30:0)
        }
        const u=next.units.a
        assert.equal(u.form,form)
        assert.equal(u.size,size)
        assert.equal(next.battle.action,modern&&natural==='Medium')
        assert.equal(next.battle.bonus,!modern||natural!=='Medium')
        assert.deepEqual(u.health,start.units.a.health)
        assert.equal(u.transformed?.glaive,modern||name!=='Oni'?undefined:form==='Humanoid'?'reduced':'normal')
        if(natural==='Tiny'){
          const speeds:Record<string,number[]>={Rat:[20,0,0,0],Raven:[20,60,0,0],Spider:[20,0,20,0],
            Bat:[10,40,0,0],Centipede:[40,0,40,0],Toad:[40,0,0,40]}
          assert.deepEqual((['walk','fly','climb','swim'] as const).map(mode=>project(c,next,'a',mode).speed),speeds[form])
        }
        if(name.startsWith('Succubus')){
          assert(project(c,start,'a','fly').speed>0)
          assert.equal(project(c,next,'a','fly').speed,0)
        }
        assert.throws(()=>changeShape(c,next,1,'a',id,{kind:'return'}),/ACTION/)
        if(name==='Werebear'){
          const parts=(get(block).data.parts as string[]).map(get)
          const weapon=parts.find(p=>p.name.startsWith(modern?'Handaxe':'Greataxe'))!
          const ready={...next,battle:base.battle}
          ready.units.b.position=[2,0,0]
          const attack=()=>creatureAttack(c,ready,1,sight,{...move,start:weapon.id,action:weapon.id})
          if(form==='Hybrid') assert.equal(attack().kind,'attack')
          else assert.throws(attack,/FORM/)
        }
        const restored=changeShape(c,{...next,battle:base.battle},1,'a',id,{kind:'return'})
        assert.equal(restored.units.a.size,natural)
        assert.equal(restored.units.a.form,original)
        assert(!restored.units.a.transformed)
        assert.equal(start.units.a.size,natural)
        if(!modern){
          const fatal=new Transition(c,next,1)
          fatal.hit('a',10000,false,undefined,undefined,{types:['Radiant']})
          const dead=fatal.get('a')
          assert.equal(dead.health.status,'dead')
          assert.equal(dead.form,original)
          assert.equal(dead.size,natural)
          assert(!dead.transformed)
        }
      }
      verified.set(id,'changeShape')
    }
    if(row.agility){
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      const dash=deathlessAgility(c,start,0,'a',id,'Dash')
      assert.deepEqual(dash.battle.dashes,[30])
      assert(!dash.battle.bonus&&dash.battle.action)
      assert.throws(()=>deathlessAgility(c,dash,1,'a',id,'Disengage'),/ACTION/)
      assert(deathlessAgility(c,start,0,'a',id,'Disengage').battle.disengaged)
      verified.set(id,'deathlessAgility')
    }
    if(row.holyBurst||row.legendary?.flash){
      const start=structuredClone(base)
      const holy=row.name==='Holy Burst'
      const deathly=row.name==='Deathly Teleport'
      const actor=holy?'a':'b'
      const target=holy?'b':'a'
      const range=holy?120:60
      start.units[actor].statblock=String(row.data.parent)
      start.units[actor].position=[0,0,0]
      start.units[target].position=[deathly?10:holy?140:70,0,0]
      const world={...sight,vacant:()=>true,enemy:()=>true}
      const roll={edition,id:'event/0/damage',faces:holy?[1,2,3,4,5,6,6]:[3,8]}
      const use=(face?:number,distance=range)=>{
        const targets=new Map([[target,{modifier:5,advantage:false,disadvantage:false,cover:0 as const,
          defenses:{immune:false,resistant:false,vulnerable:false},save:face?{edition,id:'event/0/save/0',faces:[face]}:undefined}]])
        return holy?holyBurst(c,start,0,actor,id,[distance,0,0],world,targets,roll):
          teleportBurst(c,start,0,actor,id,false,[distance,0,0],world,targets,roll)
      }
      assert.throws(()=>use(undefined,range+1),/TELEPORT|HOLY_BURST/)
      if(deathly) assert.throws(()=>use(10),/RESPONSES/)
      else assert.equal(use().kind,'saves')
      for(const saved of deathly?[false]:[false,true]){
        const done=use(deathly?undefined:(holy?15:20)-Number(!saved))
        assert.equal(done.kind,'resolved')
        assert.equal(done.frame.units[target].health.hp,30-(holy?saved?13:27:saved?5:11))
        if(holy) assert(!done.frame.battle.action)
        else{
          assert.equal(done.frame.units.b.legendary!.spent,1)
          assert.deepEqual(done.frame.units.b.position,[60,0,0])
        }
      }
      world.enemy=()=>false
      world.vacant=()=>false
      assert.throws(()=>use(),/RESPONSES|TELEPORT/)
      verified.set(id,holy?'holyBurst':'teleportBurst')
    }
    if(row.teleport){
      const text=lines.slice(...row.span).join(' ')
      const range=text.includes('40 feet')?40:text.includes('60 feet')?60:120
      const legendary=row.data.section==='Legendary Actions'
      const actor=legendary?'b':'a'
      const start=structuredClone(base)
      start.units[actor].statblock=String(row.data.parent)
      start.units[actor].position=[0,0,0]
      start.units[legendary?'a':'b'].position=[5,0,0]
      const space={...sight,vacant:()=>true}
      const use=(feet:number,visible=true,vacant=true)=>teleport(c,start,0,actor,row.id,[feet,0,0],
        {...space,visible:()=>visible,vacant:()=>vacant})
      assert.throws(()=>use(range+1),/TELEPORT/)
      assert.throws(()=>use(5),/TELEPORT/)
      assert.throws(()=>use(range,false),/TELEPORT/)
      assert.throws(()=>use(range,true,false),/TELEPORT/)
      const done=use(range)
      assert.deepEqual(done.units[actor].position,[range,0,0])
      assert.deepEqual(start.units[actor].position,[0,0,0])
      assert.equal(done.battle.spent,0)
      if(legendary) assert.equal(done.units.b.legendary!.spent,text.includes('Costs 2')?2:1)
      else assert.equal(done.battle[row.data.section==='Actions'?'action':'bonus'],false)
      assert.throws(()=>teleport(c,done,1,actor,row.id,[1,0,0],space),/ACTION|WINDOW/)
      if(text.includes('Recharge')){
        const threshold=text.includes('4–6')?4:5
        const other=advance(done,0,true)
        for(const face of [threshold-1,threshold]){
          const tx=new Transition(c,other,2)
          tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
          const repeat=()=>teleport(c,tx.frame,3,actor,row.id,[1,0,0],space)
          if(face<threshold) assert.throws(repeat,/RECHARGE/)
          else assert.equal(repeat().units.a.position[0],1)
        }
      }
      if(text.includes('willing demon')){
        const friend=start.units.b
        const send=(willing=true)=>teleport(c,start,0,'a',row.id,[70,0,0],space,{target:'b',willing})
        friend.position=[10,0,0]
        friend.statblock=index.category.statblock.find(id=>get(id).name==='Assassin')!
        assert.throws(send,/TELEPORT_ALLY/)
        friend.statblock=index.category.statblock.find(id=>get(id).name==='Marilith')!
        assert.throws(()=>send(false),/TELEPORT_ALLY/)
        const sent=send()
        assert.deepEqual(sent.units.a.position,[0,0,0])
        assert.deepEqual(sent.units.b.position,[70,0,0])
        assert(!sent.battle.bonus)
        friend.position=[11,0,0]
        assert.throws(send,/TELEPORT_ALLY/)
        friend.position=[9,0,0]
        assert.throws(send,/TELEPORT/)
      }
      if(!modern&&text.includes('dog')){
        const action=row.teleport.bite!
        assert.equal(get(action).name,'Bite')
        const proof={attack:{edition,id:'event/0/attack',faces:[15]},
          damage:[{edition,id:'event/0/damage/0',faces:[6]}]}
        for(const timing of ['before','after'] as const){
          const state=structuredClone(start)
          state.units.b.position=[timing==='before'?5:35,0,0]
          const bite=(when:'before'|'after')=>blinkBite(c,state,0,space,row.id,[40,0,0],when,{...move,action},proof)
          assert.throws(()=>bite(timing==='before'?'after':'before'))
          const hit=bite(timing)
          assert.equal(hit.kind,'hit')
          assert.equal(hit.frame.units.b.health.hp,23)
          assert.equal(hit.frame.units.a.position[0],40)
          assert.equal(hit.frame.battle.action,false)
          assert.equal(hit.frame.units.a.discharged,row.id)
          assert.equal(state.units.b.health.hp,30)
        }
      }
      verified.set(row.id,'teleport')
    }
    if(row.repeat){
      assert(!modern)
      assert.equal(get(row.repeat.attack).name,'Rotting Touch')
      assert(index.dependencies[id].includes(row.repeat.attack))
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[5,0,0]
      start.units.b.armor=10
      const request=rollSeries(c,start,0,'a',id)
      assert.deepEqual(request,{kind:'count',request:{edition,id:'event/0/count',quantity:1,sides:4}})
      const begin=(n:number)=>rollSeries(c,start,0,'a',id,{edition,id:'event/0/count',faces:[n]})
      assert.throws(()=>begin(0))
      assert.throws(()=>begin(5))
      for(const count of [1,2,3,4]){
        const opening=begin(count)
        assert(opening.kind==='resolved')
        let frame=opening.frame
        assert(!frame.battle.action)
        assert.throws(()=>rollSeries(c,frame,1,'a',id),/REPEAT_BINDING/)
        const swing={...move,action:row.repeat.attack}
        for(let i=0;i<count;i++){
          assert.equal(frame.series?.remaining.length,count-i)
          const proof={attack:{edition,id:'event/0/'+i+'/attack',faces:[i===0?1:12]},
            damage:i===0?undefined:[{edition,id:'event/0/'+i+'/damage/0',faces:[4]}]}
          const out=creatureAttack(c,frame,frame.revision,sight,swing,proof)
          assert(out.kind==='hit'||out.kind==='miss')
          frame=out.frame
        }
        assert.equal(frame.units.b.health.hp,30-(count-1)*4)
        assert(!frame.series)
        assert.throws(()=>creatureAttack(c,frame,frame.revision,sight,swing),/SERIES/)
      }
      verified.set(id,'rollSeries')
    }
    if(row.trait){
      const creature=structuredClone(base)
      creature.units.a.statblock=String(row.data.parent)
      const segment={kind:'segment' as const,destination:[5,0,0] as const,feet:5,difficult:false}
      if(row.trait.kind==='awareness'){
        const event={statement:'s1',audible:true,lie:true}
        const heard=hearStatement(c,creature,0,'a',event)
        assert.deepEqual(heard.units.a.detectedLies,['s1'])
        assert(!heard.units.b.detectedLies)
        assert.deepEqual(hearStatement(c,heard,1,'a',event).units.a.detectedLies,['s1'])
        for(const ignored of [{...event,lie:false},{...event,audible:false}])
          assert(!hearStatement(c,creature,0,'a',ignored).units.a.detectedLies)
        assert(!hearStatement(c,base,0,'a',event).units.a.detectedLies)
        const deaf=structuredClone(creature)
        deaf.units.a.effects.push({...permanent,kind:'condition',id:cond('Deafened')})
        assert(!hearStatement(c,deaf,0,'a',event).units.a.detectedLies)
        verified.set(id,'hearStatement')
      }
      if(!modern&&row.trait.kind==='evasive'){
        const hide={kind:'Hide',light:'dim',appropriate:true,observers:[{id:'b',passive:10,clear:false}],
          fearVisible:false,advantage:false,disadvantage:false} as const
        const action=(kind:'Dash'|'Disengage')=>evasiveAction(c,creature,0,'a',{kind})
        if(row.name==='Shadow Stealth'){
          assert.throws(()=>action('Disengage'),/EVASIVE_ACTION/)
          assert.throws(()=>evasiveAction(c,creature,0,'a',{...hide,light:'bright'}),/CONCEALMENT/)
        }else assert(action('Disengage').frame?.battle.disengaged)
        if(row.name==='Cunning Action') assert.deepEqual(action('Dash').frame?.battle.dashes,[30])
        else assert.throws(()=>action('Dash'),/EVASIVE_ACTION/)
        const use=(clear=false,passive=10)=>evasiveAction(c,creature,0,'a',{...hide,observers:[{id:'b',clear,passive}]},
          {id:'event/0/hide',edition,faces:[20]}).frame!
        const hidden=use()
        const total=hidden.units.a.concealed!.total
        assert(!hidden.battle.bonus&&!project(c,hidden,'a').status.has('Invisible'))
        assert(!use(true).units.a.concealed&&!use(false,total).units.a.concealed)
        assert(discover(c,hidden,1,'a',{kind:'search',observer:'b',total}).units.a.concealed)
        assert(!discover(c,hidden,1,'a',{kind:'search',observer:'b',total:total+1}).units.a.concealed)
        assert(!discover(c,hidden,1,'a',{kind:'noise'}).units.a.concealed)
        const attack=new Transition(c,hidden,1)
        nextAttack(attack.get('a'),attack.get('b'),'b')
        assert(!attack.get('a').concealed)
        verified.set(id,'evasiveAction')
      }
      if(modern&&row.trait.kind==='evasive'){
        const hide={kind:'Hide',light:'dim',outOfSight:true,cover:'total',fearVisible:false,advantage:false,disadvantage:false} as const
        const action=(kind:'Dash'|'Disengage')=>evasiveAction(c,creature,0,'a',{kind})
        const shadow=row.name==='Shadow Stealth'
        if(shadow){
          assert.throws(()=>action('Disengage'),/EVASIVE_ACTION/)
          assert.throws(()=>evasiveAction(c,creature,0,'a',{...hide,light:'bright'}),/CONCEALMENT/)
        }else assert(action('Disengage').frame?.battle.disengaged)
        if(row.name==='Cunning Action') assert.deepEqual(action('Dash').frame?.battle.dashes,[30])
        else assert.throws(()=>action('Dash'),/EVASIVE_ACTION/)
        assert.throws(()=>evasiveAction(c,creature,0,'a',{...hide,outOfSight:false}),/CONCEALMENT/)
        const request=evasiveAction(c,creature,0,'a',hide)
        assert(request.kind==='roll')
        const use=(face:number)=>evasiveAction(c,creature,0,'a',hide,{id:'event/0/hide',edition,faces:[face]})
        const fail=use(1)
        assert(fail.kind==='resolved'&&!fail.frame.units.a.hidden&&!fail.frame.battle.bonus)
        const success=use(20)
        assert(success.kind==='resolved')
        const hidden=success.frame
        const dc=hidden.units.a.hidden!.dc
        assert(dc>=20&&project(c,hidden,'a').status.has('Invisible'))
        assert(!hidden.battle.bonus&&hidden.battle.action)
        assert.throws(()=>evasiveAction(c,hidden,1,'a',hide),/ACTION/)
        for(const total of [dc-1,dc]){
          const seen=reveal(c,hidden,1,'a',{kind:'search',enemy:true,total})
          assert.equal(project(c,seen,'a').status.has('Invisible'),total<dc)
        }
        for(const aboveWhisper of [false,true]){
          const heard=reveal(c,hidden,1,'a',{kind:'noise',aboveWhisper})
          assert.equal(project(c,heard,'a').status.has('Invisible'),!aboveWhisper)
        }
        const attack=new Transition(c,hidden,1)
        nextAttack(attack.get('a'),attack.get('b'),'b')
        assert(!attack.view('a').status.has('Invisible'))
        assert(!creature.units.a.hidden)
        verified.set(id,'evasiveAction')
      }
      if(row.trait.kind==='rush'){
        const block=creature.units.a.statblock
        const name=get(block).name
        const swim=row.name==='Bubble Dash'
        const feet=swim?20:name==='Troll'?15:name==='Xorn'?20:30
        const bonus=name!=='Seahorse'
        creature.units.b.position=[100,0,0]
        creature.units.a.speed=name==='Xorn'?20:30
        creature.battle.spent=7
        const rush=swim?{mode:'swim',underwater:true} as const:
          {mode:name==='Xorn'?'burrow':'walk',hostile:true,enemy:'b',perception:name==='Xorn'?'sensed':'visible'} as const
        const move=(n:number)=>({...segment,rush,feet:n,destination:[n,0,0] as const})
        const snapshot=structuredClone(creature)
        if(rush.mode==='swim'){
          const invalid=structuredClone(move(feet))
          Object.assign(invalid.rush,{underwater:false})
          assert.throws(()=>locomotion(c,creature,0,'a',invalid),/UNDERWATER/)
        }else{
          const invalid=structuredClone(move(feet))
          Object.assign(invalid.rush,{hostile:false})
          assert.throws(()=>locomotion(c,creature,0,'a',invalid),/ENEMY/)
          if(modern) assert.throws(()=>locomotion(c,creature,0,'a',{...move(feet),destination:[5,5,0]}),/DIRECTION/)
        }
        const result=locomotion(c,creature,0,'a',move(feet))
        assert.equal(result.battle.spent,7)
        assert.equal(result.battle.bonus,!bonus)
        assert.equal(result.battle.action,bonus)
        assert.deepEqual(result.units.a.position,[feet,0,0])
        assert.throws(()=>locomotion(c,creature,0,'a',move(feet+1)),/MOVEMENT/)
        assert.throws(()=>locomotion(c,creature,0,'a',{...move(feet),difficult:true}),/MOVEMENT/)
        assert.deepEqual(creature,snapshot)
        assert.throws(()=>locomotion(c,result,1,'a',{...move(5),destination:[feet+5,0,0]}),/ACTION/)
        if(swim){
          const observer={actor:'b',speed:30,incapacitated:false}
          const crossing={mover:'a',leavesReach:true,visible:true,hostile:true,cause:bonus?'bonus':'action'} as const
          assert(!opportunity(c,result.battle,observer,{...crossing,bubbleDashStatblock:block}))
          assert(opportunity(c,result.battle,observer,crossing))
        }else assert.throws(()=>locomotion(c,creature,0,'a',{...move(feet),destination:[-feet,0,0]}),/DIRECTION/)
        verified.set(id,'locomotion')
      }
      if(row.trait.kind==='incorporeal'){
        const enter={...segment,objectPassage:'inside' as const}
        assert.throws(()=>locomotion(c,base,0,'a',enter),/PHASE/)
        const inside=locomotion(c,creature,0,'a',enter)
        assert.equal(inside.battle.spent,10)
        assert.deepEqual(new Transition(c,inside,1).phaseRequest(),
          {edition,id:'event/1/phase',quantity:1,sides:10,average:5})
        assert.throws(()=>advance(inside,1,true),/PHASE_DAMAGE/)
        const exit=locomotion(c,inside,1,'a',{...segment,destination:[10,0,0],objectPassage:'through'})
        assert.equal(advance(exit,1,true).units.a.health.hp,30)
        for(const roll of ['average' as const,{edition,id:'event/1/phase',faces:[8]}]){
          const turn=new Transition(c,inside,1)
          turn.advance(1,true,undefined,[],undefined,{phase:{roll,
            defenses:{resistant:false,immune:false,vulnerable:false}}})
          assert.equal(turn.get('a').health.hp,roll==='average'?25:22)
        }
        creature.units.a.size='Medium'
        creature.units.b.size='Medium'
        const occupiedBy={id:'b',stop:false,relation:'hostile' as const}
        assert.equal(locomotion(c,creature,0,'a',{...segment,occupiedBy}).battle.spent,10)
      }
      if(row.trait.kind==='relentless'){
        const limit=new Map([['Boar',7],['Giant Boar',10],['Wereboar',14]]).get(get(String(row.data.parent)).name)!
        assert.equal(row.trait.threshold,limit)
        creature.units.a.health.hp=limit
        const tx=new Transition(c,creature,0)
        tx.hit('a',limit,true)
        assert.equal(tx.get('a').health.hp,1)
        assert.equal(tx.get('a').relentlessSpent,true)
        for(const rest of ['short','long'] as const){
          const recovered=recoverPools(c,tx.frame,tx.frame.revision,'a',rest)
          const next=new Transition(c,recovered,recovered.revision)
          next.hit('a',1,false)
          assert.equal(next.get('a').health.hp,1)
        }
        tx.hit('a',1,false)
        assert.equal(tx.get('a').health.hp,0)
        const heavy=new Transition(c,creature,0)
        heavy.hit('a',limit+1,false)
        assert.equal(heavy.get('a').health.hp,0)
        assert.equal(heavy.get('a').relentlessSpent,undefined)
      }
      if(row.trait.kind==='regeneration'){
        const text=lines.slice(...row.span).join(' ').toLowerCase()
        const amount=Number(text.split('regains ')[1].split(' ')[0])
        const vampire=text.includes('holy water')
        const environment=vampire?{vampire:{sunlight:false,runningWater:false}}:{}
        const start=advance(creature,0,true)
        const activate=(type:'Cold'|'Fire'|'Acid'|'Radiant',damage=5,holyWater=false)=>{
          const turn=new Transition(c,start,1)
          turn.hit('a',damage,false,undefined,undefined,{types:[type],holyWater})
          turn.advance(1,true,undefined,[],undefined,environment)
          return turn.frame
        }
        assert.equal(activate('Cold').units.a.health.hp,25+amount)
        if(text.includes('acid or fire')){
          const dilemma=word(100)
          dilemma.units.b.statblock=creature.units.a.statblock
          const cast=cmd('Power Word Kill')
          const pending=powerWord(c,dilemma,0,sight,cast,'b',kill)
          assert.equal(pending.kind,'adjudication')
          assert.equal(pending.trait,id)
          assert.equal(dilemma.units.a.resources.spent.spell[8],0)
          const settle=(priority:'regeneration'|'instantDeath',request=pending.request)=>
            powerWord(c,dilemma,0,sight,cast,'b',{...kill,ruling:{priority,request}})
          assert.throws(()=>settle('instantDeath','wrong'),/RULING_BINDING/)
          for(const priority of pending.choices){
            const result=settle(priority)
            assert.equal(result.kind,'resolved')
            assert.equal(result.frame.units.b.health.hp,priority==='instantDeath'?0:100)
            assert.equal(result.frame.units.a.resources.spent.spell[8],1)
          }
          for(const d of ['Acid','Fire'] as const){
            assert.equal(activate(d).units.a.health.hp,25)
            assert.equal(activate(d,30).units.a.health.status,'dead')
            assert.equal(next(activate(d)).units.a.health.hp,25+amount)
          }
          assert.equal(activate('Cold',30).units.a.health.hp,amount)
          const prevented=new Transition(c,start,1)
          prevented.add('a',{kind:'noHealing',owner:'b',source:spell('Chill Touch').id,until:{kind:'time',at:10}})
          prevented.hit('a',30,false,undefined,undefined,{types:['Cold']})
          prevented.advance(1,true)
          assert.equal(prevented.get('a').health.status,'dead')
          assert.equal(prevented.get('a').diedAt,1)
        }else if(vampire){
          assert.throws(()=>advance(start,1,true),/VAMPIRE_ENVIRONMENT/)
          assert.equal(activate('Radiant').units.a.health.hp,25)
          assert.equal(activate('Cold',5,true).units.a.health.hp,25)
          for(const sunlight of [true,false]){
            const turn=new Transition(c,start,1)
            turn.advance(1,true,undefined,[],undefined,{vampire:{sunlight,runningWater:!sunlight}})
            assert.equal(turn.get('a').health.hp,30)
          }
        }else assert.equal(activate('Fire').units.a.health.hp,25+amount)
      }
      if(row.trait.kind==='swarm'){
        creature.units.a.size='Medium'
        creature.units.b.size='Medium'
        creature.units.b.position=[5,0,0]
        const occupiedBy={id:'b',relation:'hostile' as const,stop:true}
        const opening={member:row.trait.member,admitsTiny:true}
        const share=locomotion(c,creature,0,'a',{...segment,opening,occupiedBy})
        assert.deepEqual(share.units.a.position,share.units.b.position)
        assert.throws(()=>locomotion(c,creature,0,'a',{...segment,opening:{...opening,admitsTiny:false}}),/OPENING/)
        const swarmed=structuredClone(creature)
        swarmed.units.b.statblock=creature.units.a.statblock
        delete swarmed.units.a.statblock
        assert.equal(locomotion(c,swarmed,0,'a',{...segment,occupiedBy}).battle.spent,10)
        delete swarmed.units.b.statblock
        assert.throws(()=>locomotion(c,swarmed,0,'a',{...segment,occupiedBy}),/OCCUPIED/)
        assert.equal(run(creature,'Heal',[a]).units.a.health.hp,30)
        assert.equal(boost('False Life',{...vitality,proof:proofLife},creature,3).units.a.health.temporary,0)
      }
      if(row.trait.kind==='ice'){
        for(const frozen of ['ice','snow'] as const){
          assert.equal(locomotion(c,creature,0,'a',{...segment,frozen}).battle.spent,5)
          assert.equal(locomotion(c,base,0,'a',{...segment,frozen}).battle.spent,10)
        }
        const check={dc:15,training:null,jack:false,reliable:false,advantage:false,disadvantage:false,fearVisible:false}
        const up=traverse(c,creature,0,'a',{...segment,mode:'Climbing',specialSpeed:30,
          requiresAdhesion:false,check,frozen:'ice'})
        assert.equal(up.kind,'moved')
        assert.equal(up.frame.battle.spent,5)
      }
      if(row.trait.kind==='amorphous'){
        assert.equal(locomotion(c,creature,0,'a',{...segment,narrowInches:1}).battle.spent,5)
        assert.throws(()=>locomotion(c,creature,0,'a',{...segment,narrowInches:0.99}),/CLEARANCE/)
      }
      if(row.trait.kind==='web'){
        const web={...segment,web:'blocked' as const}
        assert.throws(()=>locomotion(c,base,0,'a',web),/WEB/)
        assert.equal(locomotion(c,creature,0,'a',web).battle.spent,5)
      }
      if(row.trait.kind==='bloodied'&&row.trait.scope==='attackSave'){
        const tx=new Transition(c,dying,0)
        tx.get('b').statblock=String(row.data.parent)
        tx.advance(0,true,undefined,[],{die:{edition,id:'event/0/death',faces:[1,20]}})
        assert.equal(tx.get('b').health.hp,1)
      }
      if(row.trait.kind==='freeze'){
        const tx=new Transition(c,creature,0)
        tx.hit('a',1,false,undefined,undefined,{types:['Fire']})
        assert.equal(tx.view('a').speed,30)
        for(let i=0;i<2;i++){
          tx.hit('a',1,false,undefined,undefined,{types:['Cold']})
          assert.equal(tx.view('a').speed,10)
        }
        const again=next(tx.frame)
        assert.equal(project(c,again,'a').speed,10)
        assert.equal(project(c,advance(again,0,true),'a').speed,30)
        verified.set(id,'hit')
      }
      if(row.trait.kind==='hellish'||row.trait.kind==='undeadReturn'){
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        if(row.trait.kind==='hellish'){
          const cause={kind:'hellish',inNineHells:true,killerBless:null} as const
          const key=spell('Bless').id
          for(const input of [{...cause,inNineHells:false},{...cause,killerBless:key}]){
            const result=timedReturn(c,f,1,'b',input)
            assert(result.kind==='prevented')
            assert.equal(advance(result.frame,f.time+864000).units.b.health.status,'dead')
          }
          assert.equal(timedReturn(c,f,1,'b',cause).request?.sides,10)
          const scheduled=timedReturn(c,f,1,'b',cause,{edition,id:'event/1/return/b',faces:[10]})
          assert(scheduled.kind==='scheduled')
          const before=advance(scheduled.frame,f.time+863999)
          assert.equal(before.units.b.health.status,'dead')
          assert.equal(advance(before,f.time+864000).units.b.health.hp,start.units.b.health.maximum)
          assert.throws(()=>preventReturn(c,before,3,'b',{source:key,target:'remains'}),/PREVENTION/)
          const stopped=preventReturn(c,before,3,'b',{source:row.trait.water,target:'remains'})
          assert.equal(advance(stopped,f.time+864000).units.b.health.status,'dead')
          verified.set(id,'timedReturn')
        }else{
          const at=f.time+86400
          const pending=mummyReturn(c,f,1,'b')
          assert.deepEqual(heartProfile(c,pending,'b'),{ac:17,hp:10,size:'Tiny'})
          const immune=damageHeart(c,pending,2,'b','Cold',100)
          assert.equal(immune.units.b.heartHP,10)
          const burnt=damageHeart(c,immune,3,'b','Fire',9)
          assert.equal(burnt.units.b.heartHP,1)
          const destroyed=damageHeart(c,burnt,4,'b','Fire',1)
          assert.equal(advance(destroyed,at).units.b.restoration?.kind,'prevented')
          const before=advance(burnt,at-1)
          assert.throws(()=>advance(before,at),/PLACEMENT/)
          const tr=new Transition(c,before,before.revision)
          tr.advance(at,false,undefined,[],undefined,{placements:new Map([['b',
            {anchor:'lair',location:'tomb',position:[30,0,0],unoccupied:true,inLair:true}]])})
          const restored=tr.frame.units.b.restoration
          assert(restored?.kind==='rebuilt')
          assert.equal(restored.body.health.hp,start.units.b.health.maximum)
          assert.equal(restored.body.at,at)
          verified.set(id,'mummyReturn')
        }
      }
      if(row.trait.kind==='rebuild'){
        const start=structuredClone(base)
        const owner=get(String(row.data.parent))
        start.units.b.statblock=owner.id
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        const anchor=modern?'Far Realm':owner.name==='Lich'?'phylactery':'heart'
        const cause={anchor,intact:true} as const
        const faces=modern?[1,2,3,4,10]:anchor==='heart'?[]:[9]
        const proof={edition,id:'event/1/rebuild/b',faces}
        if(!modern){
          const stopped=rebuildBody(c,f,1,'b',{anchor:anchor as 'heart'|'phylactery',intact:false})
          assert(stopped.kind==='resolved'&&stopped.frame.units.b.restoration?.kind==='prevented')
        }
        if(faces.length) assert.equal(rebuildBody(c,f,1,'b',cause).request?.quantity,faces.length)
        assert.throws(()=>rebuildBody(c,f,1,'b',cause,{...proof,faces:[11]}))
        const pending=rebuildBody(c,f,1,'b',cause,faces.length?proof:undefined)
        assert(pending.kind==='resolved')
        const at=f.time+(modern?20:anchor==='heart'?1:9)*86400
        const before=advance(pending.frame,at-1)
        assert.throws(()=>advance(before,at),/PLACEMENT/)
        const place=(x:number)=>{
          const tr=new Transition(c,before,before.revision)
          const site={anchor,location:'crypt',position:[x,0,0],origin:[0,0,0],choice:'GM'} as const
          tr.advance(at,false,undefined,[],undefined,{placements:new Map([['b',site]])})
          return tr.frame.units.b.restoration
        }
        if(!modern) assert.throws(()=>place(6),/ANCHOR_RANGE/)
        const restored=place(modern?100:5)
        assert(restored?.kind==='rebuilt')
        assert.equal(restored.body.health.hp,start.units.b.health.maximum)
        assert.equal(restored.body.at,at)
        assert.equal(restored.body.statblock,owner.id)
        verified.set(id,'rebuildBody')
      }
      if(row.trait.kind==='naga'){
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        const request=timedReturn(c,f,1,'b',{kind:'naga'})
        assert.deepEqual(request,{kind:'roll',request:{edition,id:'event/1/return/b',quantity:1,sides:6}})
        const schedule=(face:number)=>timedReturn(c,f,1,'b',{kind:'naga'},{edition,id:'event/1/return/b',faces:[face]})
        assert.throws(()=>schedule(7))
        for(const day of [1,6]){
          const pending=schedule(day)
          assert(pending.kind==='scheduled')
          const at=f.time+86400*day
          const before=advance(pending.frame,at-1)
          assert.equal(before.units.b.health.status,'dead')
          const alive=advance(before,at)
          assert.equal(alive.units.b.health.hp,start.units.b.health.maximum)
          assert.equal(alive.units.b.health.status,'alive')
          assert(!alive.units.b.restoration)
          const celestial=row.name==='Celestial Restoration'
          const spellId=spell(celestial?'Dispel Evil and Good':'Wish').id
          assert.throws(()=>preventReturn(c,before,before.revision,'b',{source:spellId,target:celestial?'preventReturn':'remains'}),/PREVENTION/)
          const stopped=preventReturn(c,before,before.revision,'b',{source:spellId,target:celestial?'remains':'preventReturn'})
          assert.equal(advance(stopped,at).units.b.health.status,'dead')
        }
        verified.set(id,'timedReturn')
      }
      if(row.trait.kind==='restoration'){
        assert(modern)
        const start=structuredClone(base)
        const statblock=String(row.data.parent)
        start.units.b.statblock=statblock
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        const plane=row.name==='Demonic Restoration'?'Abyss':row.name==='Diabolical Restoration'?'Nine Hells':'Mount Celestia'
        const destination={plane,location:'gate'} as const
        assert.throws(()=>advance(f,1),/RESTORATION_PENDING:b/)
        assert.throws(()=>planarRestoration(c,f,1,'b',{deathPlane:plane,destination}),/HOME_DEATH/)
        assert.throws(()=>planarRestoration(c,f,1,'b',{deathPlane:'other',destination:null}),/DESTINATION/)
        const local=planarRestoration(c,f,1,'b',{deathPlane:plane,destination:null})
        assert.equal(local.units.b.health.status,'dead')
        assert.deepEqual(local.units.b.restoration,{kind:'homeDeath'})
        const away=planarRestoration(c,f,1,'b',{deathPlane:'other',destination})
        const maximum=start.units.b.health.maximum
        assert.deepEqual(away.units.b.restoration,{kind:'departed',remains:plane==='Abyss'?'ichor':plane==='Nine Hells'?'sulfurous smoke':'none',
          body:{plane,location:'gate',statblock,at:start.time,health:{hp:maximum,maximum,status:'alive',temporary:0,successes:0,failures:0}}})
        assert.throws(()=>planarRestoration(c,away,2,'b',{deathPlane:'other',destination}),/NO_RESTORATION/)
        assert(!f.units.b.restoration)
        verified.set(id,'planarRestoration')
      }
      if(row.trait.kind==='absorb'){
        const name=get(String(row.data.parent)).name
        const element=name==='Iron Golem'?'Fire':name==='Clay Golem'?'Acid':'Lightning'
        creature.units.a.health.maximum=30
        creature.units.a.health.hp=12
        const tx=new Transition(c,creature,0)
        assert(!tx.absorb('a','Cold',5))
        assert.equal(tx.get('a').health.hp,12)
        assert(tx.absorb('a',element,7))
        assert.equal(tx.get('a').health.hp,19)
        assert(tx.absorb('a',element,100))
        assert.equal(tx.get('a').health.hp,30)
        const blocked=new Transition(c,creature,0)
        blocked.add('a',{...permanent,kind:'noHealing'})
        assert(blocked.absorb('a',element,10))
        assert.equal(blocked.get('a').health.hp,12)
        verified.set(id,'absorb')
      }
      if(row.trait.kind==='waterHarm'){
        const exp={defenses:{immune:false,vulnerable:false,resistant:false}}
        const hit=(rev:number,i:number,n:number)=>modern?{die:{edition,id:'event/'+rev+'/water/a/'+i,faces:[n]}}:{}
        const route={mode:'Swimming' as const,destination:[3,0,0] as const,feet:3,difficult:false,
          specialSpeed:null,requiresAdhesion:false,check:null}
        const part=traverse(c,creature,0,'a',route).frame!
        assert.equal(part.units.a.wetFeet,3)
        assert.equal(part.units.a.health.hp,30)
        const rest={...route,feet:2,destination:[5,0,0] as const}
        assert.throws(()=>traverse(c,part,1,'a',rest),/WATER_EVIDENCE/)
        const wet=traverse(c,part,1,'a',{...rest,water:{...exp,hits:[hit(1,0,6)]}}).frame!
        assert.equal(wet.units.a.health.hp,modern?24:29)
        assert.equal(wet.units.a.wetFeet,0)
        const two={...exp,hits:[hit(0,0,6),hit(0,1,3)]}
        assert.equal(splashWater(c,creature,0,'a',2,two).units.a.health.hp,modern?21:28)
        const frail=structuredClone(creature)
        frail.units.a.health.hp=frail.units.a.health.maximum=1
        assert.equal(splashWater(c,frail,0,'a',2,two).units.a.health.hp,0)
        assert.throws(()=>splashWater(c,creature,0,'a',3,two),/WATER_EVIDENCE/)
        assert.throws(()=>traverse(c,part,1,'a',{...route,destination:[6,0,0]}),/WATER_BOUNDARY/)
        assert.equal(creature.units.a.health.hp,30)
        verified.set(id,'waterExposure')
      }
      if(row.trait.kind==='waterForm'){
        creature.units.a.size='Large'
        creature.units.b.size='Medium'
        creature.units.b.position=[5,0,0]
        const crossing={...segment,narrowInches:1,occupiedBy:{id:'b',relation:'hostile',stop:true}} as const
        assert.throws(()=>locomotion(c,creature,0,'a',{...crossing,narrowInches:0.99}),/CLEARANCE/)
        const step=locomotion(c,creature,0,'a',crossing)
        assert.deepEqual(step.units.a.position,step.units.b.position)
        assert.equal(step.units.b.health.hp,30)
        assert.equal(locomotion(c,creature,0,'a',{...segment,narrowInches:1}).battle.spent,5)
        verified.set(id,'locomotion')
      }
      if(row.trait.kind==='glide'||row.trait.kind==='tunnel'){
        const name=get(String(row.data.parent)).name
        const speed=name==='Ankheg'?10:name==='Xorn'?20:name==='Purple Worm'&&modern?50:30
        const glide=row.name==='Earth Glide'
        for(const material of ['solidRock','earth'] as const){
          const limit=material==='solidRock'&&!glide?speed/2:speed
          const move=(feet:number,worked=false,magical=false)=>locomotion(c,creature,0,'a',
            {...segment,feet,destination:[feet,0,0],burrow:{material,magical,worked}})
          const moved=move(limit)
          assert.equal(moved.battle.spent,limit)
          assert.throws(()=>move(limit+1),/MOVEMENT/)
          if(glide){
            assert(!moved.tunnels)
            assert.throws(()=>move(5,true),/GLIDE/)
            assert.throws(()=>move(5,false,true),/GLIDE/)
          }else assert.deepEqual(moved.tunnels,[{from:[0,0,0],to:[limit,0,0],diameter:10}])
          assert(!creature.tunnels)
        }
        verified.set(id,'locomotion')
      }
      if(row.trait.kind==='fireForm'){
        creature.units.a.size='Large'
        creature.units.b.size='Medium'
        creature.units.b.position=[5,0,0]
        const exp={submerged:false,defenses:{immune:false,vulnerable:false,resistant:false}}
        const crossing={...segment,narrowInches:1,occupiedBy:{id:'b',relation:'hostile',stop:true}} as const
        const entryFire={...exp,proof:{edition,id:'event/0/entry/b',faces:[8]}}
        assert.throws(()=>locomotion(c,creature,0,'a',crossing),/ENTRY_FIRE/)
        assert.throws(()=>locomotion(c,creature,0,'a',{...crossing,narrowInches:0.5,entryFire}),/CLEARANCE/)
        const step=locomotion(c,creature,0,'a',{...crossing,entryFire})
        assert.equal(step.units.b.health.hp,22)
        assert.equal(!!step.units.b.elementalFire,!modern)
        const leave=locomotion(c,step,1,'a',{...segment,destination:[0,0,0]})
        assert.throws(()=>locomotion(c,leave,2,'a',{...crossing,entryFire}),/UNREQUESTED_ENTRY/)
        const again=locomotion(c,leave,2,'a',crossing)
        assert.equal(again.units.b.health.hp,22)
        const tr=new Transition(c,again,3)
        if(modern){
          tr.advance(0,true,undefined,[],undefined,{aura:{clear:()=>false,targets:new Map()}})
          assert.equal(tr.get('b').health.hp,22)
          assert.throws(()=>contactHeat(c,step,1,{...exp,touch:{source:'a',target:'b'}}),/NO_CONTACT/)
        }else{
          assert.equal(contactHeat(c,step,1,{...exp,touch:{source:'a',target:'b'}}).kind,'damage')
          assert.throws(()=>advance(again,0,true),/ELEMENTAL_FIRE/)
          tr.advance(0,true,undefined,[],undefined,{elementalFire:{...exp,proof:{edition,id:'event/3/ongoing/b',faces:[7]}}})
          assert.equal(tr.get('b').health.hp,15)
          const out=douseElemental(c,tr.frame,4,'b','b',true)
          assert(!out.units.b.elementalFire&&!out.battle.action)
        }
        assert(!tr.frame.flameEntries)
        verified.set(id,'locomotion')
      }
      if(row.trait.kind==='heated'){
        const name=get(String(row.data.parent)).name
        const faces=name==='Azer'?[9]:name==='Salamander'?[6,5]:[6,5,4]
        const loss=faces.reduce((a,b)=>a+b)
        creature.units.b.position=[5,0,0]
        const touch={source:'a',target:'b'}
        const exp={submerged:false,defenses:{immune:false,vulnerable:false,resistant:false}}
        const rolled=contactHeat(c,creature,0,{...exp,touch,proof:{edition,id:'event/0/heat/a/b',faces}})
        assert(rolled.kind==='resolved')
        assert.equal(rolled.frame.units.b.health.hp,30-loss)
        const hit=new Transition(c,creature,0)
        hit.contact('a','b')
        assert.throws(()=>advance(hit.frame,0),/CONTACT_PENDING/)
        const result=contactHeat(c,hit.frame,1,{...exp,submerged:true,proof:{edition,id:'event/1/heat/a/b',faces}})
        assert(result.kind==='resolved')
        assert.equal(result.frame.units.b.health.hp,30-Math.floor(loss/2))
        assert.throws(()=>contactHeat(c,result.frame,2,exp),/NO_CONTACT/)
        if(name==='Balor'){
          const wood={position:[5,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
          creature.objects={wood,worn:{...wood,carriedOrWorn:true}}
          const other=advance(creature,0,true)
          assert.throws(()=>advance(other,0,true),/FIRE_AURA/)
          const tr=new Transition(c,other,1)
          tr.advance(0,true,undefined,[],undefined,{startAura:{clear:sight.clear,targets:new Map([['b',exp]]),
            proof:{edition,id:'event/1/aura',faces}}})
          assert.equal(tr.get('b').health.hp,30-loss)
          assert(!tr.get('b').burning)
          assert(tr.frame.objects!.wood.burning&&!tr.frame.objects!.worn.burning)
        }
        creature.units.b.position=[6,0,0]
        assert.throws(()=>contactHeat(c,creature,0,{...exp,touch}),/NO_CONTACT/)
        verified.set(id,'contactHeat')
      }
      if(row.trait.kind==='fireAura'){
        const name=get(String(row.data.parent)).name
        const ignite=name==='Fire Elemental'
        const choice=name!=='Balor'&&!ignite
        const dice=ignite||name.startsWith('Azer')?[7]:choice?[6,4]:[7,6,5]
        const radius=ignite?10:5
        creature.units.b.position=[radius,0,0]
        const wood={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:true,burning:false}
        creature.objects={wood}
        const exposure={defenses:{immune:false,resistant:false,vulnerable:false},submerged:false}
        const proof={edition,id:'event/0/aura',faces:dice}
        const tick={edition,id:'event/0/burning',faces:[4]}
        const end=(target:boolean,clear:boolean,submerged=false)=>{
          const tr=new Transition(c,creature,0)
          tr.advance(0,true,undefined,[],undefined,{aura:{clear:()=>clear,targets:new Map(target?[['b',{...exposure,submerged}]]:[]),
            proof:target?proof:undefined},burning:ignite&&target&&!submerged?{...exposure,proof:tick}:undefined})
          return tr.frame
        }
        assert.throws(()=>end(true,false),/AURA_TARGET/)
        if(choice) assert.equal(end(false,true).units.b.health.hp,30)
        else assert.throws(()=>end(false,true),/AURA_TARGET/)
        const raw=dice.reduce((a,b)=>a+b)
        assert.equal(end(true,true,true).units.b.health.hp,30-Math.floor(raw/2))
        const result=end(true,true)
        assert.equal(result.units.b.health.hp,30-raw-(ignite?4:0))
        assert.equal(result.objects!.wood.burning,ignite)
        if(ignite){
          const roll=extinguish(c,result,1,'b',{kind:'roll',ground:true})
          assert(!roll.units.b.burning&&!roll.battle.action&&project(c,roll,'b').status.has('Prone'))
          const burned=burnObject(c,result,1,'wood',{...tick,id:'event/1/burning'})
          assert.equal(burned.objects!.wood.hp,16)
          for(const kind of ['doused','submerged','suffocated'] as const){
            assert(!extinguish(c,burned,2,'wood',{kind,target:'object'}).objects!.wood.burning)
            assert(!extinguish(c,burned,2,'b',{kind,target:'creature'}).units.b.burning)
          }
          verified.set(index.progression['hazard:burning'][0],'extinguish')
        }
        if(name.startsWith('Azer')){
          creature.units.a.effects.push({...permanent,kind:'condition',id:cond('Incapacitated')})
          assert.throws(()=>end(true,true),/UNREQUESTED_AURA/)
          const tr=new Transition(c,creature,0)
          tr.advance(0,true)
          assert.equal(tr.get('b').health.hp,30)
        }
        verified.set(id,'fireAura')
      }
      if(row.trait.kind==='throes'){
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        start.units.b.position=[30,0,0]
        start.units.a.health.hp=start.units.a.health.maximum=150
        const wood={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
        start.objects={wood,worn:{...wood,carriedOrWorn:true}}
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        assert.throws(()=>advance(f,1),/BURST_PENDING/)
        const fire={edition,id:'event/1/damage',faces:Array(modern?9:20).fill(3)}
        const force={edition,id:'event/1/force',faces:Array(9).fill(5)}
        const world={deathPlane:'other',destination:{plane:'Abyss',location:'rift'}} as const
        for(const face of [19,20]){
          const defenses={resistant:false,immune:false,vulnerable:false}
          const target={modifier:0,cover:0 as const,advantage:false,disadvantage:false,
            defenses:{...defenses,resistant:true},force:modern?defenses:undefined,save:{edition,id:'event/1/save/0',faces:[face]}}
          const responses=new Map([['a',target]])
          if(modern){
            const request=deathThroes(c,f,1,'b',sight.clear,responses,fire,{world})
            assert.equal(request.kind,'damage')
            assert.throws(()=>deathThroes(c,f,1,'b',sight.clear,responses,fire,{world,force:fire}),/BINDING/)
          }
          const outcome=deathThroes(c,f,1,'b',sight.clear,responses,fire,modern?{world,force}:undefined)
          assert(outcome.kind==='resolved')
          const result=outcome.frame
          const loss=modern?(face===19?13+45:6+22):(face===19?30:15)
          assert.equal(result.units.a.health.hp,150-loss)
          assert.equal(result.objects!.wood.burning,!modern)
          assert(!result.objects!.worn.burning)
          assert.equal(!!result.units.b.weaponsDestroyed,!modern)
          assert.equal(result.units.b.restoration?.kind,modern?'departed':undefined)
          assert.throws(()=>deathThroes(c,result,2,'b',sight.clear,responses),/NO_BURST/)
          assert(!f.units.b.burstSpent)
        }
        const blocked=deathThroes(c,f,1,'b',()=>false,new Map(),undefined,
          modern?{world:{deathPlane:'Abyss',destination:null}}:undefined)
        assert(blocked.kind==='resolved'&&!blocked.frame.objects!.wood.burning)
        assert.equal(blocked.frame.units.b.restoration?.kind,modern?'homeDeath':undefined)
        verified.set(id,'deathThroes')
      }
      if(row.trait.kind==='burst'){
        const monster=get(String(row.data.parent)).name
        const large=monster==='Magmin'
        const fire=large||monster==='Magma Mephit'
        const blind=!modern&&monster==='Dust Mephit'
        const negate=!modern&&monster==='Steam Mephit'
        const radius=large?10:5
        const dc=fire?11:10
        const dice=fire?[5,2]:modern?[2,3]:[5]
        const raw=fire?7:5
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        start.units.b.position=[radius,0,0]
        const wood={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
        start.objects={wood,worn:{...wood,carriedOrWorn:true}}
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        assert.throws(()=>advance(f,1),/BURST_PENDING:b/)
        const response={modifier:0,cover:0 as const,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false}}
        const save=(face:number,n=1)=>({...response,save:{edition,id:'event/'+n+'/save/0',faces:[face]}})
        const damage={edition,id:'event/1/damage',faces:dice}
        const use=(face:number,hurt=false)=>deathBurst(c,f,1,'b',sight.clear,new Map([['a',save(face)]]),hurt?damage:undefined)
        assert.throws(()=>deathBurst(c,f,1,'b',sight.clear,new Map()),/RESPONSES/)
        assert.equal(deathBurst(c,f,1,'b',()=>false,new Map()).kind,'resolved')
        assert.equal(deathBurst(c,f,1,'b',sight.clear,new Map([['a',response]])).kind,'saves')
        if(!blind) assert.equal(use(dc-1).kind,'damage')
        for(const pass of [true,false]){
          const done=use(pass?dc:dc-1,!blind&&!(pass&&negate))
          assert.equal(done.kind,'resolved')
          const state=done.frame
          assert.equal(state.units.a.health.hp,30-(blind||pass&&negate?0:pass?Math.floor(raw/2):raw))
          assert.equal(state.objects!.wood.burning,!modern&&large)
          assert(!state.objects!.worn.burning)
          assert.equal(project(c,state,'a').status.has('Blinded'),blind&&!pass)
          assert.throws(()=>deathBurst(c,state,2,'b',sight.clear,new Map()),/NO_BURST/)
          if(blind&&!pass){
            const retry=clearDust(c,state,2,'a','b',save(9,2))
            assert.equal(retry.kind,'resolved')
            assert.throws(()=>clearDust(c,retry.frame,3,'a','b',response),/DUST_WINDOW/)
            const later=next(retry.frame)
            const clear=clearDust(c,later,5,'a','b',save(10,5))
            assert.equal(clear.kind,'resolved')
            assert(!project(c,clear.frame,'a').status.has('Blinded'))
            assert(!project(c,advance(state,60),'a').status.has('Blinded'))
          }
        }
        assert(!f.units.b.burstSpent)
        assert(!f.objects!.wood.burning)
        if(monster==='Ice Mephit'){
          const chain=structuredClone(f)
          chain.units.a.statblock=index.category.statblock.find(k=>get(k).name==='Magmin')!
          chain.units.a.health.hp=chain.units.a.health.maximum=1
          const first=deathBurst(c,chain,1,'b',sight.clear,new Map([['a',save(1)]]),damage)
          assert.equal(first.kind,'resolved')
          assert.throws(()=>advance(first.frame,0),/BURST_PENDING:a/)
          const second=deathBurst(c,first.frame,2,'a',sight.clear,new Map())
          assert.equal(second.kind,'resolved')
          assert(second.frame.units.a.burstSpent&&second.frame.units.b.burstSpent)
        }
        verified.set(row.id,'deathBurst')
      }
      if(row.trait.kind==='jump'){
        const bonus=row.name==='Leap'
        const leap=bonus?'bonus' as const:'running' as const
        creature.units.a.speed=35
        const jump={...segment,leap,feet:bonus?30:25,destination:[bonus?30:35,0,0] as const}
        const run=bonus?creature:locomotion(c,creature,0,'a',{...segment,feet:10,destination:[10,0,0]})
        if(!bonus) assert.throws(()=>locomotion(c,creature,0,'a',{...jump,destination:[25,0,0]}),/LEAP/)
        const landed=locomotion(c,run,run.revision,'a',jump)
        assert.equal(landed.battle.spent,bonus?10:35)
        assert.equal(landed.battle.bonus,!bonus)
        assert.deepEqual(landed.units.a.position,jump.destination)
        assert.throws(()=>locomotion(c,run,run.revision,'a',{...jump,feet:jump.feet+1,destination:[jump.destination[0]+1,0,0]}),/LEAP/)
        if(bonus) assert.throws(()=>locomotion(c,landed,landed.revision,'a',{...jump,destination:[60,0,0]}),/ACTION/)
      }
      if(row.trait.kind==='leap'){
        const feet=row.trait.long
        creature.units.a.speed=60
        const leap={...segment,leap:'long' as const,feet,destination:[feet,0,0] as const}
        assert.equal(locomotion(c,creature,0,'a',leap).battle.spent,feet)
        assert.throws(()=>locomotion(c,creature,0,'a',{...leap,feet:feet+1}),/LEAP/)
      }
    }
  }
  assert.equal(charges,modern?0:21)
  function* attackPaths(){
    for(const id of index.category.creaturePart){
      const row=get(id)
      if(!row.multi&&!row.strike) continue
      const slots=row.multi??[id]
      // Exercise every ordering, including repetition of the same selected strike.
      const paths=slots.reduce<string[][]>((paths,slot)=>paths.flatMap(path=>
        (typeof slot==='string'?[slot]:slot).map(action=>[...path,action])),[[]])
      if(row.humanoidOrHybrid){
        for(const sequence of paths) if(get(sequence[1]).strike?.lycanthropy) yield {id,row,sequence:[...sequence].reverse()}
      }
      if(row.repeatForms){
        for(const sequence of paths) if(new Set(sequence).size===1) yield {id,row,sequence}
        continue
      }
      if(row.meleeSequence==='distinct'){
        for(const sequence of paths) if(new Set(sequence).size===sequence.length) yield {id,row,sequence}
        continue
      }
      if(row.followOnHit){
        assert.equal(get(row.followOnHit).name,'Beak')
        assert.equal(get(paths[0][0]).name,'Tentacles')
        assert(index.dependencies[id].includes(row.followOnHit)&&index.reverse[row.followOnHit].includes(id))
        paths[0].push(row.followOnHit)
      }
      if(row.extraBlade) paths.push([...paths[0],row.extraBlade])
      if(row.alternateSeries){
        const action=row.alternateSeries[0]
        if(get(action).holyBurst){
          assert.deepEqual(row.alternateSeries,[action,action])
          const initial=structuredClone(base)
          initial.units.a.statblock=String(row.data.parent)
          initial.units.b.health.hp=800
          initial.units.b.position=[5,0,0]
          const burst=(f:Frame,start?:string,face?:number)=>holyBurst(c,f,f.revision,'a',action,[5,0,0],
            {...sight,enemy:()=>true},new Map([['b',{modifier:0,advantage:false,disadvantage:false,cover:0,
              defenses:{resistant:false,immune:false,vulnerable:false},
              save:face?{edition,id:'event/'+f.revision+'/save/0',faces:[face]}:undefined}]]),
            {edition,id:'event/'+f.revision+'/damage',faces:[6,6,6,6,6,6,6]},start)
          assert.equal(burst(initial,id).kind,'saves')
          assert(initial.battle.action&&!initial.series)
          const first=burst(initial,id,19)
          assert.equal(first.kind,'resolved')
          assert.equal(first.frame.units.b.health.hp,758)
          assert.deepEqual(first.frame.series?.remaining,[action])
          assert.throws(()=>creatureAttack(c,first.frame,1,sight,{...move,action:paths[0][0]}),/BINDING/)
          assert.throws(()=>burst(first.frame,id,20),/SERIES/)
          const last=burst(first.frame,undefined,20)
          assert.equal(last.kind,'resolved')
          assert.equal(last.frame.units.b.health.hp,737)
          assert(!last.frame.series&&!last.frame.battle.action)
          assert.throws(()=>burst(last.frame,undefined,20),/ACTION/)
        }else paths.push(row.alternateSeries)
      }
      for(const sequence of paths) yield {id,row,sequence}
    }
  }
  let hiddenAttacks=0
  let swaps=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(!row.breathSwap) continue
    swaps++
    const {action,eligible,cost}=row.breathSwap
    const breath=get(action)
    const printed=lines.slice(...row.span).join(' ').replaceAll('- ','')
    const fire=printed.toLowerCase().includes('fire breath')
    assert(printed.toLowerCase().includes(breath.name.split(' (')[0].toLowerCase()))
    assert.equal(cost,printed.includes('replace two attacks')?2:1)
    assert.deepEqual(eligible.map(k=>get(k).name),fire?modern?['Claw']:['Bite','Horns']:['Rend'])
    assert(index.dependencies[id].includes(action)&&index.reverse[action].includes(id))
    for(const replace of eligible){
      const initial=structuredClone(base)
      initial.units.a.statblock=String(row.data.parent)
      initial.units.b.position=[2,0,0]
      initial.units.b.health.hp=800
      function use(f:Frame,first:boolean,roll=true,key=replace){
        const choice={start:first?id:undefined,replace:key}
        const save=roll?{edition,id:'event/'+f.revision+'/save/0',faces:[1]}:undefined
        const responses=new Map([['b',{modifier:0,advantage:false,disadvantage:false,cover:0 as const,
          defenses:{immune:false,vulnerable:false,resistant:false},save}]])
        if(breath.breath) return exhale(c,f,f.revision,'a',action,[1,0,0],sight.clear,responses,
          roll?{edition,id:'event/'+f.revision+'/damage',faces:Array(breath.breath.count).fill(1)}:undefined,choice)
        if(breath.repulsion) return repel(c,f,f.revision,'a',action,[1,0,0],{clear:sight.clear,
          push:()=>({feet:1,path:{kind:'clear'}})},responses,choice)
        return controlCone(c,f,f.revision,'a',action,[1,0,0],sight.clear,responses,choice)
      }
      assert.equal(use(initial,true,false).kind,'saves')
      assert(initial.battle.action&&!initial.series)
      assert.throws(()=>use(initial,true,true,action),/BREATH_SWAP/)
      const done=use(initial,true)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.series?.remaining.length,3-cost)
      assert(!done.frame.battle.action)
      assert.throws(()=>use(done.frame,false),/BREATH/)
      if(fire) assert.equal(done.frame.units.a.discharged,action)
      const attacks=(row.multi as string[]).slice()
      for(let j=0;j<cost;j++) attacks.splice(attacks.indexOf(replace),1)
      assert.deepEqual(done.frame.series?.remaining,attacks)
      let frame=initial
      for(const [step,key] of attacks.entries()){
        const miss=creatureAttack(c,frame,frame.revision,sight,{...move,start:step?undefined:id,action:key},
          {attack:{edition,id:'event/0/'+step+'/attack',faces:[1]}})
        assert.equal(miss.kind,'miss')
        frame=miss.frame
      }
      const last=use(frame,false)
      assert.equal(last.kind,'resolved')
      assert(!last.frame.series&&!last.frame.battle.action)
    }
  }
  assert.equal(swaps,modern?5:1)
  for(const {id,row,sequence} of attackPaths()){
    let state=structuredClone(base)
    state.units.a.statblock=String(row.data.parent)
    if(get(String(row.data.parent)).creature!.traits.bloodied) state.units.a.health.hp=401
    state.units.a.form=row.humanoidOrHybrid||row.repeatForms?'Hybrid':row.strike?.forms?.[0]
    state.units.b.size='Medium'
    state.units.a.size='Large'
    state.units.b.armor=1
    state.units.b.health.hp=800
    state.units.b.position=[0,0,0]
    if(row.strikeSwap){
      const action=row.strikeSwap.action
      const flying=lines.slice(...row.span).join(' ').includes('While flying')
      assert.equal(get(action).name,flying?'Claws':'Bite')
      assert(index.dependencies[id].includes(action)&&index.reverse[action].includes(id))
      for(const replace of new Set(sequence)){
        const substitute={replace}
        const world={...sight,flying:()=>flying}
        const cmd={...move,action,start:id,substitute}
        if(flying) assert.throws(()=>creatureAttack(c,state,0,sight,cmd),/STRIKE_SWAP/)
        assert.throws(()=>creatureAttack(c,state,0,world,{...cmd,substitute:{replace:id}}),/BINDING/)
        const attack={edition,id:'event/0/0/attack',faces:[15]}
        const damage=(flying?[[8,8]]:[[4],[8,8]]).map((faces,j)=>({edition,id:'event/0/0/damage/'+j,faces}))
        const hit=creatureAttack(c,state,0,world,cmd,{attack,damage})
        assert.equal(hit.kind,'hit')
        assert.equal(hit.frame.units.b.health.hp,780)
        const rest=sequence.slice()
        rest.splice(rest.indexOf(replace),1)
        assert.deepEqual(hit.frame.series?.remaining,rest)
        assert.throws(()=>creatureAttack(c,hit.frame,1,sight,{...cmd,start:undefined}),/STRIKE_SWAP/)
        const miss=creatureAttack(c,state,0,world,cmd,{attack:{...attack,faces:[1]}})
        assert.equal(miss.kind,'miss')
        assert.deepEqual(miss.frame.series?.remaining,rest)
        assert(!miss.frame.series?.strikeSwap)
        assert(state.battle.action&&!state.series)
      }
    }
    if(row.multi&&(row.differentTargets||get(sequence[0]).strike?.grapple?.exclusion==='tail'||sequence.some(key=>get(key).strike?.excludesOwnGrapple))){
      state.units.c=structuredClone(state.units.b)
      state.battle.actors.push({...state.battle.actors[1],id:'c'})
    }
    if(row.openingPresence){
      const fear=row.openingPresence
      assert.deepEqual(sequence.map(key=>get(key).name),['Bite','Claw','Claw'])
      assert.ok(index.dependencies[id].includes(fear))
      assert.throws(()=>frightfulPresence(c,state,0,'a',fear,new Map(),sequence[0]),/PRESENCE_SERIES/)
      const opened=frightfulPresence(c,state,0,'a',fear,new Map([['b',{aware:true,modifier:0,
        advantage:false,disadvantage:false,save:{edition,id:'event/0/fear/0',faces:[1]}}]]),id)
      assert.equal(opened.kind,'resolved')
      assert.equal(opened.frame.battle.action,false)
      assert.ok(project(c,opened.frame,'b').status.has('Frightened'))
      let active=opened.frame
      for(const [step,action] of sequence.entries()){
        const strike=get(action).strike!
        const result=creatureAttack(c,active,active.revision,sight,{...move,action},{
          attack:{edition,id:'event/0/'+step+'/attack',faces:[15]},
          damage:strike.components.filter(v=>v.dice).map((v,i)=>({edition,id:'event/0/'+step+'/damage/'+i,
            faces:Array(v.dice!.count).fill(v.dice!.sides)}))})
        assert.equal(result.kind,'hit')
        assert.equal(result.frame.units.b.health.hp,active.units.b.health.hp-maxima.get(action)!)
        active=result.frame
      }
      assert.equal(active.series,undefined)
    }
    for(const [i,action] of sequence.entries()){
      const spec=get(action).strike!
      if(row.followOnHit){
        if(!i){
          const miss=creatureAttack(c,state,i,sight,{...move,start:id,action},{attack:{edition,id:'event/0/0/attack',faces:[1]}})
          assert.equal(miss.kind,'miss')
          assert(!miss.frame.series)
          assert.throws(()=>creatureAttack(c,state,i,sight,{...move,start:id,action:row.followOnHit!}),/BINDING/)
        }else assert.throws(()=>creatureAttack(c,state,i,sight,{...move,action,target:'a'}),/FOLLOW_TARGET/)
      }
      if(i===1&&state.units.c&&get(action).name==='Tail'){
        assert.throws(()=>creatureAttack(c,state,i,sight,{...move,action}),row.differentTargets?/SAME_TARGET/:/HELD_TARGET/)
        const attack={edition,id:'event/0/1/attack',faces:[15]}
        const damage=spec.components.filter(x=>x.dice).map((x,j)=>({edition,id:'event/0/1/damage/'+j,
          faces:Array(x.dice!.count).fill(x.dice!.sides)}))
        if(!modern) state.units.c.strengthSave=0
        const separate=creatureAttack(c,state,i,sight,{...move,action,target:'c'},{attack,damage,
          save:modern||row.differentTargets?undefined:{edition,id:'event/1/strength',faces:[15]}})
        assert.equal(separate.kind,'hit')
        if(!modern) assert.equal(project(c,separate.frame,'c').status.has('Prone'),!row.differentTargets)
        assert.equal(separate.frame.units.c.health.hp,800-maxima.get(action)!)
        assert.equal(separate.frame.units.b.health.hp,state.units.b.health.hp)
        assert.equal(separate.frame.series,undefined)
        state=separate.frame
        continue
      }
      if(spec.diminished) state.units.a.health.hp=401
      if(spec.requiresProne) state.units.b.effects.push({kind:'condition',owner:'a',source:action,
        id:spec.requiresProne,until:{kind:'permanent'}})
      const start=i===0?id:undefined
      const prone=project(c,state,'b').status.has('Prone')||project(c,state,'b').status.has('Restrained')
      const status=project(c,state,'b').status
      const critical=status.has('Paralyzed')
      const frenzy=get(String(row.data.parent)).creature!.traits.frenzy
      const woundedTarget=state.units.b.health.hp<800
      const priorRapier=modern&&i>0&&get(sequence[i-1]).name==='Rapier'&&get(String(row.data.parent)).name.startsWith('Pirate')
      const attack={edition,id:'event/0/'+i+'/attack',faces:priorRapier||prone||critical||status.has('Blinded')||spec.openingRound||spec.advantageAgainstWounded&&woundedTarget||frenzy&&woundedTarget&&(modern||spec.reach)?[15,2]:[15]}
      const ordinary=spec.components.filter(x=>x.dice).map((x,j)=>({edition,id:'event/0/'+i+'/damage/'+j,
        faces:Array(x.dice!.count).fill(x.dice!.sides)}))
      const damage=critical?ordinary.map(d=>({...d,faces:d.faces.concat(d.faces)})):ordinary.slice()
      const baseDamage=maxima.get(action)!
      const enhancedBite=modern&&prone&&get(action).name==='Bite'&&get(String(row.data.parent)).name==='Chimera'
      if(enhancedBite) damage[0]={...damage[0],faces:[6,6,6,6]}
      const expected=baseDamage+(enhancedBite?12:0)+(critical?ordinary.flatMap(d=>d.faces).reduce((a,b)=>a+b,0):0)
      assert.ok(Number.isInteger(expected))
      const rangedSeries=row.meleeSequence==='alternative'&&sequence===row.alternateSeries
      const dualBlade=!!row.extraBlade&&sequence.length===3
      const checks=(n:number,step=i)=>({
        active:{advantage:false,disadvantage:false,evidence:{edition,id:'event/'+step+'/initiator',faces:[n]}},
        passive:{advantage:false,disadvantage:false,modifier:0,evidence:{edition,id:'event/'+step+'/opponent',faces:[14]}}})
      const swing={...move,pull:spec.displacement?.strengthContest?checks(10):undefined,...(dualBlade&&i===0?{blade:{drawn:true,use:true}}:{}),...(spec.displacement?{displacement:{to:state.units.b.position,blocked:true}}:{}),energy:spec.energyChoice?'Lightning' as const:undefined,action,start,ranged:!rangedSeries&&(spec.reach||!spec.range)?undefined:{threatened:false}}
      if(!modern&&!row.multi&&get(String(row.data.parent)).name==='Goblin'&&spec.reach){
        const staged=structuredClone(state)
        staged.units.a.concealed={total:19,observers:['b']}
        const request=creatureAttack(c,staged,0,sight,swing)
        assert(request.kind==='attack'&&'select' in request.roll&&request.roll.select==='higher')
        const miss=creatureAttack(c,staged,0,sight,swing,{attack:{...attack,faces:[1,1]}})
        assert(miss.kind==='miss'&&!miss.frame.units.a.concealed)
        assert(staged.units.a.concealed)
        const hot=structuredClone(state)
        hot.units.b.statblock=index.names.azer.find(k=>!!get(k).creature)!
        const strike=creatureAttack(c,hot,0,sight,swing,{attack,damage})
        assert(strike.kind==='hit')
        assert.deepEqual(strike.frame.contact,{source:'b',target:'a'})
        assert.throws(()=>advance(strike.frame,0),/CONTACT_PENDING/)
        hiddenAttacks++
      }
      if(row.meleeSequence==='distinct'&&i===1)
        assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,action:sequence[0]}),/ACTION_BINDING/)
      if(spec.range&&spec.reach&&row.meleeSequence){
        if(i||row.meleeSequence!=='alternative')
          assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,ranged:rangedSeries?undefined:{threatened:false}}),/ACTION_BINDING/)
      }else if(spec.range&&spec.reach){
        const thrown=spec.rangedDamage?[{...damage[0],faces:[6]}]:damage
        const shot=creatureAttack(c,state,i,sight,{...swing,ranged:{threatened:false}},{attack,damage:thrown})
        assert.equal(shot.kind,'hit')
        assert.equal(shot.frame.units.b.health.hp,state.units.b.health.hp-(spec.rangedDamage?8:expected))
      }
      if(i===1&&row.alternateSeries){
        const forbidden=sequence===row.alternateSeries?row.multi!.flat()[0]:row.alternateSeries[0]
        assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,action:forbidden,displacement:undefined,ranged:row.meleeSequence==='alternative'?(rangedSeries?undefined:{threatened:false}):swing.ranged}),/BINDING/)
      }
      const hp=state.units.b.health.hp
      assert.equal(creatureAttack(c,state,i,sight,swing).kind,'attack')
      const venom=spec.venom
      const poison=spec.poisonRider?{poisonSave:{edition,id:attack.id.replace('/attack','/poison-save'),faces:[1]}}:venom?{poisonSave:{edition,id:attack.id.replace('/attack','/poison-save'),faces:[venom.dc-1]},
        poisonDamage:{edition,id:attack.id.replace('/attack','/poison-damage'),faces:Array(venom.count).fill(venom.sides)}}:{}
      const proof={attack,damage,...poison}
      if(get(String(row.data.parent)).creature!.traits.bloodied&&!row.multi){
        const hurt=structuredClone(state)
        hurt.units.a.health.hp=400
        const boosted=creatureAttack(c,hurt,i,sight,swing,{...proof,attack:{...attack,faces:[1,15]}})
        assert.equal(boosted.kind,'hit')
        assert.equal(boosted.frame.units.b.health.hp,hp-expected)
      }
      if(spec.alternateDamage&&!row.multi){
        const text=lines.slice(...row.span).join(' ')
        const bird=text.includes('Bloodied')
        const plus=text.includes(', plus ')
        for(const criticalHit of [false,true]){
          const repeat=criticalHit?2:1
          const trial=structuredClone(state)
          if(bird) trial.units.b.health.hp=400
          const boosted=bird?[[8]]:plus?[ordinary[0].faces,[4]]:[[6,6,6,6]]
          const dice=boosted.map((faces,j)=>({edition,id:'event/0/0/damage/'+j,faces:criticalHit?[...faces,...faces]:faces}))
          const face=criticalHit?20:15
          const out=creatureAttack(c,trial,0,sight,{...swing,advantage:!bird},{
            attack:{...attack,faces:bird?[face]:[1,face]},damage:dice})
          assert.equal(out.kind,'hit')
          const amount=bird?8*repeat+2:plus?(ordinary[0].faces[0]+4)*repeat+2:24*repeat+4
          assert.equal(out.frame.units.b.health.hp,trial.units.b.health.hp-amount)
        }
        const plain=creatureAttack(c,state,i,sight,{...swing,advantage:true,disadvantage:true},proof)
        assert.equal(plain.kind,'hit')
        assert.equal(plain.frame.units.b.health.hp,hp-expected)
      }
      if(spec.recharge===6){
        const shot=creatureAttack(c,state,i,sight,swing,proof)
        assert.equal(shot.kind,'hit')
        assert.equal(shot.frame.units.a.discharged,action)
        const other=advance(shot.frame,0,true)
        for(const face of [5,6]){
          const tx=new Transition(c,other,2)
          tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
          assert.equal(tx.get('a').discharged,face===5?action:undefined)
        }
      }
      if(spec.twoHanded&&(rangedSeries||dualBlade)) assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,twoHanded:true},proof),/GRIP/)
      if(spec.twoHanded&&!rangedSeries&&!dualBlade){
        const alternate=spec.twoHanded.dice!
        const both=creatureAttack(c,state,i,sight,{...swing,twoHanded:true},{attack,
          damage:[{...damage[0],faces:Array(alternate.count).fill(alternate.sides)},...damage.slice(1)]})
        assert.equal(both.kind,'hit')
        assert.equal(both.frame.units.b.health.hp,hp-expected-2*alternate.count)
        assert.equal(both.frame.battle.action,false)
        assert.throws(()=>creatureAttack(c,state,i,sight,swing,{attack,
          damage:[{...damage[0],faces:[alternate.sides]},...damage.slice(1)]}))
      }
      if(venom){
        assert.equal(creatureAttack(c,state,i,sight,swing,{attack,damage}).kind,'damage')
        const saved=creatureAttack(c,state,i,sight,swing,{...proof,
          poisonDamage:venom.negate?undefined:poison.poisonDamage,poisonSave:{...poison.poisonSave!,faces:[venom.dc]}})
        assert.equal(saved.kind,'hit')
        assert.equal(saved.frame.units.b.health.hp,hp-expected+venom.count*venom.sides/(venom.negate?1:2))
      }
      if(get(action).name==='Tail Spike'&&!row.multi){
        const shot=structuredClone(state)
        shot.units.a.spikesSpent=23
        const missed=creatureAttack(c,shot,0,sight,swing,{attack:{...attack,faces:[1]}})
        assert.equal(missed.kind,'miss')
        assert.equal(shot.units.a.spikesSpent,23)
        if(modern){
          assert.equal(missed.frame.units.a.spikesSpent,23)
          assert.equal(spec.spikes,undefined)
        }else{
          assert.equal(missed.frame.units.a.spikesSpent,24)
          const empty=next(missed.frame)
          const short=recoverPools(c,empty,empty.revision,'a','short')
          assert.throws(()=>creatureAttack(c,short,short.revision,sight,swing),/NO_SPIKES/)
          const full=recoverPools(c,empty,empty.revision,'a','long')
          assert.equal(creatureAttack(c,full,full.revision,sight,swing).kind,'attack')
          assert.equal(full.units.a.spikesSpent,undefined)
          verified.set(spec.spikes!.source,'recoverPools')
        }
      }
      if(spec.charge&&!spec.charge.legacy&&!row.multi){
        const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
        const feet=parseInt(text.split(' moved ')[1])
        const extra=/extra (\d+) \((\d+)d(\d+)\)/.exec(text)
        const replacement=/, or \d+ \((\d+)d(\d+)(?: \+ (\d+))?\)/.exec(text)
        const added=extra?Array(Number(extra[2])).fill(Number(extra[3])):[]
        const special=replacement?Array(Number(replacement[1])).fill(Number(replacement[2])):[...(damage[0]?.faces??[]),...added]
        const amount=replacement?special.length*Number(replacement[2])+Number(replacement[3]??0):
          expected+added.reduce((a,b)=>a+b,0)
        const run=(length:number,eligible:boolean,side=false,large=false)=>{
          const f=structuredClone(state)
          f.units.a.position=[-length-1,0,0]
          f.units.b.size=large?'Gargantuan':'Medium'
          const step=(frame:Frame,x:number,n:number)=>locomotion(c,frame,frame.revision,'a',
            {kind:'segment',feet:n,destination:[x,0,0],difficult:false})
          const mid=step(f,-length+4,5)
          const end=step(mid,-1,length-5)
          if(side) end.units.b.position=[-1,1,0]
          const followBite=eligible&&text.includes('one Bite attack')
          const result=creatureAttack(c,end,2,sight,{...swing,followBite},{attack:{...attack,id:'event/2/0/attack'},
            damage:(eligible?[{faces:special},...damage.slice(1)]:damage).map((d,j)=>({edition,id:'event/2/0/damage/'+j,faces:d.faces}))})
          assert.equal(result.kind,'hit')
          assert.equal(result.frame.units.b.health.hp,hp-(eligible?amount:expected))
          assert.equal(project(c,result.frame,'b').status.has('Prone'),eligible&&!!spec.prone)
          assert.equal(result.frame.run,undefined)
          if(followBite){
            const bite=spec.followBite!
            assert.equal(get(bite).name,'Bite')
            assert.deepEqual(result.frame.series?.remaining,[bite])
            assert.throws(()=>creatureAttack(c,result.frame,3,sight,{...move,action:bite,target:'a'}),/FOLLOW_TARGET/)
            const finish=creatureAttack(c,result.frame,3,sight,{...move,action:bite},{
              attack:{edition,id:'event/2/1/attack',faces:[1,15]},
              damage:[{edition,id:'event/2/1/damage/0',faces:[10,10]}]})
            assert.equal(finish.kind,'hit')
            assert.equal(finish.frame.units.b.health.hp,hp-amount-24)
            assert.equal(finish.frame.series,undefined)
          }
          if(text.includes('Recharge')){
            assert.equal(result.frame.units.a.discharged,id)
            const other=advance(result.frame,0,true)
            for(const face of [4,5,6]){
              const tx=new Transition(c,other,4)
              tx.advance(6,true,{edition,id:'event/4/recharge',faces:[face]})
              if(face===4) assert.throws(()=>creatureAttack(c,tx.frame,5,sight,swing),/RECHARGE/)
              else assert.equal(creatureAttack(c,tx.frame,5,sight,swing).kind,'attack')
            }
          }
        }
        run(feet,true)
        run(feet-1,false)
        run(feet,false,true)
        if(spec.prone) run(feet,false,false,true)
      }
      if(spec.formDamage){
        const smaller=get(action).name==='Glaive'
        const die=smaller?10:get(action).name==='Javelin'?6:8
        const shifted=structuredClone(state)
        shifted.units.a.size='Medium'
        const alt=creatureAttack(c,shifted,i,{...sight,enlarged:()=>true},swing,{attack,
          damage:[{...damage[0],faces:smaller?[die]:[die,die]}]})
        assert.equal(alt.kind,'hit')
        assert.equal(alt.frame.units.b.health.hp,hp-(smaller?14:2*die+2))
        assert.equal(shifted.units.b.health.hp,hp)
      }
      if(spec.displacement?.onFailedSave&&!row.multi){
        const away=structuredClone(state)
        away.units.b.position=[1,0,0]
        away.units.b.strengthSave=0
        const go=(x:number,face:number)=>creatureAttack(c,away,0,sight,
          {...swing,displacement:{to:[x,0,0],blocked:false}},
          {...proof,save:{edition,id:'event/0/strength',faces:[face]}})
        for(const [x,face,end] of [[11,19,11],[11,20,1],[1,19,1]]){
          const hit=go(x,face)
          assert.equal(hit.kind,'hit')
          assert.deepEqual(hit.frame.units.b.position,[end,0,0])
          assert.equal(project(c,hit.frame,'b').status.has('Prone'),face<20)
        }
        assert.throws(()=>go(12,19),/DISPLACEMENT/)
        assert.throws(()=>go(0,19),/DISPLACEMENT/)
        assert.deepEqual(away.units.b.position,[1,0,0])
      }else if(spec.displacement?.strengthContest&&!row.multi){
        const away=structuredClone(state)
        away.units.b.position=[20,0,0]
        const hook={...swing,ranged:{threatened:false},displacement:{to:[0,0,0] as const,blocked:false}}
        const tug=(n:number)=>creatureAttack(c,away,0,sight,{...hook,pull:checks(n)},proof)
        for(const n of [9,10,11]){
          const done=tug(n)
          assert.equal(done.kind,'hit')
          assert.equal(done.frame.units.b.health.hp,784)
          assert.deepEqual(done.frame.units.b.position,[n>10?0:20,0,0])
        }
        const pending=checks(11)
        assert.equal(creatureAttack(c,away,0,sight,{...hook,pull:{...pending,
          active:{...pending.active,evidence:undefined}}},proof).kind,'roll')
        assert.deepEqual(away.units.b.position,[20,0,0])
        away.units.b.size='Gargantuan'
        const giant=creatureAttack(c,away,0,sight,{...hook,pull:undefined},proof)
        assert.equal(giant.kind,'hit')
        assert.deepEqual(giant.frame.units.b.position,[20,0,0])
      }else if(spec.displacement&&!row.multi){
        const pull=['Charged Tendril','Harpoon','Flame Whip'].includes(get(action).name)
        const away=structuredClone(state)
        const start=pull?5:1
        away.units.b.position=[start,0,0]
        const go=(x:number,y=0)=>creatureAttack(c,away,0,sight,{...swing,displacement:{to:[x,y,0],blocked:false}},proof)
        const x=pull?0:11
        const shifted=go(x)
        assert.equal(shifted.kind,'hit')
        assert.deepEqual(shifted.frame.units.b.position,[x,0,0])
        assert.deepEqual(away.units.b.position,[start,0,0])
        assert.throws(()=>go(1,1),/DISPLACEMENT/)
        assert.throws(()=>go(pull?6:0),/DISPLACEMENT/)
        assert.throws(()=>go(40),/DISPLACEMENT/)
        if(get(action).name==='Charged Tendril') assert.throws(()=>go(2),/DISPLACEMENT/)
        away.units.b.size='Gargantuan'
        const large=go(x)
        assert.equal(large.kind,'hit')
        assert.deepEqual(large.frame.units.b.position,[get(action).name==='Hammer Throw'?x:start,0,0])
      }
      if(spec.prone&&!spec.charge&&!prone){
        state.units.b.size='Tiny'
        state.units.b.strengthSave=0
        if(spec.prone.kind==='save'){
          if(spec.prone.max){
            const larger=structuredClone(state)
            larger.units.b.size='Large'
            const safe=creatureAttack(c,larger,i,sight,swing,proof)
            assert.equal(safe.kind,'hit')
            assert(!project(c,safe.frame,'b').status.has('Prone'))
          }
          assert.equal(creatureAttack(c,state,i,sight,swing,proof).kind,'save')
          const saved=creatureAttack(c,state,i,sight,swing,{...proof,
            save:{edition,id:'event/'+i+'/strength',faces:[spec.prone.dc]}})
          assert.equal(saved.kind,'hit')
          assert.equal(project(c,saved.frame,'b').status.has('Prone'),false)
        }else{
          const large=structuredClone(state)
          large.units.b.size='Gargantuan'
          const tall=creatureAttack(c,large,i,sight,swing,proof)
          assert.equal(tall.kind,'hit')
          assert.equal(project(c,tall.frame,'b').status.has('Prone'),false)
        }
      }
      if(spec.diminished){
        const half=structuredClone(state)
        half.units.a.health.hp=400
        const weak=spec.diminished.dice!
        const reduced=creatureAttack(c,half,i,sight,swing,{attack,...poison,damage:[
          {...damage[0],faces:Array(weak.count).fill(weak.sides)},...damage.slice(1)]})
        assert.equal(reduced.kind,'hit')
        assert.equal(reduced.frame.units.b.health.hp,hp-(venom?venom.count*venom.sides:0)-weak.count*weak.sides-weak.modifier-(damage.length===2?18:0))
      }
      if(spec.advantageOnHold||spec.openingRound){
        const trial=structuredClone(state)
        if(spec.advantageOnHold){
          trial.units.b.effects.push({kind:'condition',owner:'a',source:action,id:spec.advantageOnHold,
            hold:{key:'held',dc:12,reach:10},until:{kind:'permanent'}})
        }else trial.battle.round=2
        const extraDie=spec.components[0].heldCount!==undefined
        const alternate=creatureAttack(c,trial,i,sight,swing,{damage:extraDie?
          [{...damage[0],faces:[8,8]},damage[1]]:damage,
          attack:{...attack,faces:spec.openingRound?[15]:[1,15]}})
        assert.equal(alternate.kind,'hit')
        assert.equal(alternate.frame.units.b.health.hp,hp-expected-(extraDie?8:0))
      }
      if(spec.lycanthropy){
        const animal=get(String(row.data.parent)).name.toLowerCase().slice(4)
        const dc=new Map([['bear',14],['boar',12],['rat',11],['tiger',13],['wolf',12]]).get(animal)!
        assert.deepEqual(spec.lycanthropy,{animal,dc})
        const world={...sight,humanoid:()=>true}
        assert.throws(()=>creatureAttack(c,state,i,sight,swing,proof),/CREATURE_TYPE/)
        assert.equal(creatureAttack(c,state,i,world,swing,proof).kind,'save')
        for(const face of [dc-1,dc]){
          const resolved=creatureAttack(c,state,i,world,swing,{...proof,save:{edition,id:'event/'+i+'/lycanthropy',faces:[face]}})
          assert.equal(resolved.kind,'hit')
          const curses=resolved.frame.units.b.effects.filter(e=>e.kind==='lycanthropy')
          assert.deepEqual(curses,face===dc?[]:[{kind:'lycanthropy',animal,source:action,owner:'a',until:{kind:'permanent'}}])
          assert.equal(resolved.frame.units.b.health.hp,hp-expected)
        }
        assert.equal(state.units.b.health.hp,hp)
      }
      const landed=creatureAttack(c,state,i,{...sight,humanoid:()=>false},swing,{...proof,
        save:spec.prone?.kind==='save'?{edition,id:'event/'+i+'/strength',faces:[spec.prone.dc-1]}:undefined})
      assert.equal(landed.kind,'hit')
      if(spec.momentum){
        const {a,b}=structuredClone(landed.frame.units)
        assert(nextAttack(a,b,'b').advantage)
        assert(!nextAttack(a,b,'b').advantage)
        assert(!advance(landed.frame,0,true).units.a.effects.some(e=>e.kind==='momentum'))
      }
      if(!row.multi&&(spec.underwaterFire||get(action).name==='Burn')){
        const wet=creatureAttack(c,state,i,sight,{...swing,submerged:true},proof)
        assert.equal(wet.kind,'hit')
        const fire=spec.underwaterFire?12:15
        assert.equal(wet.frame.units.b.health.hp,hp-expected+(spec.underwaterFire?0:Math.ceil(fire/2)))
        const resistant=creatureAttack(c,state,i,sight,{...swing,submerged:true,
          defenses:{...defenses,Fire:{resistant:true,vulnerable:false,immune:false}}},proof)
        assert.equal(resistant.kind,'hit')
        assert.equal(resistant.frame.units.b.health.hp,hp-expected+Math.ceil(fire/2))
      }
      if(get(action).name==='Touch'&&spec.ignition){
        if(modern) assert(landed.frame.units.b.burning)
        else{
          const elemental=get(String(row.data.parent)).name==='Fire Elemental'
          const f=elemental?landed.frame:advance(landed.frame,0,true)
          const tr=new Transition(c,f,f.revision)
          const tick={submerged:false,defenses:{immune:false,vulnerable:false,resistant:false},
            proof:{edition,id:tr.id+(elemental?'/ongoing/b':'/magmin/b'),faces:[6]}}
          tr.advance(0,true,undefined,[],undefined,elemental?{elementalFire:tick}:{magminFire:tick})
          assert.equal(tr.get('b').health.hp,f.units.b.health.hp-6)
        }
      }
      if(get(action).name==='Burn'&&modern) assert(landed.frame.units.b.burning)
      if(spec.poisonRider&&!row.multi){
        const dc=Number(lines.slice(...row.span).join(' ').split('DC ')[1].split(' ')[0])
        const safe=creatureAttack(c,state,i,sight,swing,{...proof,poisonSave:{...poison.poisonSave!,faces:[dc]}})
        assert.equal(safe.kind,'hit')
        assert.equal(safe.frame.units.b.health.hp,hp-expected)
        assert(!project(c,safe.frame,'b').status.has('Poisoned'))
        assert(project(c,landed.frame,'b').status.has('Poisoned'))
        const permanent=get(action).name==='Longbow'
        assert.equal(project(c,advance(landed.frame,60),'b').status.has('Poisoned'),permanent)
        if(!permanent){
          const turn=advance(landed.frame,0,true)
          const tx=new Transition(c,turn,2)
          tx.advance(6,true,undefined,[{edition,id:'event/2/end/0',faces:[dc]}])
          assert(!tx.view('b').status.has('Poisoned'))
        }
      }
      if(spec.venom?.condition){
        assert(project(c,landed.frame,'b').status.has('Poisoned'))
        const turn=advance(landed.frame,0,true)
        for(const n of [null,9,10]){
          const tx=new Transition(c,turn,2)
          tx.advance(6,true,undefined,[n===null?null:{edition,id:'event/2/end/0',faces:[n]}])
          assert.equal(tx.view('b').status.has('Poisoned'),n!==10)
        }
        assert(!project(c,advance(turn,60),'b').status.has('Poisoned'))
      }
      if(spec.timed&&!row.multi){
        const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
        const view=project(c,landed.frame,'b')
        const names=text.match(/Poisoned|Frightened|Charmed|Paralyzed|Incapacitated|Blinded|Deafened/g)??[]
        for(const name of names) assert.ok(view.status.has(name))
        if(text.includes('Reactions')) assert.ok(view.noReaction)
        if(text.includes('Speed')) assert.equal(view.speed,text.includes('10 feet until')?20:0)
        const owner=text.includes('of its next turn')?'b':'a'
        const phase=text.includes('the start')?'start':'end'
        if(text.includes('can’t regain')){
          const trial=new Transition(c,landed.frame,landed.frame.revision)
          const hp=trial.get('b').health.hp
          trial.heal('b',1)
          assert.equal(trial.get('b').health.hp,hp)
          trial.get('b').effects=trial.get('b').effects.filter(e=>e.source!==action)
          trial.heal('b',1)
          assert.equal(trial.get('b').health.hp,hp+1)
        }
        if(text.includes('next attack roll')){
          const {a,b}=structuredClone(landed.frame.units)
          const marked=text.includes('made against')
          const consume=()=>marked?nextAttack(a,b,'b'):nextAttack(b,a,'a')
          assert.deepEqual(consume(),{advantage:marked,disadvantage:!marked})
          assert.deepEqual(consume(),{advantage:false,disadvantage:false})
        }
        const active=(f:Frame)=>f.units.b.effects.some(e=>e.source===action)
        // Isolate timed attack riders behind total cover at turn boundaries.
        const endRider=(state:Frame)=>{
          const tr=new Transition(c,state,state.revision)
          const block=state.units.a.statblock!
          tr.advance(0,true,undefined,[],undefined,get(block).creature?.traits.fireAura?
            {aura:{clear:()=>false,targets:new Map()}}:{})
          return tr.frame
        }
        const targetTurn=endRider(landed.frame)
        assert.ok(active(targetTurn))
        const again=advance(targetTurn,0,true)
        assert.equal(active(again),owner==='a'&&phase==='end')
        assert.equal(active(endRider(again)),false)
      }
      if(spec.prone&&!spec.charge) assert.ok(project(c,landed.frame,'b').status.has('Prone'))
      if(spec.grapple&&!row.multi){
        const {dc,reach}={dc:spec.grapple.dc,reach:spec.reach}
        const held=landed.frame
        assert.equal(project(c,held,'b').speed,0)
        assert.equal(project(c,held,'b').status.has('Restrained'),!!spec.grapple.restrained)
        const description=lines.slice(...get(action).span).join(' ').replaceAll('- ','')
        if(description.includes('can’t teleport')){
          assert.throws(()=>checkDestination(new Transition(c,held,1),'b','b',[10,0,0],30,
            {...sight,vacant:()=>true}),/HELD_TARGET/)
        }
        if(description.includes('can’t be targeted')){
          const parent=get(String(row.data.parent))
          const tail=(parent.data.parts as string[]).find(k=>get(k).name==='Tail')!
          const again=next(held)
          assert.throws(()=>creatureAttack(c,again,again.revision,sight,{...move,start:tail,action:tail}),/HELD_TARGET/)
        }
        const released=endHold(c,held,1,'a','b','event/0')
        assert.equal(released.kind,'released')
        assert.equal(project(c,released.frame,'b').speed,30)
        assert.equal(project(c,released.frame,'b').status.has('Restrained'),false)
        assert.throws(()=>endHold(c,held,1,'b','b','event/0'),/HOLD/)
        const turn=advance(held,0,true)
        for(const n of [9,10]){
          const attempt=endHold(c,turn,2,'b','b','event/0',{skill:'Athletics',modifier:dc-10,
            advantage:false,disadvantage:false,evidence:{edition,id:'event/2/escape',faces:spec.grapple.escapeDisadvantage?[20,n]:[n]}})
          assert.ok(attempt.frame)
          assert.equal(attempt.frame.battle.action,false)
          assert.equal(project(c,attempt.frame,'b').speed,n===9?0:30)
        }
        const full=structuredClone(state)
        for(let slot=0;slot<spec.grapple.parts;slot++){
          const key='held'+slot
          full.units[key]=structuredClone(held.units.b)
          full.battle.actors.push({...full.battle.actors[1],id:key})
        }
        assert.throws(()=>creatureAttack(c,full,0,sight,swing),/OCCUPIED_GRIP/)
        full.units.held0.effects=[]
        assert.equal(creatureAttack(c,full,0,sight,swing).kind,'attack')
        const dragged=locomotion(c,held,1,'a',{kind:'segment',feet:5,destination:[5,0,0],difficult:false,drag:'b'})
        assert.equal(dragged.battle.spent,modern?10:5)
        const limit=held.units.a.speed/2
        const haul=(feet:number)=>locomotion(c,held,1,'a',{kind:'segment',feet,destination:[feet,0,0],difficult:false,drag:'b'})
        assert.equal(haul(limit).units.b.position[0],limit)
        assert.throws(()=>haul(limit+1),/MOVEMENT/)
        assert.equal(dragged.units.b.position[0],5)
        assert.equal(project(c,dragged,'b').speed,0)
        const departing=structuredClone(held)
        departing.units.a.speed=Math.max(reach+1,departing.units.a.speed)
        const away=locomotion(c,departing,1,'a',{kind:'segment',feet:reach+1,destination:[reach+1,0,0],difficult:false})
        assert.equal(project(c,away,'b').speed,30)
        const collapse=new Transition(c,held,1)
        collapse.hit('a',30,false)
        assert.equal(collapse.view('b').speed,30)
        const big=structuredClone(state)
        big.units.b.size='Gargantuan'
        const unaffected=creatureAttack(c,big,i,sight,swing,proof)
        assert.equal(unaffected.kind,'hit')
        assert.equal(project(c,unaffected.frame,'b').speed,spec.grapple.max==='Gargantuan'?0:30)
      }
      assert.equal(landed.frame.battle.action,false)
      assert.equal(landed.frame.units.b.health.hp,hp-expected)
      const sharedBite=i===0&&row.alternateSeries?.[0]===action&&row.multi?.[0]===action
      if(sharedBite) assert.deepEqual(landed.frame.series?.alternative,row.alternateSeries!.slice(1))
      assert.equal(landed.frame.series?.remaining.length??0,sharedBite?2:sequence.length-i-1)
      assert.equal(state.units.b.health.hp,hp)
      if(!spec.creatureOnly&&!(i&&row.followOnHit)){
        const scenery={...state,objects:{wall:{flammable:false,burning:false,carriedOrWorn:false,hp:800,threshold:0,armor:1,position:[0,0,0] as const}}}
        if(spec.grapple?.parts===1&&state.units.b.effects.some(e=>e.source===action&&e.kind==='condition'&&e.hold)){
          assert.throws(()=>creatureAttack(c,scenery,i,sight,{...swing,target:'wall'}),/OCCUPIED_GRIP/)
          state=landed.frame
          continue
        }
        const objectHit=creatureAttack(c,scenery,i,sight,{...swing,target:'wall'},{attack:{...attack,faces:priorRapier||spec.openingRound?[15,2]:[15]},damage:ordinary})
        assert.equal(objectHit.kind,'hit')
        const siege=get(String(row.data.parent)).creature!.traits.siege
        assert.equal(objectHit.frame.objects!.wall.hp,800-(baseDamage-(venom?venom.count*venom.sides:0))*(siege?2:1))
        assert.equal(scenery.objects.wall.hp,800)
        assert.equal(objectHit.frame.objects!.wall.burning,false)
        if(get(action).name==='Hammer Throw'&&modern){
          const shifted=creatureAttack(c,scenery,i,sight,{...swing,target:'wall',displacement:{to:[15,0,0],blocked:false}},{attack,damage})
          assert.equal(shifted.kind,'hit')
          assert.deepEqual(shifted.frame.objects!.wall.position,[15,0,0])
          assert.deepEqual(scenery.objects.wall.position,[0,0,0])
        }
        if(spec.ignite){
          scenery.objects.wall.flammable=true
          for(const carriedOrWorn of [true,false]){
            scenery.objects.wall.carriedOrWorn=carriedOrWorn
            const lit=creatureAttack(c,scenery,i,sight,{...swing,target:'wall'},{attack,damage})
            assert.equal(lit.kind,'hit')
            if(!modern&&get(action).name==='Touch'){
              const elemental=get(String(row.data.parent)).name==='Fire Elemental'
              const phase=elemental?'start':'end'
              const frame=lit.frame
              const rev=frame.revision
              const proof={edition,id:'event/'+rev+'/burning/wall/'+phase,faces:[6]}
              const scorched=burnObject(c,frame,rev,'wall',proof,phase)
              assert.equal(scorched.objects!.wall.hp,frame.objects!.wall.hp-6)
              assert.throws(()=>burnObject(c,frame,rev,'wall',proof,elemental?'end':'start'),/BURNING_OBJECT/)
            }else assert.equal(lit.frame.objects!.wall.burning,get(action).name==='Burn'||!carriedOrWorn)
            assert.equal(scenery.objects.wall.burning,false)
          }
          const miss=creatureAttack(c,scenery,i,sight,{...swing,target:'wall'},{attack:{...attack,faces:[1]}})
          assert.equal(miss.kind,'miss')
          assert.equal(miss.frame.objects!.wall.burning,false)
        }
      }
      if(!interrupted&&i===0&&row.multi&&!row.followOnHit){
        const trial=structuredClone(state)
        trial.units.b.armor=15+spec.modifier
        const denied=creatureAttack(c,trial,i,sight,swing,{attack},shield)
        assert.equal(denied.kind,'miss')
        assert.equal(denied.frame.units.b.health.hp,hp)
        assert.equal(denied.frame.series!.remaining.length,sequence.length-1)
        assert.equal(denied.frame.battle.actors[1].reactionUsed,true)
        assert.equal(denied.frame.units.b.resources.spent.spell[0],1)
        assert.throws(()=>creatureAttack(c,denied.frame,1,sight,swing),/SERIES/)
        assert.equal(advance(denied.frame,0,true).series,undefined)
        interrupted=true
      }
      state=landed.frame
    }
    assert.throws(()=>creatureAttack(c,state,state.revision,sight,{...move,action:sequence[0]}),/SERIES/)
    verified.set(id,'creatureAttack')
  }
  assert.ok(interrupted)
  const player=structuredClone(base)
  for(const name of areas){
    const fireball=name==='Fireball',death=name==='Circle of Death'
    const sphere=fireball||death
    const rank=death?7:name==='Burning Hands'?2:4
    const count=death?10:name==='Burning Hands'?4:9
    const sides=death&&modern?8:6
    const start=structuredClone(base)
    start.units.a.resources.material='specific'
    start.units.b.position=[sphere?130:10,0,0]
    const wall={position:start.units.b.position,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
    start.objects={wall,worn:{...wall,carriedOrWorn:true}}
    const intent={...cmd(name,rank),dc:15,aim:[sphere?120:1,0,0] as const}
    const geometry={...sight,aroundCorners:()=>true}
    const response={modifier:4,cover:0 as const,advantage:false,disadvantage:false,
      defenses:{resistant:false,immune:false,vulnerable:false}}
    const use=(face?:number,dice=false)=>areaSpell(c,start,0,intent,geometry,
      new Map([['b',{...response,save:face?{edition,id:'event/0/save/0',faces:[face]}:undefined}]]),
      dice?{edition,id:'event/0/damage',faces:Array(count).fill(1)}:undefined)
    assert.equal(use().kind,'saves')
    assert.equal(use(11).kind,'damage')
    for(const n of [10,11]){
      const done=use(n,true)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,30-(n===10?count:Math.floor(count/2)))
      assert.equal(done.frame.units.a.resources.spent.spell[rank-1],1)
      assert.equal(done.frame.objects!.wall.burning,!death&&(name!=='Lightning Bolt'||!modern))
      assert.equal(done.frame.objects!.worn.burning,false)
    }
    if(name==='Lightning Bolt'){
      start.units.b.statblock=index.names['shambling mound'].find(id=>!!get(id).creature)!
      for(const face of [1,20]){
        const outcome=use(face,true)
        assert.equal(outcome.kind,'resolved')
        assert.equal(outcome.frame.units.b.health.hp,face===1?39:34)
      }
      delete start.units.b.statblock
    }
    if(fireball){
      const assassin=index.category.statblock.find(id=>get(id).name==='Assassin')!
      start.units.b.statblock=assassin
      for(const face of [1,20]){
        const result=use(face,true)
        assert.equal(result.kind,'resolved')
        assert.equal(result.frame.units.b.health.hp,face===1?30-Math.floor(count/2):30)
      }
      delete start.units.b.statblock
    }
    const group=structuredClone(start)
    group.units.a.health.hp=800
    group.units.b.health.hp=800
    group.units.b.position=[3,0,0]
    const both=areaSpell(c,group,0,{...intent,aim:[1,0,0],includeOrigin:sphere?undefined:true},geometry,
      new Map(['a','b'].map((id,i)=>[id,{...response,save:{edition,id:'event/0/save/'+i,faces:[10+i]}}])),
      {edition,id:'event/0/damage',faces:Array(count).fill(sides)})
    assert.equal(both.kind,'resolved')
    assert.equal(both.frame.units.a.health.hp,800-count*sides)
    assert.equal(both.frame.units.b.health.hp,800-count*sides/2)
    assert.equal(start.objects.wall.burning,false)
    assert.equal(start.units.a.resources.spent.spell[rank-1],0)
    if(sphere) assert.throws(()=>areaSpell(c,start,0,{...intent,aim:[151,0,0]},geometry,new Map()),/CENTER/)
    if(fireball&&!modern) assert.throws(()=>areaSpell(c,start,0,intent,sight,new Map()),/SPREAD/)
  }
  for(const name of ['Shatter','Cone of Cold']){
    const shatter=name==='Shatter',rank=shatter?3:6,count=shatter?4:9
    const intent={...cmd(name,rank),dc:15,aim:[shatter?60:1,0,0] as const}
    const start=structuredClone(base)
    start.units.b.position=[shatter?70:60,0,0]
    start.units.b.type='construct'
    const wall={position:start.units.b.position,armor:10,hp:40,threshold:0,flammable:false,
      carriedOrWorn:false,burning:false,magical:false}
    start.objects={wall,worn:{...wall,carriedOrWorn:true},magic:{...wall,magical:true},tough:{...wall,threshold:33}}
    const roll={edition,id:'event/0/damage',faces:Array(count).fill(8)}
    const cast=(faces:number[],inorganic?:boolean)=>areaSpell(c,start,0,intent,sight,
      new Map([['b',{modifier:0,cover:0,advantage:false,disadvantage:false,inorganic,
        defenses:{resistant:false,immune:false,vulnerable:false},save:{edition,id:'event/0/save/0',faces}}]]),roll)
    const result=cast(shatter?[15,14]:[14],true)
    assert(result.kind==='resolved')
    assert.equal(result.frame.units.b.health.hp,0)
    assert.equal(result.frame.objects!.wall.hp,shatter?8:40)
    for(const id of ['worn','magic','tough']) assert.equal(result.frame.objects![id].hp,40)
    assert.equal(start.objects.wall.hp,40)
    assert.equal(result.frame.units.a.resources.spent.spell[rank-1],1)
    if(shatter){
      if(!modern) assert.throws(()=>cast([14]),/MATERIAL_RULING/)
      const saved=cast(modern?[15,16]:[15],false)
      assert(saved.kind==='resolved')
      assert.equal(saved.frame.units.b.health.hp,14)
      start.units.b.position=[71,0,0]
      const only=areaSpell(c,start,0,intent,sight,new Map(),roll)
      assert(only.kind==='resolved'&&only.frame.objects!.wall.hp===8)
      assert.throws(()=>areaSpell(c,start,0,{...intent,aim:[61,0,0]},sight,new Map()),/CENTER/)
    }else{
      assert(!result.frame.units.b.frozenStatue)
      start.units.b.health.maximum=30
      const killed=cast([14])
      assert(killed.kind==='resolved'&&killed.frame.units.b.frozenStatue)
      assert.throws(()=>thaw(c,killed.frame,1,'b',spell('Shatter').id))
      const melted=thaw(c,killed.frame,1,'b',intent.spell)
      assert(!melted.units.b.frozenStatue&&melted.units.b.health.status==='dead')
      const dying=cast([15])
      assert(dying.kind==='resolved'&&!dying.frame.units.b.frozenStatue)
    }
    verified.set(intent.spell,'areaSpell')
  }
  const scores={Strength:16,Dexterity:10,Constitution:14,Intelligence:10,Wisdom:10,Charisma:10}
  const choice={classId:index.progression['fighter:class'][0],hp:'fixed' as const}
  player.units.a.hero={training:{edition,source:index.source,scores,choices:Array(5).fill(choice)},
    maximum:{Strength:20,Dexterity:20,Constitution:20,Intelligence:20,Wisdom:20,Charisma:20},
    spent:{wind:0,surge:0,indomitable:0,lastSurgeTurn:null},doses:[],books:{},bottles:{}}
  const evidence={edition,id:'event/0',faces:[7]}
  const book=structuredClone(player)
  verifyRest(c,player)
  verifyMelee(c,player,sight)
  verifyPotions(c,player,sight,verified)
  verifyStyles(c,player,sight,verified)
  verifyMasteries(c,player,sight,next,verified)
  verifyNet(c,player,sight,next)
  verifyRanged(c,player,sight)
  verifyBerries(c,base,player,cmd('Goodberry'))
  verifyNeeds(c,player)
  for(const key of ['food','water',...modern?['foodTable','waterTable']:['food and water']]){
    const ids=index.progression['needs:'+key]
    assert.equal(ids.length,1)
    verified.set(ids[0],key.endsWith('Table')?'dailyNeeds':'provision')
  }
  verifySorcery(c,player,sight,spell('False Life').id)
  for(const name of ['creation','Font of Magic','Sorcerous Restoration']){
    const ids=index.progression['sorcery:'+name]
    assert.equal(ids.length,1)
    verified.set(ids[0],name==='Sorcerous Restoration'?'restoreSorcery':'flexibleCasting')
  }
  const path={mode:'Climbing' as const,destination:[0,0,10] as const,feet:10,difficult:false,
    specialSpeed:null,requiresAdhesion:false,check:null}
  const wallPath={...path,requiresAdhesion:true}
  assert.throws(()=>traverse(c,player,0,'a',wallPath),/SURFACE/)
  const gearItem=(name:string)=>({owner:'a',instance:name,item:index.names[name].find(id=>!!index.items[id])!})
  for(const movingSilently of [true,false]){
    const worn=[gearItem('boots of elvenkind')]
    const {silentFootsteps,result}=stealth(c,player,'a',{worn,bonds:[],slippery:false},
      {id:'hide',training:'none',movingSilently,advantage:false,disadvantage:false,fearVisible:false,
        target:15,jack:false,reliable:false},{id:'hide',edition,faces:modern||movingSilently?[3,15]:[3]})
    assert.ok(silentFootsteps)
    assert.ok(typeof result==='object'&&'success' in result)
    assert.equal(result.success,modern||movingSilently)
  }
  const manta=gearItem('cloak of the manta ray')
  const cloak={worn:[manta],bonds:modern?[manta]:[],slippery:false}
  const hood=(frame:Frame,up:boolean)=>cloakHood(c,frame,frame.revision,'a',cloak,manta.instance,up)
  if(modern) assert.throws(()=>hood(player,true),/HOOD/)
  assert(!travelBenefits(c,player,'a',{...cloak,bonds:[]}).underwater)
  const equipped=modern?player:hood(player,true)
  assert(travelBenefits(c,equipped,'a',cloak).underwater)
  assert(!travelBenefits(c,equipped,'a',{...cloak,worn:[]}).underwater)
  const mantaSwim=traverse(c,equipped,equipped.revision,'a',{...path,mode:'Swimming',gear:cloak,feet:60,destination:[0,60,0]})
  assert.equal(mantaSwim.frame!.battle.spent,60)
  if(!modern){
    assert(!equipped.battle.action)
    assert.throws(()=>hood(equipped,false),/ACTION/)
    assert(!travelBenefits(c,hood(next(equipped),false),'a',cloak).underwater)
  }
  const cape=gearItem('cloak of elvenkind')
  const disguise={worn:[cape],bonds:[cape],slippery:false}
  const raised=modern?player:cloakHood(c,player,0,'a',disguise,cape.instance,true)
  const lenses={...gearItem('eyes of the eagle'),owner:'b'}
  const eyes={worn:[lenses],bonds:modern?[]:[lenses],slippery:false}
  const bare={worn:[],bonds:[],slippery:false}
  const skill={id:'look',training:'none' as const,fearVisible:false,target:10,advantage:false,
    disadvantage:false,jack:false,reliable:false}
  const crossing={...path,mode:'LiquidSurface' as const,destination:[0,10,0] as const}
  assert.throws(()=>traverse(c,player,0,'a',crossing),/LIQUID/)
  if(!modern){
    const gear={...bare,worn:[gearItem('ring of water walking')]}
    assert(travelBenefits(c,player,'a',gear).liquidSurface)
    for(const difficult of [true,false]){
      const moved=traverse(c,player,0,'a',{...crossing,gear,difficult})
      assert.equal(moved.frame!.battle.spent,difficult?20:10)
      assert.deepEqual(moved.frame!.units.a.position,crossing.destination)
    }
    assert.throws(()=>traverse(c,player,0,'a',{...crossing,gear,specialSpeed:60}),/LIQUID/)
  }else assert(!Object.values(index.items).some(spec=>spec.kind==='liquidSurface'))
  const minute={...bare,worn:[gearItem('eyes of minute seeing')]}
  const near=travelBenefits(c,player,'a',minute)
  assert.equal(near.near,1)
  assert.equal(near.darkvision,Math.max(Number(modern),travelBenefits(c,player,'a',bare).darkvision))
  assert.throws(()=>travelBenefits(c,player,'a',{...minute,worn:[...minute.worn,gearItem('goggles of night')]}),/EYEWEAR/)
  for(const subject of ['area','object','other','none'] as const) for(const sight of [true,false]) for(const feet of [1,1.01]){
    const result=gearCheck(c,player,'a',minute,{skill:'Investigation',feet,sight,subject},skill)
    assert(typeof result==='object'&&'select' in result)
    const advantage=feet===1&&(modern?subject!=='none':sight&&['area','object'].includes(subject))
    assert.equal(result.select,advantage?'higher':'single')
  }
  if(modern){
    const gloves={...bare,worn:[gearItem('gloves of thievery')]}
    assert.equal(travelBenefits(c,player,'a',gloves).concealedGloves,gloves.worn[0].instance)
    assert.throws(()=>travelBenefits(c,player,'a',{...gloves,worn:[...gloves.worn,gearItem('gloves of swimming and climbing')]}),/HANDWEAR/)
    const attempt=(gear:typeof gloves)=>gearCheck(c,player,'a',gear,{skill:'Sleight of Hand',sight:false},skill,
      {edition,id:'look',faces:[10]})
    const base=attempt(bare),boost=attempt(gloves)
    assert(typeof base==='object'&&typeof boost==='object'&&'total' in base&&'total' in boost)
    assert(base.total!==undefined)
    assert.equal(boost.total,base.total+5)
  }else assert(!index.names['gloves of thievery'])
  for(const hiding of [true,false]){
    const hide=stealth(c,raised,'a',disguise,{...skill,movingSilently:false,hiding})
    assert(typeof hide.result==='object'&&'select' in hide.result)
    assert.equal(hide.result.select,modern||hiding?'higher':'single')
  }
  assert.equal(travelBenefits(c,player,'a',disguise).camouflage,modern)
  assert(!travelBenefits(c,raised,'a',{...disguise,bonds:[]}).camouflage)
  const observed=structuredClone(raised)
  observed.units.b.hero=structuredClone(player.units.a.hero)
  const look=(sight:boolean,lens:boolean,hidden:boolean,clear=true,size=2)=>perceive(c,observed,'b',lens?eyes:bare,
    {actor:'a',gear:hidden?disguise:bare},{...skill,sense:sight?'sight':'hearing',clear,size})
  for(const sight of [true,false]) for(const lens of [true,false]) for(const hidden of [true,false]){
    const res=look(sight,lens,hidden)
    const high=sight&&lens,low=hidden&&(sight||modern)
    assert(typeof res.roll==='object'&&'select' in res.roll)
    assert.equal(res.roll.select,high===low?'single':high?'higher':'lower')
    assert.equal(res.distantDetail,high)
  }
  assert(!look(true,true,false,false).distantDetail)
  assert(!look(true,true,false,true,1).distantDetail)
  const shoes=gearItem('slippers of spider climbing')
  const gear={worn:[shoes],bonds:[shoes],slippery:false}
  assert.equal(traverse(c,player,0,'a',{...wallPath,gear}).handsFree,true)
  assert.throws(()=>traverse(c,player,0,'a',{...wallPath,gear:{...gear,slippery:true}}),/SURFACE/)
  const swim=traverse(c,player,0,'a',{...path,mode:'Swimming',feet:40,destination:[0,40,0],
    gear:{...gear,worn:[gearItem('ring of swimming')]}})
  assert.equal(swim.frame!.battle.spent,40)
  const spider={kind:'spider' as const,targets:[{target:'a',willing:true}]}
  const sticky=boost('Spider Climb',spider)
  const climbed=traverse(c,sticky,1,'a',wallPath)
  assert.equal(climbed.kind,'moved')
  assert.equal(climbed.handsFree,true)
  assert.equal(climbed.frame.battle.spent,10)
  assert.throws(()=>traverse(c,advance(sticky,3600),2,'a',wallPath),/SURFACE/)
  const doubleClimb=()=>boost('Spider Climb',{...spider,targets:[...spider.targets,{target:'b',willing:true}]},base,3)
  if(modern) assert.ok(project(c,doubleClimb(),'b').spider)
  else assert.throws(doubleClimb)
  for(const mode of ['Climbing','Swimming'] as const){
    const route={...path,mode}
    assert.equal(traverse(c,player,0,'a',route).frame!.battle.spent,20)
    assert.equal(traverse(c,player,0,'a',{...route,difficult:true}).frame!.battle.spent,30)
    assert.equal(traverse(c,player,0,'a',{...route,specialSpeed:20}).frame!.battle.spent,10)
    const check={dc:modern?15:12,training:'proficient' as const,jack:false,reliable:false,
      advantage:false,disadvantage:false,fearVisible:false}
    const gloves=gearItem('gloves of swimming and climbing')
    const gear={worn:[gloves],bonds:[gloves],slippery:false}
    assert.equal(travelBenefits(c,player,'a',gear).grantSpeed,modern)
    const gloved=(n:number,active=true)=>traverse(c,player,0,'a',{...route,gear:active?gear:{...gear,bonds:[]},check:{...check,dc:15}},
      {edition,id:'event/0/athletics',faces:[n]})
    assert.equal(gloved(3).kind,'failed')
    assert.equal(gloved(4,false).kind,'failed')
    assert.equal(gloved(4).frame!.battle.spent,10)
    const attempt=(n:number)=>traverse(c,player,0,'a',{...route,check},{edition,id:'event/0/athletics',faces:[n]})
    assert.equal(attempt(check.dc-6).kind,'moved')
    const miss=attempt(check.dc-7)
    assert.equal(miss.kind,'failed')
    assert.deepEqual(miss.frame.units.a.position,[0,0,0])
    const npc=structuredClone(base)
    npc.units.a.statblock=index.category.statblock[0]
    assert.equal(traverse(c,npc,0,'a',{...route,check:{...check,training:null}}).kind,'roll')
    assert.throws(()=>traverse(c,npc,0,'a',{...route,check}),/ATHLETICS/)
    verified.set(index.progression['travel:'+mode][0],'traverse')
    if(modern) assert.throws(()=>traverse(c,player,0,'a',{...route,check:{...check,dc:14}}),/DC/)
  }
  const ground={liquid:false,defenses:{immune:false,vulnerable:false,resistant:false}}
  const assault={actor:'a',target:'b',kind:'damage' as const,advantage:false,disadvantage:false,
    fearVisible:false,againstCharmer:false,canSeeInvisible:true,cover:0 as const,defenses:ground.defenses}
  const hitBare=(f:Frame,start:boolean)=>unarmed(c,f,f.revision,sight,{...assault,start,
    proof:{edition,id:'event/'+f.revision+'/unarmed',faces:[12]}})
  for(const key of index.category.creaturePart){
    const row=get(key)
    if(row.name!=='Parry') continue
    const defender=structuredClone(player)
    const block=String(row.data.parent)
    defender.units.b.statblock=block
    const deflect=(face:number,frame=defender)=>unarmed(c,frame,frame.revision,sight,
      {...assault,start:frame.revision===0,reaction:{parry:'melee'},
        proof:{edition,id:'event/'+frame.revision+'/unarmed',faces:[face]}})
    assert.throws(()=>deflect(5),/TRIGGER/)
    const defended=deflect(6)
    assert.equal(defended.kind,'resolved')
    assert.equal(defended.success,false)
    assert.equal(defended.frame.units.b.health.hp,30)
    assert.equal(defended.frame.battle.actors[1].reactionUsed,true)
    assert.equal(project(c,defended.frame,'b').armor,12)
    assert.throws(()=>deflect(6,defended.frame),/REACTION/)
    assert.equal(deflect(20).success,true)
    const again=new Transition(c,defender,0)
    again.action('a','reaction')
    again.frame.units.a.statblock=block
    again.advance(0,true)
    assert.equal(again.frame.battle.actors[0].reactionUsed,get(block).name!=='Marilith')
  }
  const trained=(name:string,levels:number)=>{
    const data=structuredClone(player)
    data.units.a.size='Medium'
    data.units.b.size='Large'
    data.units.b.health.hp=800
    const classId=index.category.class.find(k=>get(k).name===name)!
    data.units.a.hero!.training.choices=Array(levels).fill({classId,hp:'fixed'})
    return data
  }
  for(const n of [17,18,20]){
    const champion=trained('Fighter',n)
    champion.units.a.health.hp=400
    assert.equal(next(champion).units.a.health.hp,n>=18?407:400)
    champion.units.a.health.hp=401
    assert.equal(next(champion).units.a.health.hp,401)
    const dying=structuredClone(champion)
    dying.units.a.health.hp=0
    dying.units.a.health.status='dying'
    for(const face of [17,18,19,20]){
      const t=new Transition(c,dying,0)
      t.advance(0,true)
      const empowered=modern&&n>=18
      t.advance(0,true,undefined,[],{die:{edition,id:'event/0/death',faces:empowered?[1,face]:[face]}})
      assert.equal(t.get('a').health.hp,face>=(empowered?18:20)?1:0)
    }
    const foe=trained('Rogue',n)
    const start=trained('Fighter',5)
    start.units.b.hero=foe.units.a.hero
    const test=()=>unarmed(c,start,0,sight,{...assault,start:true,advantage:true})
    const roll=test()
    assert.equal(roll.kind,'roll')
    assert.ok('quantity' in roll.request)
    assert.equal(roll.request.quantity,n>=18?1:2)
    start.units.b.effects.push({...permanent,kind:'condition',id:cond('Incapacitated')})
    const down=test()
    assert.equal(down.kind,'roll')
    assert.ok('quantity' in down.request)
    assert.equal(down.request.quantity,2)
  }
  for(const [name,handler] of [['Survivor','advance'],['Elusive','elusive'],['Slippery Mind','derive'],
    ['Fast Movement','defense'],['Unarmored Movement','defense']]){
    const ids=index.progression['passive:'+name]
    assert.equal(ids.length,1)
    verified.set(ids[0],handler)
  }
  if(modern) verified.set(index.progression['passive:Acrobatic Movement'][0],'defense')
  for(const kind of ['vertical','liquid'] as const){
    const equipment={suit:null,shield:null,speed:30,training:[],ignoreStrengthPenalty:false}
    const step={kind:'segment' as const,destination:[0,0,10] as const,feet:10,difficult:false,surface:{kind,equipment}}
    assert.throws(()=>locomotion(c,trained('Monk',8),0,'a',step),/ACROBATIC/)
    assert.equal(locomotion(c,trained('Monk',9),0,'a',step).battle.spent,10)
    assert.throws(()=>locomotion(c,trained('Monk',9),0,'a',{...step,surface:{kind,
      equipment:{...equipment,suit:index.category.armor[0]}}}),/ACROBATIC/)
  }
  for(const n of [13,14,20]){
    const target=structuredClone(base)
    target.units.b.hero=trained('Monk',n).units.a.hero
    const hero=target.units.b.hero!
    const retry=(first:number,face?:number)=>areaSpell(c,target,0,{...cmd('Burning Hands'),dc:15,aim:[3,4,0]},sight,
      new Map([['b',{modifier:0,cover:0,advantage:false,disadvantage:false,
        defenses:ground.defenses,save:{edition,id:'event/0/save/0',faces:[first]},
        discipline:{replacement:face?{edition,id:'event/0/save/0/discipline',faces:[face]}:undefined}}]]),
      face?{edition,id:'event/0/damage',faces:[3,3,3]}:undefined)
    if(n===13){
      assert.throws(()=>retry(14,15),/DISCIPLINE/)
      continue
    }
    assert.throws(()=>retry(15,14),/FAILED_SAVE/)
    assert.equal(retry(14).kind,'saves')
    assert.equal(hero.disciplineSpent,undefined)
    for(const face of [1,15]){
      const done=retry(14,face)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,face===15?30:26)
      assert.equal(done.frame.units.b.hero!.disciplineSpent,1)
      for(const rest of ['short','long'] as const){
        const recover=(seconds:number):Frame=>recoverPools(c,done.frame,1,'b',rest,undefined,undefined,seconds)
        assert.equal(recover(1799).units.b.hero!.disciplineSpent,modern?undefined:1)
        assert.equal(recover(1800).units.b.hero!.disciplineSpent,undefined)
      }
    }
    hero.disciplineSpent=n
    assert.throws(()=>retry(14,15))
  }
  verified.set(index.progression[modern?'passive:Disciplined Survivor':'passive:Diamond Soul'][0],'disciplineSave')
  assert.deepEqual(halveAttack([3,5,4],[1]),[1,3,2])
  assert.deepEqual(halveAttack([3,5,4],[0]),[2,2,2])
  assert.throws(()=>halveAttack([3,5,4],[]),/ROUNDING/)
  assert.throws(()=>halveAttack([3,5,4],[2]),/ROUNDING/)
  const uncanny={uncanny:true} as const
  for(const n of [4,5]){
    const dodge=trained('Fighter',5)
    dodge.units.b.hero=trained('Rogue',n).units.a.hero
    const dodgeAttack=(visible:boolean,face=12)=>unarmed(c,dodge,0,
      {...sight,visible:actor=>actor==='a'||visible},{...assault,start:true,reaction:uncanny,
        proof:{edition,id:'event/0/unarmed',faces:visible?[face]:[face,face]}})
    assert.throws(()=>dodgeAttack(false),/UNCANNY/)
    assert.throws(()=>dodgeAttack(true,1),/TRIGGER/)
    if(n===4){
      assert.throws(()=>dodgeAttack(true),/UNCANNY/)
      continue
    }
    const blocked=dodgeAttack(true)
    assert.equal(blocked.kind,'resolved')
    assert.equal(blocked.frame.units.b.health.hp,798)
    assert.equal(blocked.frame.battle.actors[1].reactionUsed,true)
    assert.equal(dodge.units.b.health.hp,800)
    const bolt=structuredClone(base)
    bolt.units.b.hero=dodge.units.b.hero
    const spellHit=castCantrip(c,bolt,0,sight,{...cmd('Fire Bolt'),target:'b'},
      {level:5,attackModifier:5,dc:15,reach:5,againstGrappler:false,againstCharmer:false,
        fearVisible:false,canSeeInvisible:true,threatened:false,coverAC:0,metalArmor:false,
        advantage:false,disadvantage:false,save:{base:0,cover:0,advantage:false,disadvantage:false,exhaustion:0},
        defenses:{resistant:false,vulnerable:true,immune:false}},
      {test:{edition,id:'event/0/test',faces:[10]},damage:{edition,id:'event/0/damage',faces:[2,3]}},uncanny)
    assert.equal(spellHit.kind,'hit')
    assert.equal(spellHit.frame.units.b.health.hp,26)
    assert.equal(spellHit.frame.battle.actors[1].reactionUsed,true)
  }
  verified.set(index.progression['passive:Uncanny Dodge'][0],'uncanny')
  for(const n of [6,7,9,10]){
    const f=trained('Monk',n)
    const tx=new Transition(c,f,0)
    for(const name of ['Charmed','Charmed','Frightened','Poisoned'])
      tx.add('a',{...permanent,kind:'condition',id:cond(name)})
    tx.add('a',{...permanent,kind:'disease',id:'sick'})
    if(modern){
      const remove=(name:string)=>tx.advance(1,true,undefined,[],undefined,{selfRestoration:cond(name)})
      if(n<10) assert.throws(()=>remove('Charmed'),/SELF_RESTORATION/)
      else{
        assert.throws(()=>remove('Prone'),/SELF_RESTORATION/)
        remove('Charmed')
        assert.equal(tx.get('a').effects.length,3)
        assert(!tx.view('a').status.has('Charmed'))
        assert(tx.view('a').status.has('Frightened'))
      }
    }else{
      assert.equal(tx.get('a').effects.length,n<10?5:3)
      if(n<7) assert.throws(()=>stillness(c,tx.frame,1,'a',1),/STILLNESS/)
      else{
        const calm=stillness(c,tx.frame,1,'a',1)
        assert.equal(calm.battle.action,false)
        assert.equal(calm.units.a.effects.length,tx.get('a').effects.length-1)
        assert(project(c,calm,'a').status.has('Charmed'))
      }
    }
  }
  if(modern) verified.set(index.progression['passive:Self-Restoration'][0],'advance')
  else{
    verified.set(index.progression['passive:Stillness of Mind'][0],'stillness')
    verified.set(index.progression['passive:Purity of Body'][0],'pure')
    const immune=structuredClone(base)
    immune.units.b.hero=trained('Monk',10).units.a.hero
    const poisonHit=castCantrip(c,immune,0,sight,{...cmd('Poison Spray'),target:'b'},
      {level:1,attackModifier:5,dc:15,reach:5,againstGrappler:false,againstCharmer:false,
        fearVisible:false,canSeeInvisible:true,threatened:false,coverAC:0,metalArmor:false,
        advantage:false,disadvantage:false,save:{base:0,cover:0,advantage:false,disadvantage:false,exhaustion:0},
        defenses:ground.defenses},
      {test:{edition,id:'event/0/test',faces:[3]},damage:{edition,id:'event/0/damage',faces:[10]}})
    assert.equal(poisonHit.kind,'hit')
    assert.equal(poisonHit.frame.units.b.health.hp,30)
  }
  const touch=(f:Frame,points:number,target='b')=>layHands(c,f,f.revision,sight,'a',target,
    modern?{kind:'modern',points,conditions:[]}:{kind:'legacy',points,afflictions:[]})
  for(let n=1;n<=20;n++){
    const paladin=trained('Paladin',n)
    paladin.units.b.health.hp=30
    const used=touch(paladin,n*5)
    assert.equal(used.available,0)
    assert.equal(used.frame.units.b.health.hp,30+n*5)
    assert.equal(used.frame.battle.bonus,!modern)
    assert.equal(used.frame.battle.action,modern)
    assert.throws(()=>touch(paladin,n*5+1))
    const short=recoverPools(c,next(used.frame),3,'a','short')
    assert.throws(()=>touch(short,1))
    const long=recoverPools(c,short,4,'a','long')
    assert.equal(touch(long,1,'a').available,n*5-1)
  }
  assert.throws(()=>touch(player,1),/LAY_HANDS/)
  for(const type of ['undead','construct'] as const){
    const paladin=trained('Paladin',1)
    paladin.units.b.health.hp=30
    paladin.units.b.type=type
    assert.equal(touch(paladin,5).frame.units.b.health.hp,modern?35:30)
  }
  const infirm=trained('Paladin',14)
  const patient=infirm.units.b
  patient.health.hp=20
  const poison=cond('Poisoned')
  patient.effects=[{...permanent,kind:'condition',id:poison,poison:'dose1'},
    {...permanent,kind:'speed',amount:-10,poison:'dose1'},{...permanent,kind:'disease',id:'patient'}]
  if(modern){
    const batch=['Blinded','Deafened','Paralyzed','Stunned','Frightened','Charmed'].map(cond)
    for(const id of batch) patient.effects.push({...permanent,kind:'condition',id})
    const cleanse=(conditions:string[])=>layHands(c,infirm,0,sight,'a','b',{kind:'modern',points:2,conditions})
    const cleaned=cleanse([...batch,poison])
    assert.equal(cleaned.available,33)
    assert.equal(cleaned.frame.units.b.health.hp,22)
    assert.equal(cleaned.frame.units.b.effects.length,2)
    assert.throws(()=>cleanse([poison,poison]),/DUPLICATE/)
    assert.throws(()=>cleanse([cond('Prone')]),/TOUCH_CONDITION/)
    infirm.units.a.hero!.training.choices.pop()
    assert.throws(()=>cleanse(batch),/TOUCH_CONDITION/)
    assert.equal(cleanse([poison]).available,58)
  }else{
    const cleanse=(afflictions:number[],points=0)=>layHands(c,infirm,0,sight,'a','b',{kind:'legacy',points,afflictions})
    const cleaned=cleanse([0,2])
    assert.equal(cleaned.available,60)
    assert.equal(cleaned.frame.units.b.effects.length,0)
    assert.throws(()=>cleanse([0,1]),/AFFLICTION/)
    assert.throws(()=>cleanse([2],1),/ALTERNATIVE/)
    for(const n of [2,3]){
      const target=new Transition(c,trained('Paladin',n),0)
      target.add('a',{...permanent,kind:'disease',id:'sick'})
      assert.equal(target.get('a').effects.length,n===2?1:0)
    }
  }
  verified.set(index.progression['paladin:lay on hands'][0],'layHands')
  verified.set(index.progression[modern?'paladin:restoring touch':'paladin:divine health'][0],modern?'layHands':'add')
  for(const name of ['Barbarian','Fighter','Monk','Paladin','Ranger']){
    for(const level of [4,5,10,11,19,20]){
      const total=level<5?1:name!=='Fighter'||level<11?2:level<20?3:4
      let f=trained(name,level)
      for(let j=0;j<total;j++){
        const attack=hitBare(f,!j)
        assert.ok(attack.frame)
        f=attack.frame
        assert.equal(f.units.b.health.hp,800-(j+1)*4)
        assert.equal(f.attacksLeft,total-1-j)
      }
      assert.throws(()=>hitBare(f,false),/ATTACK_ACTION/)
      assert.throws(()=>hitBare(f,true),/ACTION/)
    }
  }
  const combined=trained('Fighter',5)
  const beginner=trained('Wizard',1)
  beginner.units.a.ready=[]
  const classId=beginner.units.a.hero!.training.choices[0].classId
  const cantrips=['Fire Bolt','Ray of Frost','Shocking Grasp'].map(n=>spell(n).id)
  const spells=['Shield','Burning Hands','Magic Missile','Feather Fall'].slice(0,modern?4:1).map(n=>spell(n).id)
  const plan={cantrips,spells,book:new Set(spells)}
  const prepared=setRepertoire(c,beginner,0,'a',classId,plan,'initial')
  assert.equal(prepared.units.a.ready.length,modern?7:4)
  assert.equal(beginner.units.a.ready.length,0)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,book:new Set()},'initial'),/SPELLBOOK/)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,spells:[]},'initial'),/SELECTION/)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,spells:[spell('Fireball').id,...spells.slice(1)]},'initial'),/SPELL_LEVEL/)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,cantrips:Array(3).fill(cantrips[0])},'initial'),/DUPLICATE/)
  const cleric=trained('Cleric',3)
  cleric.units.a.ready=[]
  cleric.units.b.health.hp=30
  const priest=cleric.units.a.hero!.training.choices[0].classId
  const domainCure=resolveSpell(c,cleric,0,sight,{...cmd('Cure Wounds'),classId:priest},[b],
    {edition,id:'event/0',faces:modern?[4,4]:[4]})
  assert.equal(domainCure.kind,'resolved')
  assert.equal(domainCure.frame.units.b.health.hp,modern?38:34)
  const warlock=trained('Warlock',5)
  const pactClass=warlock.units.a.hero!.training.choices[0].classId
  warlock.units.a.ready=[]
  warlock.units.a.resources.capacity={spellSlots:Array(9).fill(0),pact:{count:2,level:3}}
  const blast=()=>areaSpell(c,warlock,0,{...cmd('Fireball'),classId:pactClass,slot:{pool:'pact',rank:3},aim:[20,0,0],dc:13},
    {...sight,aroundCorners:()=>true},new Map(['a','b'].map(id=>[id,{modifier:1,cover:0,
      advantage:false,disadvantage:false,defenses:ground.defenses}])))
  if(!modern){
    assert.throws(blast,/REPERTOIRE/)
    warlock.units.a.ready.push({spell:spell('Fireball').id,classId:pactClass,modifier:0})
  }
  assert.equal(blast().kind,'saves')
  if(modern){
    const druid=trained('Druid',5)
    druid.units.a.ready=[]
    const land=(n:string)=>index.names[n].find(i=>get(i).category==='table')!
    druid.units.a.hero!.land=land('arid land')
    const desert=()=>areaSpell(c,druid,0,{...cmd('Fireball'),classId:druid.units.a.hero!.training.choices[0].classId,
      aim:[100,0,0],dc:13},sight,new Map())
    assert.equal(desert().kind,'resolved')
    druid.units.a.hero!.land=land('polar land')
    assert.throws(desert,/REPERTOIRE/)
  }
  combined.units.a.hero!.training.scores.Dexterity=14
  combined.units.a.hero!.training.scores.Wisdom=14
  combined.units.a.hero!.training.choices.push(...trained('Ranger',5).units.a.hero!.training.choices)
  const combinedHit=hitBare(combined,true)
  assert.equal(combinedHit.frame!.attacksLeft,1)
  for(const k of index.progression['attack:extra']) verified.set(k,'takeAttack')
  for(const key of ['Two Extra Attacks','Three Extra Attacks'])
    if(modern) verified.set(index.progression['fighter:'+key][0],'takeAttack')
  const spent=hitBare(player,true).frame!
  const surged=actionSurge(c,spent,1,'a')
  assert.equal(surged.units.a.hero!.spent.surge,1)
  assert.throws(()=>actionSurge(c,surged,2,'a'),/SURGE/)
  const renewed=hitBare(surged,true).frame!
  assert.equal(renewed.attacksLeft,1)
  assert.throws(()=>hitBare(renewed,true),/ACTION/)
  assert.equal(next(surged).battle.surge,undefined)
  const magicSurge=()=>run(surged,'Longstrider')
  if(modern) assert.throws(magicSurge,/ACTION/)
  else assert.equal(project(c,magicSurge(),'b').speed,40)
  verified.set(index.progression['fighter:Action Surge'][0],'actionSurge')
  const maneuvers=trained('Fighter',5)
  const command={actor:'a',target:'b',start:true,advantage:false,disadvantage:false,againstCharmer:false,
    save:'Str' as const,modifier:0,proof:{edition,id:'event/0/unarmed',faces:[13]}}
  const hold={...command,kind:'grapple' as const,hand:'left',free:true}
  if(modern){
    assert.throws(()=>unarmed(c,maneuvers,0,sight,{...hold,free:false}),/HAND/)
    const grappled=unarmed(c,maneuvers,0,sight,hold).frame!
    assert.equal(project(c,grappled,'b').speed,0)
    assert.throws(()=>unarmed(c,grappled,1,sight,{...hold,start:false}),/HAND/)
    const resisted=unarmed(c,maneuvers,0,sight,{...hold,save:'Dex',proof:{...command.proof,faces:[14]}})
    assert.equal(resisted.success,false)
    const prone=unarmed(c,maneuvers,0,sight,{...command,kind:'prone'}).frame!
    assert.ok(project(c,prone,'b').status.has('Prone'))
    const pushed=unarmed(c,grappled,1,sight,{...command,start:false,proof:{edition,id:'event/1/unarmed',faces:[1]},
      kind:'push',destination:[6,8,0],legal:true}).frame!
    assert.equal(project(c,pushed,'b').speed,30)
    assert.deepEqual(pushed.units.b.position,[6,8,0])
    verified.set(index.progression['attack:unarmed'][0],'unarmed')
  }else assert.throws(()=>unarmed(c,maneuvers,0,sight,hold),/MANEUVER/)
  if(!modern){
    const opposed={modifier:2,advantage:false,disadvantage:false,evidence:{edition,id:'event/0/opponent',faces:[10]}}
    const legacy={actor:'a',target:'b',start:true,againstCharmer:false,athletics:3,skill:'Acrobatics' as const,
      advantage:false,disadvantage:false,opposed,proof:{edition,id:'event/0/initiator',faces:[10]}}
    const grab={...legacy,kind:'grapple' as const,hand:'left',free:true}
    const tied=unarmed(c,maneuvers,0,sight,{...grab,athletics:2})
    assert.equal(tied.success,false)
    const grabbed=unarmed(c,maneuvers,0,sight,grab).frame!
    assert.equal(project(c,grabbed,'b').speed,0)
    const dragged=locomotion(c,grabbed,1,'a',{kind:'segment',feet:15,destination:[15,0,0],drag:'b',difficult:false})
    assert.equal(dragged.battle.spent,15)
    assert.throws(()=>locomotion(c,grabbed,1,'a',{kind:'segment',feet:16,destination:[16,0,0],drag:'b',difficult:false}),/MOVEMENT/)
    const turn=advance(grabbed,0,true)
    for(const n of [10,11]){
      const escaped=endHold(c,turn,2,'b','b','event/0',{skill:'Acrobatics',modifier:2,advantage:false,
        disadvantage:false,evidence:{edition,id:'event/2/initiator',faces:[n]},
        opposed:{...opposed,evidence:{edition,id:'event/2/opponent',faces:[10]}}})
      assert.equal(escaped.kind,n===10?'held':'released')
    }
    const push=unarmed(c,maneuvers,0,sight,{...legacy,kind:'push',destination:[6,8,0],legal:true})
    assert.deepEqual(push.frame!.units.b.position,[6,8,0])
    const prone=unarmed(c,maneuvers,0,sight,{...legacy,kind:'prone'})
    assert.ok(project(c,prone.frame!,'b').status.has('Prone'))
    for(const n of ['Grappling','Shoving a Creature']) verified.set(index.progression['contest:'+n][0],'unarmed')
  }
  for(const cls of ['Rogue','Monk','Barbarian']){
    const classId=index.category.class.find(id=>get(id).name===cls)!
    for(const level of [6,7]){
      const group=structuredClone(player)
      group.units.b.hero=group.units.a.hero
      delete group.units.a.hero
      group.units.b.hero!.training.choices=Array(level).fill({classId,hp:'fixed'})
      const evasion=cls!=='Barbarian'&&level===7
      for(const saved of [false,true]){
        const face=saved?15:14
        const ability=areaSpell(c,group,0,{...cmd('Burning Hands'),dc:15,aim:[3,4,0]},sight,
          new Map([['b',{visible:true,modifier:0,cover:0,advantage:false,disadvantage:false,
            defenses:ground.defenses,save:{edition,id:'event/0/save/0',faces:cls==='Barbarian'?[1,face]:[face]}}]]),
          {edition,id:'event/0/damage',faces:[3,3,3]})
        assert.equal(ability.kind,'resolved')
        assert.equal(ability.frame.units.b.health.hp,30-(saved&&evasion?0:saved||evasion?4:9))
      }
      if(evasion){
        group.units.b.effects.push({...permanent,kind:'condition',id:cond('Paralyzed')})
        const automatic=areaSpell(c,group,0,{...cmd('Burning Hands'),dc:15,aim:[3,4,0]},sight,
          new Map([['b',{modifier:0,cover:0,advantage:false,disadvantage:false,defenses:ground.defenses}]]),
          {edition,id:'event/0/damage',faces:[3,3,3]})
        assert.equal(automatic.kind,'resolved')
        assert.equal(automatic.frame.units.b.health.hp,modern?21:26)
      }
    }
    const key='training:'+cls+':'+(cls==='Barbarian'?'Danger Sense':'Evasion')
    verified.set(index.progression[key][0],'dexterityTraits')
  }
  const begin=(feet:number)=>beginFall(c,base,0,[{actor:'a',feet}],sight)
  const dice=(faces:number[])=>({edition,id:'event/1/damage',faces})
  for(const [feet,count] of [[9,0],[10,1],[19,1],[200,20],[500,20]]){
    const falling=begin(feet)
    const result=descend(c,falling,1,'a',ground,{damage:count?dice(Array(count).fill(1)):undefined})
    assert.equal(result.kind,'landed')
    if(!('frame' in result)) throw Error('LANDING')
    assert.equal(result.frame.units.a.health.hp,30-count)
    assert.equal(project(c,result.frame,'a').status.has('Prone'),!!count)
    assert.equal(result.frame.units.a.position[2],-feet)
    assert.equal(result.frame.units.a.falling,undefined)
  }
  const dive={...ground,liquid:true,dive:{skill:'Athletics' as const,modifier:3,advantage:false,disadvantage:false}}
  const splash=(n:number)=>descend(c,begin(20),1,'a',dive,
    {damage:dice([3,4]),dive:{edition,id:'event/1/dive',faces:[n]}})
  if(modern){
    for(const n of [11,12]){
      const done=splash(n)
      assert.ok(done.frame)
      assert.equal(done.frame.units.a.health.hp,n===12?27:23)
      assert.equal(done.frame.battle.actors[0].reactionUsed,true)
    }
  }else assert.throws(()=>splash(12),/DIVE/)
  verified.set(index.progression['hazard:falling'][0],'descend')
  const monk=structuredClone(player)
  const training=monk.units.a.hero!.training
  training.choices=Array(3).fill({classId:index.progression['class:Monk'][0],hp:'fixed'})
  const slow=()=>beginFall(c,monk,0,[{actor:'a',feet:50,slow:true}],sight)
  assert.throws(slow,/SLOW_FALL/)
  training.choices.push(training.choices[0])
  const softened=descend(c,slow(),1,'a',ground,{damage:dice([5,5,5,5,5])})
  assert.ok(softened.frame)
  assert.equal(softened.frame.units.a.health.hp,25)
  assert.equal(softened.frame.battle.actors[0].reactionUsed,true)
  verified.set(index.progression['monk:slowFall'][0],'descend')
  const ring=Object.keys(index.items).find(k=>index.items[k].kind==='feather')!
  const worn={...ground,ring:{instance:'ring',bonds:[{item:ring,instance:'ring',owner:'a'}]}}
  assert.throws(()=>descend(c,begin(40),1,'a',{...ground,ring:{instance:'ring',bonds:[]}}),/RING/)
  const rescue={cast:cmd('Feather Fall'),targets:['a','b'],trigger:'b'}
  const save=(visible:boolean)=>beginFall(c,base,0,[{actor:'a',feet:70},{actor:'b',feet:15}],
    {...sight,visible:()=>visible},rescue)
  if(modern) assert.throws(()=>save(false),/TRIGGER/)
  else assert.equal(save(false).units.b.falling!.expires,60)
  const magic=save(true)
  assert.equal(magic.units.a.resources.spent.spell[0],1)
  assert.equal(magic.battle.actors[0].reactionUsed,true)
  const proneFall=structuredClone(magic)
  proneFall.units.b.effects.push({...permanent,kind:'condition',id:cond('Prone')})
  const feet=()=>descend(c,proneFall,1,'b',{...ground,landOnFeet:true})
  if(modern) assert.throws(feet,/LANDING/)
  else{
    const standing=feet()
    assert.ok(standing.frame)
    assert.equal(project(c,standing.frame,'b').status.has('Prone'),false)
  }
  const first=descend(c,magic,1,'b',ground)
  assert.ok(first.frame)
  assert.equal(first.frame.units.b.falling,undefined)
  assert.equal(first.frame.units.a.falling!.expires,60)
  for(const [state,input] of [[begin(70),worn],[magic,ground]] as const){
    const step=descend(c,state,1,'a',input)
    assert.ok(step.frame)
    assert.equal(step.frame.units.a.position[2],-60)
    assert.throws(()=>descend(c,step.frame,2,'a',input),/FALL/)
    const final=descend(c,next(step.frame),4,'a',input)
    assert.ok(final.frame)
    assert.equal(final.frame.units.a.position[2],-70)
    assert.equal(final.frame.units.a.health.hp,30)
    assert.equal(final.frame.units.a.falling,undefined)
  }
  assert.equal(descend(c,advance(magic,60),2,'a',ground).kind,'damage')
  verified.set(ring,'descend')
  const wizard=index.progression['class:Wizard'][0]
  book.units.a.hero!.training.choices=Array(9).fill({classId:wizard,hp:'fixed'})
  book.units.a.resources.spent.spell=[3,2,2,1,1,0,0,0,0]
  book.units.a.resources.capacity.spellSlots=[4,3,3,3,1,0,0,0,0]
  const recover=(state:Frame,ranks:number[],day=1,studied=true)=>
    recoverPools(c,state,state.revision,'a','short',{ranks,day,studied})
  const recovered=recover(book,[1,1,3])
  assert.deepEqual(recovered.units.a.resources.spent.spell,[1,2,1,1,1,0,0,0,0])
  assert.throws(()=>recover(recovered,[2]),/ARCANE/)
  assert.throws(()=>recover(book,[3,3]),/RANGE/)
  assert.throws(()=>recover(book,[1,1,1,1]),/UNSPENT/)
  assert.throws(()=>recover(book,[2],1,false),/ARCANE/)
  assert.throws(()=>recover(player,[1]),/ARCANE/)
  assert.equal(recover(book,[5]).units.a.resources.spent.spell[4],0)
  const rested=recoverPools(c,recovered,1,'a','long')
  rested.units.a.resources.spent.spell[0]=1
  if(modern){
    assert.throws(()=>recover(recovered,[1],2),/ARCANE/)
    assert.equal(recover(rested,[1]).units.a.resources.spent.spell[0],0)
  }else{
    assert.throws(()=>recover(rested,[1]),/ARCANE/)
    assert.equal(recover(recovered,[1],2).units.a.resources.spent.spell[0],0)
  }
  book.units.a.hero!.training.choices=Array(20).fill({classId:wizard,hp:'fixed'})
  book.units.a.resources.capacity.spellSlots=[4,3,3,3,3,2,2,1,1]
  book.units.a.resources.spent.spell[5]=1
  assert.throws(()=>recover(book,[6]),/RANGE/)
  verified.set(index.progression['feature:Wizard:Arcane Recovery'][0],'recoverPools')
  const shift={destination:[15,0,0] as const,cost:()=>15}
  assert.throws(()=>secondWind(c,player,0,'a',evidence,{...shift,cost:()=>16}))
  if(!modern) assert.throws(()=>secondWind(c,player,0,'a',evidence,shift))
  const wind=secondWind(c,player,0,'a',evidence,modern?shift:undefined)
  assert.equal(wind.kind,'resolved')
  assert.equal(wind.frame.units.a.health.hp,42)
  assert.equal(wind.frame.units.a.hero!.spent.wind,1)
  assert.equal(wind.frame.units.a.position[0],modern?15:0)
  assert.equal(wind.frame.battle.spent,0)
  assert.equal(recoverPools(c,wind.frame,1,'a','short').units.a.hero!.spent.wind,0)
  assert.equal(recoverPools(c,faith,1,'a','long').units.a.resources.spent.spell[0],0)
  assert.equal(recoverPools(c,faith,1,'a','short').units.a.resources.spent.spell[0],1)
  assert.equal(wind.frame.battle.bonus,false)
  assert.throws(()=>secondWind(c,wind.frame,1,'a'),/ACTION/)
  verified.set(index.progression['fighter:Second Wind'][0],'secondWind')
  if(modern) verified.set(index.progression['fighter:Tactical Shift'][0],'secondWind')
  for(const [item,rule] of Object.entries(index.items)){
    const start=structuredClone(player)
    const h=start.units.a.hero!
    if(rule.kind==='study'){
      start.time=7680*60
      h.books.copy={item,availableAt:0}
      const periods:[number,number][]=Array.from({length:6},(_,n)=>[1440*n,1440*n+480])
      const century=(m:number)=>m+36500*1440
      const end=finishStudy(c,start,0,'a','copy',periods,century)
      const after=end.units.a.hero!
      assert.equal(after.training.scores[rule.ability],scores[rule.ability]+2)
      assert.equal(after.maximum[rule.ability],modern?20:22)
      assert.equal(after.books.copy.availableAt,century(7680))
      assert.throws(()=>finishStudy(c,end,1,'a','copy',periods,century))
      verified.set(item,'finishStudy')
    }
    if(rule.kind!=='duration'&&rule.kind!=='giant'&&rule.kind!=='potion') continue
    h.bottles.vial=rule.kind==='potion'?{item,kind:'healing',potency:'common',quantity:1}:
      {item,kind:'timed',quantity:1,giant:rule.kind==='giant'?'hill':undefined}
    const result=consume(c,start,0,'a','vial',rule.kind==='potion'?{...evidence,faces:[2,4]}:undefined)
    assert.equal(result.kind,'resolved')
    assert.equal(result.frame.battle.bonus,!modern)
    assert.throws(()=>consume(c,result.frame,1,'a','vial'),/INVENTORY/)
    assert.equal(h.bottles.vial.quantity,1)
    if(rule.kind==='potion') assert.equal(result.frame.units.a.health.hp,38)
    else {
      const current=benefits(c,result.frame,'a')
      if(rule.kind==='giant') assert.equal(current.strength,21)
      else if(rule.effect==='water') assert.equal(current.waterBreathing,true)
      else assert.equal(current.climbSpeed,30)
      const expired=advance(result.frame,rule.kind==='giant'?3600:rule.seconds)
      assert.deepEqual(benefits(c,expired,'a'),benefits(c,start,'a'))
      assert.equal(expired.units.a.hero!.doses.length,0)
    }
    verified.set(item,'consume')
  }

  assert.deepEqual(base,before)
  for(const n of names.filter(n=>n!=='Chill Touch')) verified.set(spell(n).id,
    n==='Goodberry'?'goodberry':n==='Color Spray'?'colorSpray':n==='Blindness/Deafness'?'sensoryLoss':n==='Misty Step'?'mistyStep':n==='Ray of Sickness'?'rays':n==='Acid Splash'?'acidSplash':n==='Inflict Wounds'?modern?'inflictWounds':'rays':n==='Magic Missile'?'missiles':beams.includes(n)?'rays':n==='Vicious Mockery'?'mockery':boosts.includes(n)?'augment':n==='Revivify'?'revivify':n==='Spare the Dying'?'stabilize':n.startsWith('Power Word')?'powerWord':n==='Feather Fall'?'descend':areas.includes(n)?'areaSpell':offensive.includes(n)?'castCantrip':n==='Shield'?'incoming':
      ['Mass Healing Word','Mass Cure Wounds'].includes(n)?'groupHealing':'resolveSpell')
  if(!modern) assert(hiddenAttacks>0)
  assert.equal([...verified.values()].filter(op=>op==='changeShape').length,modern?12:11)
  return verified
}

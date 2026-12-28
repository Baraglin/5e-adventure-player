import {checkEffects} from './conditions.ts'
import {character} from './character.ts'
import {detectsLie,iceWalk,spiderClimb,creatureSkill} from './creatures.ts'
import {travelGear} from './items.ts'
import {turn} from './combat.ts'
import {unit,project} from './projection.ts'
import {waterExposure,type WaterExposure,Transition,distance,releaseBeyondReach} from './effects.ts'
import type {Frame,Catalog} from './effects.ts'
import {bounded,resolveSource} from './registry.ts'
import type {Evidence} from './rules.ts'

type Skill=Parameters<ReturnType<typeof character>['skillTest']>[2]
type Route={
  water?:WaterExposure,
  gear?:{worn:Parameters<typeof travelGear>[2],bonds:Parameters<typeof travelGear>[3],slippery:boolean},
  frozen?:'ice'|'snow',mode:'Climbing'|'Swimming'|'LiquidSurface',destination:Frame['units'][string]['position'],feet:number,
  difficult:boolean,specialSpeed:number|null,requiresAdhesion:boolean,
  check:null|{sunlight?:boolean,dc:number,training:Skill|null,jack:boolean,reliable:boolean,advantage:boolean,
    disadvantage:boolean,fearVisible:boolean}
}

type Gear=NonNullable<Route['gear']>
export function travelBenefits(c:Catalog,f:Frame,actor:string,gear:Gear){
  return travelGear(c,actor,gear.worn,gear.bonds,{darkvision:project(c,f,actor).darkvision,
    swimSpeed:0,slippery:gear.slippery,movingSilently:false,raised:f.raisedHoods})
}

export function cloakHood(c:Catalog,f:Frame,revision:number,actor:string,gear:Gear,instance:string,up:boolean){
  const t=new Transition(c,f,revision)
  travelBenefits(c,f,actor,gear)
  const worn=gear.worn.find(e=>e.instance===instance)
  const raised=t.frame.raisedHoods??=[]
  if(!worn||c.index.edition!=='2014'||!['elvenCloak','manta'].includes(c.index.items[worn.item]?.kind)||
    typeof up!=='boolean'||raised.includes(instance)===up) throw Error('HOOD')
  t.action(actor,'action')
  if(up){
    bounded(raised.length,0,255)
    raised.push(instance)
  }else raised.splice(raised.indexOf(instance),1)
  return t.frame
}

// The world provides one homogeneous segment, any intrinsic movement speed
// in use, and the explicit GM decision on slippery surfaces or rough water.
export function traverse(c:Catalog,f:Frame,revision:number,actor:string,path:Route,proof?:Evidence){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const view=t.view(actor)
  const {mode,check,feet,destination}=path
  const surface=mode==='LiquidSurface'
  const gear=path.gear&&travelBenefits(c,f,actor,path.gear)
  if(surface&&(c.index.edition!=='2014'||!gear?.liquidSurface||check||path.frozen||
    path.specialSpeed!==null||path.requiresAdhesion)) throw Error('LIQUID')
  const keys=surface?path.gear!.worn.filter(w=>c.index.items[w.item].kind==='liquidSurface').map(w=>w.item):
    c.index.progression['travel:'+mode]
  if(keys?.length!==1||!surface&&!['Climbing','Swimming'].includes(mode)) throw Error('MODE')
  resolveSource(c.index,c.rules.edition,keys[0],c.load)
  const spider=(view.spider||!!gear?.spider)&&mode==='Climbing'

  if(!view.speed||view.status.has('Prone')||distance(u.position,destination)>feet) throw Error('MOVEMENT')
  const special=surface?0:Math.max(gear?.grantSpeed?view.speed:0,mode==='Swimming'?gear?.swimSpeed??0:0,
    u.transformed?.movement?project(c,f,actor,mode==='Swimming'?'swim':'climb').speed:
    path.specialSpeed===null?0:bounded(path.specialSpeed,1,2147483647))
  const natural=mode==='Climbing'&&u.statblock&&spiderClimb(c,u.statblock,special>0)
  const ice=mode==='Climbing'&&u.statblock&&iceWalk(c,u.statblock)
  if(path.requiresAdhesion&&!spider&&!natural) throw Error('SURFACE')
  const speed=spider||gear?.gloves?Math.max(special,view.speed):special||view.speed
  const battle=turn(c,f.battle,{actor,speed,incapacitated:view.status.incapacitated},
    {kind:'move',feet,difficult:path.difficult||!!path.frozen&&!ice,unspecialized:!surface&&!special&&!spider&&!gear?.gloves})
  if(check&&!natural&&!(ice&&path.frozen==='ice')){
    if(c.index.edition==='2024'&&check.dc!==15) throw Error('DC')
    const skills=c.index.progression['travel:Athletics']
    if(skills?.length!==1||typeof check.fearVisible!=='boolean') throw Error('ATHLETICS')
    const test={
      id:t.id+'/athletics',sunlight:check.sunlight,target:check.dc,advantage:check.advantage,exhaustion:u.exhaustion,
      disadvantage:check.disadvantage||view.status.poisoned||view.status.has('Frightened')&&check.fearVisible
    }
    let roll
    if(u.hero&&check.training!==null)
      roll=character(c,c.index.edition).skillTest(u.hero.training,skills[0],check.training,test,proof,
        {jack:check.jack,reliable:check.reliable,athleticsGear:gear?.gloves||undefined})
    else if(!u.hero&&u.statblock&&check.training===null&&!check.jack&&!check.reliable)
      roll=creatureSkill(c,u.statblock,skills[0],'bright',{...test,reliesOn:[],athleticsGear:gear?.gloves||undefined},proof)
    else throw Error('ATHLETICS')
    if(typeof roll!=='object') throw Error('ATHLETICS')
    if(!('success' in roll)) return {kind:'roll',request:roll} as const
    // A failed check authorizes no traversal. The scenario owns consequences.
    if(!roll.success) return {kind:'failed',frame:t.frame,source:keys[0]} as const
  }else if(proof) throw Error('UNREQUESTED')
  t.frame.battle=battle
  u.position=[...destination]
  if(mode==='Swimming') waterExposure(t,actor,{feet},path.water)
  else if(path.water) throw Error('NOT_SWIMMING')
  releaseBeyondReach(t,actor)
  return {kind:'moved',frame:t.frame,handsFree:spider} as const
}

// A Dexterity (Stealth) check is distinct from the decision whether hiding
// is possible. Silence suppresses footsteps, not sight or other noise.
export function stealth(c:Catalog,f:Frame,actor:string,gear:NonNullable<Route['gear']>,
  check:{id:string,training:Skill,hiding?:boolean,movingSilently:boolean,advantage:boolean,disadvantage:boolean,
    fearVisible:boolean,target:number,jack:boolean,reliable:boolean},proof?:Evidence){
  const u=unit(f,actor)
  const skills=c.index.progression['travel:Stealth']
  if(f.battle.source!==c.index.source||!u.hero||skills?.length!==1) throw Error('STEALTH')
  const view=project(c,f,actor)
  const effects=travelGear(c,actor,gear.worn,gear.bonds,{darkvision:view.darkvision,swimSpeed:0,
    movingSilently:check.movingSilently,slippery:gear.slippery,raised:f.raisedHoods})
  const result=character(c,c.index.edition).skillTest(u.hero.training,skills[0],check.training,{
    id:check.id,target:check.target,advantage:check.advantage||effects.stealthAdvantage||
      effects.camouflage&&(c.index.edition==='2024'||check.hiding===true),
    disadvantage:check.disadvantage||view.status.poisoned||view.status.has('Frightened')&&check.fearVisible,
    exhaustion:u.exhaustion},proof,{jack:check.jack,reliable:check.reliable})
  return {result,silentFootsteps:effects.silent}
}

// Clear visibility and apparent target size come from the world. The lenses
// permit distant detail but never remove concealment or force a check to pass.
export function perceive(c:Catalog,f:Frame,actor:string,gear:Gear,target:{actor:string,gear:Gear}|null,
  check:{id:string,training:Skill,sense:'sight'|'hearing'|'other',clear:boolean,size:number,
    target:number,advantage:boolean,disadvantage:boolean,fearVisible:boolean,jack:boolean,reliable:boolean},proof?:Evidence){
  const u=unit(f,actor)
  const ids=c.index.progression['travel:Perception']
  if(f.battle.source!==c.index.source||!u.hero||ids?.length!==1||!['sight','hearing','other'].includes(check.sense)||
    !Number.isFinite(check.size)||check.size<0) throw Error('PERCEPTION')
  const sight=check.sense==='sight'
  const state=checkEffects(project(c,f,actor).status,{needsSight:sight,needsHearing:check.sense==='hearing',
    fearVisible:check.fearVisible,socialWithCharmedTarget:false})
  if(state.automaticFailure){
    if(proof) throw Error('UNREQUESTED')
    return {roll:{success:false},distantDetail:false}
  }
  const {detailFeet}=travelBenefits(c,f,actor,gear)
  const hidden=target&&travelBenefits(c,f,target.actor,target.gear).camouflage
  const roll=character(c,c.index.edition).skillTest(u.hero.training,ids[0],check.training,{
    id:check.id,target:check.target,advantage:check.advantage||sight&&detailFeet!==undefined,
    disadvantage:check.disadvantage||state.disadvantage||!!hidden&&(sight||c.index.edition==='2024'),
    exhaustion:u.exhaustion},proof,{jack:check.jack,reliable:check.reliable})
  return {roll,distantDetail:sight&&check.clear===true&&detailFeet!==undefined&&check.size>=detailFeet}
}

type Task={skill:'Investigation',feet:number,sight:boolean,subject:'area'|'object'|'other'|'none'}|
  {skill:'Sleight of Hand',sight:boolean}
export function gearCheck(c:Catalog,f:Frame,actor:string,gear:Gear,task:Task,
  check:{id:string,training:Skill,target:number,advantage:boolean,disadvantage:boolean,fearVisible:boolean,
    jack:boolean,reliable:boolean},proof?:Evidence){
  const u=unit(f,actor)
  const ids=c.index.progression['travel:'+task.skill]
  if(f.battle.source!==c.index.source||!u.hero||ids?.length!==1||typeof task.sight!=='boolean'||
    !['Investigation','Sleight of Hand'].includes(task.skill)) throw Error('GEAR_CHECK')
  const worn=travelBenefits(c,f,actor,gear)
  let enhanced=false
  if(task.skill==='Investigation'){
    if(!Number.isFinite(task.feet)||task.feet<0||!['area','object','other','none'].includes(task.subject)) throw Error('EXAMINE')
    enhanced=worn.near>0&&task.feet<=worn.near&&(c.index.edition==='2024'?task.subject!=='none':
      task.sight&&(task.subject==='area'||task.subject==='object'))
  }
  const state=checkEffects(project(c,f,actor).status,{needsSight:task.sight,needsHearing:false,
    fearVisible:check.fearVisible,socialWithCharmedTarget:false})
  if(state.automaticFailure){
    if(proof) throw Error('UNREQUESTED')
    return {success:false}
  }
  return character(c,c.index.edition).skillTest(u.hero.training,ids[0],check.training,{
    id:check.id,target:check.target,advantage:check.advantage||enhanced,
    disadvantage:check.disadvantage||state.disadvantage,exhaustion:u.exhaustion},proof,
    {jack:check.jack,reliable:check.reliable,thievery:task.skill==='Sleight of Hand'?worn.thievery||undefined:undefined})
}

// A resolved statement is private world input. Store only positive detections
// for the listener, never the truth value or the speaker's underlying facts.
export function hearStatement(c:Catalog,f:Frame,revision:number,listener:string,
  event:{statement:string,audible:boolean,lie:boolean}){
  const t=new Transition(c,f,revision)
  const u=t.get(listener)
  if(typeof event.audible!=='boolean'||typeof event.lie!=='boolean'||typeof event.statement!=='string'||
    !event.statement.trim()||event.statement.length>256) throw Error('STATEMENT')
  if(event.audible&&event.lie&&u.statblock&&detectsLie(c,u.statblock)&&t.view(listener).status.canHear){
    const known=u.detectedLies??=[]
    if(!known.includes(event.statement)){
      bounded(known.length,0,255)
      known.push(event.statement)
    }
  }
  return t.frame
}

type Concealment={kind:'Hide',light:'bright'|'dim'|'dark',fearVisible:boolean,advantage:boolean,disadvantage:boolean}&(
  {outOfSight:boolean,cover:'heavyObscurity'|'threeQuarters'|'total'}|
  {appropriate:boolean,observers:readonly {id:string,clear:boolean,passive:number}[]})

// The world resolves line of sight and cover before committing the bonus action.
export function evasiveAction(c:Catalog,f:Frame,revision:number,actor:string,
  event:Concealment|{kind:'Dash'|'Disengage'},proof?:Evidence){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const key=u.statblock&&resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits.evasive
  const spec=key&&resolveSource(c.index,c.index.edition,key,c.load).trait
  if(!u.statblock||!spec||spec.kind!=='evasive') throw Error('EVASIVE')
  const {status,speed}=t.view(actor)
  if(event.kind!=='Hide'){
    if(proof||spec.access==='shadow'||event.kind!=='Disengage'&&!(event.kind==='Dash'&&spec.access==='cunning'))
      throw Error('EVASIVE_ACTION')
    t.frame.battle=turn(c,f.battle,{actor,speed,incapacitated:status.incapacitated},
      {kind:'act',cost:'bonus',effect:event.kind,bonusGranted:true})
  }else{
    const legacy='observers' in event
    if(legacy!==(c.index.edition==='2014')) throw Error('EDITION')
    if(legacy){
      if(event.appropriate!==true&&!status.has('Invisible')) throw Error('CONCEALMENT')
      bounded(event.observers.length,1,f.battle.actors.length-1)
      const seen=new Set<string>()
      for(const o of event.observers){
        t.get(o.id)
        if(o.id===actor||seen.has(o.id)||typeof o.clear!=='boolean') throw Error('OBSERVER')
        bounded(o.passive,-2147483648,2147483647)
        seen.add(o.id)
      }
    }else if(event.outOfSight!==true||!['heavyObscurity','threeQuarters','total'].includes(event.cover)) throw Error('CONCEALMENT')
    if(
      spec.access==='shadow'&&event.light==='bright'||typeof event.fearVisible!=='boolean'||
      typeof event.disadvantage!=='boolean') throw Error('CONCEALMENT')
    t.action(actor,'bonus')
    const check=checkEffects(status,{needsSight:false,needsHearing:false,fearVisible:event.fearVisible,socialWithCharmedTarget:false})
    const roll=creatureSkill(c,u.statblock,c.index.progression['travel:Stealth'][0],event.light,
      {id:t.id+'/hide',target:legacy?event.observers[0].passive:15,reliesOn:[],advantage:event.advantage,
        disadvantage:event.disadvantage||check.disadvantage,exhaustion:u.exhaustion},proof)
    if(typeof roll!=='object') throw Error('STEALTH')
    if(!('success' in roll)) return {kind:'roll',request:roll} as const
    if(legacy){
      if(roll.total===undefined) throw Error('STEALTH')
      const total=roll.total
      const observers=event.observers.filter(o=>!o.clear&&o.passive<total).map(o=>o.id)
      if(observers.length) u.concealed={total,observers}
      else delete u.concealed
    }else if(roll.success&&roll.total!==undefined) u.hidden={dc:roll.total,invisible:c.index.progression['hide:invisible'][0]}
  }
  return {kind:'resolved',frame:t.frame} as const
}

// Perception totals are resolved by the observer's check, never by the hidden actor.
export function reveal(c:Catalog,f:Frame,revision:number,actor:string,
  event:{kind:'noise',aboveWhisper:boolean}|{kind:'search',enemy:boolean,total:number}|{kind:'stop'}){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  if(!u.hidden||c.index.edition!=='2024') throw Error('NOT_HIDDEN')
  if(event.kind==='noise'){
    if(typeof event.aboveWhisper!=='boolean') throw Error('NOISE')
    if(event.aboveWhisper) delete u.hidden
  }else if(event.kind==='search'){
    if(typeof event.enemy!=='boolean') throw Error('SEARCH')
    if(bounded(event.total,-2147483648,2147483647)>=u.hidden.dc&&event.enemy) delete u.hidden
  }else if(event.kind==='stop') delete u.hidden
  else throw Error('REVEAL')
  return t.frame
}

// A tied contest preserves existing concealment. Passive detection is
// compared on entry. The world supplies noise and changes to clear sight.
export function discover(c:Catalog,f:Frame,revision:number,actor:string,
  event:{kind:'noise'|'stop'}|{kind:'clear',observer:string}|{kind:'search',observer:string,total:number}){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  if(!u.concealed||c.index.edition!=='2014') throw Error('NOT_CONCEALED')
  if(event.kind==='noise'||event.kind==='stop') delete u.concealed
  else if(event.kind==='clear'||event.kind==='search'){
    const list=u.concealed.observers
    const index=list.indexOf(event.observer)
    if(index<0) throw Error('OBSERVER')
    if(event.kind==='clear'||bounded(event.total,-2147483648,2147483647)>u.concealed.total){
      list.splice(index,1)
      if(!list.length) delete u.concealed
    }
  }else throw Error('DISCOVERY')
  return t.frame
}

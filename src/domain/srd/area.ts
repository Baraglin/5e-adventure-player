import {withInspiration,type InspirationChoice} from './bard.ts'
import {actionSpec} from './registry.ts'
import {beginSeries} from './strikes.ts'
import {freeCast} from './rays.ts'
import {character} from './character.ts'
import type {Breath} from './registry.ts'
import {project,pure,protectedFrom} from './projection.ts'
import {restoreBody,checkDestination,legendaryCost,releaseBeyondReach,hurtObject,disciplineSave,Transition,distance,pay} from './effects.ts'
import type {Frame,Catalog,Sight} from './effects.ts'
import {bounded,resolveSource,damageTypes,type Damage} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'
import {evade,conditionImmune,creatureDamage,creatureSave} from './creatures.ts'

type Point=Frame['units'][string]['position']
type Response={
  inspiration?:InspirationChoice,
  // The world supplies submersion separately from independent resistances.
  submerged?:boolean,inorganic?:boolean,
  discipline?:{replacement?:Evidence},visible?:boolean,modifier:number,cover:0|2|5,advantage:boolean,disadvantage:boolean,
  defenses:Parameters<typeof creatureDamage>[5],save?:Evidence,focus?:Evidence
}

// Point positions in feet. The authoritative world supplies unobstructed
// paths and any applicable cover, save bonuses and external defenses.
type Replacement={start?:string,replace:string}

// Pay only after ownership and availability checks. Pending saves and damage
// return requests without committing the working frame or consuming slots.
function payBreath(t:Transition,actor:string,action:string,choice?:Replacement){
  if(!choice) return t.action(actor,'action')
  const f=t.frame
  const attacker=t.get(actor).statblock
  const {status,speed}=t.view(actor)
  if(!attacker||status.incapacitated) throw Error('BREATH_ACTOR')
  if(choice.start!==undefined){
    if(f.series) throw Error('SERIES')
    const opened=beginSeries(t.catalog,f.battle,{actor,speed,incapacitated:false},attacker,choice.start,t.id)
    f.battle=opened.state
    f.series=opened.series
  }
  const series=f.series
  const swap=series?.breathSwap
  if(!series||series.owner!==actor||series.attacker!==attacker||series.round!==f.battle.round||
    f.battle.actors[f.battle.current].id!==actor||f.battle.action||!swap||swap.action!==action||
    !swap.eligible.includes(choice.replace)) throw Error('BREATH_SWAP')
  const remaining=series.remaining.slice()
  for(let n=0;n<swap.cost;n++){
    const slot=remaining.indexOf(choice.replace)
    if(slot<0) throw Error('BREATH_SLOT')
    remaining.splice(slot,1)
  }
  if(!remaining.length) delete f.series
  else{
    f.series={...series,remaining}
    delete f.series.breathSwap
  }
}

export function exhale(c:Catalog,f:Frame,revision:number,actor:string,action:string,
  aim:Point,clear:Sight['clear'],responses:ReadonlyMap<string,Response>,damage?:Evidence,choice?:Replacement){
  const t=new Transition(c,f,revision)
  const owner=t.get(actor)
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  const spec=actionSpec(row,owner.statblock,'breath')
  if(!spec||owner.discharged) throw Error('BREATH')
  if(spec.requiresFreeJaws&&Object.values(f.units).some(u=>u.effects.some(e=>
    e.kind==='condition'&&e.owner===actor&&e.hold))) throw Error('GRAPPLING')
  payBreath(t,actor,action,choice)
  owner.discharged=action
  const contains=directional(owner.position,aim,spec,clear)
  const failed:string[]=[]
  const result=impact(t,spec,false,(id,p)=>id!==actor&&contains(p),responses,damage,[],failed)
  if(result.kind==='resolved'&&spec.slow){
    for(const id of failed) t.add(id,{kind:'speed',amount:-10,owner:actor,source:action,until:t.until(actor,'end')})
  }
  return result
}

// Resolve the burst at the original position. The world authorizes the flight
// path and accounts for terrain and interruptions before committing the frame.
export function wingAttack(c:Catalog,f:Frame,revision:number,actor:string,option:string,
  clear:Sight['clear'],responses:ReadonlyMap<string,Response>,damage?:Evidence,
  path?:{destination:Point,cost:(from:Point,to:Point)=>number}){
  const t=new Transition(c,f,revision)
  const {wing}=legendaryCost(t,actor,option,false)
  if(!wing) throw Error('WING_ATTACK')
  const owner=t.get(actor)
  const failed:string[]=[]
  const result=impact(t,{ability:'Dex',dc:wing.dc,count:2,sides:6,damage:'Bludgeoning',wingBonus:wing.bonus},
    false,(id,p)=>id!==actor&&distance(owner.position,p)<=wing.radius&&clear(owner.position,p),
    responses,damage,[],failed)
  if(result.kind!=='resolved') return result
  for(const id of failed){
    const u=t.get(id)
    if(u.health.status==='dead'||t.view(id).status.has('Prone')||
      u.statblock&&conditionImmune(c,u.statblock,wing.prone,{})) continue
    t.add(id,{kind:'condition',id:wing.prone,owner:actor,source:option,until:{kind:'permanent'}})
  }
  if(path){
    const view=project(c,t.frame,actor,'fly')
    if(view.status.has('Prone')||!view.speed) throw Error('FLIGHT')
    const min=Math.ceil(distance(owner.position,path.destination))
    bounded(path.cost(owner.position,path.destination),min,Math.floor(view.speed/2))
    owner.position=[...path.destination]
    releaseBeyondReach(t,actor)
  }
  return result
}

function directional(origin:Point,aim:Point,spec:Pick<Breath,'width'|'length'>,clear:Sight['clear']){
  const length=distance(origin,aim)
  if(!length||!Number.isFinite(length)) throw Error('AIM')
  const axis=aim.map((v,i)=>(v-origin[i])/length)
  return (position:Point)=>{
    const d=position.map((v,i)=>v-origin[i])
    const forward=d.reduce((sum,v,i)=>sum+axis[i]*v,0)
    const radius=(spec.width??forward)/2
    return forward>=0&&forward<=spec.length&&
      Math.hypot(...d.map((v,i)=>v-forward*axis[i]))<=radius&&clear(origin,position)
  }
}

function sensoryCondition(t:Transition,actor:string,source:string,target:string,label:'Blinded'|'Deafened',
  until:Parameters<Transition['add']>[1]['until'],dc?:number){
  const c=t.catalog
  const id=c.index.progression['sense:'+label]?.[0]
  if(!id) throw Error('SENSE_CONDITION')
  const block=t.get(target).statblock
  if(!block||!conditionImmune(c,block,id,{}))
    t.add(target,{owner:actor,kind:'condition',source,id,until,...(dc?{endSave:dc,repeat:'sensory' as const}:{})})
}

export function sensoryLoss(c:Catalog,f:Frame,revision:number,cmd:Parameters<typeof pay>[1]&{dc:number},sight:Sight,
  choices:ReadonlyMap<string,Response&{condition:'Blinded'|'Deafened'}>){
  const t=new Transition(c,f,revision)
  const {level}=pay(t,cmd)
  const operation=c.index.spells[cmd.spell]?.op
  const {actor,spell}=cmd
  const dc=bounded(cmd.dc,1,99)
  if(operation!=='sensory'||choices.size<1||choices.size>level-1||!t.view(actor).status.canSee)
    throw Error('SENSE_TARGETS')
  const from=t.get(actor).position
  const targets=f.battle.actors.filter(({id})=>choices.has(id))
  if(targets.length!==choices.size) throw Error('SENSE_TARGETS')
  for(const {id} of targets){
    const u=t.get(id)
    if(!['Blinded','Deafened'].includes(choices.get(id)!.condition)||u.health.status==='dead'||
      distance(from,u.position)>(c.index.edition==='2014'?30:120)||!sight.visible(actor,u.position,id)||
      !sight.clear(from,u.position)) throw Error('SENSE_TARGETS')
  }
  const outcome=areaSaves(t,{ability:'Con',dc},true,targets,choices)
  if(outcome.kind==='saves') return outcome
  for(const {id,saved} of outcome.results)
    if(!saved) sensoryCondition(t,actor,spell,id,choices.get(id)!.condition,{kind:'time',at:f.time+60},dc)
  return {kind:'resolved',frame:t.frame} as const
}

export function colorSpray(c:Catalog,f:Frame,revision:number,cmd:Parameters<typeof pay>[1],aim:Point,
  clear:Sight['clear'],input:{edition:'2014',order:string[],dice?:Evidence}|{edition:'2024',dc:number,responses:ReadonlyMap<string,Response>}){
  const t=new Transition(c,f,revision)
  const {level}=pay(t,cmd)
  const operation=c.index.spells[cmd.spell]?.op
  const {actor,spell}=cmd
  if(operation!=='color'||c.index.edition!==input.edition) throw Error('COLOR_SPRAY')
  const inside=directional(t.get(actor).position,aim,{length:15,width:null},clear)
  const targets=f.battle.actors.filter(({id})=>id!==actor&&t.get(id).health.status!=='dead'&&inside(t.get(id).position))
  if(input.edition==='2024'){
    if(input.responses.size!==targets.length) throw Error('RESPONSES')
    const outcome=areaSaves(t,{ability:'Con',dc:bounded(input.dc,1,99)},true,targets,input.responses)
    if(outcome.kind==='saves') return outcome
    for(const {id,saved} of outcome.results)
      if(!saved) sensoryCondition(t,actor,spell,id,'Blinded',t.until(actor,'end'))
  }else{
    // Require an explicit tie order. Only equal-HP peers may be reordered.
    const eligible=new Set(targets.filter(({id})=>{
      const s=t.view(id).status
      return s.canSee&&!s.has('Unconscious')
    }).map(x=>x.id))
    if(input.order.length!==eligible.size) throw Error('COLOR_ORDER')
    let last=0
    for(const id of input.order){
      if(!eligible.delete(id)||t.get(id).health.hp<last) throw Error('COLOR_ORDER')
      last=t.get(id).health.hp
    }
    const pool=execute(c.rules,'2014',{op:'damageDice',id:t.id+'/color',modifier:0,critical:false,
      pool:[{count:4+2*level,sides:10}]},input.dice)
    if(typeof pool!=='number') return {kind:'pool',request:pool} as const
    let remaining=pool
    for(const id of input.order){
      remaining-=t.get(id).health.hp
      if(remaining<0) break
      sensoryCondition(t,actor,spell,id,'Blinded',t.until(actor,'start'))
    }
  }
  return {kind:'resolved',frame:t.frame} as const
}

export function acidSplash(c:Catalog,f:Frame,revision:number,cmd:Parameters<typeof freeCast>[1]&{dc:number},
  aim:{edition:'2014',targets:string[]}|{edition:'2024',center:Point},clear:Sight['clear'],
  responses:ReadonlyMap<string,Response>,damage?:Evidence){
  const t=new Transition(c,f,revision)
  if(aim.edition!==c.index.edition||c.index.spells[resolveSource(c.index,aim.edition,cmd.spell,c.load).id]?.op!=='splash')
    throw Error('ACID_SPLASH')
  const count=freeCast(t,cmd)
  const origin=t.get(cmd.actor).position
  let contains:(id:string,p:Point)=>boolean
  if(aim.edition==='2014'){
    const ids=aim.targets
    if(!Array.isArray(ids)||ids.length<1||ids.length>2||new Set(ids).size!==ids.length) throw Error('ACID_TARGETS')
    for(const id of ids){
      const u=t.get(id)
      if(u.health.status==='dead'||distance(origin,u.position)>60||!clear(origin,u.position)||
        distance(t.get(ids[0]).position,u.position)>5) throw Error('ACID_TARGETS')
    }
    contains=id=>ids.includes(id)
  }else{
    const center=aim.center
    if(distance(origin,center)>60||!clear(origin,center)) throw Error('CENTER')
    contains=(_,p)=>distance(center,p)<=5&&clear(center,p)
  }
  return impact(t,{dc:bounded(cmd.dc,1,99),ability:'Dex',damage:'Acid',count,sides:6,negate:true},true,contains,responses,damage)
}

export function inflictWounds(c:Catalog,f:Frame,revision:number,cmd:Parameters<typeof pay>[1]&{dc:number},
  target:string,sight:Sight,response:Response,damage?:Evidence){
  const t=new Transition(c,f,revision)
  const {level}=pay(t,cmd)
  const operation=c.index.spells[cmd.spell]?.op
  if(c.index.edition!=='2024'||operation!=='wounds'||t.get(target).health.status==='dead'||
    !sight.touch(cmd.actor,target)||!sight.clear(t.get(cmd.actor).position,t.get(target).position)) throw Error('WOUNDS')
  return impact(t,{dc:bounded(cmd.dc,1,99),ability:'Con',damage:'Necrotic',count:level+1,sides:10},
    true,id=>target===id,new Map([[target,response]]),damage)
}

export function areaSpell(c:Catalog,f:Frame,revision:number,cmd:Parameters<typeof pay>[1]&{
  dc:number,aim:Point,includeOrigin?:boolean},geometry:Pick<Sight,'clear'>&{aroundCorners?:Sight['clear']},
  responses:ReadonlyMap<string,Response>,damage?:Evidence){
  const t=new Transition(c,f,revision)
  const {level}=pay(t,cmd)
  const operation=c.index.spells[cmd.spell]?.op
  const {aim,actor}=cmd
  const origin=t.get(actor).position
  const modern=c.index.edition==='2024'
  const dc=bounded(cmd.dc,1,99)
  let spec:Breath,contains:(p:Point)=>boolean
  const shatter=operation==='shatter',cold=operation==='freeze'
  const sphere=operation==='fireSphere'||operation==='deathSphere'||shatter
  if(sphere){
    if(distance(origin,aim)>(shatter?60:150)||!geometry.clear(origin,aim)||cmd.includeOrigin!==undefined) throw Error('CENTER')
    const fire=operation==='fireSphere'
    spec=shatter?{dc,length:10,width:null,count:level+1,sides:8,damage:'Thunder',ability:'Con'}:fire?{dc,length:20,width:null,count:8+level-3,sides:6,damage:'Fire',ability:'Dex'}:
      {dc,length:60,width:null,count:8+2*(level-6),sides:modern?8:6,damage:'Necrotic',ability:'Con'}
    const path=fire&&!modern?geometry.aroundCorners:geometry.clear
    if(!path) throw Error('SPREAD')
    contains=p=>distance(aim,p)<=spec.length&&path(aim,p)
  }else{
    if(!cold&&operation!=='fireCone'&&operation!=='lightningLine') throw Error('AREA_SPELL')
    spec=cold?{dc,length:60,width:null,count:level+3,sides:8,damage:'Cold',ability:'Con'}:operation==='fireCone'?{dc,length:15,width:null,count:3+level-1,sides:6,damage:'Fire',ability:'Dex'}:
      {dc,length:100,width:5,count:8+level-3,sides:6,damage:'Lightning',ability:'Dex'}
    contains=directional(origin,aim,spec,geometry.clear)
  }
  if(spec.damage==='Fire'||!modern&&spec.damage==='Lightning'){
    for(const obj of Object.values(t.frame.objects??{}))
      if(obj.flammable&&!obj.carriedOrWorn&&contains(obj.position)) obj.burning=true
  }
  const objects=shatter?Object.values(t.frame.objects??{}).filter(obj=>{
    if(obj.carriedOrWorn||!obj.hp||!contains(obj.position)) return false
    if(typeof obj.magical!=='boolean') throw Error('OBJECT_MAGIC')
    return !obj.magical
  }):[]
  const saves=new Map<string,Response>()
  if(shatter){
    bounded(responses.size,0,256)
    for(const [id,response] of responses){
      if(!modern&&typeof response.inorganic!=='boolean') throw Error('MATERIAL_RULING')
      const susceptible=modern?t.get(id).type==='construct':response.inorganic
      saves.set(id,{...response,disadvantage:response.disadvantage||!!susceptible})
    }
  }
  const result=impact(t,spec,true,(id,p)=>(sphere||id!==actor||!!cmd.includeOrigin)&&contains(p),
    shatter?saves:responses,damage,objects)
  if(cold&&result.kind==='resolved'){
    for(const id of responses.keys()) if(t.get(id).health.status==='dead')
      t.get(id).frozenStatue={spell:cmd.spell,at:f.time}
  }
  return result
}

function areaSaves(t:Transition,spec:{ability:'Str'|'Dex'|'Con'|'Wis',magic?:boolean,dc:number,against?:'Prone'|'Poison'|'Paralyzed'},spell:boolean,
  targets:Frame['battle']['actors'],responses:ReadonlyMap<string,Response>){
  const c=t.catalog
  const pending=[]
  const results=[]
  for(const [i,{id}] of targets.entries()){
    const response=responses.get(id)
    if(!response||![0,2,5].includes(response.cover)) throw Error('RESPONSE')
    const u=t.get(id)
    const status=t.view(id).status
    const dex=spec.ability==='Dex'
    const traits=dex&&u.hero?character(c,c.index.edition).dexterityTraits(u.hero.training,status,response.visible):undefined
    const auto=(dex||spec.ability==='Str')&&status.automatic
    if(auto&&(response.save||response.inspiration)) throw Error('UNREQUESTED')
    const cover=dex?response.cover:0
    const test={id:t.id+'/save/'+i,target:spec.dc-cover,exhaustion:u.exhaustion,
      advantage:response.advantage||!!traits?.advantage||dex&&targets[i].dodging,
      disadvantage:response.disadvantage||dex&&status.dexDisadvantage}
    if(response.discipline&&(response.inspiration||auto||u.statblock||!response.save)) throw Error('DISCIPLINE')
    const result=response.discipline?disciplineSave(t,id,{...test,op:'d20',purpose:'save',
      modifier:bounded(response.modifier,-100,100)},response.save!,response.discipline.replacement):auto?{success:false}:
      withInspiration(t,id,test.id,response.inspiration,bonus=>u.statblock?creatureSave(c,u.statblock,spec.ability,
      {...test,health:u.health,magical:spell||!!spec.magic,spell,against:spec.against},response.save,bonus):execute(c.rules,c.index.edition,
      {...test,op:'d20',purpose:'save',modifier:bounded(response.modifier,-100,100)+bonus},response.save)).result
    if(typeof result!=='object') throw Error('SAVE')
    if(!('success' in result)) pending.push({id,roll:result})
    else results.push({id,response,evasion:dex&&u.statblock?evade(c,u.statblock,status.incapacitated):traits?.evasion,saved:result.success})
  }
  if(pending.length) return {kind:'saves',pending} as const
  return {kind:'saved',results} as const
}

export function deathThroes(c:Catalog,f:Frame,revision:number,actor:string,clear:Sight['clear'],
  responses:ReadonlyMap<string,Response&{force?:Response['defenses']}>,damage?:Evidence,
  planar?:{world:Parameters<typeof restoreBody>[2],force?:Evidence}){
  const t=new Transition(c,f,revision,actor)
  const u=t.get(actor)
  const key=resolveSource(c.index,c.index.edition,u.statblock!,c.load).creature?.traits.throes
  if(!key) throw Error('THROES')
  const spec=resolveSource(c.index,c.index.edition,key,c.load).trait
  if(spec?.kind!=='throes'||(c.index.edition==='2024')!==!!planar) throw Error('THROES')
  const inside=(_:string,p:Point)=>distance(u.position,p)<=spec.radius&&clear(u.position,p)
  u.burstSpent=true
  if(planar) restoreBody(u,{home:'Abyss',remains:'none'},planar.world)
  else{
    u.weaponsDestroyed=true
    for(const obj of Object.values(t.frame.objects??{}))
      if(obj.flammable&&!obj.carriedOrWorn&&inside('',obj.position)) obj.burning=true
  }
  if(responses.size>f.battle.actors.length) throw Error('RESPONSES')
  for(const response of responses.values()) if(!!response.force!==!!planar) throw Error('FORCE_DEFENSE')
  if(!responses.size&&planar?.force) throw Error('UNREQUESTED')
  return impact(t,spec,false,inside,responses,damage,[],undefined,planar)
}

export function deathBurst(c:Catalog,f:Frame,revision:number,actor:string,clear:Sight['clear'],
  responses:ReadonlyMap<string,Response>,damage?:Evidence){
  const t=new Transition(c,f,revision,actor)
  const u=t.get(actor)
  const key=resolveSource(c.index,c.index.edition,u.statblock!,c.load).creature!.traits.burst
  if(!key) throw Error('BURST')
  const spec=resolveSource(c.index,c.index.edition,key,c.load).trait
  if(spec?.kind!=='burst') throw Error('BURST')
  u.burstSpent=true
  const inside=(_:string,p:Point)=>distance(u.position,p)<=spec.radius&&clear(u.position,p)
  const effect=spec.effect
  if(effect.kind==='damage'){
    if(effect.ignite) for(const obj of Object.values(t.frame.objects??{}))
      if(obj.flammable&&!obj.carriedOrWorn&&inside('',obj.position)) obj.burning=true
    return impact(t,{...effect,ability:spec.ability,dc:spec.dc},false,inside,responses,damage)
  }
  if(damage) throw Error('UNREQUESTED')
  const targets=f.battle.actors.filter(({id})=>t.get(id).health.status!=='dead'&&inside(id,t.get(id).position))
  if(targets.length!==responses.size) throw Error('RESPONSES')
  const outcome=areaSaves(t,spec,false,targets,responses)
  if(outcome.kind==='saves') return outcome
  for(const {id,saved} of outcome.results){
    const block=t.get(id).statblock
    if(!saved&&(!block||!conditionImmune(c,block,effect.condition,{})))
      t.add(id,{kind:'condition',owner:actor,source:key,id:effect.condition,dustRound:0,until:{kind:'time',at:f.time+60}})
  }
  return {kind:'resolved',frame:t.frame} as const
}

export function clearDust(c:Catalog,f:Frame,revision:number,actor:string,owner:string,response:Response){
  const t=new Transition(c,f,revision)
  const b=f.battle
  const slot=b.actors[b.current]
  const u=t.get(actor)
  const e=u.effects.find(e=>e.kind==='condition'&&e.owner===owner&&e.dustRound!==undefined)
  if(slot.id!==actor||e?.kind!=='condition'||e.dustRound===b.round||u.health.status==='dead') throw Error('DUST_WINDOW')
  const spec=resolveSource(c.index,'2014',e.source,c.load).trait
  if(spec?.kind!=='burst'||spec.effect.kind!=='blind') throw Error('DUST')
  const result=areaSaves(t,spec,false,[slot],new Map([[actor,response]]))
  if(result.kind==='saves') return result
  if(result.results[0].saved) u.effects=u.effects.filter(x=>x!==e)
  else e.dustRound=b.round
  return {kind:'resolved',frame:t.frame} as const
}

export function saveHit(c:Catalog,f:Frame,revision:number,actor:string,action:string,target:string,
  sight:Sight,response:Response,damage?:Evidence){
  const t=new Transition(c,f,revision)
  const row=resolveSource(c.index,'2024',action,c.load)
  const caster=t.get(actor),victim=t.get(target)
  const spec=actionSpec(row,caster.statblock,'saveHit')
  const range=distance(caster.position,victim.position)
  const status=t.view(target).status
  if(!spec||actor===target||victim.health.status==='dead'||
    !sight.clear(caster.position,victim.position)) throw Error('SAVE_TARGET')
  if(spec.kind==='trample'&&(range>5||!status.has('Prone'))||
    spec.kind==='pummel'&&(!status.has('Grappled')||!victim.effects.some(e=>
      e.kind==='condition'&&e.owner===actor&&e.hold&&range<=e.hold.reach))||
    spec.kind==='lightning'&&(range>120||t.view(actor).status.has('Blinded')||!sight.visible(actor,victim.position,target)))
    throw Error('SAVE_TARGET')
  t.action(actor,spec.kind==='trample'?'bonus':'action')
  return impact(t,{ability:'Dex',dc:spec.dc,count:spec.count,sides:spec.sides,bonus:spec.bonus,
    damage:spec.kind==='lightning'?'Lightning':'Bludgeoning'},false,id=>id===target,new Map([[target,response]]),damage)
}

export function deathGlare(c:Catalog,f:Frame,revision:number,actor:string,action:string,target:string,
  sight:Sight,response:Response,damage?:Evidence){
  const t=new Transition(c,f,revision)
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  const hag=t.get(actor),victim=t.get(target)
  const spec=actionSpec(row,hag.statblock,'glare')
  const slot=f.battle.actors.find(a=>a.id===target)
  const status=t.view(target).status
  if(!spec||!slot||actor===target||victim.health.status==='dead'||
    !status.has('Frightened')||distance(hag.position,victim.position)>spec.range||
    t.view(actor).status.has('Blinded')||!sight.visible(actor,victim.position,target)||
    !sight.clear(hag.position,victim.position)) throw Error('GLARE_TARGET')
  t.action(actor,'action')
  if(!spec.mutual){
    if(hag.discharged) throw Error('RECHARGE')
    hag.discharged=action
  }
  const done={kind:'resolved',frame:t.frame} as const
  if(spec.mutual&&(status.has('Blinded')||!sight.visible(target,hag.position,actor))){
    if(response.save||response.focus||response.discipline||response.inspiration||damage) throw Error('UNREQUESTED')
    return done
  }
  const outcome=areaSaves(t,{ability:'Wis',dc:spec.dc,magic:spec.mutual},false,[slot],new Map([[target,response]]))
  if(outcome.kind==='saves') return outcome
  if(outcome.results[0].saved||spec.mutual||victim.health.hp<=spec.threshold){
    if(damage||response.focus) throw Error('UNREQUESTED')
    if(!outcome.results[0].saved&&victim.health.hp){
      // A direct drop to zero deals no damage and leaves temporary HP intact.
      victim.health={...victim.health,hp:0,status:'dying',successes:0,failures:0}
      t.refresh(target)
    }
    return done
  }
  const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/damage',critical:false,
    modifier:0,pool:[{count:3,sides:8}]},damage)
  if(typeof raw!=='number') return {kind:'damage',roll:raw} as const
  const flags={...response.defenses,resistant:response.defenses.resistant||status.resistant||protectedFrom(victim,'Psychic')}
  const amount=victim.statblock?creatureDamage(c,victim.statblock,'Psychic',raw,
    {attack:false,magic:false,weapon:false,spell:false,silvered:false,adamantine:false,good:false,blessed:false},flags):
    execute(c.rules,c.index.edition,{op:'defenses',damage:raw,...flags}) as number
  t.hit(target,amount,false,response.focus,undefined,{types:['Psychic']})
  return done
}

export function holyBurst(c:Catalog,f:Frame,revision:number,actor:string,action:string,center:Point,
  world:Pick<Sight,'visible'|'clear'>&{enemy:(actor:string,target:string)=>boolean},responses:ReadonlyMap<string,Response>,damage?:Evidence,start?:string){
  const t=new Transition(c,f,revision)
  const row=resolveSource(c.index,'2024',action,c.load)
  const u=t.get(actor)
  const spec=actionSpec(row,u.statblock,'holyBurst')
  if(!spec||distance(u.position,center)>spec.range||
    t.view(actor).status.has('Blinded')||!world.visible(actor,center)) throw Error('HOLY_BURST')
  if(start!==undefined){
    if(f.series) throw Error('SERIES')
    const {status,speed}=t.view(actor)
    const opened=beginSeries(c,f.battle,{actor,speed,incapacitated:status.incapacitated},u.statblock!,start,t.id,action)
    if(opened.series.remaining.length!==2||!opened.series.remaining.every(slot=>slot===action))
      throw Error('BURST_SERIES')
    t.frame.battle=opened.state
    t.frame.series={...opened.series,step:1,remaining:[action]}
  }else if(f.series){
    const s=f.series
    if(s.owner!==actor||s.attacker!==u.statblock||s.round!==f.battle.round||f.battle.action||
      f.battle.actors[f.battle.current].id!==actor||t.view(actor).status.incapacitated||
      s.remaining.length!==1||s.remaining[0]!==action) throw Error('BURST_SERIES')
    delete t.frame.series
  }else t.action(actor,'action')
  return impact(t,{ability:'Dex',dc:spec.dc,count:7,sides:6,damage:'Radiant'},false,
    (id,p)=>actor!==id&&distance(center,p)<=spec.radius&&world.clear(center,p)&&world.enemy(actor,id),responses,damage)
}

export function teleportBurst(c:Catalog,f:Frame,revision:number,actor:string,option:string,inLair:boolean,destination:Point,
  world:Pick<Sight,'visible'|'clear'>&{vacant:(actor:string,point:Point)=>boolean},responses:ReadonlyMap<string,Response>,damage?:Evidence){
  const t=new Transition(c,f,revision)
  const {flash}=legendaryCost(t,actor,option,inLair)
  if(!flash) throw Error('FLASH')
  checkDestination(t,actor,actor,destination,60,world)
  const owner=t.get(actor)
  const arrival=flash==='arrival'
  const center=arrival?destination:owner.position
  owner.position=[...destination]
  releaseBeyondReach(t,actor)
  return impact(t,arrival?{ability:'Dex',dc:25,count:2,sides:10,damage:'Radiant'}:
    {ability:null,count:2,sides:10,damage:'Necrotic'},false,
    (id,p)=>(!arrival||id!==actor)&&distance(center,p)<=10&&world.clear(center,p),responses,damage)
}

function impact(t:Transition,spec:(Omit<Breath,'length'|'width'>|{ability:null,count:2,sides:10,damage:'Necrotic'})&{bonus?:number,wingBonus?:number,steam?:boolean,negate?:boolean},spell:boolean,inside:(id:string,p:Point)=>boolean,
  responses:ReadonlyMap<string,Response>,damage?:Evidence,objects:Parameters<typeof hurtObject>[0][]=[],failed?:string[],second?:{force?:Evidence}){
  const {frame:f,catalog:c}=t
  const targets=f.battle.actors.filter(({id})=>{
    const u=t.get(id)
    return u.health.status!=='dead'&&inside(id,u.position)
  })
  if(targets.length!==responses.size) throw Error('RESPONSES')
  if(!targets.length&&!objects.length){
    if(damage) throw Error('UNREQUESTED')
    return {kind:'resolved',frame:t.frame} as const
  }
  const outcome=spec.ability===null?{kind:'saved' as const,results:targets.map(({id})=>{
    const response=responses.get(id)
    if(!response||response.save||response.discipline||response.inspiration) throw Error('RESPONSES')
    return {id,response,saved:false,evasion:false}
  })}:areaSaves(t,{...spec,against:spec.wingBonus!==undefined?'Prone':spec.damage==='Poison'?'Poison':undefined},spell,targets,responses)
  if(outcome.kind==='saves') return outcome
  const {results}=outcome
  const negate=spec.wingBonus!==undefined||spec.negate
  if(negate&&results.every(r=>r.saved)){
    if(damage) throw Error('UNREQUESTED')
    return {kind:'resolved',frame:t.frame} as const
  }
  const total=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/damage',
    critical:false,modifier:spec.wingBonus??spec.bonus??0,pool:[{count:spec.count,sides:spec.sides}]},damage)
  if(typeof total!=='number') return {kind:'damage',roll:total} as const
  const force=second?execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/force',
    critical:false,modifier:0,pool:[{count:9,sides:6}]},second.force):0
  if(typeof force!=='number') return {kind:'damage',roll:force} as const
  for(const obj of objects) hurtObject(obj,total)
  for(const [i,{id,response,saved,evasion}] of results.entries()){
    if(negate&&saved) continue
    if(!saved) failed?.push(id)
    const block=t.get(id).statblock
    function component(raw:number,type:Damage,defense:Response['defenses']){
      const amount=negate?raw:saved&&evasion?0:saved||evasion?Math.floor(raw/2):raw
      const defenses={...defense,immune:defense.immune||type==='Poison'&&pure(c,t.get(id)),
        resistant:defense.resistant||!!response.submerged&&type==='Fire'&&!spec.steam||protectedFrom(t.get(id),type)||t.view(id).status.resistant}
      if(block) t.absorb(id,type,amount)
      return block?creatureDamage(c,block,type,amount,{attack:false,magic:spell,weapon:false,
        spell,silvered:false,adamantine:false,good:false,blessed:false},defenses):
        execute(c.rules,c.index.edition,{op:'defenses',damage:amount,...defenses}) as number
    }
    const value=component(total,spec.damage,response.defenses)+
      (second?component(force,'Force',(response as Response&{force:Response['defenses']}).force):0)
    t.hit(id,value,false,response.focus,t.id+'/focus/'+i,{types:second?[spec.damage,'Force']:[spec.damage]})
  }
  return {kind:'resolved',frame:t.frame} as const
}

// Legacy design guidance. The scenario chooses the band, exact DC or attack
// modifier and exposed targets. Only mundane half-on-save effects enter impact.
type Severity='Setback'|'Dangerous'|'Deadly'
function trapProfile(c:Catalog,level:number,danger:Severity){
  if(c.index.edition!=='2014'||!['Setback','Dangerous','Deadly'].includes(danger)) throw Error('TRAP')
  function part(key:string){
    const ids=c.index.progression['trap:'+key]
    if(ids?.length!==1) throw Error('TRAP_TABLE')
    return resolveSource(c.index,c.rules.edition,ids[0],c.load)
  }
  const limits=part(danger).trap,counts=part(String(bounded(level,1,20))).severity
  if(!limits||!counts) throw Error('TRAP_TABLE')
  return {...limits,count:counts[danger]}
}

export function trapAttack(c:Catalog,level:number,danger:Severity,modifier:number,id:string,
  armor:number,advantage:boolean,disadvantage:boolean,proof?:Evidence){
  const {attack,count}=trapProfile(c,level,danger)
  const result=execute(c.rules,c.index.edition,{op:'d20',purpose:'attack',modifier:bounded(modifier,...attack),
    target:armor,id,advantage,disadvantage,exhaustion:0},proof)
  if(typeof result!=='object') throw Error('ATTACK')
  return {result,count}
}

export function trapArea(c:Catalog,f:Frame,revision:number,scenario:{
  level:number,danger:Severity,dc:number,ability:'Dex'|'Con',damage:Damage,targets:readonly string[]
},responses:ReadonlyMap<string,Response>,proof?:Evidence){
  const {level,danger,dc,ability,damage,targets}=scenario
  const {save,count}=trapProfile(c,level,danger)
  if(!['Dex','Con'].includes(ability)||!damageTypes.includes(damage)) throw Error('TRAP_EFFECT')
  bounded(targets.length,1,256)
  const t=new Transition(c,f,revision)
  const exposed=new Set(targets)
  if(exposed.size!==targets.length) throw Error('DUPLICATE_TARGET')
  for(const key of exposed) t.get(key)
  return impact(t,{ability,damage,count,sides:10,dc:bounded(dc,...save)},false,id=>exposed.has(id),responses,proof)
}

// A trusted world event supplies thawing. The spell sets no fixed deadline.
export function thaw(c:Catalog,f:Frame,revision:number,target:string,source:string){
  const t=new Transition(c,f,revision),u=t.get(target)
  if(!u.frozenStatue||u.frozenStatue.spell!==source||u.health.status!=='dead'||
    c.index.spells[resolveSource(c.index,c.rules.edition,source,c.load).id]?.op!=='freeze') throw Error('STATUE')
  delete u.frozenStatue
  return t.frame
}

type Wave={normal:Point,right:Point,offset:[number,number],includeOrigin:boolean}
type Exposure={secured:boolean,entirelyInside:boolean}
function displace(origin:Point,from:Point,feet:number,decision:Displacement,record:(reference:string)=>void):Point{
  const length=distance(origin,from)
  if(decision.kind==='ruling'){
    if(typeof decision.reference!=='string'||!decision.reference.trim()||decision.reference.length>128||
      distance(from,decision.destination)>feet+1e-9||Math.abs(distance(origin,decision.destination)-
        length-distance(from,decision.destination))>1e-8) throw Error('PUSH_RULING')
    record(decision.reference)
    return [...decision.destination]
  }
  if(!length||decision.kind!=='clear') throw Error('PUSH_DIRECTION')
  const at=(i:number)=>from[i]+feet*(from[i]-origin[i])/length
  return [at(0),at(1),at(2)]
}

export function controlCone(c:Catalog,f:Frame,revision:number,actor:string,action:string,aim:Point,
  clear:Sight['clear'],responses:ReadonlyMap<string,Response>,choice?:Replacement){
  const t=new Transition(c,f,revision)
  const owner=t.get(actor)
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  const spec=actionSpec(row,owner.statblock,'controlBreath')??actionSpec(row,owner.statblock,'slowing')
  if(!spec||row.breath&&owner.discharged) throw Error('CONTROL_BREATH')
  payBreath(t,actor,action,choice)
  if(row.breath) owner.discharged=action
  const contains=directional(owner.position,aim,{length:spec.length,width:null},clear)
  const targets=f.battle.actors.filter(({id})=>id!==actor&&t.get(id).health.status!=='dead'&&contains(t.get(id).position))
  if(targets.length!==responses.size) throw Error('RESPONSES')
  const outcome=areaSaves(t,{ability:'Con',dc:spec.dc,against:row.controlBreath&&!row.controlBreath.prone?'Paralyzed':undefined},false,targets,responses)
  if(outcome.kind==='saves') return outcome
  for(const {id,saved} of outcome.results) if(!saved) t.applyBreath(id,actor,action)
  return {kind:'resolved',frame:t.frame} as const
}

export function wakeFromBreath(c:Catalog,f:Frame,revision:number,actor:string,target:string,canReach:boolean){
  const t=new Transition(c,f,revision)
  const u=t.get(target)
  if(actor===target||canReach!==true||c.index.edition==='2024'&&distance(t.get(actor).position,u.position)>5||
    !u.effects.some(e=>e.kind==='condition'&&e.breathStage==='sleep')) throw Error('WAKE_TARGET')
  t.action(actor,'action')
  u.effects=u.effects.filter(e=>e.kind!=='condition'||e.breathStage!=='sleep')
  t.refresh(target)
  return t.frame
}

export function repel(c:Catalog,f:Frame,revision:number,actor:string,action:string,aim:Point,
  world:{clear:Sight['clear'],push:(id:string,from:Point,maximum:number)=>{feet:number,path:Displacement}},
  responses:ReadonlyMap<string,Response>,choice?:Replacement){
  const t=new Transition(c,f,revision)
  const owner=t.get(actor)
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  const spec=actionSpec(row,owner.statblock,'repulsion')
  if(!spec||row.breath&&owner.discharged) throw Error('REPULSION')
  payBreath(t,actor,action,choice)
  if(row.breath) owner.discharged=action
  const contains=directional(owner.position,aim,{length:spec.length,width:null},world.clear)
  const targets=f.battle.actors.filter(({id})=>id!==actor&&t.get(id).health.status!=='dead'&&contains(t.get(id).position))
  if(targets.length!==responses.size) throw Error('RESPONSES')
  const outcome=areaSaves(t,{ability:'Str',dc:spec.dc,against:spec.prone?'Prone':undefined},false,targets,responses)
  if(outcome.kind==='saves') return outcome
  const rulings:{id:string,reference:string}[]=[]
  for(const {id,saved} of outcome.results){
    if(saved) continue
    const u=t.get(id)
    const {feet,path}=world.push(id,u.position,spec.feet)
    bounded(feet,row.breath?spec.feet:0,spec.feet)
    if(feet) u.position=displace(owner.position,u.position,feet,path,reference=>rulings.push({id,reference}))
    if(spec.prone&&!t.view(id).status.has('Prone')&&(!u.statblock||!conditionImmune(c,u.statblock,spec.prone,{})))
      t.add(id,{kind:'condition',owner:actor,source:action,id:spec.prone,until:{kind:'permanent'}})
  }
  for(const {id,saved} of outcome.results) if(!saved) releaseBeyondReach(t,id)
  return {kind:'resolved',frame:t.frame,rulings} as const
}

type Displacement={kind:'clear'}|{kind:'ruling',reference:string,destination:Point}
const dot=(a:Point,b:Point)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
function cube(origin:Point,shape:Wave){
  const {normal:n,right:r,offset:[x,y]}=shape
  if(![x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=15)||typeof shape.includeOrigin!=='boolean'||
    ![n,r].every(v=>v.length===3&&v.every(Number.isFinite)&&Math.abs(dot(v,v)-1)<1e-9)||
    Math.abs(dot(n,r))>1e-9) throw Error('CUBE')
  const up:Point=[n[1]*r[2]-n[2]*r[1],n[2]*r[0]-n[0]*r[2],n[0]*r[1]-n[1]*r[0]]
  return (p:Point)=>{
    const d:Point=[p[0]-origin[0],p[1]-origin[1],p[2]-origin[2]]
    return [dot(n,d),dot(r,d)+x,dot(up,d)+y].every(v=>v>=-1e-9&&v<=15+1e-9)
  }
}

export function thunderwave(c:Catalog,f:Frame,revision:number,cmd:Parameters<typeof pay>[1]&{dc:number,shape:Wave},
  world:{clear:Sight['clear'],exposure:(object:string)=>Exposure,
    push:(kind:'creature'|'object',id:string,from:Point)=>Displacement},
  responses:ReadonlyMap<string,Response>,damage?:Evidence){
  const t=new Transition(c,f,revision)
  const {level}=pay(t,cmd)
  const operation=c.index.spells[cmd.spell]?.op
  if(operation!=='wave') throw Error('SPELL')
  const origin=t.get(cmd.actor).position
  const contains=cube(origin,cmd.shape)
  const failed:string[]=[]
  const result=impact(t,{ability:'Con',dc:bounded(cmd.dc,1,99),sides:8,count:level+1,damage:'Thunder'},
    true,(id,p)=>(id!==cmd.actor||cmd.shape.includeOrigin)&&contains(p)&&world.clear(origin,p),responses,damage,[],failed)
  if(result.kind!=='resolved') return result
  const rulings:{kind:'creature'|'object',id:string,reference:string}[]=[]
  function move(kind:'creature'|'object',id:string,from:Point):Point{
    return displace(origin,from,10,world.push(kind,id,from),reference=>rulings.push({kind,id,reference}))
  }
  for(const key of failed){
    const u=t.get(key)
    u.position=move('creature',key,u.position)
  }
  for(const key of failed) releaseBeyondReach(t,key)
  for(const [key,obj] of Object.entries(t.frame.objects??{})){
    if(!contains(obj.position)||!world.clear(origin,obj.position)) continue
    const exposure=world.exposure(key)
    if(typeof exposure.secured!=='boolean'||typeof exposure.entirelyInside!=='boolean') throw Error('EXPOSURE')
    if(!exposure.secured&&exposure.entirelyInside) obj.position=move('object',key,obj.position)
  }
  return {...result,boom:{origin:[...origin],radius:300},rulings} as const
}

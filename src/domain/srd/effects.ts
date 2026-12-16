import {bounded,resolveSource} from './registry.ts'
import {turn} from './combat.ts'
import {concentrate} from './concentration.ts'
import {conditions} from './conditions.ts'
import {planCast} from './casting.ts'
import {changeHealth,validateHealth} from './vitality.ts'
import type {Health} from './vitality.ts'
import type {Evidence} from './rules.ts'
import {heal} from './healing.ts'
import {cantrip} from './cantrips.ts'
import {beginSeries,nextStrike} from './strikes.ts'
import {fighter} from './fighter.ts'
import {doseActive,drink,timedDose,studyBook,potionEffects} from './items.ts'

export type Catalog=Parameters<typeof planCast>[0]
type Resources=Parameters<typeof planCast>[2]
type Battle=Parameters<typeof turn>[1]
type Point=readonly [number,number,number]
type Deadline={kind:'time',at:number}|{kind:'start'|'end',actor:string,round:number}|{kind:'permanent'}
type Effect={source:string,owner:string,until:Deadline,focus?:string}&(
  | {kind:'condition',id:string}
  | {kind:'disease',id:string}
  | {kind:'speed'|'armor',amount:number}
  | {kind:'shield'|'noHealing'|'noReaction'|'noOpportunity'|'undeadPenalty'})
export type Unit={
  hero?:Hero,
  statblock?:string,form?:string,health:Health,type:'undead'|'construct'|'other',position:Point,speed:number,armor:number,
  focus:Parameters<typeof concentrate>[1],effects:Effect[],
  resources:Resources,ready:{spell:string,classId:string,modifier:number}[],
  constitutionSave:number,exhaustion:number,saveAdvantage:boolean,saveDisadvantage:boolean
}
export type Frame={series?:ReturnType<typeof beginSeries>['series'],objects?:Record<string,Scenery>,revision:number,time:number,battle:Battle,units:Record<string,Unit>}
export type Sight={clear:(a:Point,b:Point)=>boolean,visible:(actor:string,b:Point,target?:string)=>boolean,
  touch:(actor:string,target:string)=>boolean}

export function unit(frame:Frame,key:string){
  if(!Object.hasOwn(frame.units,key)) throw Error('UNIT')
  return frame.units[key]
}

export function distance(a:Point,b:Point){
  if(a.length!==3||b.length!==3||![...a,...b].every(Number.isFinite)) throw Error('POSITION')
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
}
export function project(c:Catalog,f:Frame,key:string){
  const u=unit(f,key)
  const ids=new Set<string>()
  const bonuses=new Map<string,number>()
  let shield=false,noHealing=false,noReaction=false,noOpportunity=false
  for(const e of u.effects){
    switch(e.kind){
      case 'condition':ids.add(e.id);break
      case 'speed':case 'armor':{
        const k=e.kind+':'+e.source
        if(!bonuses.has(k)||Math.abs(bonuses.get(k)!)<=Math.abs(e.amount)) bonuses.set(k,e.amount)
        break
      }
      case 'shield':shield=true;break
      case 'noHealing':noHealing=true;break
      case 'noReaction':noReaction=true;break
      case 'noOpportunity':noOpportunity=true;break
    }
  }
  const status=conditions(c,[...ids],u.health.hp===0)
  let armor=u.armor+(shield?5:0),speed=u.speed
  for(const [k,v] of bonuses) if(k.startsWith('speed:')) speed+=v
  else armor+=v
  return {status,armor,speed:status.zeroSpeed||status.cannotMove?0:Math.max(0,speed),
    shield,noHealing,noReaction:noReaction||status.incapacitated,
    noOpportunity:noOpportunity||noReaction||status.incapacitated}
}

export class Transition {
  readonly frame:Frame
  readonly catalog:Catalog
  readonly id:string
  constructor(c:Catalog,previous:Frame,revision:number){
    if(previous.revision!==revision) throw Error('STALE')
    bounded(revision,0,Number.MAX_SAFE_INTEGER-1)
    if(c.index.edition!==c.rules.edition||c.index.source!==c.rules.source||previous.battle.source!==c.index.source)
      throw Error('EDITION')
    bounded(previous.time,0,Number.MAX_SAFE_INTEGER)
    bounded(Object.keys(previous.objects??{}).length,0,256)
    const keys=Object.keys(previous.units)
    bounded(keys.length,1,256)
    if(previous.battle.actors.length!==keys.length||new Set(previous.battle.actors.map(x=>x.id)).size!==keys.length)
      throw Error('ROSTER')
    for(const a of previous.battle.actors){
      const u=unit(previous,a.id)
      bounded(u.effects.length,0,128)
      bounded(u.ready.length,0,1024)
      if(u.hero){
        bounded(u.hero.training.choices.length,1,20)
        bounded(Object.keys(u.hero.books).length,0,256)
        bounded(Object.keys(u.hero.bottles).length,0,256)
        bounded(u.hero.doses.length,0,256)
      }
      validateHealth(u.health)
    }
    this.catalog=c
    this.frame=structuredClone(previous)
    this.frame.revision++
    this.id='event/'+revision
  }
  get(key:string){return unit(this.frame,key)}
  view(key:string){return project(this.catalog,this.frame,key)}
  action(actor:string,cost:'action'|'bonus'|'reaction'){
    const {status,speed,noReaction}=this.view(actor)
    if(cost==='reaction'&&noReaction) throw Error('REACTION')
    this.frame.battle=turn(this.catalog,this.frame.battle,{actor,speed,incapacitated:status.incapacitated},
      cost==='reaction'?{kind:'react',trigger:this.id}:{kind:'spend',cost})
  }
  add(target:string,e:Effect){
    const u=this.get(target)
    if(u.effects.length>=128) throw Error('EFFECT_LIMIT')
    if(e.until.kind==='time') bounded(e.until.at,this.frame.time+1,Number.MAX_SAFE_INTEGER)
    if(e.kind==='condition'){
      const row=resolveSource(this.catalog.index,this.catalog.rules.edition,e.id,this.catalog.load)
      if(row.category!=='condition'||row.name.startsWith('Exhaustion')) throw Error('CONDITION')
    }
    u.effects.push({...e,until:{...e.until}})
    this.refresh(target)
  }
  refresh(actor:string){
    const {status,speed}=this.view(actor)
    if(status.incapacitated&&this.get(actor).focus) this.focus(actor,{kind:'incapacitated'})
    this.frame.battle=turn(this.catalog,this.frame.battle,{actor,speed,incapacitated:status.incapacitated},{kind:'condition'})
  }
  focus(actor:string,event:Parameters<typeof concentrate>[3],proof?:Evidence){
    const u=this.get(actor)
    if(event.kind==='begin'&&this.view(actor).status.incapacitated) throw Error('FOCUS')
    const result=concentrate(this.catalog,u.focus,this.frame.time,event,proof)
    if(result.kind==='pending') throw Error('FOCUS_EVIDENCE')
    u.focus=result.focus
    if(result.ended) for(const target of Object.values(this.frame.units))
      target.effects=target.effects.filter(e=>e.owner!==actor||e.focus!==result.ended)
  }
  hit(target:string,amount:number,critical:boolean,proof?:Evidence){
    const u=this.get(target)
    u.health=changeHealth(u.health,{kind:'hit',amount,critical})
    this.refresh(target)
    if(u.focus&&amount>0) this.focus(target,{kind:'damage',amount,id:this.id+'/focus',
      modifier:u.constitutionSave,advantage:u.saveAdvantage,disadvantage:u.saveDisadvantage,exhaustion:u.exhaustion},proof)
    else if(proof) throw Error('UNREQUESTED')
  }
  heal(target:string,amount:number){
    const u=this.get(target)
    if(!this.view(target).noHealing) u.health=changeHealth(u.health,{kind:'heal',amount})
  }
  advance(to:number,endTurn:boolean){
    const f=this.frame
    f.time=bounded(to,f.time,Number.MAX_SAFE_INTEGER)
    const old=f.battle
    const actor=old.actors[old.current].id
    if(endTurn){
      delete f.series
      const view=this.view(actor)
      f.battle=turn(this.catalog,old,{actor,speed:view.speed,incapacitated:view.status.incapacitated},{kind:'end'})
    }
    const next=f.battle.actors[f.battle.current].id
    for(const [key,u] of Object.entries(f.units)){
      if(u.hero) u.hero.doses=u.hero.doses.filter(d=>doseActive(this.catalog,d,to))
      if(u.focus) this.focus(key,{kind:'time'})
      u.effects=u.effects.filter(({until:d})=>{
        if(d.kind==='permanent') return true
        if(d.kind==='time') return d.at>to
        if(!endTurn) return true
        return d.kind==='start'?d.actor!==next||d.round>f.battle.round:d.actor!==actor||d.round>old.round
      })
      if(endTurn) u.resources.turn={bonusSpell:false,otherThanActionCantrip:false,slotCast:false}
    }
    for(const key of Object.keys(f.units)) this.refresh(key)
  }
  until(actor:string,phase:'start'|'end'):Deadline{
    const b=this.frame.battle
    const i=b.actors.findIndex(a=>a.id===actor)
    if(i===-1) throw Error('UNIT')
    return {kind:phase,actor,round:b.round+Number(i<=b.current)}
  }
}

type Slot=NonNullable<Parameters<typeof planCast>[1]['slot']>
type Casting={actor:string,spell:string,classId:string,slot:Slot}
type Selection={target:string,amount?:number,remove?:string}
type Incoming={kind:'hit',total:number,critical:boolean}|{kind:'magicMissile'}

// Only trusted combat resolution supplies an incoming event. Damage is
// post-defense and is committed together with any reaction and focus save.
function pay(t:Transition,cmd:Casting,event?:Incoming['kind']){
  const {actor,spell,classId,slot}=cmd
  const caster=t.get(actor)
  const ready=caster.ready.find(x=>x.spell===spell&&x.classId===classId)
  if(!ready||!slot) throw Error('REPERTOIRE')
  const row=resolveSource(t.catalog.index,t.catalog.index.edition,spell,t.catalog.load)
  const r=caster.resources
  const status=t.view(actor).status
  const plan=planCast(t.catalog,{spell,classId,slot,ritual:false,access:'ready',
    trigger:event?{kind:'incoming',event}:undefined},
    {...r,canSpeak:r.canSpeak&&!status.cannotSpeak,available:{action:true,bonus:true,reaction:true}})
  if(plan.repeatAction||plan.consumeMaterial||Boolean(event)!==(row.name==='Shield')) throw Error('SPELL')
  t.action(actor,plan.cost)
  const spent=r.spent
  r.spent=plan.spent
  r.turn=plan.turn
  return {name:row.name,level:plan.level,modifier:ready.modifier,spent}
}

function interrupt(t:Transition,target:string,reaction:Omit<Casting,'actor'>,event:Incoming['kind']='hit'){
  pay(t,{...reaction,actor:target},event)
  t.add(target,{kind:'shield',source:reaction.spell,owner:target,until:t.until(target,'start')})
}

export function incoming(c:Catalog,f:Frame,revision:number,target:string,event:Incoming,
  damage:number,reaction?:Omit<Casting,'actor'>,proof?:Evidence){
  const t=new Transition(c,f,revision)
  bounded(damage,0,2147483647)
  if(event.kind==='hit'){
    bounded(event.total,-2147483648,2147483647)
    if(typeof event.critical!=='boolean'||!event.critical&&event.total<t.view(target).armor) throw Error('NOT_HIT')
  }else if(event.kind!=='magicMissile') throw Error('TRIGGER')
  if(reaction) interrupt(t,target,reaction,event.kind)
  const view=t.view(target)
  const blocked=event.kind==='magicMissile'?view.shield:!event.critical&&event.total<view.armor
  if(!blocked) t.hit(target,damage,event.kind==='hit'&&event.critical,proof)
  else if(proof) throw Error('UNREQUESTED')
  return {frame:t.frame,blocked}
}

export function resolveSpell(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Casting,
  selections:Selection[],proof?:Evidence){
  const t=new Transition(c,f,revision)
  const {actor,spell,slot}=cmd
  const {name,level,modifier,spent}=pay(t,cmd)
  const modern=c.index.edition==='2024'
  const caster=t.get(actor)
  const mass=name==='Mass Heal'
  bounded(selections.length,1,mass?256:name==='Longstrider'?level:1)
  if(new Set(selections.map(x=>x.target)).size!==selections.length) throw Error('DUPLICATE_TARGET')
  const touch=['Longstrider','Lesser Restoration','Cure Wounds'].includes(name)
  const rolled=Object.hasOwn(c.index.healing,spell)
  if(proof&&!rolled) throw Error('UNREQUESTED')
  let remaining=700
  for(const {target,amount,remove} of selections){
    const u=t.get(target)
    const feet=distance(caster.position,u.position)
    if(u.health.status==='dead'||!sight.clear(caster.position,u.position)||
      (touch?!sight.touch(actor,target):feet>60||name!=='Shield of Faith'&&
        (!t.view(actor).status.canSee||!sight.visible(actor,u.position,target)))) throw Error('TARGET')
    if(!mass&&amount!==undefined||name!=='Lesser Restoration'&&remove!==undefined) throw Error('SELECTION')
    const source={owner:actor,source:spell}
    const label=(id:string)=>resolveSource(c.index,c.index.edition,id,c.load).name.split(' ')[0]
    if(rolled){
      const result=heal(c,caster.resources.capacity,spent,{id:t.id,spell,modifier,...slot,
        verbal:true,somatic:true,castingBlocked:false,target:{health:u.health,type:u.type,visible:!touch,touched:touch,feet}},proof)
      if(result.kind==='roll') return result
      if(!t.view(target).noHealing) u.health=result.health
    }else switch(name){
      case 'Longstrider':
        t.add(target,{...source,kind:'speed',amount:10,until:{kind:'time',at:f.time+3600}})
        break
      case 'Shield of Faith':
        t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+600})
        t.add(target,{...source,focus:t.id,kind:'armor',amount:2,until:{kind:'time',at:f.time+600}})
        break
      case 'Lesser Restoration':{
        const before=u.effects.length
        u.effects=u.effects.filter(e=>{
          if(e.kind==='condition'&&e.id===remove)
            return !['Blinded','Deafened','Paralyzed','Poisoned'].includes(label(e.id))
          return modern||e.kind!=='disease'||e.id!==remove
        })
        if(u.effects.length===before) throw Error('RESTORATION')
        break
      }
      case 'Mass Heal':case 'Heal':{
        const points=mass?bounded(amount!,1,remaining):70+10*(level-6)
        remaining-=points
        if(!modern&&u.type!=='other') break
        const hp=u.health.hp
        t.heal(target,points)
        if(!mass||hp<u.health.hp) u.effects=u.effects.filter(e=>
          e.kind==='disease'?modern:e.kind!=='condition'||!['Blinded','Deafened',...(modern?['Poisoned']:[])].includes(label(e.id)))
        break
      }
      default:throw Error('UNSUPPORTED_SPELL')
    }
    t.refresh(target)
  }
  return {kind:'resolved',frame:t.frame} as const
}

type Intent=Parameters<typeof cantrip>[3]
type Contest=Pick<Intent,'level'|'attackModifier'|'dc'|'reach'|'advantage'|'disadvantage'|'metalArmor'|'save'|'defenses'>&
  Pick<Intent['context'],'againstGrappler'|'againstCharmer'|'fearVisible'|'canSeeInvisible'>&
  {threatened:boolean,coverAC:number}

export function castCantrip(c:Catalog,f:Frame,revision:number,sight:Sight,
  cmd:Omit<Casting,'slot'>&{target:string},input:Contest,
  proof:{test?:Evidence,damage?:Evidence,focus?:Evidence}={},reaction?:Omit<Casting,'actor'>){
  const t=new Transition(c,f,revision)
  const {actor,target,spell,classId}=cmd
  const caster=t.get(actor)
  const obj=t.frame.objects&&Object.hasOwn(t.frame.objects,target)?t.frame.objects[target]:undefined
  if(obj&&(Object.hasOwn(f.units,target)||proof.focus||reaction)) throw Error('OBJECT')
  const victim=obj?undefined:t.get(target)
  const position=obj?.position??victim!.position
  const health=victim?.health??objectHealth(obj!)
  if(!caster.ready.some(r=>r.spell===spell&&r.classId===classId)) throw Error('REPERTOIRE')
  const spec=resolveSource(c.index,c.index.edition,spell,c.load).casting?.cantrip
  if(!spec) throw Error('CANTRIP')
  const a=t.view(actor),b=obj?{armor:obj.armor,status:conditions(c,[])}:t.view(target)
  const ranged=spec.mode==='attack'&&spec.range!=='touch'
  const context={...input,distance:Math.ceil(distance(caster.position,position)),
    attackerCanSeeTarget:sight.visible(actor,position,target),
    attackerVisibleToTarget:!!obj||sight.visible(target,caster.position,actor),
    defenderDodging:f.battle.actors.find(x=>x.id===target)?.dodging??false}
  const r=caster.resources
  t.action(actor,'action')
  const resolve=(armor:number,evidence:typeof proof)=>cantrip(c,{spell,classId,slot:null,ritual:false,access:'ready'},
    {...r,available:{...r.available,action:f.battle.action},canSpeak:r.canSpeak&&!a.status.cannotSpeak},
    {...input,context,id:t.id,actor:a.status,target:b.status,exhaustion:caster.exhaustion,
      armor:armor+cover(input.coverAC),object:!!obj,flammable:!!obj?.flammable,carriedOrWorn:!!obj?.carriedOrWorn,
      undead:victim?.type==='undead',health,
      blocked:!sight.clear(caster.position,position)||spec.range==='touch'&&!sight.touch(actor,target),
      disadvantage:input.disadvantage||ranged&&input.threatened||
        caster.effects.some(e=>e.kind==='undeadPenalty'&&e.owner===target)},evidence)
  if(reaction){
    if(spec.mode!=='attack'||!proof.test||resolve(b.armor,{test:proof.test}).kind!=='damage') throw Error('TRIGGER')
    interrupt(t,target,reaction)
    b.armor=t.view(target).armor
  }
  const result=resolve(b.armor,proof)
  if(result.kind==='test'||result.kind==='damage') return result
  r.turn=result.plan.turn
  if(result.kind==='hit'){
    if(obj){
      hurtObject(obj,result.damage)
      if(result.effects.some(e=>e.kind==='ignite')) obj.burning=true
      return {kind:result.kind,frame:t.frame} as const
    }
    t.hit(target,result.damage,result.critical,proof.focus)
    for(const e of result.effects){
      if(e.kind==='ignite') throw Error('OBJECT')
      const until=t.until(e.expiry==='targetStart'?target:actor,e.expiry==='casterEnd'?'end':'start')
      const base={source:spell,owner:actor,until}
      if(e.kind==='speedMinus10') t.add(target,{...base,kind:'speed',amount:-10})
      else t.add(target,{...base,kind:e.kind==='cannotOpportunity'?'noOpportunity':
        e.kind==='cannotReact'?'noReaction':e.kind==='blockHealing'?'noHealing':'undeadPenalty'})
    }
  }else if(proof.focus) throw Error('UNREQUESTED')
  return {kind:result.kind,frame:t.frame} as const
}

// Each recipient has independent healing evidence. A failed or incomplete
// batch never publishes the staged expenditure or any recipient changes.
export function groupHealing(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Casting,
  targets:string[],center:Point|null,proof:Evidence[]=[]){
  const t=new Transition(c,f,revision)
  const {actor}=cmd
  const {name,level,modifier}=pay(t,cmd)
  const modern=c.index.edition==='2024'
  const sphere=name==='Mass Cure Wounds'
  if(!sphere&&name!=='Mass Healing Word'||sphere!==Boolean(center)) throw Error('GROUP')
  bounded(targets.length,1,6)
  if(new Set(targets).size!==targets.length) throw Error('DUPLICATE_TARGET')
  const origin=t.get(actor).position
  const sees=(point:Point,id?:string)=>t.view(actor).status.canSee&&sight.visible(actor,point,id)
  if(center&&(distance(origin,center)>60||!sight.clear(origin,center)||modern&&!sees(center))) throw Error('CENTER')
  const sides=sphere?8:4
  const quantity=sphere?(modern?5:3)+level-5:(modern?2:1)+level-3
  const rolls=[]
  for(const [i,target] of targets.entries()){
    const u=t.get(target)
    if(u.health.status==='dead'||distance(center??origin,u.position)>(sphere?30:60)||
      !sight.clear(center??origin,u.position)||!sphere&&!sees(u.position,target)) throw Error('TARGET')
    if(!modern&&u.type!=='other') continue
    rolls.push({edition:c.index.edition,id:t.id+'/heal/'+i,quantity,sides,target})
  }
  if(!proof.length&&rolls.length) return {kind:'rolls',rolls} as const
  if(proof.length!==rolls.length) throw Error('ROLL_COUNT')
  for(const [i,roll] of rolls.entries()){
    const e=proof[i]
    if(e.id!==roll.id||e.edition!==roll.edition||!Array.isArray(e.faces)||e.faces.length!==quantity)
      throw Error('ROLL_BINDING')
    let amount=bounded(modifier,-5,10)
    for(const n of e.faces) amount+=bounded(n,1,sides)
    t.heal(roll.target,Math.max(0,amount))
    t.refresh(roll.target)
  }
  return {kind:'resolved',frame:t.frame} as const
}

type Scenery={position:Point,armor:number,hp:number,threshold:number,
  flammable:boolean,carriedOrWorn:boolean,burning:boolean}
function objectHealth(obj:Scenery){
  bounded(obj.hp,1,2147483647)
  bounded(obj.threshold,0,2147483647)
  return {status:'alive' as const,hp:obj.hp,maximum:obj.hp,successes:0,failures:0,temporary:0}
}
function hurtObject(obj:Scenery,amount:number){
  if(amount>=obj.threshold) obj.hp=Math.max(0,obj.hp-amount)
}
function cover(value:number){
  if(![0,2,5].includes(value)) throw Error('COVER')
  return value
}
type StrikeIntent=Parameters<typeof nextStrike>[3]
type Melee=Pick<StrikeIntent,'action'|'allies'|'advantage'|'disadvantage'|'source'>&
  Pick<Contest,'againstGrappler'|'againstCharmer'|'fearVisible'|'canSeeInvisible'|'coverAC'>&{
    actor:string,start?:string,target:string,defenses:StrikeIntent['target']['defenses']
  }

// Open once with the Action record. Remaining steps are selected only from
// the stored sequence. Resolve a Shield interruption before requesting damage.
export function melee(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Melee,
  proof?:Parameters<typeof nextStrike>[4],reaction?:Omit<Casting,'actor'>,focus?:Evidence){
  const t=new Transition(c,f,revision)
  const {actor,target,action}=cmd
  const caster=t.get(actor)
  const a=t.view(actor)
  const state=t.frame
  if(!caster.statblock||a.status.incapacitated) throw Error('ATTACKER')
  if(cmd.start!==undefined){
    if(state.series) throw Error('SERIES')
    const opened=beginSeries(c,state.battle,{actor,speed:a.speed,incapacitated:false},
      caster.statblock,cmd.start,t.id)
    state.battle=opened.state
    state.series=opened.series
  }
  const series=state.series
  if(!series||series.owner!==actor||series.attacker!==caster.statblock) throw Error('SERIES')
  const obj=state.objects&&Object.hasOwn(state.objects,target)?state.objects[target]:undefined
  if(obj&&Object.hasOwn(state.units,target)) throw Error('TARGET')
  const victim=obj?undefined:t.get(target)
  const position=obj?.position??victim!.position
  if(!sight.clear(caster.position,position)) throw Error('COVER')
  if(obj){
    if(reaction||focus) throw Error('OBJECT')
  }
  const health=victim?.health??objectHealth(obj!)
  const view=victim?t.view(target):undefined
  const context={...cmd,distance:Math.ceil(distance(caster.position,position)),
    attackerCanSeeTarget:sight.visible(actor,position,target),attackerVisibleToTarget:!!obj||sight.visible(target,caster.position,actor),
    defenderDodging:state.battle.actors.find(x=>x.id===target)?.dodging??false}
  const intent:StrikeIntent={...cmd,form:caster.form,context,actor:a.status,exhaustion:caster.exhaustion,
    disadvantage:cmd.disadvantage||caster.effects.some(e=>e.kind==='undeadPenalty'&&e.owner===target),
    target:{id:target,kind:obj?'object':'creature',armor:(obj?.armor??view!.armor)+cover(cmd.coverAC),
      statblock:victim?.statblock,defenses:cmd.defenses,health,status:view?.status??conditions(c,[])}}
  if(reaction){
    if(!proof) throw Error('TRIGGER')
    const check=nextStrike(c,state.battle,series,intent,{attack:proof.attack}).result
    if(check.kind!=='hit'&&check.kind!=='damage') throw Error('TRIGGER')
    interrupt(t,target,reaction)
    intent.target.armor=t.view(target).armor+cmd.coverAC
  }
  const step=nextStrike(c,state.battle,series,intent,proof)
  const {result}=step
  if(result.kind==='attack'||result.kind==='damage') return result
  if(step.series.remaining.length) state.series=step.series
  else delete state.series
  if(result.kind==='hit'){
    if(obj){
      hurtObject(obj,result.amount)
    }else t.hit(target,result.amount,result.roll.critical!,focus)
  }else if(focus) throw Error('UNREQUESTED')
  return {kind:result.kind,frame:state,roll:result.roll} as const
}

type Training=Parameters<typeof fighter>[1]
type Bottle={item:string,quantity:number}&(
  {kind:'healing',potency:Parameters<typeof drink>[1]['potency']}|
  {kind:'timed',giant?:Parameters<typeof timedDose>[1]['giant']})
type Hero={
  training:Training,maximum:Training['scores'],spent:Parameters<ReturnType<typeof fighter>['wind']>[0],
  bottles:Record<string,Bottle>,doses:ReturnType<typeof timedDose>['effect'][],
  books:Record<string,{item:string,availableAt:number}>
}
function hero(f:Frame,actor:string){
  const h=unit(f,actor).hero
  if(!h||h.training.source!==f.battle.source) throw Error('HERO')
  return h
}

// The movement port supplies an already traversable path cost, including
// terrain. Tactical Shift does not debit normal movement or open opportunity attacks.
export function secondWind(c:Catalog,f:Frame,revision:number,actor:string,proof?:Evidence,
  shift?:{destination:Point,cost:(from:Point,to:Point)=>number}){
  const t=new Transition(c,f,revision)
  const h=hero(t.frame,actor),u=t.get(actor)
  const feature=fighter(c,h.training)
  t.action(actor,'bonus')
  const result=feature.wind(h.spent,{kind:'heal',id:t.id,health:u.health,
    speed:t.view(actor).speed,bonusAvailable:true},proof)
  if(result.kind==='roll') return result
  if(result.kind!=='heal') throw Error('WIND')
  h.spent=result.spent
  if(!t.view(actor).noHealing) u.health=result.health
  if(shift){
    const feet=distance(u.position,shift.destination)
    if(!feet) throw Error('SHIFT')
    bounded(shift.cost(u.position,shift.destination),Math.ceil(feet),result.safeMovement)
    u.position=[...shift.destination]
  }
  return {kind:'resolved',frame:t.frame} as const
}

export function benefits(c:Catalog,f:Frame,actor:string){
  const h=hero(f,actor)
  return potionEffects(c,h.doses,f.time,h.training.scores.Strength,project(c,f,actor).speed)
}
export function consume(c:Catalog,f:Frame,revision:number,actor:string,instance:string,proof?:Evidence){
  const t=new Transition(c,f,revision)
  const u=t.get(actor),h=hero(t.frame,actor)
  if(!Object.hasOwn(h.bottles,instance)) throw Error('INVENTORY')
  const bottle=h.bottles[instance]
  const action=c.index.edition==='2014'?'action':'bonus'
  t.action(actor,action)
  if(bottle.kind==='healing'){
    const result=drink(c,{...bottle,action,id:t.id,health:u.health},proof)
    if(result.kind==='roll') return result
    bottle.quantity=result.remaining
    if(!t.view(actor).noHealing) u.health=result.health
  }else{
    if(proof) throw Error('UNREQUESTED')
    const result=timedDose(c,{...bottle,action,now:t.frame.time})
    bounded(h.doses.length,0,255)
    h.doses.push(result.effect)
    bottle.quantity=result.remaining
  }
  if(!bottle.quantity) delete h.bottles[instance]
  return {kind:'resolved',frame:t.frame} as const
}

export function finishStudy(c:Catalog,f:Frame,revision:number,actor:string,instance:string,
  periods:Parameters<typeof studyBook>[1]['periods'],centuryAfter:(minute:number)=>number){
  const t=new Transition(c,f,revision)
  const h=hero(t.frame,actor)
  if(!Object.hasOwn(h.books,instance)) throw Error('BOOK')
  const book=h.books[instance]
  const spec=c.index.items[book.item]
  if(spec?.kind!=='study'||periods.at(-1)?.[1]!==Math.floor(f.time/60)) throw Error('STUDY')
  const ability=spec.ability
  const result=studyBook(c,{...book,reader:actor,periods},h.training.scores[ability],h.maximum[ability],centuryAfter)
  book.availableAt=result.availableAt
  h.training.scores[ability]=result.score
  h.maximum[ability]=result.maximum
  return t.frame
}

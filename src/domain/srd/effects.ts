import type {Nutrition} from './needs.ts'
import {exchange,restoreSorcery} from './sorcery.ts'
import {execute} from './rules.ts'
import type {Damage} from './registry.ts'
import {damageTypes,sizes} from './registry.ts'
import {creatureProfile,fireForm,bloodiedEdge,relentless,regeneration,incorporeal,swarmMember,sunPenalty,reactive,parryBonus,bloodFrenzy,iceWalk,amorphousPassage,jumpCost,standingLeap,webContact,conditionImmune,creatureDamage,creatureSave,creatureSkill} from './creatures.ts'
import {character,changeSlots,spellTraining,prepareClass} from './character.ts'
import {bounded,resolveSource} from './registry.ts'
import {turn} from './combat.ts'
import {concentrate} from './concentration.ts'
import {conditions} from './conditions.ts'
import {planCast} from './casting.ts'
import {changeHealth,validateHealth} from './vitality.ts'
import type {Health} from './vitality.ts'
import type {Evidence,Test} from './rules.ts'
import {heal} from './healing.ts'
import {cantrip} from './cantrips.ts'
import {beginSeries,nextStrike,strike} from './strikes.ts'
import {fighter} from './fighter.ts'
import {doseActive,drink,timedDose,studyBook,potionEffects} from './items.ts'

export type Catalog=Parameters<typeof planCast>[0]
type Resources=Parameters<typeof planCast>[2]
type Battle=Parameters<typeof turn>[1]
type Point=readonly [number,number,number]
type Deadline={kind:'time',at:number}|{kind:'start'|'end',actor:string,round:number}|{kind:'permanent'}
const energies=['Acid','Cold','Fire','Lightning','Thunder'] as const
type Energy=typeof energies[number]
type Effect={source:string,owner:string,until:Deadline,focus?:string,poison?:string}&(
  | {kind:'condition',id:string,concealsGear?:true,blocksHealing?:true,dustRound?:number,breathStage?:'initial'|'sleep'|'paralysis',presence?:true,net?:{key:string,hp:number,armor:10},endSave?:number,repeat?:'venom'|'sensory',hold?:{exclusion?:'tail'|'teleport',escapeDisadvantage?:true,key:string,dc:number|null,reach:number,hand?:string}}
  | {kind:'invulnerability'|'vitality'|'falseLife'|'retreat'|'seeInvisible'}
  | {kind:'marked'|'mocked'|'sapped'|'momentum'}
  | {kind:'lycanthropy',animal:'bear'|'boar'|'rat'|'tiger'|'wolf'}
  | {kind:'vex',target:string}
  | {kind:'barkskin'|'spider'}
  | {kind:'blur'}
  | {kind:'energy',damage:Energy}
  | {kind:'aid',amount:number}
  | {kind:'darkvision',feet:number}
  | {kind:'disease',id:string}
  | {kind:'speed'|'armor',amount:number}
  | {kind:'slowing'|'fearImmunity'|'immobile'|'shield'|'noHealing'|'noReaction'|'noOpportunity'|'undeadPenalty'})
export type Ammunition=Partial<Record<import('./registry.ts').Missile,number>>
export type Unit={
  transformed?:{source:string,likeness?:string,armorDelta?:number,revert?:{form:string,size:'Tiny'|'Medium'|'Large'},
    movement?:Record<'walk'|'fly'|'swim'|'climb'|'burrow',number>,glaive?:'reduced'|'normal',grounded?:true}
  wetFeet?:number,magminFire?:true,elementalFire?:true,burning?:true,detectedLies?:string[],
  concealed?:{total:number,observers:string[]},hidden?:{dc:number,invisible:string},
  frozenStatue?:{spell:string,at:number},
  ammunition?:Ammunition,expended?:Ammunition,throwables?:Record<string,number>,
  berries?:{source:string,count:number,expires:number}[],inertBerries?:number,nourishedDay?:number,
  nutrition?:Nutrition,exhaustionLoss?:number,regenerationBlocked?:boolean,insideObject?:boolean,
  heartHP?:number,restoration?:{kind:'rebuilding',at:number,anchor:Anchor}|{kind:'rebuilt',body:{location:string,position:Point,
    statblock:string,health:Health,at:number}}|{kind:'waiting',at:number,prevent:string}|{kind:'prevented'}|{kind:'homeDeath'}|{kind:'departed',remains:'ichor'|'sulfurous smoke'|'none',
    body:{plane:HomePlane,location:string,statblock:string,health:Health,at:number}},
  weaponsDestroyed?:true,burstSpent?:true,wakeAt?:number,diedAt?:number,diamonds?:Record<string,number>,deathModifier?:number,
  falling?:{feet:number,remaining:number,round?:number,slow?:boolean,expires?:number},
  size?:typeof sizes[number],strengthSave?:number,hero?:Hero,discharged?:string,relentlessSpent?:true,spikesSpent?:number,legendary?:{spent:number,round:number,turn:number},
  statblock?:string,form?:string,health:Health,type:'undead'|'construct'|'other',position:Point,speed:number,armor:number,
  focus:Parameters<typeof concentrate>[1],effects:Effect[],
  resources:Resources,ready:{spell:string,classId:string,modifier:number}[],
  constitutionSave:number,exhaustion:number,saveAdvantage:boolean,saveDisadvantage:boolean
}
export type Frame={tunnels?:{from:Point,to:Point,diameter:10}[],flameEntries?:string[],contact?:{source:string,target:string},raisedHoods?:string[],pounce?:{actor:string,target:string,action:string},chargeTargets?:string[],run?:{actor:string,from:Point},slowAttackSpent?:true,weaponTurn?:{cleaved?:boolean,cleave?:{weapon:string,target:string,instance:string,revision:number},
  light?:{instance:string,hand?:'left'|'right'}[],extra?:boolean},loadedShots?:string[],landings?:{weapon:string,actor:string,at:Point,hp?:number}[],bags?:Record<string,import('./bags.ts').Bag>,attacksLeft?:number,series?:ReturnType<typeof beginSeries>['series'],objects?:Record<string,Scenery>,revision:number,time:number,battle:Battle,units:Record<string,Unit>}
export type Sight={humanoid?:(target:string)=>boolean,enlarged?:(actor:string)=>boolean,flying?:(actor:string)=>boolean,bright?:(position:Point)=>boolean,sunlit?:(position:Point)=>boolean,perception?:(actor:string,target:string)=>'sight'|'blindsight'|'truesight'|'nonvisual',clear:(a:Point,b:Point)=>boolean,visible:(actor:string,b:Point,target?:string)=>boolean,
  touch:(actor:string,target:string)=>boolean}

export function unit(frame:Frame,key:string){
  if(!Object.hasOwn(frame.units,key)) throw Error('UNIT')
  return frame.units[key]
}

// Mutate only the staged frame. Retries start from the original revision,
// so the next-roll effects are spent exactly once, including on a miss.
export function unnoticed(u:Unit|undefined,observer:string){
  return u?.concealed?.observers.includes(observer)===true
}

export function nextAttack(attacker:Unit,victim:Unit|undefined,target:string){
  delete attacker.concealed
  delete attacker.hidden
  const momentum=attacker.effects.some(e=>e.kind==='momentum')
  if(momentum) attacker.effects=attacker.effects.filter(e=>e.kind!=='momentum')
  const vex=attacker.effects.some(e=>e.kind==='vex'&&e.target===target)
  if(vex) attacker.effects=attacker.effects.filter(e=>e.kind!=='vex'||e.target!==target)
  const disadvantage=attacker.effects.some(e=>e.kind==='mocked'||e.kind==='sapped')
  const advantage=!!victim?.effects.some(e=>e.kind==='marked')
  if(disadvantage) attacker.effects=attacker.effects.filter(e=>e.kind!=='mocked'&&e.kind!=='sapped')
  if(advantage&&victim) victim.effects=victim.effects.filter(e=>e.kind!=='marked')
  return {advantage:advantage||vex||momentum,disadvantage}
}

export function elusive(c:Catalog,u?:Unit){
  return !!u?.hero&&character(c,c.index.edition).derive(u.hero.training).features.includes(c.index.progression['passive:Elusive'][0])
}

export function blurred(c:Catalog,sight:Sight,actor:string,target:string,victim?:Unit){
  if(!victim?.effects.some(e=>e.kind==='blur')) return false
  const sense=sight.perception?.(actor,target)
  if(sense==='blindsight'||sense==='truesight') return false
  if(sense==='nonvisual') return c.index.edition==='2024'
  if(sense!=='sight') throw Error('PERCEPTION')
  return true
}
export function pure(c:Catalog,u:Unit){
  return c.index.edition==='2014'&&!!u.hero&&character(c,'2014').derive(u.hero.training)
    .features.includes(c.index.progression['passive:Purity of Body'][0])
}
export function protectedFrom(u:Unit|undefined,damage:string){
  return !!u?.effects.some(e=>e.kind==='energy'&&e.damage===damage)
}
export function distance(a:Point,b:Point){
  if(a.length!==3||b.length!==3||![...a,...b].every(Number.isFinite)) throw Error('POSITION')
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
}
export function project(c:Catalog,f:Frame,key:string,mode:'walk'|'fly'|'burrow'|'swim'|'climb'='walk'){
  const u=unit(f,key)
  const ids=new Set<string>()
  const bonuses=new Map<string,number>()
  const swarm=u.statblock?swarmMember(c,u.statblock):null
  let barkskin=false,concealsGear=false,shield=false,noHealing=!!swarm,noReaction=false,noOpportunity=false
  for(const e of u.effects){
    switch(e.kind){
      case 'condition':
        ids.add(e.id)
        if(e.blocksHealing) noHealing=true
        if(e.concealsGear) concealsGear=true
        break
      case 'barkskin':barkskin=true;break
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
  if(u.concealed){
    if(c.index.edition!=='2014') throw Error('CONCEALMENT')
    bounded(u.concealed.observers.length,1,f.battle.actors.length)
  }
  if(u.hidden){
    if(c.index.edition!=='2024'||u.hidden.invisible!==c.index.progression['hide:invisible']?.[0]) throw Error('HIDDEN')
    bounded(u.hidden.dc,15,2147483647)
    ids.add(u.hidden.invisible)
  }
  const status=conditions(c,[...ids],u.health.hp===0)
  if(u.effects.some(e=>e.kind==='invulnerability'&&e.until.kind==='time'&&f.time<e.until.at)) status.resistant=true
  let armor=u.armor+(u.transformed?.armorDelta??0)+(shield?5:0),speed=u.transformed?.movement?u.transformed.movement[mode]:mode==='walk'?u.speed:
    resolveSource(c.index,c.index.edition,u.statblock!,c.load).creature!.movement[mode]
  for(const [k,v] of bonuses) if(k.startsWith('speed:')) speed+=v
  else armor+=v
  if(u.exhaustion){
    const limit=execute(c.rules,c.index.edition,{op:'exhaustion',level:u.exhaustion,speed:Math.max(0,speed),maximum:u.health.maximum})
    if(typeof limit!=='object'||!('dead' in limit)) throw Error('EXHAUSTION')
    speed=limit.dead?0:limit.speed!
  }
  if(mode==='fly'&&u.transformed?.grounded) speed=0
  const slowed=u.effects.some(e=>e.kind==='slowing')
  if(slowed){speed=Math.floor(speed/2);noReaction=true}
  const seeInvisible=u.effects.some(e=>e.kind==='seeInvisible')
  const darkvision=u.effects.reduce((n,e)=>e.kind==='darkvision'?Math.max(n,e.feet):n,0)
  if(barkskin) armor=Math.max(armor,c.index.edition==='2014'?16:17)
  return {status,armor,barkskin,concealsGear,swarm,slowed,spider:u.effects.some(e=>e.kind==='spider'),seeInvisible,etherealSight:seeInvisible,darkvision,speed:u.effects.some(e=>e.kind==='immobile')||status.zeroSpeed||status.cannotMove?0:Math.max(0,speed),
    shield,noHealing,noReaction:noReaction||status.incapacitated,
    noOpportunity:noOpportunity||noReaction||status.incapacitated}
}

// Overlapping Aid spells contribute only the strongest active increase.
// Losing the increase is not damage and does not trigger a concentration save.
function aidBonus(u:Unit){
  return u.effects.reduce((n,e)=>e.kind==='aid'?Math.max(n,bounded(e.amount,5,40)):n,0)
}
function adjustAid(u:Unit,previous:number){
  const delta=aidBonus(u)-previous
  if(!delta) return
  const h=u.health
  const total=bounded(h.maximum+(u.exhaustionLoss??0)+delta,1,2147483647)
  h.maximum=u.exhaustionLoss?bounded(Math.floor(total/2),1,2147483647):total
  if(u.exhaustionLoss) u.exhaustionLoss=total-h.maximum
  if(h.status==='dead'||delta<0&&!h.hp) return
  h.hp=Math.max(0,h.hp+delta)
  h.status=h.hp?'alive':'dying'
  h.successes=h.failures=0
}

export function lockedExhaustion(u:Unit){
  const food=bounded(u.nutrition?.foodLocks??0,0,u.exhaustion)
  return food+bounded(u.nutrition?.waterLocks??0,0,u.exhaustion-food)
}

export function syncMaximum(c:Catalog,u:Unit){
  const h=u.health
  const base=bounded(h.maximum+(u.exhaustionLoss??0),1,2147483647)
  const result=execute(c.rules,c.index.edition,{op:'exhaustion',level:u.exhaustion,speed:0,maximum:base})
  if(typeof result!=='object'||!('dead' in result)||result.dead) return
  h.maximum=bounded(result.maximum!,1,2147483647)
  h.hp=Math.min(h.hp,h.maximum)
  if(base>h.maximum) u.exhaustionLoss=base-h.maximum
  else delete u.exhaustionLoss
}

type DamageOrigin={types:Damage[],holyWater?:boolean}
type FearSave={modifier:number,advantage:boolean,disadvantage:boolean,save?:Evidence}
type Anchor='lair'|'heart'|'phylactery'|'Far Realm'
type Placement={location:string,position:Point}&(
  {anchor:'lair',unoccupied:true,inLair:true}|{anchor:'Far Realm',choice:'Far Realm'|'GM'}|{anchor:'heart'|'phylactery',origin:Point})
type Exposure={defenses:Parameters<typeof creatureDamage>[5],submerged:boolean,focus?:Evidence}
type FireAura={clear:Sight['clear'],targets:ReadonlyMap<string,Exposure>,proof?:Evidence}
type Boundary={
  magminFire?:Exposure&{proof:Evidence},elementalFire?:Exposure&{proof:Evidence},startAura?:FireAura,aura?:FireAura,burning?:Exposure&{proof:Evidence},
  placements?:ReadonlyMap<string,Placement>,
  // Legacy paralysis saves are optional. Key by the current effect index.
  breathSaves?:ReadonlyMap<number,Evidence>,
  fear?:ReadonlyMap<string,FearSave&{visible:boolean}>,
  selfRestoration?:string,
  vampire?:{sunlight:boolean,runningWater:boolean},
  phase?:{roll:Evidence|'average',defenses:Parameters<typeof creatureDamage>[5],focus?:Evidence}
}
export class Transition {
  readonly frame:Frame
  readonly catalog:Catalog
  readonly id:string
  readonly run?:Frame['run']
  constructor(c:Catalog,previous:Frame,revision:number,burstActor?:string,restoreActor?:string,contact=false){
    if(previous.revision!==revision) throw Error('STALE')
    bounded(revision,0,Number.MAX_SAFE_INTEGER-1)
    if(c.index.edition!==c.rules.edition||c.index.source!==c.rules.source||previous.battle.source!==c.index.source)
      throw Error('EDITION')
    bounded(previous.time,0,Number.MAX_SAFE_INTEGER)
    bounded(previous.tunnels?.length??0,0,256)
    bounded(previous.raisedHoods?.length??0,0,256)
    bounded(Object.keys(previous.bags??{}).length,0,256)
    bounded(Object.keys(previous.objects??{}).length,0,256)
    const keys=Object.keys(previous.units)
    bounded(keys.length,1,256)
    if(previous.battle.actors.length!==keys.length||new Set(previous.battle.actors.map(x=>x.id)).size!==keys.length)
      throw Error('ROSTER')
    let pending:string|undefined,restore=false
    for(const a of previous.battle.actors){
      const u=unit(previous,a.id)
      bounded(u.effects.length,0,128)
      bounded(u.berries?.length??0,0,128)
      for(const batch of u.berries??[]){
        bounded(batch.count,1,10)
        bounded(batch.expires,previous.time+1,Number.MAX_SAFE_INTEGER)
      }
      bounded(u.ready.length,0,1024)
      bounded(Object.keys(u.diamonds??{}).length,0,512)
      if(u.resources.spent.created!==undefined){
        if(!Array.isArray(u.resources.spent.created)||u.resources.spent.created.length!==5) throw Error('CREATED_SLOTS')
        for(const count of u.resources.spent.created) bounded(count,0,2147483647)
      }
      if(u.hero){
        bounded(u.hero.disciplineSpent??0,0,20)
        bounded(u.hero.handsSpent??0,0,100)
        bounded(u.hero.sorcerySpent??0,0,20)
        bounded(u.hero.restCredit??0,0,previous.time)
        bounded(u.hero.lastLongRest??0,0,previous.time)
        bounded(u.hero.spentDice?.length??0,0,20)
        bounded(u.hero.training.choices.length,1,20)
        bounded(Object.keys(u.hero.books).length,0,256)
        bounded(Object.keys(u.hero.bottles).length,0,256)
        bounded(u.hero.doses.length,0,256)
      }
      validateHealth(u.health)
      // Initiative order breaks simultaneous ties. A chain consumes at most one event per corpse.
      if(!pending&&u.health.status==='dead'&&u.diedAt!==undefined&&u.statblock){
        const traits=resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits
        if((traits?.burst||traits?.throes)&&!u.burstSpent) pending=a.id
        else if((traits?.restoration||traits?.naga||traits?.hellish||traits?.undeadReturn||traits?.rebuild)&&!u.restoration){pending=a.id;restore=true}
      }
    }
    if(Boolean(previous.contact)!==contact) throw Error(previous.contact?'CONTACT_PENDING':'NO_CONTACT')
    if(contact){
      if(burstActor||restoreActor) throw Error('CONTACT_WINDOW')
      pending=undefined
      restore=false
    }
    if(restore&&(restoreActor!==pending||burstActor!==undefined)) throw Error('RESTORATION_PENDING:'+pending)
    if(!restore&&restoreActor!==undefined) throw Error('NO_RESTORATION')
    if(!restore&&pending!==burstActor) throw Error(pending?'BURST_PENDING:'+pending:'NO_BURST')
    this.catalog=c
    this.frame=structuredClone(previous)
    this.run=this.frame.run
    delete this.frame.run
    this.frame.revision++
    this.id='event/'+revision
  }
  drop(actor:string,weapon:string,at:Point,hp?:number){
    const drops=this.frame.landings??=[]
    if(drops.length>=256) throw Error('DROP_LIMIT')
    distance(this.get(actor).position,at)
    drops.push({actor,weapon,at:[...at],...(hp===undefined?{}:{hp:bounded(hp,1,2147483647)})})
  }
  get(key:string){return unit(this.frame,key)}
  view(key:string){return project(this.catalog,this.frame,key)}
  action(actor:string,cost:'action'|'bonus'|'reaction',magic=false){
    const {status,speed,noReaction}=this.view(actor)
    if(cost==='reaction'&&noReaction) throw Error('REACTION')
    this.frame.battle=turn(this.catalog,this.frame.battle,{actor,speed,incapacitated:status.incapacitated},
      cost==='reaction'?{kind:'react',trigger:this.id}:{kind:'spend',cost,magic})
  }
  add(target:string,e:Effect){
    const u=this.get(target)
    if(u.effects.length>=128) throw Error('EFFECT_LIMIT')
    if(e.until.kind==='time') bounded(e.until.at,this.frame.time+1,Number.MAX_SAFE_INTEGER)
    if((e.kind==='disease'||e.poison)&&pure(this.catalog,u)) return
    if(e.kind==='disease'&&u.hero&&this.catalog.index.edition==='2014'&&
      character(this.catalog,'2014').derive(u.hero.training).features.includes(
        this.catalog.index.progression['paladin:divine health'][0])) return
    if(e.kind==='condition'){
      const row=resolveSource(this.catalog.index,this.catalog.rules.edition,e.id,this.catalog.load)
      if(row.name.startsWith('Poisoned')&&row.category==='condition'&&pure(this.catalog,u)) return
      if(row.category!=='condition'||row.name.startsWith('Exhaustion')) throw Error('CONDITION')
    }
    const prior=e.kind==='aid'?aidBonus(u):0
    u.effects.push({...e,until:{...e.until}})
    if(e.kind==='aid') adjustAid(u,prior)
    this.refresh(target)
  }
  refresh(actor:string){
    const u=this.get(actor)
    if(u.health.status!=='stable') delete u.wakeAt
    if(u.health.status!=='dead'){delete u.diedAt;delete u.burstSpent;delete u.restoration}
    const {status,speed,slowed}=this.view(actor)
    if(status.incapacitated) releaseBeyondReach(this,actor,true)
    if(status.incapacitated&&this.get(actor).focus) this.focus(actor,{kind:'incapacitated'})
    this.frame.battle=turn(this.catalog,this.frame.battle,{actor,speed,incapacitated:status.incapacitated},{kind:'condition'})
    const slot=this.frame.battle.actors.find(a=>a.id===actor)!
    if(slowed) slot.slowed=true
    else delete slot.slowed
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
  hit(target:string,amount:number,critical:boolean,proof?:Evidence,request=this.id+'/focus',origin?:DamageOrigin){
    const u=this.get(target)
    const regen=u.statblock?regeneration(this.catalog,u.statblock):undefined
    if(amount>0&&regen&&regen.mode!=='living'){
      if(!origin||!origin.types.length||origin.types.length>damageTypes.length||
        !origin.types.every(d=>damageTypes.includes(d))) throw Error('DAMAGE_ORIGIN')
      if(regen.mode==='troll'?origin.types.some(d=>d==='Acid'||d==='Fire'):
        origin.holyWater||origin.types.includes('Radiant')) u.regenerationBlocked=true
    }
    const freeze=amount>0&&u.statblock?resolveSource(this.catalog.index,this.catalog.index.edition,u.statblock,this.catalog.load).creature?.traits.freeze:undefined
    if(freeze){
      if(!origin?.types.length||!origin.types.every(d=>damageTypes.includes(d))) throw Error('DAMAGE_ORIGIN')
      if(origin.types.includes('Cold')){
        u.effects=u.effects.filter(e=>e.source!==freeze)
        this.add(target,{kind:'speed',owner:target,source:freeze,amount:-20,until:this.until(target,'end')})
      }
    }
    const before=u.health.hp
    u.health=changeHealth(u.health,{kind:'hit',amount,critical})
    if(before&&!u.health.hp&&u.statblock&&!u.relentlessSpent&&amount<=relentless(this.catalog,u.statblock)){
      u.health={...u.health,hp:1,status:'alive',successes:0,failures:0}
      u.relentlessSpent=true
    }
    if(amount>0) u.effects=u.effects.filter(e=>e.kind!=='condition'||e.breathStage!=='sleep')
    if(regen?.mode==='troll'&&!u.health.hp) u.health={...u.health,status:'stable',successes:0,failures:0}
    if(u.health.status==='dead') recordDeath(u,this.frame.time)
    this.refresh(target)
    if(u.focus&&amount>0) this.focus(target,{kind:'damage',amount,id:request,
      modifier:u.constitutionSave,advantage:u.saveAdvantage||!!u.statblock&&bloodiedEdge(this.catalog,u.statblock,u.health,'save'),disadvantage:u.saveDisadvantage,exhaustion:u.exhaustion},proof)
    else if(proof) throw Error('UNREQUESTED')
  }
  contact(source:string,target:string){
    const u=this.get(source)
    if(this.catalog.index.edition!=='2014'||!u.statblock||source===target||
      distance(u.position,this.get(target).position)>5) return
    const traits=resolveSource(this.catalog.index,'2014',u.statblock,this.catalog.load).creature?.traits
    if(!traits?.heated&&!traits?.fireForm) return
    if(this.frame.contact) throw Error('CONTACT_PENDING')
    this.frame.contact={source,target}
  }
  // The damage component after save/attack adjustments, before immunity.
  // Compile-time immunity checks guarantee the absorbed component deals zero.
  absorb(target:string,type:Damage,amount:number){
    const u=this.get(target)
    if(!u.statblock||!['Acid','Fire','Lightning'].includes(type)) return false
    const c=this.catalog
    const id=resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits.absorb
    if(!id) return false
    const rule=resolveSource(c.index,c.index.edition,id,c.load).trait
    if(rule?.kind!=='absorb') throw Error('ABSORPTION')
    if(rule.damage!==type) return false
    const gain=bounded(amount,0,2147483647)
    if(gain&&u.health.status!=='dead') this.heal(target,gain)
    return true
  }
  heal(target:string,amount:number){
    const u=this.get(target)
    if(!this.view(target).noHealing) u.health=changeHealth(u.health,{kind:'heal',amount})
  }
  stabilize(target:string,evidence:Evidence){
    const u=this.get(target)
    if(evidence.edition!==this.catalog.index.edition||evidence.id!==this.id+'/wake'||evidence.faces.length!==1)
      throw Error('WAKE_BINDING')
    u.health=changeHealth(u.health,{kind:'stabilize'})
    u.wakeAt=bounded(this.frame.time+3600*bounded(evidence.faces[0],1,4),0,Number.MAX_SAFE_INTEGER)
  }
  countAttacks(actor:string,count=1){
    const f=this.frame
    if(this.catalog.index.edition!=='2014'||f.battle.actors[f.battle.current].id!==actor||!this.view(actor).slowed) return
    if(f.slowAttackSpent||count!==1) throw Error('SLOWED_ATTACK')
    f.slowAttackSpent=true
  }
  applyBreath(target:string,owner:string,source:string,second=false){
    const c=this.catalog
    const {controlBreath:spec,slowing:slow}=resolveSource(c.index,c.index.edition,source,c.load)
    if(slow){
      this.add(target,{owner,source,kind:'slowing',until:c.index.edition==='2014'?
        {kind:'time',at:this.frame.time+60}:this.until(target,'end')})
      return
    }
    if(!spec) throw Error('BREATH_BINDING')
    const u=this.get(target)
    const first=!second&&spec.first
    const id=first||spec.condition
    if(u.statblock&&conditionImmune(c,u.statblock,id,{})) return
    const until:Deadline=first?this.until(target,'end'):{kind:'time',at:this.frame.time+spec.seconds}
    this.add(target,{owner,source,kind:'condition',id,until,
      breathStage:first?'initial':spec.prone?'sleep':'paralysis'})
    // Waking ends unconsciousness but does not stand the creature back up.
    if(!first&&spec.prone&&(!u.statblock||!conditionImmune(c,u.statblock,spec.prone,{}))&&
      !u.effects.some(e=>e.kind==='condition'&&e.id===spec.prone))
      this.add(target,{owner,source,kind:'condition',id:spec.prone,until:{kind:'permanent'}})
  }
  phaseRequest(){
    const actor=this.frame.battle.actors[this.frame.battle.current].id
    const u=this.get(actor)
    if(!u.insideObject||u.health.status==='dead') return null
    if(!u.statblock||!incorporeal(this.catalog,u.statblock)) throw Error('PHASE_DAMAGE')
    return {edition:this.catalog.index.edition,id:this.id+'/phase',quantity:1,sides:10,average:5} as const
  }
  advance(to:number,endTurn:boolean,recharge?:Evidence,saves:(Evidence|null)[]=[],death?:{die:Evidence,wake?:Evidence},boundary:Boundary={}){
    const f=this.frame
    f.time=bounded(to,f.time,Number.MAX_SAFE_INTEGER)
    for(const bag of Object.values(f.bags??{})){
      if(bag.dawn!==undefined&&bag.dawn<=to){
        bag.companions=[]
        bag.draws=0
        delete bag.dawn
      }
    }
    const old=f.battle
    const actor=old.actors[old.current].id
    const u=this.get(actor)
    if(endTurn&&u.magminFire&&u.health.status!=='dead'){
      if(!boundary.magminFire||this.catalog.index.edition!=='2014') throw Error('MAGMIN_FIRE')
      elementalHit(this,actor,boundary.magminFire,'magmin')
    }else if(boundary.magminFire) throw Error('UNREQUESTED_MAGMIN_FIRE')
    if(endTurn) fireAura(this,actor,boundary.aura)
    else if(boundary.aura) throw Error('AURA_WINDOW')
    const request=endTurn?this.phaseRequest():null
    if(request){
      const phase=boundary.phase
      if(!phase||!u.statblock) throw Error('PHASE_DAMAGE')
      const die=phase.roll
      if(die!=='average'&&(die.edition!==request.edition||die.id!==request.id||
        die.faces.length!==request.quantity)) throw Error('ROLL_BINDING')
      const amount=die==='average'?request.average:bounded(die.faces[0],1,request.sides)
      const damage=creatureDamage(this.catalog,u.statblock,'Force',amount,
        {magic:false,attack:false,weapon:false,spell:false,silvered:false,adamantine:false,good:false,blessed:false},
        {...phase.defenses,resistant:phase.defenses.resistant||this.view(actor).status.resistant})
      this.hit(actor,damage,false,phase.focus)
    }else if(boundary.phase) throw Error('UNREQUESTED')
    const breathSaves=boundary.breathSaves
    let used=0
    if(endTurn&&u.health.status!=='dead'){
      const c=this.catalog
      const prior=u.effects.slice()
      for(const [i,e] of prior.entries()){
        if(e.until.kind==='time'&&e.until.at<=to) continue
        if(e.kind==='slowing'?c.index.edition!=='2014':
          e.kind!=='condition'||!e.breathStage||e.breathStage==='sleep') continue
        const die=breathSaves?.get(i)
        if(!die&&c.index.edition==='2014') continue
        if(!die) throw Error('BREATH_SAVE')
        used++
        const row=resolveSource(c.index,c.index.edition,e.source,c.load)
        const spec=(row.controlBreath??row.slowing)!
        const test={id:this.id+'/breath/'+i,target:spec.dc,advantage:u.saveAdvantage,
          disadvantage:u.saveDisadvantage,exhaustion:u.exhaustion}
        const roll=u.statblock?creatureSave(c,u.statblock,'Con',{...test,health:u.health,magical:false,
          against:row.controlBreath&&!row.controlBreath.prone?'Paralyzed':undefined},die):
          execute(c.rules,c.index.edition,{...test,op:'d20',purpose:'save',modifier:u.constitutionSave},die)
        if(typeof roll!=='object'||!('success' in roll)) throw Error('BREATH_SAVE')
        const initial=e.kind==='condition'&&e.breathStage==='initial'
        if(roll.success||initial) u.effects=u.effects.filter(x=>x!==e)
        if(!roll.success&&initial) this.applyBreath(actor,e.owner,e.source,true)
      }
    }
    if(used!==(breathSaves?.size??0)) throw Error('UNREQUESTED')
    if(boundary.fear?.size){
      if(!endTurn||u.health.status==='dead') throw Error('FEAR_WINDOW')
      for(const [owner,input] of boundary.fear){
        const index=u.effects.findIndex(e=>e.kind==='condition'&&e.presence&&e.owner===owner)
        const effect=u.effects[index]
        if(!effect||effect.until.kind!=='time'||effect.until.at<=to||typeof input.visible!=='boolean') throw Error('FEAR_WINDOW')
        const spec=resolveSource(this.catalog.index,'2014',effect.source,this.catalog.load).presence!
        const roll=fearSave(this,actor,spec.dc,this.id+'/fear-end/'+index,
          {...input,disadvantage:input.disadvantage||spec.sightPenalty&&input.visible})
        if(!('success' in roll)) throw Error('END_SAVE')
        if(roll.success) u.effects[index]=fearImmunity(effect,to)
      }
    }
    const ending=endTurn&&u.health.status!=='dead'?u.effects.filter(e=>e.kind==='condition'&&e.endSave!==undefined&&(e.until.kind!=='time'||e.until.at>to)):[]
    if(saves.length!==ending.length) throw Error('END_SAVES')
    for(const [i,e] of ending.entries()){
      if(e.kind!=='condition'||e.endSave===undefined) throw Error('END_SAVE')
      if(e.repeat&&this.catalog.index.edition==='2014'&&saves[i]===null) continue
      if(!saves[i]) throw Error('END_SAVE')
      const test={id:this.id+'/end/'+i,target:e.endSave,advantage:u.saveAdvantage,
        disadvantage:u.saveDisadvantage,exhaustion:u.exhaustion}
      const roll=u.statblock?creatureSave(this.catalog,u.statblock,'Con',{...test,health:u.health,magical:e.repeat!=='venom',spell:e.repeat!=='venom',against:e.repeat==='venom'?'Poison':undefined},saves[i]):
        execute(this.catalog.rules,this.catalog.index.edition,{...test,op:'d20',purpose:'save',modifier:u.constitutionSave},saves[i])
      if(typeof roll!=='object'||!('success' in roll)) throw Error('END_SAVE')
      if(roll.success) u.effects=u.effects.filter(x=>x!==e)
    }
    if(boundary.selfRestoration!==undefined){
      const c=this.catalog
      const condition=boundary.selfRestoration
      if(!endTurn||u.health.status==='dead'||c.index.edition!=='2024'||!u.hero||
        !character(c,'2024').derive(u.hero.training).features.includes(c.index.progression['passive:Self-Restoration'][0])||
        !['Charmed','Frightened','Poisoned'].includes(resolveSource(c.index,'2024',condition,c.load).name.split(' ')[0]))
        throw Error('SELF_RESTORATION')
      const previous=u.effects.length
      u.effects=u.effects.filter(e=>e.kind!=='condition'||e.id!==condition)
      if(u.effects.length===previous) throw Error('ABSENT')
    }
    if(endTurn){
      delete f.flameEntries
      delete f.pounce
      delete f.chargeTargets
      delete f.slowAttackSpent
      delete f.weaponTurn
      delete f.series
      delete f.loadedShots
      delete f.attacksLeft
      const view=this.view(actor)
      f.battle=turn(this.catalog,old,{actor,speed:view.speed,incapacitated:view.status.incapacitated},{kind:'end'})
    }
    const next=f.battle.actors[f.battle.current].id
    const active=this.get(next)
    if(endTurn) delete active.legendary
    if(endTurn&&active.discharged){
      const spec=resolveSource(this.catalog.index,this.catalog.index.edition,active.discharged,this.catalog.load)
      const threshold=spec.breath?.recharge??spec.strike?.recharge??spec.teleport?.recharge??(spec.glare&&!spec.glare.mutual?spec.glare.recharge:undefined)
      if(!threshold||spec.data.parent!==active.statblock||!recharge||recharge.edition!==this.catalog.index.edition||
        recharge.id!==this.id+'/recharge'||recharge.faces.length!==1) throw Error('RECHARGE')
      if(bounded(recharge.faces[0],1,6)>=threshold) delete active.discharged
    }else if(recharge) throw Error('UNREQUESTED')
    let placed=0
    for(const [key,u] of Object.entries(f.units)){
      if(u.restoration?.kind==='rebuilding'&&u.restoration.at<=to){
        const site=boundary.placements?.get(key)
        if(!site||site.anchor!==u.restoration.anchor||typeof site.location!=='string'||
          !site.location.trim()||site.location.length>256) throw Error('PLACEMENT:'+key)
        if(site.anchor==='lair'){
          distance(site.position,site.position)
          if(site.unoccupied!==true||site.inLair!==true) throw Error('LAIR')
        }else if(site.anchor==='Far Realm'){
          distance(site.position,site.position)
          if(!['Far Realm','GM'].includes(site.choice)) throw Error('REALM')
        }else if(distance(site.origin,site.position)>5) throw Error('ANCHOR_RANGE')
        u.restoration={kind:'rebuilt',body:{statblock:u.statblock!,at:u.restoration.at,
          location:site.location,position:[...site.position],health:restoredHealth(u.health.maximum)}}
        placed++
      }
      if(u.restoration?.kind==='waiting'&&u.restoration.at<=to){
        u.health={...u.health,hp:u.health.maximum,status:'alive',successes:0,failures:0,temporary:0}
        delete u.restoration
        delete u.diedAt
      }
      if(u.berries){
        if(this.catalog.index.edition==='2014') for(const batch of u.berries)
          if(batch.expires<=to) u.inertBerries=bounded((u.inertBerries??0)+batch.count,1,2147483647)
        u.berries=u.berries.filter(batch=>batch.expires>to)
      }
      if(u.hero) u.hero.doses=u.hero.doses.filter(d=>doseActive(this.catalog,d,to))
      if(u.focus) this.focus(key,{kind:'time'})
      if(u.effects.some(e=>e.kind==='falseLife'&&e.until.kind==='time'&&e.until.at<=to))
        u.health.temporary=0
      const previousAid=aidBonus(u)
      for(const [i,e] of u.effects.entries()){
        if(e.kind==='condition'&&e.presence&&e.until.kind==='time'&&e.until.at<=to)
          u.effects[i]=fearImmunity(e,e.until.at)
      }
      u.effects=u.effects.filter(({until:d})=>{
        if(d.kind==='permanent') return true
        if(d.kind==='time') return d.at>to
        if(!endTurn) return true
        return d.kind==='start'?d.actor!==next||d.round>f.battle.round:d.actor!==actor||d.round>old.round
      })
      if(previousAid) adjustAid(u,previousAid)
      if(endTurn&&u.statblock&&reactive(this.catalog,u.statblock))
        f.battle.actors.find(a=>a.id===key)!.reactionUsed=false
      if(endTurn) u.resources.turn={bonusSpell:false,otherThanActionCantrip:false,slotCast:false}
    }
    if(placed!==(boundary.placements?.size??0)) throw Error('UNREQUESTED_PLACEMENT')
    for(const [key,unit] of Object.entries(f.units)){
      if(unit.health.status==='stable'&&unit.wakeAt!==undefined&&unit.wakeAt<=to) this.heal(key,1)
      this.refresh(key)
    }
    if(endTurn&&this.catalog.index.edition==='2014') fireAura(this,next,boundary.startAura,true)
    else if(boundary.startAura) throw Error('AURA_WINDOW')
    if(endTurn&&active.elementalFire&&active.health.status!=='dead'){
      if(!boundary.elementalFire||this.catalog.index.edition!=='2014') throw Error('ELEMENTAL_FIRE')
      elementalHit(this,next,boundary.elementalFire,'ongoing')
    }else if(boundary.elementalFire) throw Error('UNREQUESTED_ELEMENTAL_FIRE')
    if(endTurn&&active.burning&&active.health.status!=='dead'){
      const event=boundary.burning
      if(!event||event.submerged!==false) throw Error('BURNING')
      const amount=burnDamage(this,event.proof)
      fireHit(this,next,amount,event,'burning')
    }else if(boundary.burning) throw Error('UNREQUESTED_BURN')
    const regen=endTurn&&active.statblock&&active.health.status!=='dead'?regeneration(this.catalog,active.statblock):undefined
    const environment=boundary.vampire
    if(regen?.mode==='vampire'){
      if(!environment||typeof environment.sunlight!=='boolean'||typeof environment.runningWater!=='boolean')
        throw Error('VAMPIRE_ENVIRONMENT')
    }else if(environment) throw Error('UNREQUESTED')
    if(regen){
      if(!active.regenerationBlocked&&!environment?.sunlight&&!environment?.runningWater&&
        (active.health.hp>0||regen.mode==='troll')) this.heal(next,regen.points)
      delete active.regenerationBlocked
      if(regen.mode==='troll'&&!active.health.hp){
        active.health={...active.health,status:'dead',successes:0,failures:0}
        recordDeath(active,f.time)
      }
      this.refresh(next)
    }
    const survivor=!!(endTurn&&active.hero&&character(this.catalog,this.catalog.index.edition)
      .derive(active.hero.training).features.includes(this.catalog.index.progression['passive:Survivor'][0]))
    if(survivor&&active.health.hp>0&&active.health.hp*2<=active.health.maximum){
      const con=active.hero!.training.scores.Constitution
      this.heal(next,5+Math.floor((con-10)/2))
    }
    if(endTurn&&active.health.status==='dying'){
      if(!death?.die) throw Error('DEATH_SAVE')
      const h=active.health
      const result=execute(this.catalog.rules,this.catalog.index.edition,{op:'deathSave',id:this.id+'/death',defyDeath:survivor&&this.catalog.index.edition==='2024',
        successes:h.successes,failures:h.failures,modifier:active.deathModifier??0,exhaustion:active.exhaustion,
        advantage:active.saveAdvantage||!!active.statblock&&bloodiedEdge(this.catalog,active.statblock,h,'save'),disadvantage:active.saveDisadvantage},death.die)
      if(typeof result!=='object'||!('status' in result)) throw Error('DEATH_SAVE')
      if(death.wake&&result.status!=='stable') throw Error('UNREQUESTED')
      switch(result.status){
        case 'dead':recordDeath(active,f.time);active.health={...h,status:'dead',successes:0,failures:0};break
        case 'revived':this.heal(next,1);break
        case 'stable':
          if(!death.wake) throw Error('WAKE_BINDING')
          this.stabilize(next,death.wake)
          break
        case 'dying':active.health={...h,status:'dying',successes:result.successes!,failures:result.failures!};break
        default:throw Error('DEATH_SAVE')
      }
      this.refresh(next)
    }else if(death) throw Error('UNREQUESTED')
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
type Incoming={kind:'hit',origin?:DamageOrigin,total:number,critical:boolean}|{kind:'magicMissile'}

export function repertoire(c:Catalog,caster:Unit,spell:string,classId:string){
  const prepared=caster.ready.find(x=>x.spell===spell&&x.classId===classId)
  if(prepared) return prepared
  const h=caster.hero
  if(!h) throw Error('REPERTOIRE')
  const limits=spellTraining(c,h.training,classId,h.land)
  if(!limits.prepared.has(spell)) throw Error('REPERTOIRE')
  return {spell,classId,modifier:limits.modifier}
}

export function pay(t:Transition,cmd:Casting,event?:Incoming['kind']|{kind:'fall',distance:number,self:boolean,visible:boolean},components?:string[]){
  const {actor,spell,classId,slot}=cmd
  const caster=t.get(actor)
  const ready=repertoire(t.catalog,caster,spell,classId)
  if(!slot) throw Error('REPERTOIRE')
  const row=resolveSource(t.catalog.index,t.catalog.index.edition,spell,t.catalog.load)
  const r=caster.resources
  const owner=caster.hero?{training:caster.hero.training,land:caster.hero.land}:undefined
  const status=t.view(actor).status
  const plan=planCast(t.catalog,{spell,classId,slot,ritual:false,access:'ready',
    trigger:typeof event==='object'?event:event?{kind:'incoming',event}:undefined},
    {...r,owner,material:components?'specific':r.material,canSpeak:r.canSpeak&&!status.cannotSpeak,available:{action:true,bonus:true,reaction:true}})
  if(components){
    if(row.name!=='Revivify'||!plan.consumeMaterial||!caster.diamonds) throw Error('COMPONENTS')
    bounded(components.length,1,t.catalog.index.edition==='2024'?1:300)
    let gp=0
    for(const key of components){
      if(!Object.hasOwn(caster.diamonds,key)) throw Error('DIAMOND')
      gp+=bounded(caster.diamonds[key],1,2147483647)
      delete caster.diamonds[key]
    }
    if(gp<300) throw Error('DIAMOND')
  }
  if(plan.repeatAction||plan.consumeMaterial&&!components||Boolean(event)!==['Shield','Feather Fall'].includes(row.name)) throw Error('SPELL')
  t.action(actor,plan.cost,true)
  if(row.casting?.verbal) delete caster.hidden
  const spent=r.spent
  r.spent=plan.spent
  r.turn=plan.turn
  return {name:row.name,level:plan.level,modifier:ready.modifier,spent}
}

type Parry={parry:'melee'|'other'}
export type DodgeChoice={uncanny:true,roundUp?:number[]}
export function uncanny(t:Transition,target:string,visible:boolean,choice:DodgeChoice){
  const u=t.get(target)
  const c=t.catalog
  if(!u.hero||!visible||!t.view(target).status.canSee||choice.uncanny!==true||
    !character(c,c.index.edition).derive(u.hero.training).features.includes(c.index.progression['passive:Uncanny Dodge'][0]))
    throw Error('UNCANNY')
  t.action(target,'reaction')
}
type DefenseReaction=DodgeChoice|Parry|Omit<Casting,'actor'>

// Run only after a hit is established. This AC change belongs to one attack.
export function parry(t:Transition,target:string,choice:Parry,ranged:boolean,visible:boolean){
  const block=t.get(target).statblock
  if(!block||ranged) throw Error('PARRY')
  const bonus=parryBonus(t.catalog,block,choice.parry,visible&&t.view(target).status.canSee)
  t.action(target,'reaction')
  return bonus
}

export function interrupt(t:Transition,target:string,reaction:Omit<Casting,'actor'>,event:Incoming['kind']='hit'){
  pay(t,{...reaction,actor:target},event)
  t.add(target,{kind:'shield',source:reaction.spell,owner:target,until:t.until(target,'start')})
}

// Only trusted combat resolution supplies an incoming event. Damage is
// post-defense and is committed together with any reaction and focus save.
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
  if(!blocked) t.hit(target,damage,event.kind==='hit'&&event.critical,proof,undefined,event.kind==='hit'?event.origin:{types:['Force']})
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
  bounded(selections.length,1,mass?256:name==='Aid'?3:name==='Longstrider'?level:1)
  if(new Set(selections.map(x=>x.target)).size!==selections.length) throw Error('DUPLICATE_TARGET')
  const touch=['Longstrider','Lesser Restoration','Cure Wounds'].includes(name)
  const rolled=Object.hasOwn(c.index.healing,spell)
  if(proof&&!rolled) throw Error('UNREQUESTED')
  let remaining=700
  for(const {target,amount,remove} of selections){
    const u=t.get(target)
    const feet=distance(caster.position,u.position)
    if(u.health.status==='dead'||!sight.clear(caster.position,u.position)||
      (touch?!sight.touch(actor,target):name==='Aid'?feet>30:feet>60||name!=='Shield of Faith'&&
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
      case 'Aid':
        t.add(target,{...source,kind:'aid',amount:5*(level-1),until:{kind:'time',at:f.time+28800}})
        break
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
  proof:{test?:Evidence,damage?:Evidence,focus?:Evidence}={},reaction?:DefenseReaction){
  const t=new Transition(c,f,revision)
  const {actor,target,spell,classId}=cmd
  const caster=t.get(actor)
  const obj=t.frame.objects&&Object.hasOwn(t.frame.objects,target)?t.frame.objects[target]:undefined
  if(obj&&(Object.hasOwn(f.units,target)||proof.focus||reaction)) throw Error('OBJECT')
  const victim=obj?undefined:t.get(target)
  const position=obj?.position??victim!.position
  const health=victim?.health??objectHealth(obj!)
  repertoire(c,caster,spell,classId)
  const casting=resolveSource(c.index,c.index.edition,spell,c.load).casting
  const spec=casting?.cantrip
  if(!spec) throw Error('CANTRIP')
  if(casting.verbal) delete caster.hidden
  const a=t.view(actor),b=obj?{armor:obj.armor,status:conditions(c,[])}:t.view(target)
  const ranged=spec.mode==='attack'&&spec.range!=='touch'
  const context={...input,elusive:elusive(c,victim),canSeeInvisible:a.seeInvisible||input.canSeeInvisible,againstGrappler:grappler(caster,target,input.againstGrappler),distance:Math.ceil(distance(caster.position,position)),
    attackerCanSeeTarget:!unnoticed(victim,actor)&&sight.visible(actor,position,target),
    attackerVisibleToTarget:!!obj||!unnoticed(caster,target)&&sight.visible(target,caster.position,actor),
    defenderDodging:f.battle.actors.find(x=>x.id===target)?.dodging??false}
  const r=caster.resources
  const owner=caster.hero?{training:caster.hero.training,land:caster.hero.land}:undefined
  t.action(actor,'action',true)
  if(spec.mode==='attack') t.countAttacks(actor)
  const danger=spec.mode==='Dexterity'&&victim?.hero&&character(c,c.index.edition)
    .dexterityTraits(victim.hero.training,b.status,context.attackerVisibleToTarget).advantage
  const extra=spec.mode==='attack'?nextAttack(caster,victim,target):undefined
  let halved=false
  const resolve=(armor:number,evidence:typeof proof)=>cantrip(c,{spell,classId,slot:null,ritual:false,access:'ready'},
    {...r,owner,available:{...r.available,action:true},canSpeak:r.canSpeak&&!a.status.cannotSpeak},
    {...input,halved,advantage:!!extra?.advantage||input.advantage||!!(victim&&caster.statblock&&spec.mode==='attack'&&
        bloodFrenzy(c,caster.statblock,ranged,health.hp,health.maximum)),
      defenses:{...input.defenses,immune:input.defenses.immune||!!(victim&&spec.damage==='Poison'&&pure(c,victim)),resistant:input.defenses.resistant||protectedFrom(victim,spec.damage)},
      save:{...input.save,advantage:input.save.advantage||!!danger},context,id:t.id,actor:a.status,target:b.status,exhaustion:caster.exhaustion,
      armor:armor+cover(input.coverAC),object:!!obj,flammable:!!obj?.flammable,carriedOrWorn:!!obj?.carriedOrWorn,
      undead:victim?.type==='undead',health,
      blocked:!sight.clear(caster.position,position)||spec.range==='touch'&&!sight.touch(actor,target),
      disadvantage:!!extra?.disadvantage||input.disadvantage||!!(caster.statblock&&spec.mode==='attack'&&
        sunPenalty(c,caster.statblock,sight.sunlit?.(caster.position),'attack',sight.bright?.(caster.position)))||spec.mode==='attack'&&blurred(c,sight,actor,target,victim)||ranged&&input.threatened||
        caster.effects.some(e=>e.kind==='undeadPenalty'&&e.owner===target)},evidence)
  if(reaction){
    if(spec.mode!=='attack'||!proof.test||resolve(b.armor,{test:proof.test}).kind!=='damage') throw Error('TRIGGER')
    if('uncanny' in reaction){
      if(reaction.roundUp?.length) throw Error('ROUNDING')
      uncanny(t,target,context.attackerVisibleToTarget,reaction)
      halved=true
    }else if('parry' in reaction) b.armor+=parry(t,target,reaction,ranged,context.attackerVisibleToTarget)
    else{
      interrupt(t,target,reaction)
      b.armor=t.view(target).armor
    }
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
    if(spec.mode==='attack'&&!ranged) t.contact(target,actor)
    const absorbed=t.absorb(target,result.type,result.raw)
    t.hit(target,absorbed?0:result.damage,result.critical,proof.focus,undefined,{types:[result.type]})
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

type Scenery={elementalFire?:true,magminFire?:true,magical?:boolean,position:Point,armor:number,hp:number,threshold:number,
  flammable:boolean,carriedOrWorn:boolean,burning:boolean}
export function objectHealth(obj:Scenery){
  bounded(obj.hp,1,2147483647)
  bounded(obj.threshold,0,2147483647)
  return {status:'alive' as const,hp:obj.hp,maximum:obj.hp,successes:0,failures:0,temporary:0}
}
export function hurtObject(obj:Pick<Scenery,'hp'|'threshold'>,amount:number){
  if(amount>=obj.threshold) obj.hp=Math.max(0,obj.hp-amount)
}
export function cover(value:number){
  if(![0,2,5].includes(value)) throw Error('COVER')
  return value
}
type StrikeIntent=Parameters<typeof nextStrike>[3]
type StrikeCommand={substitute?:{replace:string}}&Pick<StrikeIntent,'submerged'|'energy'|'twoHanded'|'ranged'|'action'|'allies'|'advantage'|'disadvantage'|'source'>&
  Pick<Contest,'againstGrappler'|'againstCharmer'|'fearVisible'|'canSeeInvisible'|'coverAC'>&{
    // The world supplies an unobstructed endpoint, including any terrain restriction.
    pull?:{active:Omit<CheckInput,'modifier'>,passive:CheckInput},
    blade?:Parameters<typeof beginSeries>[8],displacement?:{to:Point,blocked:boolean},pushTo?:Point,actor:string,start?:string,followBite?:boolean,target:string,defenses:StrikeIntent['target']['defenses']
  }

// Commit the rolled count before selecting any targets. Subsequent attacks
// consume the persisted series exactly like a fixed-length Multiattack.
export function rollSeries(c:Catalog,f:Frame,revision:number,actor:string,action:string,proof?:Evidence){
  const t=new Transition(c,f,revision)
  const attacker=t.get(actor).statblock
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  if(!attacker||row.data.parent!==attacker||!row.repeat||f.series) throw Error('REPEAT_BINDING')
  const {status,speed}=t.view(actor)
  const {sides,attack}=row.repeat
  const opened=beginSeries(c,f.battle,{actor,speed,incapacitated:status.incapacitated},attacker,attack,t.id)
  const request={edition:c.index.edition,id:t.id+'/count',quantity:1,sides}
  if(!proof) return {kind:'count',request} as const
  if(proof.id!==request.id||proof.edition!==request.edition||proof.faces.length!==1) throw Error('COUNT_BINDING')
  const count=bounded(proof.faces[0],1,sides)
  t.frame.battle=opened.state
  t.frame.series={...opened.series,remaining:Array<string>(count).fill(attack)}
  return {kind:'resolved',frame:t.frame} as const
}

// Open once with the Action record. Remaining steps are selected only from
// the stored sequence. Resolve a Shield interruption before requesting damage.
export function creatureAttack(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:StrikeCommand,
  proof?:Parameters<typeof nextStrike>[4],reaction?:DefenseReaction,focus?:Evidence){
  const t=new Transition(c,f,revision)
  const {actor,target,action}=cmd
  const caster=t.get(actor)
  const a=t.view(actor)
  const state=t.frame
  if(!caster.statblock||a.status.incapacitated) throw Error('ATTACKER')
  if(cmd.blade!==undefined&&cmd.start===undefined) throw Error('BLADE')
  if(cmd.start!==undefined){
    if(state.series) throw Error('SERIES')
    const opened=beginSeries(c,state.battle,{actor,speed:a.speed,incapacitated:false},
      caster.statblock,cmd.start,t.id,cmd.substitute?.replace??action,!!cmd.ranged,cmd.blade)
    state.battle=opened.state
    state.series=opened.series
  }
  const series=state.series
  if(!series||series.owner!==actor||series.attacker!==caster.statblock) throw Error('SERIES')
  t.countAttacks(actor)
  return attackTarget(t,sight,cmd,proof,reaction,focus,series)
}

type Path={destination:Point,cost:(from:Point,to:Point)=>number}

export function pounce(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Omit<StrikeCommand,'start'>,
  proof?:Parameters<typeof nextStrike>[4],reaction?:DefenseReaction,focus?:Evidence){
  const t=new Transition(c,f,revision)
  const grant=f.pounce
  if(!grant||grant.actor!==cmd.actor||grant.target!==cmd.target||grant.action!==cmd.action||
    !t.view(cmd.target).status.has('Prone')) throw Error('POUNCE')
  t.action(cmd.actor,'bonus')
  t.countAttacks(cmd.actor)
  delete t.frame.pounce
  return attackTarget(t,sight,cmd,proof,reaction,focus)
}

// Called by the turn owner exclusively during the outgoing turn's closing
// window, before advance starts the next actor. No standard action is spent.
export function legendaryCost(t:Transition,actor:string,option:string,inLair:boolean){
  const c=t.catalog
  const u=t.get(actor)
  const {round,current,actors}=t.frame.battle
  const slot=actors.find(x=>x.id===actor)
  const ids=c.index.progression['legendary:'+u.statblock]
  const row=resolveSource(c.index,c.index.edition,option,c.load)
  if(!slot||slot.surprised||!u.statblock||ids?.length!==1||!row.legendary||row.data.parent!==u.statblock||
    typeof inLair!=='boolean'||actors[current].id===actor||t.view(actor).status.incapacitated||
    u.legendary?.round===round&&u.legendary.turn===current) throw Error('LEGENDARY_WINDOW')
  const budget=resolveSource(c.index,c.index.edition,ids[0],c.load)
  const maximum=Number(inLair?budget.data.lair:budget.data.uses)
  const spent=bounded(u.legendary?.spent??0,0,maximum)+row.legendary.cost
  if(spent>maximum) throw Error('LEGENDARY_COST')
  u.legendary={spent,round,turn:current}
  return row.legendary
}

export function legendaryAttack(c:Catalog,f:Frame,revision:number,sight:Sight,
  cmd:Omit<StrikeCommand,'start'|'action'|'ranged'>&{option:string,inLair:boolean,path?:Path},
  proof?:Parameters<typeof nextStrike>[4],reaction?:DefenseReaction,focus?:Evidence){
  const t=new Transition(c,f,revision)
  const spec=legendaryCost(t,cmd.actor,cmd.option,cmd.inLair)
  if(!spec.attack||cmd.path&&!spec.move) throw Error('LEGENDARY_ATTACK')
  if(cmd.path){
    const u=t.get(cmd.actor)
    const {destination,cost}=cmd.path
    bounded(cost(u.position,destination),Math.ceil(distance(u.position,destination)),Math.floor(t.view(cmd.actor).speed/2))
    u.position=[...destination]
    releaseBeyondReach(t,cmd.actor)
  }
  return attackTarget(t,sight,{...cmd,action:spec.attack},proof,reaction,focus)
}

function attackTarget(t:Transition,sight:Sight,cmd:StrikeCommand,proof:Parameters<typeof nextStrike>[4],
  reaction:DefenseReaction|undefined,focus:Evidence|undefined,series?:Frame['series']){
  const {catalog:c,frame:state}=t
  const {actor,target}=cmd
  const caster=t.get(actor)
  const a=t.view(actor)
  if(caster.weaponsDestroyed) throw Error('WEAPONS_DESTROYED')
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
  const context={...cmd,elusive:elusive(c,victim),canSeeInvisible:a.seeInvisible||cmd.canSeeInvisible,againstGrappler:grappler(caster,target,cmd.againstGrappler),distance:Math.ceil(distance(caster.position,position)),
    attackerCanSeeTarget:!unnoticed(victim,actor)&&sight.visible(actor,position,target),attackerVisibleToTarget:!!obj||!unnoticed(caster,target)&&sight.visible(target,caster.position,actor),
    defenderDodging:state.battle.actors.find(x=>x.id===target)?.dodging??false}
  const attackRow=resolveSource(c.index,c.index.edition,cmd.action,c.load)
  const spec=attackRow.strike
  if(cmd.pull&&!spec?.displacement?.strengthContest) throw Error('UNREQUESTED_CONTEST')
  if(cmd.displacement&&!spec?.displacement) throw Error('UNREQUESTED_DISPLACEMENT')
  if(attackRow.name==='Tail'&&victim?.effects.some(e=>e.kind==='condition'&&e.owner===actor&&e.hold&&(spec?.excludesOwnGrapple||e.hold.exclusion==='tail')))
    throw Error('HELD_TARGET')
  if(spec?.spikes){
    const used=bounded(caster.spikesSpent??0,0,spec.spikes.capacity)
    if(used===spec.spikes.capacity) throw Error('NO_SPIKES')
    caster.spikesSpent=used+1
  }
  if(spec?.recharge&&caster.discharged) throw Error('RECHARGE')
  const grapple=spec?.grapple
  let held=false
  if(grapple){
    const same=(e:Effect)=>e.kind==='condition'&&e.hold&&e.owner===actor&&e.source===cmd.action
    held=!!victim?.effects.some(same)
    const used=Object.values(state.units).filter(u=>u.effects.some(same)).length
    if(!held&&used>=grapple.parts) throw Error('OCCUPIED_GRIP')
    if(victim&&(!victim.size||!sizes.includes(victim.size))) throw Error('SIZE')
  }
  const defenses={...cmd.defenses}
  if(defenses.Poison&&victim&&pure(c,victim)) defenses.Poison={...defenses.Poison,immune:true}
  for(const e of victim?.effects??[]){
    if(e.kind==='energy'&&defenses[e.damage]) defenses[e.damage]={...defenses[e.damage]!,resistant:true}
  }
  const extra=nextAttack(caster,victim,target)
  let charging=false
  if(spec?.charge?.legacy){
    charging=state.battle.actors[state.battle.current].id===actor&&!!state.chargeTargets?.includes(target)&&
      !(spec.charge.legacy.bonus&&!series)
  }else if(spec?.charge&&t.run?.actor===actor){
    const {from}=t.run
    const traveled=distance(from,caster.position)
    const forward=Math.abs(distance(from,position)-traveled-distance(caster.position,position))<1e-8
    if(spec.prone?.kind==='size'&&victim&&(!victim.size||!sizes.includes(victim.size))) throw Error('SIZE')
    charging=forward&&traveled>=spec.charge.feet&&(spec.prone?.kind!=='size'||
      !!victim&&sizes.indexOf(victim.size!)<=sizes.indexOf(spec.prone.max))
  }
  if(cmd.followBite&&(!spec?.followBite||!charging)) throw Error('FOLLOW_BITE')
  const intent:StrikeIntent={...cmd,formSize:caster.size,
    enlarged:spec?.formDamage?.when==='enlarged'?sight.enlarged?.(actor):undefined,substitute:cmd.substitute?{replace:cmd.substitute.replace,flying:sight.flying?.(actor)}:undefined,charging,attackerHealth:caster.health,round:state.battle.round,
    heldByAttacker:!!victim?.effects.some(e=>e.kind==='condition'&&e.hold&&e.owner===actor&&e.id===spec?.advantageOnHold),
    advantage:cmd.advantage||extra.advantage,halve:undefined,sunlight:sight.sunlit?.(caster.position),bright:sight.bright?.(caster.position),form:caster.form,context,actor:a.status,exhaustion:caster.exhaustion,
    disadvantage:cmd.disadvantage||extra.disadvantage||blurred(c,sight,actor,target,victim)||caster.effects.some(e=>e.kind==='undeadPenalty'&&e.owner===target),
    target:{id:target,kind:obj?'object':'creature',armor:(obj?.armor??view!.armor)+cover(cmd.coverAC),
      con:victim?{modifier:victim.constitutionSave,advantage:victim.saveAdvantage,
        disadvantage:victim.saveDisadvantage,exhaustion:victim.exhaustion}:undefined,
      statblock:victim?.statblock,defenses,health,status:view?.status??conditions(c,[])}}
  const resolve=(evidence:typeof proof)=>series?nextStrike(c,state.battle,series,intent,evidence):
    {result:strike(c,{...intent,attacker:caster.statblock!,id:t.id},evidence),series:undefined}
  if(reaction){
    if(!proof) throw Error('TRIGGER')
    const check=resolve({attack:proof.attack}).result
    if(check.kind!=='hit'&&check.kind!=='damage') throw Error('TRIGGER')
    if('uncanny' in reaction){
      uncanny(t,target,context.attackerVisibleToTarget,reaction)
      intent.halve={roundUp:reaction.roundUp??[]}
    }else if('parry' in reaction)
      intent.target.armor+=parry(t,target,reaction,!!cmd.ranged,context.attackerVisibleToTarget)
    else{
      interrupt(t,target,reaction)
      intent.target.armor=t.view(target).armor+cmd.coverAC
    }
  }
  const step=resolve(proof)
  const {result}=step
  if(result.kind==='attack'||result.kind==='damage') return result
  const rider=result.kind==='hit'&&victim?result.prone:undefined
  let falls=false,requested=false,failedSave=false
  if(rider&&victim){
    if(rider.max&&(!victim.size||!sizes.includes(victim.size))) throw Error('SIZE')
    if(rider.kind==='save'&&rider.max&&sizes.indexOf(victim.size!)>sizes.indexOf(rider.max)) falls=false
    else if(rider.kind==='size'){
      if(!victim.size||!sizes.includes(victim.size)) throw Error('SIZE')
      falls=sizes.indexOf(victim.size)<=sizes.indexOf(rider.max)
    }else if(view!.status.automatic) falls=true
    else{
      requested=true
      const test={id:t.id+'/strength',target:rider.dc,advantage:victim.saveAdvantage,
        disadvantage:victim.saveDisadvantage,exhaustion:victim.exhaustion}
      const save=victim.statblock?creatureSave(c,victim.statblock,'Str',{...test,health:victim.health,magical:false,against:'Prone'},proof?.save):
        execute(c.rules,c.index.edition,{...test,op:'d20',purpose:'save',modifier:bounded(victim.strengthSave!,-100,100)},proof?.save)
      if(typeof save!=='object') throw Error('SAVE')
      if(!('success' in save)) return {kind:'save',roll:save} as const
      falls=!save.success
    }
    failedSave=falls&&rider.kind==='save'
    if(falls&&charging&&spec?.charge?.legacy?.push){
      const to=cmd.pushTo
      if(!to) throw Error('CHARGE_PUSH_CHOICE')
      const moved=distance(victim.position,to)
      if(moved>spec.charge.legacy.push||Math.abs(distance(caster.position,to)-
        distance(caster.position,victim.position)-moved)>1e-8) throw Error('CHARGE_PUSH')
      victim.position=[...to]
      releaseBeyondReach(t,target)
    }
    if(falls&&victim.statblock&&conditionImmune(c,victim.statblock,rider.condition,{})) falls=false
  }
  let cursed=false
  if(result.kind==='hit'&&victim&&spec?.lycanthropy){
    const humanoid=victim.statblock?/^[A-Za-z]+ humanoid\b/i.test(String(resolveSource(c.index,'2014',victim.statblock,c.load).data.identity)):
      victim.type==='other'?sight.humanoid?.(target):false
    if(typeof humanoid!=='boolean') throw Error('CREATURE_TYPE')
    if(humanoid){
      requested=true
      const test={id:t.id+'/lycanthropy',target:spec.lycanthropy.dc,advantage:victim.saveAdvantage,
        disadvantage:victim.saveDisadvantage,exhaustion:victim.exhaustion}
      const save=victim.statblock?creatureSave(c,victim.statblock,'Con',{...test,health:victim.health,magical:false},proof?.save):
        execute(c.rules,'2014',{...test,op:'d20',purpose:'save',modifier:victim.constitutionSave},proof?.save)
      if(typeof save!=='object') throw Error('SAVE')
      if(!('success' in save)) return {kind:'save',roll:save} as const
      cursed=!save.success
    }
  }
  if(!requested&&proof?.save) throw Error('UNREQUESTED')
  if(charging&&result.kind==='hit'&&victim&&spec?.charge?.legacy?.bonus&&
    (falls||view!.status.has('Prone'))&&state.battle.bonus){
    state.pounce={actor,target,action:spec.charge.legacy.bonus}
  }
  if(spec?.recharge) caster.discharged=cmd.action
  if(step.series){
    if(result.kind==='hit'&&cmd.followBite&&spec?.followBite){
      step.series.remaining.push(spec.followBite)
      step.series.requiredTarget=target
    }
    if(step.series.remaining.length) state.series=step.series
    else delete state.series
  }
  if(result.kind==='hit'){
    if(spec?.momentum) t.add(actor,{kind:'momentum',source:cmd.action,owner:actor,
      until:{kind:'end',actor:state.battle.actors[state.battle.current].id,round:state.battle.round}})
    let shift:Point|undefined
    if(spec?.displacement&&(!spec.displacement.onFailedSave||failedSave)){
      const {max,feet,fixed,pull}=spec.displacement
      if(max&&victim&&(!victim.size||!sizes.includes(victim.size))) throw Error('SIZE')
      if(!max||victim&&sizes.indexOf(victim.size!)<=sizes.indexOf(max)){
        let moves=true
        if(spec.displacement.strengthContest){
          if(!cmd.pull||!victim) throw Error('STR_CONTEST')
          const strength=(block:string)=>(resolveSource(c.index,'2014',block,c.load).data.abilities as
            {Str:{modifier:number}}).Str.modifier
          const outcome=contest(t,actor,target,{...cmd.pull.active,modifier:strength(caster.statblock!)},
            victim.statblock?{...cmd.pull.passive,modifier:strength(victim.statblock)}:cmd.pull.passive)
          if(outcome.kind==='roll') return outcome
          if(typeof outcome.success!=='boolean') throw Error('CONTEST')
          moves=outcome.success
        }
        if(moves){
          if(!cmd.displacement) throw Error('DISPLACEMENT_CHOICE')
          const {to,blocked}=cmd.displacement
          const moved=distance(position,to)
          const delta=distance(caster.position,to)-distance(caster.position,position)
          if(typeof blocked!=='boolean'||moved>feet||fixed&&moved<feet&&!blocked||
            Math.abs(delta-(pull?-moved:moved))>1e-8) throw Error('DISPLACEMENT')
          shift=to
        }
      }
    }
    if(obj){
      if(shift) obj.position=[...shift]
      hurtObject(obj,result.amount)
      if(spec?.ignite&&obj.flammable){
        const mode=spec.ignition
        if(mode==='elementalFire'||mode==='magminFire') obj[mode]=true
        else if(mode==='all'||!obj.carriedOrWorn) obj.burning=true
      }
    }else{
      if(spec?.ignition){
        const mode=spec.ignition
        if(mode==='elementalFire'||mode==='magminFire') t.get(target)[mode]=true
        else t.get(target).burning=true
      }
      if(!cmd.ranged&&spec?.reach) t.contact(target,actor)
      for(const part of result.components) t.absorb(target,part.damage,part.raw)
      t.hit(target,result.amount,result.roll.critical!,focus,undefined,
        {types:[...new Set(result.components.filter(p=>p.value>0).map(p=>p.damage))]})
      if(cursed&&spec?.lycanthropy&&!victim!.effects.some(e=>e.kind==='lycanthropy'&&e.animal===spec.lycanthropy!.animal))
        t.add(target,{source:cmd.action,owner:actor,kind:'lycanthropy',animal:spec.lycanthropy.animal,until:{kind:'permanent'}})
      if(shift&&victim){
        victim.position=[...shift]
        releaseBeyondReach(t,target)
      }
      if(grapple&&victim&&!held&&victim.health.status!=='dead'&&sizes.indexOf(victim.size!)<=sizes.indexOf(grapple.max)&&
        (!victim.statblock||!conditionImmune(c,victim.statblock,grapple.condition,{}))){
        const hold={exclusion:grapple.exclusion,escapeDisadvantage:grapple.escapeDisadvantage,key:t.id,reach:spec!.reach,dc:grapple.dc}
        for(const id of [grapple.condition,grapple.restrained]){
          if(!id||victim.statblock&&conditionImmune(c,victim.statblock,id,{})) continue
          t.add(target,{owner:actor,source:cmd.action,until:{kind:'permanent'},kind:'condition',id,hold})
        }
      }
      if(result.poisoned&&victim&&victim.health.status!=='dead'&&
        (!victim.statblock||!conditionImmune(c,victim.statblock,result.poisoned,{}))){
        const base={owner:actor,source:cmd.action,kind:'condition' as const,id:result.poisoned}
        if(spec?.poisonRider&&!spec.poisonRider.repeat) t.add(target,{...base,until:{kind:'permanent'}})
        else t.add(target,{...base,until:{kind:'time',at:state.time+60},
          endSave:(spec!.venom??spec!.poisonRider)!.dc,repeat:'venom'})
      }
      const timed=spec?.timed
      if(timed&&victim&&victim.health.status!=='dead'){
        const effect={owner:actor,source:cmd.action,until:t.until(timed.turn==='target'?target:actor,timed.phase)}
        if(timed.kind==='condition'){
          for(const id of timed.ids){
            if(!victim.statblock||!conditionImmune(c,victim.statblock,id,{}))
              t.add(target,{...effect,kind:'condition',id,...(timed.blocksHealing?{blocksHealing:true as const}:{})})
          }
        }else if(timed.kind==='slow') t.add(target,{...effect,kind:'speed',amount:-10})
        else t.add(target,{...effect,kind:timed.kind})
      }
      if(falls&&rider&&!view!.status.has('Prone')) t.add(target,{source:cmd.action,owner:actor,
        kind:'condition',id:rider.condition,until:{kind:'permanent'}})
    }
  }else if(focus) throw Error('UNREQUESTED')
  return {kind:result.kind,frame:state,roll:result.roll} as const
}

type Training=Parameters<typeof fighter>[1]
type Bottle={item:string,quantity:number}&(
  {kind:'invulnerability'|'longevity'|'vitality'}|
  {kind:'healing',potency:Parameters<typeof drink>[1]['potency']}|
  {kind:'timed',giant?:Parameters<typeof timedDose>[1]['giant']})
type Hero={
  physicalAge?:number,longevityDoses?:number,
  masteries?:Record<string,string[]>,
  disciplineSpent?:number,handsSpent?:number,sorcerySpent?:number,restoredSorcery?:boolean,
  interruptedRest?:import('./rest.ts').RestPrefix,
  spentDice?:number[],lastLongRest?:number,restCredit?:number,
  land?:string,arcaneDay?:number,training:Training,maximum:Training['scores'],spent:Parameters<ReturnType<typeof fighter>['wind']>[0],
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
  shift?:Path){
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
    releaseBeyondReach(t,actor)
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
  }else if(bottle.kind!=='timed'){
    const kind=bottle.kind,ids=c.index.progression['dose:'+kind]
    if(c.index.edition!=='2024'||ids?.length!==1||ids[0]!==bottle.item) throw Error('POTION')
    resolveSource(c.index,'2024',bottle.item,c.load)
    if(kind==='longevity'){
      const age=bounded(h.physicalAge!,13,2147483635)
      const prior=bounded(h.longevityDoses??0,0,2147483646)
      const sides=prior>0&&prior<10?[100,6]:[6]
      if(!proof) return {kind:'roll',edition:'2024',id:t.id,sides,purpose:'longevity'} as const
      if(proof.edition!=='2024'||proof.id!==t.id||!Array.isArray(proof.faces)||proof.faces.length!==sides.length)
        throw Error('ROLL_BINDING')
      const older=prior>=10||prior>0&&bounded(proof.faces[0],1,100)<=prior*10
      const years=6+bounded(proof.faces.at(-1)!,1,6)
      h.physicalAge=older?age+years:Math.max(13,age-years)
      h.longevityDoses=prior+1
    }else{
      if(proof) throw Error('UNREQUESTED')
      if(kind==='vitality'){
        u.exhaustion=lockedExhaustion(u)
        syncMaximum(c,u)
        const poison=c.index.dependencies[bottle.item].find(id=>resolveSource(c.index,'2024',id,c.load).category==='condition')
        if(!poison) throw Error('POISONED')
        u.effects=u.effects.filter(e=>e.kind!=='condition'||e.id!==poison)
      }else if(kind!=='invulnerability') throw Error('POTION')
      t.add(actor,{kind,owner:actor,source:bottle.item,until:{kind:'time',at:f.time+(kind==='vitality'?86400:60)}})
    }
    bottle.quantity=bounded(bottle.quantity,1,2147483647)-1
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

export function detect(c:Catalog,f:Frame,revision:number,actor:string,option:string,
  input:{dc:number,sunlight?:boolean,light:Parameters<typeof creatureSkill>[3],reliesOn:Parameters<typeof creatureSkill>[4]['reliesOn'],
    advantage:boolean,disadvantage:boolean},evidence?:Evidence){
  const t=new Transition(c,f,revision)
  const {skill}=legendaryCost(t,actor,option,false)
  if(!skill) throw Error('DETECT')
  const u=t.get(actor)
  const status=t.view(actor).status
  const senses=input.reliesOn.filter(s=>s==='sight'?status.canSee:s==='hearing'?status.canHear:true)
  if(input.reliesOn.length&&!senses.length){
    if(evidence) throw Error('UNREQUESTED')
    return {kind:'resolved',frame:t.frame,success:false} as const
  }
  const result=creatureSkill(c,u.statblock!,skill,input.light,{id:t.id,target:input.dc,sunlight:input.sunlight,reliesOn:senses,
    advantage:input.advantage,disadvantage:input.disadvantage||status.poisoned,exhaustion:u.exhaustion},evidence)
  if(typeof result!=='object') throw Error('PERCEPTION')
  if(!('success' in result)) return {kind:'roll',request:result} as const
  return {kind:'resolved',frame:t.frame,success:result.success} as const
}

export function flexibleCasting(c:Catalog,f:Frame,revision:number,actor:string,event:Parameters<typeof exchange>[2]){
  const t=new Transition(c,f,revision)
  const available=exchange(t,actor,event)
  return {frame:t.frame,available}
}

// Apply the resource event only after the caller establishes completed rest.
export function recoverPools(c:Catalog,f:Frame,revision:number,actor:string,rest:'short'|'long',
  recovery?:{day:number,studied:boolean,ranks:number[]},sorcery?:number,meditationSeconds=0){
  const t=new Transition(c,f,revision)
  if(rest!=='short'&&rest!=='long') throw Error('REST')
  const u=t.get(actor)
  restoreSorcery(t,actor,rest,sorcery)
  bounded(meditationSeconds,0,Number.MAX_SAFE_INTEGER)
  if(u.hero&&(c.index.edition==='2024'||meditationSeconds>=1800)) delete u.hero.disciplineSpent
  if(rest==='long'&&u.hero) delete u.hero.handsSpent
  if(rest==='long') delete u.spikesSpent
  delete u.relentlessSpent
  delete u.discharged
  const r=u.resources
  r.spent=changeSlots(r.capacity,r.spent,{kind:rest==='short'?'shortRest':'longRest'})
  if(rest==='long'&&u.hero&&c.index.edition==='2024') delete u.hero.arcaneDay
  if(recovery){
    const h=hero(t.frame,actor)
    const sheet=character(c,c.index.edition).derive(h.training)
    const wizard=sheet.levels[c.index.progression['class:Wizard'][0]]
    const feature=c.index.progression['feature:Wizard:Arcane Recovery'][0]
    const day=bounded(recovery.day,0,Number.MAX_SAFE_INTEGER)
    if(rest!=='short'||!wizard||!sheet.features.includes(feature)||recovery.studied!==true||
      h.arcaneDay!==undefined&&(c.index.edition==='2024'||h.arcaneDay>=day)) throw Error('ARCANE_RECOVERY')
    let remaining=Math.ceil(wizard/2)
    bounded(recovery.ranks.length,1,remaining)
    for(const n of recovery.ranks){
      const rank=bounded(n,1,Math.min(5,remaining))
      if(!r.spent.spell[rank-1]) throw Error('UNSPENT')
      r.spent.spell[rank-1]--
      remaining-=rank
    }
    h.arcaneDay=day
  }
  if(u.hero?.training.choices.some(x=>x.classId===c.index.progression['fighter:class'][0]))
    u.hero.spent=fighter(c,u.hero.training).recover(u.hero.spent,rest)
  return t.frame
}

// A segment has one terrain cost. The world owner splits paths at changes
// in terrain, occupancy and interruption boundaries before applying them.
// The statblock stays fixed. Form labels select printed attack restrictions.
export function changeShape(c:Catalog,f:Frame,revision:number,actor:string,action:string,
  choice:{kind:'return'}|{kind:'assume',form:string,size:'Tiny'|'Small'|'Medium'|'Large',likeness?:string},
  seen?: (actor:string,humanoid:string,size:string)=>boolean){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  const spec=row.shape
  if(!spec||row.data.parent!==u.statblock) throw Error('SHAPE_BINDING')
  t.action(actor,spec.cost)
  if(choice.kind==='return'){
    u.form=spec.original
    u.size=spec.natural
    delete u.transformed
  }else{
    const selected=spec.forms.find(([name,size])=>choice.form===name&&choice.size===size)
    if(choice.kind!=='assume'||!selected)
      throw Error('SHAPE_FORM')
    if(spec.seenOnly&&(!choice.likeness||choice.likeness.length>128||seen?.(actor,choice.likeness,choice.size)!==true))
      throw Error('UNSEEN_FORM')
    const profile=spec.animalProfile?creatureProfile(c,u.statblock!,{body:choice.form==='Hybrid'?'hybrid':'animal'}):null
    u.form=choice.form
    u.size=choice.size
    u.transformed={source:action,...(spec.seenOnly?{likeness:choice.likeness}:{}),
      ...(profile?{movement:profile.speed,armorDelta:profile.armor-creatureProfile(c,u.statblock!,{body:'normal'}).armor}:{}),
      ...(selected[2]?{movement:{...selected[2]}}:{}),
      ...(spec.reverts?{revert:{form:spec.original,size:spec.natural}}:{}),
      ...(spec.changesGlaive?{glaive:choice.form==='Humanoid'?'reduced' as const:'normal' as const}:{}),
      ...(spec.losesFlight?{grounded:true as const}:{})}
  }
  return t.frame
}

export function recordDeath(u:Unit,time:number){
  u.diedAt=time
  if(u.transformed?.revert){
    u.form=u.transformed.revert.form
    u.size=u.transformed.revert.size
    delete u.transformed
  }
}

export function deathlessAgility(c:Catalog,f:Frame,revision:number,actor:string,action:string,effect:'Dash'|'Disengage'){
  const t=new Transition(c,f,revision)
  const row=resolveSource(c.index,'2024',action,c.load)
  if(!row.agility||row.data.parent!==t.get(actor).statblock||!['Dash','Disengage'].includes(effect)) throw Error('AGILITY')
  const {status,speed}=t.view(actor)
  t.frame.battle=turn(c,f.battle,{actor,speed,incapacitated:status.incapacitated},{kind:'act',effect,cost:'bonus',bonusGranted:true})
  return t.frame
}

export function mistyStep(c:Catalog,f:Frame,revision:number,cmd:Casting,destination:Point,
  space:Pick<Sight,'visible'>&{vacant:(actor:string,point:Point)=>boolean}){
  const t=new Transition(c,f,revision)
  if(pay(t,cmd).name!=='Misty Step') throw Error('MISTY_STEP')
  checkDestination(t,cmd.actor,cmd.actor,destination,30,space)
  t.get(cmd.actor).position=[...destination]
  releaseBeyondReach(t,cmd.actor)
  return t.frame
}

export function teleport(c:Catalog,f:Frame,revision:number,actor:string,action:string,destination:Point,
  space:Pick<Sight,'visible'>&{vacant:(actor:string,point:Point)=>boolean},ally?:{target:string,willing:boolean}){
  const t=new Transition(c,f,revision)
  teleportIn(t,actor,action,destination,space,ally)
  return t.frame
}

// The scene supplies visibility and full footprint occupancy, including terrain.
export function checkDestination(t:Transition,actor:string,target:string,destination:Point,range:number,
  space:Pick<Sight,'visible'>&{vacant:(actor:string,point:Point)=>boolean}){
  if(t.get(target).effects.some(e=>e.kind==='condition'&&e.hold?.exclusion==='teleport')) throw Error('HELD_TARGET')
  if(distance(t.get(target).position,destination)>range||t.view(actor).status.has('Blinded')||
    space.visible(actor,destination)!==true||space.vacant(target,destination)!==true||
    Object.values(t.frame.units).some(other=>distance(other.position,destination)===0)) throw Error('TELEPORT')
}

function teleportIn(t:Transition,actor:string,action:string,destination:Point,
  space:Pick<Sight,'visible'>&{vacant:(actor:string,point:Point)=>boolean},ally?:{target:string,willing:boolean}){
  const c=t.catalog
  const u=t.get(actor)
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  const spec=row.teleport
  const {status}=t.view(actor)
  const target=ally?ally.target:actor
  const subject=t.get(target)
  if(ally&&(!spec?.willingDemonReach||ally.willing!==true||actor===target||!subject.statblock||
    subject.health.status==='dead'||distance(u.position,subject.position)>spec.willingDemonReach||
    !resolveSource(c.index,c.index.edition,subject.statblock,c.load).creature?.demon)) throw Error('TELEPORT_ALLY')
  if(!spec||!u.statblock||row.data.parent!==u.statblock||status.incapacitated) throw Error('TELEPORT')
  checkDestination(t,actor,target,destination,spec.range,space)
  if(spec.cost==='legendary') legendaryCost(t,actor,action,false)
  else t.action(actor,spec.cost)
  if(spec.recharge){
    if(u.discharged) throw Error('RECHARGE')
    u.discharged=action
  }
  subject.position=[...destination]
  releaseBeyondReach(t,target)
}

export function blinkBite(c:Catalog,f:Frame,revision:number,space:Sight&{vacant:(actor:string,point:Point)=>boolean},
  action:string,destination:Point,timing:'before'|'after',cmd:Omit<StrikeCommand,'start'>,
  proof?:Parameters<typeof nextStrike>[4],reaction?:DefenseReaction,focus?:Evidence){
  const t=new Transition(c,f,revision)
  const row=resolveSource(c.index,c.index.edition,action,c.load)
  if(!row.teleport?.bite||row.teleport.bite!==cmd.action||row.data.parent!==t.get(cmd.actor).statblock||
    !['before','after'].includes(timing)) throw Error('BLINK_BITE')
  if(timing==='after') teleportIn(t,cmd.actor,action,destination,space)
  t.countAttacks(cmd.actor)
  const result=attackTarget(t,space,cmd,proof,reaction,focus)
  if(timing==='before'){
    teleportIn(t,cmd.actor,action,destination,space)
  }
  return result
}

type Burrow={material:'earth'|'solidRock',magical:boolean,worked:boolean}

type Rush={mode:'swim',underwater:true}|{mode:'walk'|'burrow',enemy:string,hostile:true,
  perception:'visible'|'sensed'}

export function locomotion(c:Catalog,f:Frame,revision:number,actor:string,
  event:{kind:'stand'}|{kind:'segment',water?:WaterExposure,burrow?:Burrow,entryFire?:Exposure&{proof:Evidence},rush?:Rush,destination:Point,feet:number,difficult:boolean,drag?:string,
    surface?:{kind:'vertical'|'liquid',equipment:Parameters<ReturnType<typeof character>['defense']>[2]},
    leap?:'long'|'high'|'running'|'bonus',web?:'blocked'|'difficult',narrowInches?:number,
    objectPassage?:'inside'|'through',frozen?:'ice'|'snow',opening?:{member:string,admitsTiny:boolean},
    occupiedBy?:{id:string,relation:'ally'|'neutral'|'hostile',stop:boolean}}){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const {status,speed}=t.view(actor)
  const context={actor,speed,incapacitated:status.incapacitated}
  if(status.cannotMove||status.has('Unconscious')) throw Error('IMMOBILE')
  if(event.kind==='stand'){
    if(!status.has('Prone')) throw Error('POSTURE')
    t.frame.battle=turn(c,f.battle,context,event)
    u.effects=u.effects.filter(e=>e.kind!=='condition'||
      !resolveSource(c.index,c.index.edition,e.id,c.load).name.startsWith('Prone'))
  }else{
    for(const e of u.effects){
      if(e.kind==='condition'&&e.presence){
        const source=t.get(e.owner).position
        if(distance(source,event.destination)<distance(source,u.position)) throw Error('FEAR_MOVEMENT')
      }
    }
    if(distance(u.position,event.destination)>event.feet) throw Error('DISTANCE')
    const rush=event.rush
    let allowance:number|undefined
    if(rush){
      if(!u.statblock||event.leap||event.surface||!['swim','walk','burrow'].includes(rush.mode)) throw Error('RUSH')
      const id=resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits.rush
      if(!id) throw Error('RUSH')
      const rule=resolveSource(c.index,c.index.edition,id,c.load).trait
      if(rule?.kind!=='rush') throw Error('RUSH')
      if(rush.mode==='swim'){
        if(rule.mode!=='swim'||rush.underwater!==true) throw Error('UNDERWATER')
      }else{
        const target=t.get(rush.enemy)
        if(rule.mode==='swim'||rush.mode==='burrow'&&rule.mode!=='burrowCharge'||rush.hostile!==true||
          target.health.status==='dead'||rush.enemy===actor||
          !(rush.perception==='visible'&&status.canSee||rule.mode==='burrowCharge'&&rush.perception==='sensed')) throw Error('ENEMY')
        const before=distance(u.position,target.position),after=distance(event.destination,target.position)
        if(after>=before||rule.mode!=='aggressive'&&Math.abs(before-after-event.feet)>1e-8) throw Error('DIRECTION')
      }
      allowance=Math.floor(project(c,f,actor,rush.mode).speed/(rule.half?2:1))
      t.action(actor,rule.cost)
      context.speed=allowance
    }
    if(event.burrow){
      if(!u.statblock||event.surface||event.leap||event.objectPassage||rush&&rush.mode!=='burrow'||
        distance(u.position,event.destination)!==event.feet) throw Error('BURROW')
      const traits=resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits
      const {material,magical,worked}=event.burrow
      if(typeof magical!=='boolean'||typeof worked!=='boolean'||!['earth','solidRock'].includes(material))
        throw Error('BURROW_MATERIAL')
      context.speed=project(c,f,actor,'burrow').speed
      if(traits?.glide){
        if(magical||worked) throw Error('GLIDE')
      }else if(traits?.tunnel){
        if(material==='solidRock') context.speed=Math.floor(context.speed/2)
        const tunnels=t.frame.tunnels??=[]
        bounded(tunnels.length,0,255)
        tunnels.push({from:[...u.position],to:[...event.destination],diameter:10})
      }else throw Error('BURROW_TRAIT')
    }
    if(event.surface){
      if(!u.hero||status.has('Prone')||!['vertical','liquid'].includes(event.surface.kind)||
        !character(c,c.index.edition).defense(u.hero.training,null,event.surface.equipment).surfaces)
        throw Error('ACROBATIC')
    }
    let movement=event.feet
    if(event.leap==='running'||event.leap==='bonus'){
      if(!u.statblock||status.has('Prone')||distance(u.position,event.destination)!==event.feet||
        (event.leap==='running'&&event.destination[2]!==u.position[2])) throw Error('LEAP')
      const run=t.run?.actor===actor?distance(t.run.from,u.position):0
      movement=jumpCost(c,u.statblock,event.leap,bounded(event.feet,1,2147483647),run)
      if(event.leap==='bonus') t.frame.battle=turn(c,f.battle,context,{kind:'spend',cost:'bonus'})
    }else if(event.leap){
      if(!u.statblock||status.has('Prone')||event.feet>standingLeap(c,u.statblock,event.leap)) throw Error('LEAP')
      const [x,y,z]=u.position
      if(event.leap==='long'?event.destination[2]!==z:
        event.destination[0]!==x||event.destination[1]!==y||event.destination[2]<=z) throw Error('LEAP')
    }
    const phasing=!!event.objectPassage||!!u.insideObject
    if(phasing&&(!u.statblock||!incorporeal(c,u.statblock)||!['inside','through'].includes(event.objectPassage!)))
      throw Error('PHASE')
    if(phasing) u.insideObject=event.objectPassage==='inside'
    if(event.opening){
      const member=t.view(actor).swarm
      if(!member||member!==event.opening.member||event.opening.admitsTiny!==true) throw Error('OPENING')
    }
    const occupant=event.occupiedBy
    let space,enterFire=false
    if(occupant){
      const other=t.get(occupant.id)
      if(actor===occupant.id||!u.size||!other.size||typeof occupant.stop!=='boolean') throw Error('SPACE')
      enterFire=!!u.statblock&&fireForm(c,u.statblock)&&other.health.status!=='dead'&&
        !f.flameEntries?.includes(occupant.id)
      space={moverBlock:u.statblock,occupantBlock:other.statblock,size:sizes.indexOf(u.size),
        occupantSize:sizes.indexOf(other.size),relation:occupant.relation,incapacitated:t.view(occupant.id).status.incapacitated}
    }
    if(event.narrowInches!==undefined&&(!u.statblock||!amorphousPassage(c,u.statblock,event.narrowInches)))
      throw Error('CLEARANCE')
    const frozen=event.frozen&&!(u.statblock&&iceWalk(c,u.statblock))
    const web=event.web&&!(u.statblock&&webContact(c,u.statblock,false).unimpeded)
    if(web&&event.web==='blocked') throw Error('WEB')
    let drag=false
    if(event.drag!==undefined){
      const other=t.get(event.drag)
      if(!other.effects.some(e=>e.kind==='condition'&&e.hold&&e.owner===actor)||!other.size||!u.size) throw Error('DRAG')
      if(sizes.indexOf(u.size)-sizes.indexOf(other.size)<2){
        if(c.index.edition==='2014') context.speed=Math.floor(speed/2)
        else drag=other.size!=='Tiny'
      }
      const [x,y,z]=other.position.map((v,i)=>v+event.destination[i]-u.position[i])
      other.position=[x,y,z]
    }
    // A special move spends only its own allowance. Preserve ordinary movement and Dash.
    const battle=t.frame.battle
    const budget=allowance===undefined?battle:{...battle,spent:0,dashes:[]}
    t.frame.battle=turn(c,budget,context,{kind:'move',feet:movement,drag,space,stopInside:occupant?.stop,
      difficult:event.difficult||phasing||!!web||!!frozen,crawl:status.has('Prone')})
    if(allowance!==undefined){
      t.frame.battle.spent=battle.spent
      t.frame.battle.dashes=battle.dashes
    }
    if(u.statblock){
      const prior=t.run?.actor===actor?t.run.from:undefined
      const straight=prior&&Math.abs(distance(prior,event.destination)-distance(prior,u.position)-
        distance(u.position,event.destination))<1e-8
      const from=prior&&straight?prior:u.position
      if(!event.leap) t.frame.run={actor,from}
      if(c.index.edition==='2014'){
        const id=c.index.progression['charge:'+u.statblock]?.[0]
        if(id){
          const charge=resolveSource(c.index,'2014',id,c.load).strike!.charge!
          const traveled=distance(from,event.destination)
          if(traveled>=charge.feet){
            const targets=new Set(t.frame.chargeTargets)
            for(const [id,target] of [...Object.entries(t.frame.units),...Object.entries(t.frame.objects??{})]){
              if(id!==actor&&Math.abs(distance(from,target.position)-traveled-distance(event.destination,target.position))<1e-8)
                targets.add(id)
            }
            bounded(targets.size,0,512)
            t.frame.chargeTargets=[...targets]
          }
        }
      }
    }
    if(enterFire&&occupant){
      if(!event.entryFire) throw Error('ENTRY_FIRE')
      const entries=t.frame.flameEntries??=[]
      bounded(entries.length,0,255)
      entries.push(occupant.id)
      elementalHit(t,occupant.id,event.entryFire,'entry')
      if(c.index.edition==='2014') t.get(occupant.id).elementalFire=true
    }else if(event.entryFire) throw Error('UNREQUESTED_ENTRY')
    u.position=[...event.destination]
    if(event.water) waterExposure(t,actor,{feet:event.feet},event.water)
    releaseBeyondReach(t,actor)
    if(event.drag) releaseBeyondReach(t,event.drag)
  }
  return t.frame
}

type Word={kind:'stun',dc:number}|{kind:'heal',stand:boolean}|
  {kind:'kill',ruling?:{request:string,priority:'regeneration'|'instantDeath'},defenses:Parameters<typeof creatureDamage>[5],damage?:Evidence,focus?:Evidence}

export function powerWord(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Casting,target:string,input:Word){
  const t=new Transition(c,f,revision)
  const {actor,spell}=cmd
  const caster=t.get(actor),u=t.get(target)
  if(u.health.status==='dead'||distance(caster.position,u.position)>60||!t.view(actor).status.canSee||
    !sight.visible(actor,u.position,target)||!sight.clear(caster.position,u.position)) throw Error('TARGET')
  const {name}=pay(t,cmd)
  const modern=c.index.edition==='2024'
  const source={owner:actor,source:spell}
  switch(input.kind){
    case 'stun':{
      if(name!=='Power Word Stun') throw Error('WORD')
      const endSave=bounded(input.dc,1,99)
      if(u.health.hp<=150){
        const id=c.index.progression['power:stunned'][0]
        if(!u.statblock||!conditionImmune(c,u.statblock,id,{}))
          t.add(target,{...source,kind:'condition',id,endSave,until:{kind:'permanent'}})
      }else if(modern) t.add(target,{...source,kind:'immobile',until:t.until(actor,'start')})
      break
    }
    case 'heal':{
      if(!modern||name!=='Power Word Heal') throw Error('WORD')
      t.heal(target,u.health.maximum)
      const remove=['Charmed','Frightened','Paralyzed','Poisoned','Stunned']
      if(input.stand) remove.push('Prone')
      const wasProne=t.view(target).status.has('Prone')
      u.effects=u.effects.map(e=>e.kind==='condition'&&e.presence?fearImmunity(e,t.frame.time):e)
      u.effects=u.effects.filter(e=>e.kind!=='condition'||
        !remove.includes(resolveSource(c.index,c.index.edition,e.id,c.load).name.split(' ')[0]))
      if(input.stand){
        if(!wasProne) throw Error('POSTURE')
        t.action(target,'reaction')
      }
      break
    }
    case 'kill':{
      if(name!=='Power Word Kill') throw Error('WORD')
      const conflict=u.health.hp<=100&&u.statblock&&regeneration(c,u.statblock)?.mode==='troll'
      if(!conflict&&input.ruling) throw Error('UNREQUESTED')
      if(u.health.hp<=100||!modern){
        if(input.damage||input.focus) throw Error('UNREQUESTED')
        if(u.health.hp<=100){
          if(conflict&&u.statblock){
            const trait=resolveSource(c.index,c.index.edition,u.statblock,c.load).creature!.traits.regeneration!
            const request=JSON.stringify([c.index.source,revision,actor,target,trait,spell,cmd.classId,cmd.slot])
            if(!input.ruling) return {kind:'adjudication',request,trait,spell,
              choices:['regeneration','instantDeath']} as const
            if(input.ruling.request!==request) throw Error('RULING_BINDING')
            if(input.ruling.priority==='regeneration') break
            if(input.ruling.priority!=='instantDeath') throw Error('RULING')
          }
          recordDeath(u,f.time)
          u.health={...u.health,hp:0,status:'dead',successes:0,failures:0}
        }
        break
      }
      const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/damage',critical:false,
        modifier:0,pool:[{count:12,sides:12}]},input.damage)
      if(typeof raw!=='number') return {kind:'damage',roll:raw} as const
      const flags={...input.defenses,resistant:input.defenses.resistant||t.view(target).status.resistant}
      const amount=u.statblock?creatureDamage(c,u.statblock,'Psychic',raw,
        {magic:true,attack:false,weapon:false,spell:true,silvered:false,adamantine:false,good:false,blessed:false},flags):
        execute(c.rules,c.index.edition,{op:'defenses',damage:raw,...flags}) as number
      t.hit(target,amount,false,input.focus,undefined,{types:['Psychic']})
      break
    }
    default:throw Error('WORD')
  }
  t.refresh(target)
  return {kind:'resolved',frame:t.frame} as const
}

export function releaseBeyondReach(t:Transition,moved:string,incapacitated=false){
  for(const [target,u] of Object.entries(t.frame.units)){
    u.effects=u.effects.filter(e=>{
      if(e.kind!=='condition'||!e.hold||e.owner!==moved&&target!==moved) return true
      return !(incapacitated&&e.owner===moved)&&distance(u.position,t.get(e.owner).position)<=e.hold.reach
    })
  }
}

export function endHold(c:Catalog,f:Frame,revision:number,actor:string,target:string,key:string,
  escape?:CheckInput&{skill:'Athletics'|'Acrobatics',opposed?:CheckInput}){
  const t=new Transition(c,f,revision)
  const u=t.get(target)
  const entry=u.effects.find(e=>e.kind==='condition'&&e.hold?.key===key)
  if(entry?.kind!=='condition'||!entry.hold||actor!==(escape?target:entry.owner)) throw Error('HOLD')
  if(escape){
    if(!['Athletics','Acrobatics'].includes(escape.skill)) throw Error('SKILL')
    t.action(actor,'action')
    if(entry.hold.dc===null){
      if(!escape.opposed) throw Error('CONTEST')
      const outcome=contest(t,actor,entry.owner,escape,escape.opposed)
      if(outcome.kind==='roll') return {...outcome,frame:undefined}
      if(!outcome.success) return {kind:'held',frame:t.frame} as const
    }else{
      if(escape.opposed) throw Error('CONTEST')
      const result=execute(c.rules,c.index.edition,{op:'d20',purpose:'ability',id:t.id+'/escape',
        target:entry.hold.dc,modifier:escape.modifier,advantage:escape.advantage,
        disadvantage:!!entry.hold.escapeDisadvantage||escape.disadvantage||t.view(actor).status.poisoned,exhaustion:u.exhaustion},escape.evidence)
      if(typeof result!=='object') throw Error('CHECK')
      if(!('success' in result)) return {kind:'roll',request:result} as const
      if(!result.success) return {kind:'held',frame:t.frame} as const
    }
  }
  u.effects=u.effects.filter(e=>e.kind!=='condition'||e.hold?.key!==key)
  return {kind:'released',frame:t.frame} as const
}

export function grappler(u:Unit,target:string,external:boolean){
  let linked=false
  for(const e of u.effects){
    if(e.kind!=='condition'||!e.hold) continue
    if(e.owner!==target) return false
    linked=true
  }
  return linked||external
}

export function actionSurge(c:Catalog,f:Frame,revision:number,actor:string){
  const t=new Transition(c,f,revision)
  const h=hero(t.frame,actor)
  const b=t.frame.battle
  const active=b.actors[b.current]
  if(actor!==active.id||active.surprised||active.slowed||b.surge||t.view(actor).status.incapacitated) throw Error('SURGE')
  h.spent=fighter(c,h.training).surge(h.spent,b.round,'other')
  b.surge=true
  return t.frame
}

// An attack action may be split by movement. Only the first attack spends
// the action. A new action explicitly forfeits any unused attacks.
export function takeAttack(t:Transition,actor:string,start:boolean){
  const f=t.frame
  const h=hero(f,actor)
  const c=t.catalog
  const sheet=character(c,c.index.edition).derive(h.training)
  if(start){
    t.action(actor,'action')
    delete f.loadedShots
    const extra=c.index.progression['attack:extra'].some(id=>sheet.features.includes(id))
    const count=sheet.levels[c.index.progression['fighter:class'][0]]?fighter(c,h.training).attacks:1
    f.attacksLeft=Math.max(extra?2:1,count)
  }
  if(!f.attacksLeft||f.battle.actors[f.battle.current].id!==actor||t.view(actor).status.incapacitated)
    throw Error('ATTACK_ACTION')
  t.countAttacks(actor)
  f.attacksLeft--
  return {sheet,training:h.training}
}

export type CheckInput={modifier:number,advantage:boolean,disadvantage:boolean,evidence?:Evidence}
export function contest(t:Transition,initiator:string,opponent:string,active:CheckInput,passive:CheckInput){
  const c=t.catalog
  if(c.index.edition!=='2014'||!active||!passive) throw Error('CONTEST')
  function check(actor:string,input:CheckInput,target:number,suffix:string){
    const roll=execute(c.rules,c.index.edition,{op:'d20',purpose:'ability',id:t.id+'/'+suffix,target,
      modifier:input.modifier,advantage:input.advantage,disadvantage:input.disadvantage||t.view(actor).status.poisoned,
      exhaustion:t.get(actor).exhaustion},input.evidence)
    if(typeof roll!=='object') throw Error('CONTEST')
    return roll
  }
  const defense=check(opponent,passive,0,'opponent')
  if(!('total' in defense)) return {kind:'roll',request:defense} as const
  const attempt=check(initiator,active,defense.total!+1,'initiator')
  if(!('success' in attempt)) return {kind:'roll',request:attempt} as const
  return {kind:'result',success:attempt.success} as const
}

// Replace only the named class's base selection after an authorized
// preparation event. The owner verifies the allowed additions and removals.
export function setRepertoire(c:Catalog,f:Frame,revision:number,actor:string,classId:string,
  selection:Parameters<typeof prepareClass>[3],event:'initial'|'level'|'longRest'){
  const t=new Transition(c,f,revision)
  const h=hero(t.frame,actor),u=t.get(actor)
  const druid=!!c.index.progression['land:'+classId]
  if(!druid&&selection.land!==undefined) throw Error('LAND')
  if(druid&&h.land!==selection.land){
    if(h.land!==undefined&&(c.index.edition==='2014'||event!=='longRest')) throw Error('LAND_CHANGE')
    h.land=selection.land
  }
  const ready=prepareClass(c,h.training,classId,selection)
  u.ready=[...u.ready.filter(x=>x.classId!==classId),...ready]
  bounded(u.ready.length,0,1024)
  return t.frame
}

type AidAttempt=
  | {kind:'medicine',modifier:number,advantage:boolean,disadvantage:boolean,check?:Evidence}
  | {kind:'spare',spell:string,classId:string,level:number}

export function stabilize(c:Catalog,f:Frame,revision:number,sight:Sight,actor:string,target:string,
  attempt:AidAttempt,wake?:Evidence){
  const t=new Transition(c,f,revision)
  const caster=t.get(actor),u=t.get(target)
  const modern=c.index.edition==='2024'
  if(u.health.status!=='dying'||!sight.clear(caster.position,u.position)) throw Error('TARGET')
  t.action(actor,'action',attempt.kind==='spare')
  let success:boolean
  if(attempt.kind==='medicine'){
    if(!sight.touch(actor,target)) throw Error('TOUCH')
    const result=execute(c.rules,c.index.edition,{op:'d20',purpose:'ability',id:t.id+'/medicine',target:10,
      modifier:attempt.modifier,advantage:attempt.advantage,disadvantage:attempt.disadvantage||
        t.view(actor).status.poisoned,exhaustion:caster.exhaustion},attempt.check)
    if(typeof result!=='object') throw Error('CHECK')
    if(!('success' in result)) return {kind:'check',roll:result} as const
    success=!!result.success
  }else if(attempt.kind==='spare'){
    const {spell,classId}=attempt
    repertoire(c,caster,spell,classId)
    const spare=resolveSource(c.index,c.index.edition,spell,c.load)
    if(spare.name!=='Spare the Dying') throw Error('SPELL')
    if(spare.casting?.verbal) delete caster.hidden
    const level=bounded(attempt.level,1,20)
    if(caster.hero&&caster.hero.training.choices.length!==level) throw Error('LEVEL')
    const range=level>=17?120:level>=11?60:level>=5?30:15
    if(modern?distance(caster.position,u.position)>range:!sight.touch(actor,target)) throw Error('RANGE')
    const r=caster.resources
    const plan=planCast(c,{spell,classId,slot:null,ritual:false,access:'ready'},
      {...r,available:{...r.available,action:true},canSpeak:r.canSpeak&&!t.view(actor).status.cannotSpeak})
    r.turn=plan.turn
    success=modern||u.type==='other'
  }else throw Error('ATTEMPT')
  if(success){
    if(!wake) return {kind:'wake',roll:{edition:c.index.edition,id:t.id+'/wake',quantity:1,sides:4}} as const
    t.stabilize(target,wake)
  }else if(wake) throw Error('UNREQUESTED')
  return {kind:'resolved',frame:t.frame,success} as const
}

// The world owner establishes cause of death, soul availability and bodily
// viability. The spell does not restore lost parts.
function restoredHealth(maximum:number):Health{
  const health:Health={status:'alive',hp:maximum,maximum,temporary:0,successes:0,failures:0}
  validateHealth(health)
  return health
}

// Input is resolved damage after attack adjudication. AC and immunity are
// supplied by the same indexed heart profile, independent of the lord's HP.
export function heartProfile(c:Catalog,f:Frame,actor:string){
  const u=unit(f,actor)
  if(!u.statblock||f.battle.source!==c.index.source) throw Error('HEART')
  const id=resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits.undeadReturn
  if(!id) throw Error('HEART')
  const rule=resolveSource(c.index,c.index.edition,id,c.load).trait
  if(rule?.kind!=='undeadReturn') throw Error('HEART')
  return {ac:rule.ac,size:rule.size,hp:bounded(u.heartHP??rule.hp,0,rule.hp)}
}

export function damageHeart(c:Catalog,f:Frame,revision:number,actor:string,type:Damage,amount:number){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const {hp}=heartProfile(c,f,actor)
  if(!hp||!damageTypes.includes(type)) throw Error('HEART_DAMAGE')
  bounded(amount,0,2147483647)
  u.heartHP=type==='Fire'?Math.max(0,hp-amount):hp
  if(!u.heartHP&&u.restoration?.kind==='rebuilding') u.restoration={kind:'prevented'}
  return t.frame
}

export function mummyReturn(c:Catalog,f:Frame,revision:number,actor:string){
  const t=new Transition(c,f,revision,undefined,actor)
  const u=t.get(actor)
  u.restoration=heartProfile(c,f,actor).hp?{kind:'rebuilding',anchor:'lair',
    at:bounded(u.diedAt!+86400,f.time+1,Number.MAX_SAFE_INTEGER)}:{kind:'prevented'}
  return t.frame
}

export function rebuildBody(c:Catalog,f:Frame,revision:number,actor:string,
  cause:{anchor:'heart'|'phylactery',intact:boolean}|{anchor:'Far Realm'},proof?:Evidence){
  const t=new Transition(c,f,revision,undefined,actor)
  const u=t.get(actor)
  const id=resolveSource(c.index,c.index.edition,u.statblock!,c.load).creature?.traits.rebuild
  if(!id) throw Error('REBUILD')
  const rule=resolveSource(c.index,c.index.edition,id,c.load).trait
  if(rule?.kind!=='rebuild'||rule.anchor!==cause.anchor||
    cause.anchor!=='Far Realm'&&typeof cause.intact!=='boolean') throw Error('ANCHOR')
  if(cause.anchor!=='Far Realm'&&!cause.intact){
    if(proof) throw Error('UNREQUESTED')
    u.restoration={kind:'prevented'}
  }else{
    const request={edition:c.index.edition,id:t.id+'/rebuild/'+actor,sides:10,quantity:rule.dice}
    if(rule.dice&&!proof) return {kind:'roll',request} as const
    if(proof&&(!rule.dice||proof.edition!==request.edition||proof.id!==request.id||
      proof.faces.length!==rule.dice)) throw Error('REBUILD_BINDING')
    let days=proof?0:1
    if(proof) for(const face of proof.faces) days+=bounded(face,1,10)
    const at=bounded(u.diedAt!+days*86400,f.time+1,Number.MAX_SAFE_INTEGER)
    u.restoration={kind:'rebuilding',anchor:rule.anchor,at}
  }
  return {kind:'resolved',frame:t.frame} as const
}

export function timedReturn(c:Catalog,f:Frame,revision:number,actor:string,
  cause:{kind:'naga'}|{kind:'hellish',inNineHells:boolean,killerBless:string|null},proof?:Evidence){
  const t=new Transition(c,f,revision,undefined,actor)
  const u=t.get(actor)
  const id=resolveSource(c.index,c.index.edition,u.statblock!,c.load).creature?.traits[cause.kind]
  if(!id) throw Error('RETURN_CAUSE')
  const rule=resolveSource(c.index,c.index.edition,id,c.load).trait
  if(rule?.kind!=='naga'&&rule?.kind!=='hellish') throw Error('RETURN_CAUSE')
  if(rule.kind==='hellish'){
    if(cause.kind!=='hellish'||typeof cause.inNineHells!=='boolean'||
      cause.killerBless!==null&&cause.killerBless!==rule.bless) throw Error('KILLER')
    if(!cause.inNineHells||cause.killerBless!==null){
      if(proof) throw Error('UNREQUESTED')
      u.restoration={kind:'prevented'}
      return {kind:'prevented',frame:t.frame} as const
    }
  }
  const request={edition:c.index.edition,id:t.id+'/return/'+actor,sides:rule.kind==='hellish'?10:6,quantity:1}
  if(!proof) return {kind:'roll',request} as const
  if(proof.id!==request.id||proof.edition!==request.edition||proof.faces.length!==1) throw Error('RETURN_BINDING')
  const at=bounded(u.diedAt!+86400*bounded(proof.faces[0],1,request.sides),f.time+1,Number.MAX_SAFE_INTEGER)
  u.restoration={kind:'waiting',at,prevent:rule.kind==='hellish'?rule.water:rule.spell}
  return {kind:'scheduled',frame:t.frame} as const
}

// Consumes a resolved spell or holy water event targeting this death.
export function preventReturn(c:Catalog,f:Frame,revision:number,actor:string,
  event:{source:string,target:'remains'|'preventReturn'}){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const pending=u.restoration
  if(pending?.kind!=='waiting'||pending.at<=f.time||event.source!==pending.prevent||
    event.target!==(resolveSource(c.index,c.index.edition,event.source,c.load).name==='Wish'?'preventReturn':'remains'))
    throw Error('PREVENTION')
  u.restoration={kind:'prevented'}
  return t.frame
}

type HomePlane='Abyss'|'Nine Hells'|'Mount Celestia'
// The local initiative slot is a tombstone. Only the new planar body is alive.
export function planarRestoration(c:Catalog,f:Frame,revision:number,actor:string,
  world:{deathPlane:HomePlane|'other',destination:null|{plane:HomePlane,location:string}}){
  const t=new Transition(c,f,revision,undefined,actor)
  const u=t.get(actor)
  const statblock=u.statblock!
  const id=resolveSource(c.index,c.index.edition,statblock,c.load).creature?.traits.restoration
  if(!id) throw Error('PLANE')
  const rule=resolveSource(c.index,c.index.edition,id,c.load).trait
  if(rule?.kind!=='restoration'||c.index.edition!=='2024'||
    !['Abyss','Nine Hells','Mount Celestia','other'].includes(world.deathPlane)) throw Error('PLANE')
  restoreBody(u,rule,world)
  return t.frame
}

export function restoreBody(u:Unit,rule:{home:HomePlane,remains:'ichor'|'sulfurous smoke'|'none'},
  world:Parameters<typeof planarRestoration>[4]){
  const statblock=u.statblock
  if(!statblock||u.health.status!=='dead'||u.diedAt===undefined||u.restoration||
    !['Abyss','Nine Hells','Mount Celestia','other'].includes(world.deathPlane)) throw Error('PLANE')
  const dest=world.destination
  if(world.deathPlane===rule.home){
    if(dest!==null) throw Error('HOME_DEATH')
    u.restoration={kind:'homeDeath'}
  }else{
    if(!dest||dest.plane!==rule.home||typeof dest.location!=='string'||dest.location.length>256||
      !dest.location.trim()) throw Error('DESTINATION')
    const health=restoredHealth(u.health.maximum)
    u.restoration={kind:'departed',remains:rule.remains,
      body:{plane:rule.home,location:dest.location,statblock,at:u.diedAt!,health}}
  }
}

export function revivify(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Casting,target:string,
  ruling:{oldAge:boolean,canReturn:boolean,diamonds:string[]}){
  const t=new Transition(c,f,revision)
  const u=t.get(target)
  if(u.restoration?.kind==='departed'||u.restoration?.kind==='rebuilt') throw Error('NO_BODY')
  if(u.frozenStatue) throw Error('THAW_RULING')
  if(u.health.status!=='dead'||u.diedAt===undefined||f.time-bounded(u.diedAt,0,f.time)>60||
    !sight.touch(cmd.actor,target)||!sight.clear(t.get(cmd.actor).position,u.position)) throw Error('TARGET')
  if(ruling.oldAge!==false||ruling.canReturn!==true) throw Error('REVIVAL')
  if(resolveSource(c.index,c.index.edition,cmd.spell,c.load).name!=='Revivify') throw Error('SPELL')
  pay(t,cmd,undefined,ruling.diamonds)
  u.health={...u.health,hp:1,status:'alive',successes:0,failures:0,temporary:0}
  t.refresh(target)
  return t.frame
}

type Augment=
  | {kind:'barkskin',target:string,willing:boolean}
  | {kind:'greaterInvisibility',target:string}
  | {kind:'spider',targets:{target:string,willing:boolean}[]}
  | {kind:'energy',target:string,willing:boolean,damage:Energy}
  | {kind:'blur'}
  | {kind:'vision',target:string,willing:boolean}
  | {kind:'sight'}
  | {kind:'vitality',accept:boolean,proof?:Evidence}
  | {kind:'retreat',dash:boolean}

export function augment(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Casting,choice:Augment){
  const t=new Transition(c,f,revision)
  const {actor,spell:source}=cmd
  const caster=t.get(actor)
  const {name,level}=pay(t,cmd)
  const modern=c.index.edition==='2024'
  const timed=(seconds:number)=>({source,owner:actor,until:{kind:'time' as const,at:f.time+seconds}})
  switch(choice.kind){
    case 'spider':{
      const {targets}=choice
      bounded(targets.length,1,modern?level-1:1)
      if(name!=='Spider Climb'||new Set(targets.map(x=>x.target)).size!==targets.length) throw Error('SPELL')
      t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+3600})
      for(const {target,willing} of targets){
        const u=t.get(target)
        if(willing!==true||u.health.status==='dead'||!sight.touch(actor,target)||
          !sight.clear(caster.position,u.position)) throw Error('TARGET')
        t.add(target,{...timed(3600),kind:'spider',focus:t.id})
      }
      break
    }
    case 'blur':
      if(name!=='Blur') throw Error('SPELL')
      t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+60})
      t.add(actor,{...timed(60),kind:'blur',focus:t.id})
      break
    case 'energy':{
      const u=t.get(choice.target)
      if(name!=='Protection from Energy'||choice.willing!==true||!energies.includes(choice.damage)||
        u.health.status==='dead'||!sight.touch(actor,choice.target)||!sight.clear(caster.position,u.position)) throw Error('TARGET')
      t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+3600})
      t.add(choice.target,{...timed(3600),kind:'energy',damage:choice.damage,focus:t.id})
      break
    }
    case 'barkskin':
    case 'greaterInvisibility':{
      const {target}=choice
      const u=t.get(target)
      if(u.health.status==='dead'||!sight.touch(actor,target)||!sight.clear(caster.position,u.position))
        throw Error('TARGET')
      if(choice.kind==='barkskin'){
        if(name!=='Barkskin'||choice.willing!==true) throw Error('TARGET')
        if(!modern) t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+3600})
        t.add(target,{...timed(3600),kind:'barkskin',...(!modern?{focus:t.id}:{})})
      }else{
        if(name!=='Greater Invisibility') throw Error('SPELL')
        const id=c.index.progression['greater:invisible'][0]
        t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+60})
        if(!u.statblock||!conditionImmune(c,u.statblock,id,{}))
          t.add(target,{...timed(60),kind:'condition',id,focus:t.id,...(!modern?{concealsGear:true as const}:{})})
      }
      break
    }
    case 'vision':{
      const u=t.get(choice.target)
      if(name!=='Darkvision'||choice.willing!==true||u.health.status==='dead'||
        !sight.touch(actor,choice.target)||!sight.clear(caster.position,u.position)) throw Error('TARGET')
      t.add(choice.target,{...timed(28800),kind:'darkvision',feet:modern?150:60})
      break
    }
    case 'sight':
      if(name!=='See Invisibility') throw Error('SPELL')
      t.add(actor,{...timed(3600),kind:'seeInvisible'})
      break
    case 'vitality':{
      if(name!=='False Life'||typeof choice.accept!=='boolean') throw Error('SPELL')
      const id=t.id+'/falseLife/'+level
      const quantity=modern?2:1
      const proof=choice.proof
      if(!proof) return {kind:'roll',request:{id,edition:c.index.edition,quantity,sides:4}} as const
      if(proof.id!==id||proof.edition!==c.index.edition||proof.faces.length!==quantity) throw Error('ROLL_BINDING')
      const amount=proof.faces.reduce((sum,n)=>sum+bounded(n,1,4),4+5*(level-1))
      if(!caster.health.temporary&&!choice.accept) throw Error('TEMPORARY_CHOICE')
      if(t.view(actor).swarm) break
      caster.health=changeHealth(caster.health,{kind:'temporary',amount,accept:choice.accept})
      if(choice.accept){
        caster.effects=caster.effects.filter(e=>e.kind!=='falseLife')
        if(!modern) t.add(actor,{...timed(3600),kind:'falseLife'})
      }
      break
    }
    case 'retreat':{
      if(name!=='Expeditious Retreat'||typeof choice.dash!=='boolean'||modern&&!choice.dash) throw Error('DASH')
      t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+600})
      t.add(actor,{...timed(600),focus:t.id,kind:'retreat'})
      if(choice.dash) t.frame.battle.dashes.push(t.view(actor).speed)
      break
    }
    default:throw Error('SPELL')
  }
  return {kind:'resolved',frame:t.frame} as const
}

export function retreatDash(c:Catalog,f:Frame,revision:number,actor:string){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  if(!u.effects.some(e=>e.kind==='retreat'&&e.focus&&e.focus===u.focus?.effect)) throw Error('RETREAT')
  const {speed,status}=t.view(actor)
  t.frame.battle=turn(c,t.frame.battle,{actor,speed,incapacitated:status.incapacitated},
    {kind:'act',cost:'bonus',effect:'Dash',bonusGranted:true})
  return t.frame
}


// Replay the recorded failed save before requesting an obligatory replacement.
// The surrounding transaction settles its consequences and commits the point.
export function disciplineSave(t:Transition,actor:string,test:Test,prior:Evidence,replacement?:Evidence){
  const c=t.catalog
  const {edition,progression}=c.index
  const h=hero(t.frame,actor)
  const sheet=character(c,edition).derive(h.training)
  const key=edition==='2014'?'Diamond Soul':'Disciplined Survivor'
  if(test.op!=='d20'||test.purpose!=='save'||!sheet.features.includes(progression['passive:'+key][0]))
    throw Error('DISCIPLINE')
  const spent=bounded(h.disciplineSpent??0,0,sheet.discipline-1)
  const first=execute(c.rules,edition,test,prior)
  if(typeof first!=='object'||!('success' in first)||first.success) throw Error('FAILED_SAVE')
  const result=execute(c.rules,edition,{...test,id:test.id+'/discipline'},replacement)
  if(replacement) h.disciplineSpent=spent+1
  return result
}


function fearImmunity(e:Pick<Effect,'source'|'owner'>,now:number):Effect{
  return {source:e.source,owner:e.owner,kind:'fearImmunity',
    until:{kind:'time',at:bounded(now+86400,0,Number.MAX_SAFE_INTEGER)}}
}

function fearSave(t:Transition,target:string,dc:number,id:string,input:FearSave){
  const u=t.get(target)
  const test={id,target:dc,advantage:input.advantage,disadvantage:input.disadvantage,exhaustion:u.exhaustion}
  const result=u.statblock?creatureSave(t.catalog,u.statblock,'Wis',{...test,health:u.health,magical:false,against:'Frightened'},input.save):
    execute(t.catalog.rules,'2014',{...test,op:'d20',purpose:'save',modifier:bounded(input.modifier,-100,100)},input.save)
  if(typeof result!=='object') throw Error('PRESENCE_SAVE')
  return result
}

// Awareness is a world input distinct from sight. Repeats are optional at the
// target's turn end. Immunity belongs to this individual, not its statblock.
export function frightfulPresence(c:Catalog,f:Frame,revision:number,owner:string,source:string,
  choices:ReadonlyMap<string,FearSave&{aware:boolean}>,multi?:string){
  const t=new Transition(c,f,revision)
  const actor=t.get(owner)
  const row=resolveSource(c.index,'2014',source,c.load)
  const spec=row.presence
  if(!spec||row.data.parent!==actor.statblock||choices.size>f.battle.actors.length) throw Error('PRESENCE')
  if(multi===undefined) t.action(owner,'action')
  else{
    if(f.series||!actor.statblock||resolveSource(c.index,'2014',multi,c.load).openingPresence!==source)
      throw Error('PRESENCE_SERIES')
    const view=t.view(owner)
    const opened=beginSeries(c,f.battle,{actor:owner,speed:view.speed,incapacitated:view.status.incapacitated},
      actor.statblock,multi,t.id)
    t.frame.battle=opened.state
    t.frame.series=opened.series
  }
  const pending=[]
  for(const [i,[target,input]] of [...choices].sort(([a],[b])=>a<b?-1:a>b?1:0).entries()){
    const u=t.get(target)
    if(target===owner||input.aware!==true||distance(actor.position,u.position)>spec.radius||
      u.health.status==='dead') throw Error('PRESENCE_TARGET')
    const existing=u.effects.findIndex(e=>e.owner===owner&&e.source===source&&
      (e.kind==='fearImmunity'||e.kind==='condition'&&e.presence))
    if(u.effects[existing]?.kind==='fearImmunity'||u.statblock&&conditionImmune(c,u.statblock,spec.condition,{})){
      if(input.save) throw Error('UNREQUESTED')
      continue
    }
    const result=fearSave(t,target,spec.dc,t.id+'/fear/'+i,input)
    if(!('success' in result)){ pending.push({target,roll:result});continue }
    if(existing>=0) u.effects.splice(existing,1)
    t.add(target,result.success?fearImmunity({source,owner},f.time):{
      kind:'condition',id:spec.condition,presence:true,source,owner,until:{kind:'time',at:f.time+60}})
  }
  if(pending.length) return {kind:'saves',pending} as const
  return {kind:'resolved',frame:t.frame} as const
}

// End one selected effect, preserving independent sources of the same condition.
export function stillness(c:Catalog,f:Frame,revision:number,actor:string,effect:number){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const e=u.effects[bounded(effect,0,u.effects.length-1)]
  if(c.index.edition!=='2014'||!u.hero||e.kind!=='condition'||
    !character(c,'2014').derive(u.hero.training).features.includes(c.index.progression['passive:Stillness of Mind'][0])||
    !['Charmed','Frightened'].includes(resolveSource(c.index,'2014',e.id,c.load).name.split(' ')[0]))
    throw Error('STILLNESS')
  t.action(actor,'action')
  if(e.presence) u.effects[effect]=fearImmunity(e,t.frame.time)
  else u.effects.splice(effect,1)
  t.refresh(actor)
  return t.frame
}

function fireHit(t:Transition,target:string,raw:number,event:Exposure,source:string){
  const c=t.catalog,u=t.get(target)
  if(typeof event.submerged!=='boolean') throw Error('SUBMERSION')
  const defense={...event.defenses,resistant:event.defenses.resistant||event.submerged||
    protectedFrom(u,'Fire')||t.view(target).status.resistant}
  const amount=u.statblock?creatureDamage(c,u.statblock,'Fire',raw,{attack:false,magic:false,weapon:false,
    spell:false,silvered:false,adamantine:false,good:false,blessed:false},defense):
    execute(c.rules,c.index.edition,{op:'defenses',damage:raw,...defense})
  if(typeof amount!=='number') throw Error('FIRE_DAMAGE')
  t.absorb(target,'Fire',raw)
  t.hit(target,amount,false,event.focus,t.id+'/'+source+'/focus/'+target,{types:['Fire']})
}

function fireAura(t:Transition,actor:string,event?:FireAura,start=false){
  const c=t.catalog,u=t.get(actor)
  const key=u.health.status!=='dead'&&u.statblock&&
    resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits[start?'heated':'fireAura']
  const trait=key?resolveSource(c.index,c.index.edition,key,c.load).trait:undefined
  const spec=trait?.kind==='heated'&&trait.aura?{...trait,kind:'fireAura',radius:5,choose:false,conscious:false,ignite:true} as const:trait
  if(spec?.kind!=='fireAura'||spec.conscious&&t.view(actor).status.incapacitated){
    if(event) throw Error('UNREQUESTED_AURA')
    return
  }
  if(!event||event.targets.size>t.frame.battle.actors.length) throw Error('FIRE_AURA')
  const inside=(p:Point)=>distance(u.position,p)<=spec.radius&&event.clear(u.position,p)===true
  const targets=t.frame.battle.actors.filter(({id})=>id!==actor&&t.get(id).health.status!=='dead'&&
    inside(t.get(id).position)&&(!spec.choose||event.targets.has(id)))
  if(targets.length!==event.targets.size||targets.some(({id})=>!event.targets.has(id))) throw Error('AURA_TARGET')
  if(spec.ignite) for(const obj of Object.values(t.frame.objects??{}))
    if(obj.flammable&&(!start||!obj.carriedOrWorn)&&inside(obj.position)) obj.burning=true
  if(!targets.length){
    if(event.proof) throw Error('UNREQUESTED_AURA_ROLL')
    return
  }
  const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/aura',critical:false,modifier:0,
    pool:[{count:spec.count,sides:spec.sides}]},event.proof)
  if(typeof raw!=='number') throw Error('AURA_ROLL')
  for(const {id} of targets){
    const response=event.targets.get(id)!
    fireHit(t,id,raw,response,'aura')
    if(!start&&spec.ignite&&!response.submerged) t.get(id).burning=true
    if(response.submerged) delete t.get(id).burning
  }
}

// Melee hits stage one mandatory response before any death processing.
// Explicit touch events enter through the same resolution path.
export function contactHeat(c:Catalog,f:Frame,revision:number,event:Exposure&{
  touch?:{source:string,target:string},proof?:Evidence}){
  if(event.touch&&f.contact) throw Error('CONTACT_PENDING')
  const t=new Transition(c,f,revision,undefined,undefined,!event.touch)
  if(event.touch) t.contact(event.touch.source,event.touch.target)
  const pending=t.frame.contact
  if(!pending) throw Error('NO_CONTACT')
  const {source,target}=pending
  const u=t.get(source)
  if(event.touch&&u.health.status==='dead'||t.get(target).health.status==='dead') throw Error('CONTACT_TARGET')
  const traits=resolveSource(c.index,c.index.edition,u.statblock!,c.load).creature?.traits
  const id=traits?.heated??traits?.fireForm
  const spec=id&&resolveSource(c.index,c.index.edition,id,c.load).trait
  if(!spec||spec.kind!=='heated'&&!(spec.kind==='fireForm'&&spec.legacy)) throw Error('CONTACT_SOURCE')
  const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/heat/'+source+'/'+target,
    critical:false,modifier:0,pool:[{count:spec.count,sides:spec.sides}]},event.proof)
  if(typeof raw!=='number') return {kind:'damage',request:raw} as const
  delete t.frame.contact
  fireHit(t,target,raw,event,'heat')
  return {kind:'resolved',frame:t.frame} as const
}

export type WaterExposure={defenses:Exposure['defenses'],hits:readonly {die?:Evidence,focus?:Evidence}[]}
// Resolve a water movement segment only through its next damage boundary.
// This prevents moving beyond a lethal hit or spending a concentration roll twice.
export function waterExposure(t:Transition,actor:string,amount:{feet:number}|{gallons:number},event?:WaterExposure){
  const u=t.get(actor),c=t.catalog
  const key=u.statblock&&resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits.waterHarm
  if(!key){
    if(event) throw Error('NOT_SUSCEPTIBLE')
    return
  }
  const spec=resolveSource(c.index,c.index.edition,key,c.load).trait
  if(spec?.kind!=='waterHarm'||u.health.status==='dead') throw Error('WATER_HARM')
  let hits:number
  if('feet' in amount){
    const feet=bounded(u.wetFeet??0,0,4)+bounded(amount.feet,1,5)
    if(feet>5) throw Error('WATER_BOUNDARY')
    u.wetFeet=feet%5
    hits=Math.floor(feet/5)
  }else hits=bounded(amount.gallons,1,256)
  if(!hits&&!event) return
  if(!event||event.hits.length!==hits) throw Error('WATER_EVIDENCE')
  for(let i=0;i<hits;i++){
    const {die,focus}=event.hits[i]
    if(spec.roll!==!!die) throw Error('WATER_EVIDENCE')
    const request=t.id+'/water/'+actor+'/'+i
    const raw=spec.roll?execute(c.rules,c.index.edition,{op:'damageDice',id:request,
      critical:false,modifier:0,pool:[{count:1,sides:6}]},die):1
    if(typeof raw!=='number') throw Error('WATER_ROLL')
    const damage=creatureDamage(c,u.statblock!,'Cold',raw,{attack:false,magic:false,weapon:false,
      spell:false,silvered:false,adamantine:false,good:false,blessed:false},
      {...event.defenses,resistant:event.defenses.resistant||protectedFrom(u,'Cold')||t.view(actor).status.resistant})
    t.hit(actor,damage,false,focus,request+'/focus',{types:['Cold']})
    if(t.get(actor).health.status==='dead') break
  }
}

export function splashWater(c:Catalog,f:Frame,revision:number,actor:string,gallons:number,event:WaterExposure){
  const t=new Transition(c,f,revision)
  waterExposure(t,actor,{gallons},event)
  return t.frame
}

function elementalHit(t:Transition,target:string,event:Exposure&{proof:Evidence},source:'entry'|'ongoing'|'magmin'){
  const c=t.catalog
  const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/'+source+'/'+target,
    critical:false,modifier:0,pool:[{count:1,sides:source==='magmin'?6:10}]},event.proof)
  if(typeof raw!=='number') throw Error('ELEMENTAL_ROLL')
  fireHit(t,target,raw,event,source)
}

export function douseElemental(c:Catalog,f:Frame,revision:number,actor:string,target:string,reachable:boolean){
  const t=new Transition(c,f,revision)
  const u=t.frame.objects&&Object.hasOwn(t.frame.objects,target)?t.frame.objects[target]:t.get(target)
  if(c.index.edition!=='2014'||!(u.elementalFire||u.magminFire)||reachable!==true) throw Error('DOUSE')
  t.action(actor,'action')
  delete u.elementalFire
  delete u.magminFire
  return t.frame
}

function burnDamage(t:Transition,proof:Evidence){
  const c=t.catalog
  if(c.index.edition!=='2024'||!c.index.progression['hazard:burning']) throw Error('BURNING')
  const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/burning',critical:false,modifier:0,
    pool:[{count:1,sides:4}]},proof)
  if(typeof raw!=='number') throw Error('BURN_ROLL')
  return raw
}

// Objects have no initiative slot. Their world turn supplies the damage event.
export function burnObject(c:Catalog,f:Frame,revision:number,id:string,proof:Evidence,phase:'start'|'end'='start'){
  const t=new Transition(c,f,revision)
  const objects=t.frame.objects
  if(!objects||!Object.hasOwn(objects,id)) throw Error('BURNING_OBJECT')
  const obj=objects[id]
  if(c.index.edition==='2014'){
    const sides=phase==='start'&&obj.elementalFire?10:phase==='end'&&obj.magminFire?6:0
    if(!sides) throw Error('BURNING_OBJECT')
    const damage=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/burning/'+id+'/'+phase,
      critical:false,modifier:0,pool:[{count:1,sides}]},proof)
    if(typeof damage!=='number') throw Error('BURN_ROLL')
    hurtObject(obj,damage)
  }else{
    if(!obj.burning||phase!=='start') throw Error('BURNING_OBJECT')
    hurtObject(obj,burnDamage(t,proof))
  }
  return t.frame
}

export function extinguish(c:Catalog,f:Frame,revision:number,id:string,
  event:{kind:'roll',ground:true}|{kind:'doused'|'submerged'|'suffocated',target:'object'|'creature'}){
  const t=new Transition(c,f,revision)
  const source=c.index.progression['hazard:burning']?.[0]
  if(c.index.edition!=='2024'||!source) throw Error('BURNING')
  if(event.kind==='roll'){
    const u=t.get(id)
    if(!u.burning||event.ground!==true) throw Error('ROLL_GROUND')
    const prone=c.index.dependencies[source].find(key=>resolveSource(c.index,c.index.edition,key,c.load).name.startsWith('Prone'))
    if(!prone||u.statblock&&conditionImmune(c,u.statblock,prone,{})) throw Error('PRONE')
    t.action(id,'action')
    if(!t.view(id).status.has('Prone')) t.add(id,{kind:'condition',owner:id,source,id:prone,until:{kind:'permanent'}})
    delete u.burning
  }else{
    if(!['doused','submerged','suffocated'].includes(event.kind)) throw Error('EXTINGUISH')
    const objects=t.frame.objects
    if(event.target==='object'&&objects&&Object.hasOwn(objects,id)&&objects[id].burning) objects[id].burning=false
    else if(event.target==='creature'&&t.get(id).burning) delete t.get(id).burning
    else throw Error('NOT_BURNING')
  }
  return t.frame
}

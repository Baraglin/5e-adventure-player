import {inspirationBonus,type InspirationChoice} from './bard.ts'
import {concentrate} from './concentration.ts'
import {distance} from './distance.ts'
import {validateHealth,type Health} from './vitality.ts'
import type {Effect,Boundary,Transition,Unit} from './effects.ts'
import type {Evidence} from './rules.ts'
import {execute} from './rules.ts'
import {bounded} from './registry.ts'
import {reactive,bloodiedEdge,creatureSave,regeneration} from './creatures.ts'
import {character} from './character.ts'
import {doseActive} from './items.ts'

export type DeathEvidence={die:Evidence,wake?:Evidence,inspiration?:InspirationChoice}

export function recordDeath(u:Unit,time:number){
  u.diedAt=time
  if(u.transformed?.revert){
    u.form=u.transformed.revert.form
    u.size=u.transformed.revert.size
    delete u.transformed
  }
}

type Window={
  endSave:{unit:Unit,to:number,turn:boolean,saves:(Evidence|null)[]}
  recharge:{unit:Unit,turn:boolean,recharge?:Evidence}
  expire:{unit:Unit,to:number}
  recover:{id:string,unit:Unit,turn:boolean,boundary:Pick<Boundary,'vampire'>,death?:DeathEvidence}
}
// The transition selects a window and its subject. Never traverse the roster here.
type Handlers={ [K in keyof Window]:(t:Transition,event:Window[K])=>void }
export const temporal:Handlers={
  endSave(t,{unit:u,to,turn:endTurn,saves}){
    const ending=endTurn&&u.health.status!=='dead'?u.effects.filter(e=>e.kind==='condition'&&e.endSave!==undefined&&(e.until.kind!=='time'||e.until.at>to)):[]
    if(saves.length!==ending.length) throw Error('END_SAVES')
    for(const [i,e] of ending.entries()){
      if(e.kind!=='condition'||e.endSave===undefined) throw Error('END_SAVE')
      if(e.repeat&&t.catalog.index.edition==='2014'&&saves[i]===null) continue
      if(!saves[i]) throw Error('END_SAVE')
      const test={id:t.id+'/end/'+i,target:e.endSave,advantage:u.saveAdvantage,
        disadvantage:u.saveDisadvantage,exhaustion:u.exhaustion}
      const roll=u.statblock?creatureSave(t.catalog,u.statblock,'Con',{...test,health:u.health,magical:e.repeat!=='venom',spell:e.repeat!=='venom',against:e.repeat==='venom'?'Poison':undefined},saves[i]):
        execute(t.catalog.rules,t.catalog.index.edition,{...test,op:'d20',purpose:'save',modifier:u.constitutionSave},saves[i])
      if(typeof roll!=='object'||!('success' in roll)) throw Error('END_SAVE')
      if(roll.success) u.effects=u.effects.filter(x=>x!==e)
    }
  },
  recharge(t,{unit:active,turn:endTurn,recharge}){
    if(endTurn&&active.discharged){
      const spec=t.catalog.index.recharge[active.discharged]
      if(!spec||spec.owner!==active.statblock||!recharge||recharge.edition!==t.catalog.index.edition||
        recharge.id!==t.id+'/recharge'||recharge.faces.length!==1) throw Error('RECHARGE')
      if(bounded(recharge.faces[0],1,6)>=spec.threshold) delete active.discharged
    }else if(recharge) throw Error('UNREQUESTED')
  },
  expire(t,{unit:u,to}){
    if(u.berries){
      if(t.catalog.index.edition==='2014') for(const batch of u.berries)
        if(batch.expires<=to) u.inertBerries=bounded((u.inertBerries??0)+batch.count,1,2147483647)
      u.berries=u.berries.filter(batch=>batch.expires>to)
    }
    if(u.hero) u.hero.doses=u.hero.doses.filter(d=>doseActive(t.catalog,d,to))
  },
  recover(t,{id:next,unit:active,turn:endTurn,boundary,death}){
    const regen=endTurn&&active.statblock&&active.health.status!=='dead'?regeneration(t.catalog,active.statblock):undefined
    const environment=boundary.vampire
    if(regen?.mode==='vampire'){
      if(!environment||typeof environment.sunlight!=='boolean'||typeof environment.runningWater!=='boolean')
        throw Error('VAMPIRE_ENVIRONMENT')
    }else if(environment) throw Error('UNREQUESTED')
    if(regen){
      if(!active.regenerationBlocked&&!environment?.sunlight&&!environment?.runningWater&&
        (active.health.hp>0||regen.mode==='troll')) t.heal(next,regen.points)
      delete active.regenerationBlocked
      if(regen.mode==='troll'&&!active.health.hp){
        active.health={...active.health,status:'dead',successes:0,failures:0}
        recordDeath(active,t.frame.time)
      }
      t.refresh(next)
    }
    const survivor=!!(endTurn&&active.hero&&character(t.catalog,t.catalog.index.edition)
      .derive(active.hero.training).features.includes(t.catalog.index.progression['passive:Survivor'][0]))
    if(survivor&&active.health.hp>0&&active.health.hp*2<=active.health.maximum){
      const con=active.hero!.training.scores.Constitution
      t.heal(next,5+Math.floor((con-10)/2))
    }
    if(endTurn&&active.health.status==='dying'){
      if(!death?.die) throw Error('DEATH_SAVE')
      const h=active.health
      const test={op:'deathSave' as const,id:t.id+'/death',defyDeath:survivor&&t.catalog.index.edition==='2024',
        successes:h.successes,failures:h.failures,modifier:active.deathModifier??0,exhaustion:active.exhaustion,
        advantage:active.saveAdvantage||!!active.statblock&&bloodiedEdge(t.catalog,active.statblock,h,'save'),disadvantage:active.saveDisadvantage}
      let result=execute(t.catalog.rules,t.catalog.index.edition,test,death.die)
      if(death.inspiration){
        if(typeof result!=='object'||!('status' in result)||!death.inspiration.proof) throw Error('DEATH_SAVE')
        const failed=result.status==='dead'||result.status==='dying'&&result.failures!>h.failures
        const extra=inspirationBonus(t,next,test.id,failed,death.inspiration.window,death.inspiration.proof)
        if(extra.kind!=='applied') throw Error('INSPIRATION_DIE')
        result=execute(t.catalog.rules,t.catalog.index.edition,{...test,modifier:test.modifier+extra.bonus},death.die)
      }
      if(typeof result!=='object'||!('status' in result)) throw Error('DEATH_SAVE')
      if(death.wake&&result.status!=='stable') throw Error('UNREQUESTED')
      switch(result.status){
        case 'dead':recordDeath(active,t.frame.time);active.health={...h,status:'dead',successes:0,failures:0};break
        case 'revived':t.heal(next,1);break
        case 'stable':
          if(!death.wake) throw Error('WAKE_BINDING')
          t.stabilize(next,death.wake)
          break
        case 'dying':active.health={...h,status:'dying',successes:result.successes!,failures:result.failures!};break
        default:throw Error('DEATH_SAVE')
      }
      t.refresh(next)
    }else if(death) throw Error('UNREQUESTED')
  },
}

// Overlapping Aid spells contribute only the strongest active increase.
// Losing the increase is not damage and does not trigger a concentration save.
export function aidBonus(u:Unit){
  return u.effects.reduce((n,e)=>e.kind==='aid'?Math.max(n,bounded(e.amount,5,40)):n,0)
}

export function adjustAid(u:Unit,previous:number){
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

export function fearImmunity(e:Pick<Effect,'source'|'owner'>,now:number):Effect{
  return {source:e.source,owner:e.owner,kind:'fearImmunity',
    until:{kind:'time',at:bounded(now+86400,0,Number.MAX_SAFE_INTEGER)}}
}

// Index only this boundary. Focus loss can detach effects on other subjects
// during the same transition, so read each live membership at dispatch.
export function deadlines(to:number,turn?:{actor:string,next:string,previous:number,round:number}){
  const events=new Map<string,number>()
  if(turn){
    events.set('start:'+turn.next,turn.round)
    events.set('end:'+turn.actor,turn.previous)
  }
  function due({until:d}:Effect){
    if(d.kind==='permanent') return false
    if(d.kind==='time') return d.at<=to
    return (events.get(d.kind+':'+d.actor)??-1)>=d.round
  }
  return (unit:Unit)=>{
    if(!unit.effects.some(due)) return
    const previous=aidBonus(unit)
    const retained:Effect[]=[]
    for(const effect of unit.effects){
      if(!due(effect)){retained.push(effect);continue}
      if(effect.until.kind!=='time') continue
      if(effect.kind==='falseLife') unit.health.temporary=0
      if(effect.kind==='condition'&&effect.presence){
        const immunity=fearImmunity(effect,effect.until.at)
        if(!due(immunity)) retained.push(immunity)
      }
    }
    unit.effects=retained
    if(previous) adjustAid(unit,previous)
  }
}

export function restoredHealth(maximum:number):Health{
  const health:Health={status:'alive',hp:maximum,maximum,temporary:0,successes:0,failures:0}
  validateHealth(health)
  return health
}

type Targets=(actor:string)=>Iterable<Unit>

function resolveFocus(t:Transition,actor:string,event:Parameters<typeof concentrate>[3],proof?:Evidence,targets?:Targets){
  const u=t.get(actor)
  if(event.kind==='begin'&&t.view(actor).status.incapacitated) throw Error('FOCUS')
  const result=concentrate(t.catalog,u.focus,t.frame.time,event,proof)
  if(result.kind==='pending') throw Error('FOCUS_EVIDENCE')
  u.focus=result.focus
  if(result.ended) for(const target of targets?targets(actor):Object.values(t.frame.units))
    target.effects=target.effects.filter(e=>e.owner!==actor||e.focus!==result.ended)
}

export function applyFocus(t:Transition,actor:string,event:Parameters<typeof concentrate>[3],proof?:Evidence){
  resolveFocus(t,actor,event,proof)
}

// A time window can remove focus effects but cannot start new ones. Build
// the reverse index only on first expiry, and discard it before any action.
function focusTargets(units:Record<string,Unit>):Targets{
  let owners:Map<string,Set<Unit>>|undefined
  return actor=>{
    if(!owners){
      owners=new Map()
      for(const unit of Object.values(units)) for(const e of unit.effects){
        if(!e.focus) continue
        let subscribers=owners.get(e.owner)
        if(!subscribers) owners.set(e.owner,subscribers=new Set())
        subscribers.add(unit)
      }
    }
    return owners.get(actor)??[]
  }
}

type TurnBoundary=NonNullable<Parameters<typeof deadlines>[1]>
type Subscription='restore'|'consumable'|'focus'|'duration'|'reaction'|'spellBudget'

// Rebuild from the staged state after end saves. No index survives rollback,
// restoration or a change to the set of effects owned by a concentrating unit.
export function tick(t:Transition,to:number,turn:TurnBoundary|undefined,placements:Boundary['placements']){
  const f=t.frame
  const expire=deadlines(to,turn)
  const targets=focusTargets(f.units)
  const actors=turn?new Map(f.battle.actors.map(a=>[a.id,a])):undefined
  let placed=0
  const dispatch:Record<Subscription,(u:Unit,key:string)=>void>={
    restore(u,key){
      if(u.restoration?.kind==='rebuilding'&&u.restoration.at<=to){
        const site=placements?.get(key)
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
    },
    consumable(u){temporal.expire(t,{unit:u,to})},
    focus(u,key){if(u.focus) resolveFocus(t,key,{kind:'time'},undefined,targets)},
    duration(u){expire(u)},
    reaction(u,key){
      if(u.statblock&&reactive(t.catalog,u.statblock))
        actors!.get(key)!.reactionUsed=false
    },
    spellBudget(u){u.resources.turn={bonusSpell:false,otherThanActionCantrip:false,slotCast:false}}
  }
  for(const [key,u] of Object.entries(f.units)){
    const subscribed:Subscription[]=[]
    if(u.restoration&&'at' in u.restoration&&u.restoration.at<=to) subscribed.push('restore')
    if(u.berries?.length||u.hero?.doses.length) subscribed.push('consumable')
    if(u.focus) subscribed.push('focus')
    if(u.effects.length) subscribed.push('duration')
    if(turn&&u.statblock&&t.catalog.index.passive.reactive[u.statblock]) subscribed.push('reaction')
    const budget=u.resources.turn
    if(turn&&(budget.bonusSpell||budget.otherThanActionCantrip||budget.slotCast)) subscribed.push('spellBudget')
    for(const event of subscribed) dispatch[event](u,key)
  }
  if(placed!==(placements?.size??0)) throw Error('UNREQUESTED_PLACEMENT')
}

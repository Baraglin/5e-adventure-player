import type {Transition,Boundary,Point,Exposure,FireAura} from './effects.ts'
import type {Evidence} from './rules.ts'
import {execute} from './rules.ts'
import {distance} from './distance.ts'
import {creatureDamage} from './creatures.ts'
import {protectedFrom} from './projection.ts'
import {resolveSource,bounded} from './registry.ts'

// Stage exposure in the caller's transaction. Only the command owner may commit.
export function endExposure(t:Transition,actor:string,endTurn:boolean,boundary:Boundary){
  const u=t.get(actor)
  if(endTurn&&u.magminFire&&u.health.status!=='dead'){
    if(!boundary.magminFire||t.catalog.index.edition!=='2014') throw Error('MAGMIN_FIRE')
    elementalHit(t,actor,boundary.magminFire,'magmin')
  }else if(boundary.magminFire) throw Error('UNREQUESTED_MAGMIN_FIRE')
  if(endTurn) fireAura(t,actor,boundary.aura)
  else if(boundary.aura) throw Error('AURA_WINDOW')
}

export function startExposure(t:Transition,next:string,endTurn:boolean,boundary:Boundary){
  const active=t.get(next)
  if(endTurn&&t.catalog.index.edition==='2014') fireAura(t,next,boundary.startAura,true)
  else if(boundary.startAura) throw Error('AURA_WINDOW')
  if(endTurn&&active.elementalFire&&active.health.status!=='dead'){
    if(!boundary.elementalFire||t.catalog.index.edition!=='2014') throw Error('ELEMENTAL_FIRE')
    elementalHit(t,next,boundary.elementalFire,'ongoing')
  }else if(boundary.elementalFire) throw Error('UNREQUESTED_ELEMENTAL_FIRE')
  if(endTurn&&active.burning&&active.health.status!=='dead'){
    const event=boundary.burning
    if(!event||event.submerged!==false) throw Error('BURNING')
    const amount=burnDamage(t,event.proof)
    fireHit(t,next,amount,event,'burning')
  }else if(boundary.burning) throw Error('UNREQUESTED_BURN')
}

export function fireHit(t:Transition,target:string,raw:number,event:Exposure,source:string){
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

export function elementalHit(t:Transition,target:string,event:Exposure&{proof:Evidence},source:'entry'|'ongoing'|'magmin'){
  const c=t.catalog
  const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/'+source+'/'+target,
    critical:false,modifier:0,pool:[{count:1,sides:source==='magmin'?6:10}]},event.proof)
  if(typeof raw!=='number') throw Error('ELEMENTAL_ROLL')
  fireHit(t,target,raw,event,source)
}

export function burnDamage(t:Transition,proof:Evidence){
  const c=t.catalog
  if(c.index.edition!=='2024'||!c.index.progression['hazard:burning']) throw Error('BURNING')
  const raw=execute(c.rules,c.index.edition,{op:'damageDice',id:t.id+'/burning',critical:false,modifier:0,
    pool:[{count:1,sides:4}]},proof)
  if(typeof raw!=='number') throw Error('BURN_ROLL')
  return raw
}

// Read-only derived state. A projection observes one staged snapshot and never
// consumes dice, resources, durations or reactions.
import type {Catalog,Frame,Unit} from './effects.ts'
import {bounded,resolveSource} from './registry.ts'
import {conditions} from './conditions.ts'
import {character} from './character.ts'
import {swarmMember} from './creatures.ts'
import {execute} from './rules.ts'

export function unit(frame:Frame,key:string){
  if(!Object.hasOwn(frame.units,key)) throw Error('UNIT')
  return frame.units[key]
}

export function pure(c:Catalog,u:Unit){
  return c.index.edition==='2014'&&!!u.hero&&character(c,'2014').derive(u.hero.training)
    .features.includes(c.index.progression['passive:Purity of Body'][0])
}
export function protectedFrom(u:Unit|undefined,damage:string){
  return !!u?.effects.some(e=>e.kind==='energy'&&e.damage===damage)
}
export function project(c:Catalog,f:Frame,key:string,mode:'walk'|'fly'|'burrow'|'swim'|'climb'='walk'){
  const u=unit(f,key)
  const ids=new Set<string>()
  const bonuses=new Map<string,number>()
  const swarm=u.statblock?swarmMember(c,u.statblock):null
  let slowed=false,seeInvisible=false,darkvision=0,spider=false,immobile=false,invulnerable=false
  let barkskin=false,concealsGear=false,shield=false,noHealing=!!swarm,noReaction=false,noOpportunity=false
  for(const e of u.effects){
    switch(e.kind){
      case 'condition':
        ids.add(e.id)
        if(e.blocksHealing) noHealing=true
        if(e.concealsGear) concealsGear=true
        break
      case 'slowing':slowed=true;break
      case 'seeInvisible':seeInvisible=true;break
      case 'darkvision':darkvision=Math.max(darkvision,e.feet);break
      case 'spider':spider=true;break
      case 'immobile':immobile=true;break
      case 'invulnerability':if(e.until.kind==='time'&&f.time<e.until.at) invulnerable=true;break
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
  if(invulnerable) status.resistant=true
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
  if(slowed){speed=Math.floor(speed/2);noReaction=true}
  if(barkskin) armor=Math.max(armor,c.index.edition==='2014'?16:17)
  return {status,armor,barkskin,concealsGear,swarm,slowed,spider,seeInvisible,etherealSight:seeInvisible,darkvision,speed:immobile||status.zeroSpeed||status.cannotMove?0:Math.max(0,speed),
    shield,noHealing,noReaction:noReaction||status.incapacitated,
    noOpportunity:noOpportunity||noReaction||status.incapacitated}
}

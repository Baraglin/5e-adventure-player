import type {Catalog,Frame,Unit} from './effects.ts'
import {bounded,resolveSource} from './registry.ts'
import {unit} from './projection.ts'
import {validateHealth} from './vitality.ts'

type Interrupt={kind:'burst'|'restore',actor:string}
function deathInterrupt(c:Catalog,actor:string,u:Unit):Interrupt|undefined{
  if(u.health.status!=='dead'||u.diedAt===undefined||!u.statblock) return
  const traits=resolveSource(c.index,c.index.edition,u.statblock,c.load).creature?.traits
  if(!traits) return
  if((traits.burst||traits.throes)&&!u.burstSpent) return {kind:'burst',actor}
  if(!u.restoration&&(traits.restoration||traits.naga||traits.hellish||traits.undeadReturn||traits.rebuild))
    return {kind:'restore',actor}
}

// No writes or cloning here. Transition alone owns staged mutation and revision.
export function admit(c:Catalog,previous:Frame,revision:number,burstActor?:string,restoreActor?:string,contact=false){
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
  const held=new Set<string>()
  let pending:Interrupt|undefined
  for(const a of previous.battle.actors){
    const u=unit(previous,a.id)
    if(u.heldObjects!==undefined){
      if(!Array.isArray(u.heldObjects)) throw Error('HELD_OBJECT')
      bounded(u.heldObjects.length,0,256)
      for(const id of u.heldObjects){
        if(typeof id!=='string'||!id||id.length>128||held.has(id)||!previous.objects||
          !Object.hasOwn(previous.objects,id)||previous.objects[id].carriedOrWorn!==true)
          throw Error('HELD_OBJECT')
        held.add(id)
      }
    }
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
    // Initiative order selects the first pending corpse. Validate every unit
    // even after finding it, before allowing a continuation.
    pending??=deathInterrupt(c,a.id,u)
  }
  if(Boolean(previous.contact)!==contact) throw Error(previous.contact?'CONTACT_PENDING':'NO_CONTACT')
  if(contact){
    if(burstActor||restoreActor) throw Error('CONTACT_WINDOW')
    return
  }
  if(pending?.kind==='restore'){
    if(restoreActor!==pending.actor||burstActor!==undefined) throw Error('RESTORATION_PENDING:'+pending.actor)
    return
  }
  if(restoreActor!==undefined) throw Error('NO_RESTORATION')
  if(pending?.actor!==burstActor) throw Error(pending?'BURST_PENDING:'+pending.actor:'NO_BURST')
}

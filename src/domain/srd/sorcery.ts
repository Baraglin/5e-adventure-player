import {character,changeSlots} from './character.ts'
import {bounded,resolveSource} from './registry.ts'
import type {Transition} from './effects.ts'

type Exchange={kind:'create',rank:number}|{kind:'sacrifice',rank:number,pool:'spell'|'created'|'pact'}

// Track expended points, so taking a new class level adds only the new capacity.
function pool(t:Transition,actor:string){
  const c=t.catalog
  const {index,load}=c
  const u=t.get(actor)
  const hero=u.hero
  if(!hero) throw Error('SORCERER')
  const sheet=character(c,index.edition).derive(hero.training)
  const id=index.progression['class:Sorcerer'][0]
  const level=sheet.levels[id]
  if(!level||!sheet.features.includes(index.progression['sorcery:Font of Magic'][0])) throw Error('FONT')
  const cls=resolveSource(index,index.edition,id,load)
  const row=resolveSource(index,index.edition,(cls.data.levels as string[])[level-1],load)
  const maximum=bounded(Number(row.data.sorcery),2,20)
  const spent=bounded(hero.sorcerySpent??0,0,maximum)
  const restore=sheet.features.includes(index.progression['sorcery:Sorcerous Restoration'][0])
  return {hero,level,maximum,spent,restore}
}

// Internal operation on an isolated transition. The caller commits only on success.
export function exchange(t:Transition,actor:string,event:Exchange){
  const {index,load}=t.catalog
  const {hero,level,maximum,spent}=pool(t,actor)
  const resources=t.get(actor).resources
  const battle=t.frame.battle
  if(battle.actors[battle.current].id!==actor||t.view(actor).status.incapacitated) throw Error('TURN')
  if(event.kind==='create'){
    const rank=bounded(event.rank,1,5)
    const table=resolveSource(index,index.edition,index.progression['sorcery:creation'][0],load)
    const row=table.creation?.[rank-1]
    if(!row||level<row.minimum||spent+row.cost>maximum) throw Error('SLOT_CREATION')
    const created=resources.spent.created?.slice()??[0,0,0,0,0]
    if(created.length!==5) throw Error('CREATED_SLOTS')
    created[rank-1]=bounded(created[rank-1],0,2147483646)+1
    t.action(actor,'bonus')
    hero.sorcerySpent=spent+row.cost
    resources.spent={...resources.spent,created}
  }else if(event.kind==='sacrifice'){
    const slots=changeSlots(resources.capacity,resources.spent,
      {kind:'cast',rank:event.rank,pool:event.pool,spellLevel:1})
    if(index.edition==='2014') t.action(actor,'bonus')
    hero.sorcerySpent=Math.max(0,spent-event.rank)
    resources.spent=slots
  }else throw Error('EXCHANGE')
  return maximum-hero.sorcerySpent
}

export function restoreSorcery(t:Transition,actor:string,rest:'short'|'long',points?:number){
  const h=t.get(actor).hero
  if(rest==='long'){
    if(points!==undefined) throw Error('RESTORATION')
    if(h){
      delete h.sorcerySpent
      delete h.restoredSorcery
    }
    return
  }
  const modern=t.catalog.index.edition==='2024'
  if(modern&&points===undefined) return
  if(!modern){
    if(points!==undefined) throw Error('RESTORATION')
    if(!h?.sorcerySpent) return
  }
  const {hero,restore,level,spent}=pool(t,actor)
  if(!modern){
    if(restore) hero.sorcerySpent=Math.max(0,spent-4)
    return
  }
  if(!restore||hero.restoredSorcery) throw Error('RESTORATION')
  hero.sorcerySpent=spent-bounded(points!,1,Math.min(spent,Math.floor(level/2)))
  hero.restoredSorcery=true
}

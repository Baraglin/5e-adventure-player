import {subclassSpells,naturalRecovery} from './character.ts'
import type {Progression} from './character.ts'
import {bounded,resolveSource} from './registry.ts'
import type {Casting} from './registry.ts'
import {changeSlots} from './character.ts'
import type {character,SlotUse} from './character.ts'

type Catalog=Parameters<typeof character>[0]
type Trigger=
  | {kind:'cast',distance:number,visible:boolean,perceptibleComponent:boolean}
  | {kind:'fall',distance:number,visible:boolean,self:boolean}
  | {kind:'damaged',distance:number,visible:boolean}
  | {kind:'incoming',event:'hit'|'magicMissile'}
  | {kind:'hit',melee:boolean,weapon:boolean,unarmed:boolean,creature:boolean}
type Cast={
  spell:string,classId:string,access:'ready'|'book',ritual:boolean,
  growth?:'overgrowth'|'enrichment',trigger?:Trigger,
  slot:null|{pool:'spell'|'pact'|'created'|'natural',rank:number}
}
type Context={
  owner?:{training:Progression,land?:string,circleSpent?:true},
  canSpeak:boolean,canGesture:boolean,materialHand:boolean,blocked:boolean,
  material:'none'|'specific'|'pouch'|'authorizedFocus',
  spent:SlotUse,capacity:Parameters<typeof changeSlots>[0],
  turn:{slotCast:boolean,bonusSpell:boolean,otherThanActionCantrip:boolean},
  available:{action:boolean,bonus:boolean,reaction:boolean}
}

function triggered(trigger:Casting['trigger'],event:Trigger|undefined,modern:boolean){
  if(!trigger) return event===undefined
  if(!event) return false
  if('distance' in event&&bounded(event.distance,0,2147483647)>60) return false
  switch(trigger){
    case 'Counterspell':return event.kind==='cast'&&event.visible&&(!modern||event.perceptibleComponent)
    case 'Feather Fall':return event.kind==='fall'&&(event.self||!modern||event.visible)
    case 'Hellish Rebuke':return event.kind==='damaged'&&event.visible
    case 'Shield':return event.kind==='incoming'&&['hit','magicMissile'].includes(event.event)
    case 'Ensnaring Strike':return event.kind==='hit'&&event.creature&&event.weapon
    case 'Shining Smite':case 'Divine Smite':case 'Searing Smite':
      return event.kind==='hit'&&(trigger!=='Shining Smite'||event.creature)&&
        (event.melee&&event.weapon||event.unarmed)
  }
}

// Class-list casting only. The caller verifies the owned repertoire, material
// inventory, focus authorization and event identity. Deltas apply on completion.
export function planCast(catalog:Catalog,cast:Cast,context:Context){
  const {index,rules,load}=catalog
  const {edition}=rules
  const modern=edition==='2024'
  if(index.source!==rules.source) throw Error('EDITION')
  const spell=resolveSource(index,edition,cast.spell,load)
  const cls=resolveSource(index,edition,cast.classId,load)
  const entry=spell.casting
  if(!entry||cls.category!=='class') throw Error('SPELL_CLASS')
  if(index.reviewSpells[spell.id]) throw Error('SOURCE_REVIEW')
  if(!entry.classes.includes(cls.id)){
    if(!context.owner) throw Error('SPELL_LIST')
    const grants=subclassSpells(catalog,context.owner.training,cls.id,context.owner.land)
    if(!grants.prepared.has(spell.id)&&!grants.expanded.has(spell.id)) throw Error('SPELL_LIST')
  }
  if(typeof cast.ritual!=='boolean'||context.blocked!==false) throw Error('CASTING')
  if(cast.ritual){
    if(!entry.ritual||!index.classes[cls.id].ritual) throw Error('RITUAL')
    if(cast.access==='book'?!index.classes[cls.id].book:cast.access!=='ready'||!modern&&index.classes[cls.id].book)
      throw Error('REPERTOIRE')
  }else if(cast.access!=='ready') throw Error('REPERTOIRE')
  if(!triggered(entry.trigger,cast.trigger,modern)) throw Error('TRIGGER')
  if(entry.verbal&&context.canSpeak!==true||entry.somatic&&context.canGesture!==true) throw Error('COMPONENT')
  if(entry.material&&(context.materialHand!==true||context.material!=='specific'&&
    (entry.specific||!['pouch','authorizedFocus'].includes(context.material)))) throw Error('MATERIAL')
  let seconds=entry.seconds
  if(entry.timing==='growth'){
    if(cast.growth==='enrichment') seconds=28800
    else if(cast.growth!=='overgrowth') throw Error('GROWTH')
  }else if(cast.growth!==undefined) throw Error('GROWTH')
  if(cast.ritual) seconds+=600
  const cost:'action'|'bonus'|'reaction'=entry.timing==='bonus'?'bonus':entry.timing==='reaction'?'reaction':'action'
  if(context.available[cost]!==true) throw Error('ACTION')
  const {turn}=context
  const actionCantrip=cost==='action'&&entry.level===0
  if(!modern&&(turn.bonusSpell&&!actionCantrip||cost==='bonus'&&turn.otherThanActionCantrip))
    throw Error('BONUS_SPELL')
  const slot=cast.slot
  if(slot?.pool==='natural'){
    const owner=context.owner
    if(!modern||!owner||owner.circleSpent||entry.level<1||slot.rank!==entry.level||cast.ritual||
      naturalRecovery(catalog,owner.training).cls!==cls.id||
      !subclassSpells(catalog,owner.training,cls.id,owner.land).prepared.has(spell.id)) throw Error('CIRCLE_CAST')
  }
  const slotted=entry.level>0&&!cast.ritual&&slot?.pool!=='natural'
  if(slotted!==Boolean(slot&&slot.pool!=='natural')||modern&&slotted&&turn.slotCast) throw Error('SLOT')
  const spent=slot&&slot.pool!=='natural'?changeSlots(context.capacity,context.spent,
    {kind:'cast',pool:slot.pool,rank:slot.rank,spellLevel:entry.level}):context.spent
  return {cost,extraSeconds:seconds,repeatAction:seconds>0,maintainDuringCast:seconds>0,
    maintainAfterCast:entry.concentration,consumeMaterial:entry.consumes,level:cast.slot?.rank??entry.level,spent,
    turn:{slotCast:turn.slotCast||slotted,bonusSpell:turn.bonusSpell||cost==='bonus',
      otherThanActionCantrip:turn.otherThanActionCantrip||!actionCantrip}}
}

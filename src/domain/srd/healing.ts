import {bounded,resolveSource} from './registry.ts'
import {changeSlots} from './character.ts'
import type {character,SlotUse} from './character.ts'
import {validateHealth,changeHealth} from './vitality.ts'
import type {Health} from './vitality.ts'
import type {Evidence} from './rules.ts'

type Cast={
  id:string,spell:string,rank:number,pool:'spell'|'pact'|'created',modifier:number,
  verbal:boolean,somatic:boolean,castingBlocked:boolean,
  target:{health:Health,type:'undead'|'construct'|'other',visible:boolean,touched:boolean,feet:number}
}

// After authorization, preparation and action checks. Commit the returned slot
// and HP deltas together. A dice request by itself spends nothing.
export function heal(catalog:Parameters<typeof character>[0],capacity:Parameters<typeof changeSlots>[0],
  state:SlotUse,cast:Cast,evidence?:Evidence){
  const {index,load,rules}=catalog
  const {edition}=rules
  const {id,spell,target,rank,pool}=cast
  if(!id||id.length>128||index.source!==rules.source||!Object.hasOwn(index.healing,spell)) throw Error('HEAL_BINDING')
  const row=resolveSource(index,edition,spell,load)
  const {base,extra,sides,mode}=index.healing[spell]
  if(cast.castingBlocked!==false||cast.verbal!==true||mode==='touch'&&cast.somatic!==true) throw Error('COMPONENT')
  validateHealth(target.health)
  if(target.health.status==='dead'||!['undead','construct','other'].includes(target.type)) throw Error('TARGET')
  if(mode==='touch'?target.touched!==true:target.visible!==true||!Number.isFinite(target.feet)||target.feet<0||target.feet>60)
    throw Error('RANGE')
  const slots=changeSlots(capacity,state,{kind:'cast',pool,rank,spellLevel:Number(row.data.level)})
  const modifier=bounded(cast.modifier,-5,10)
  if(edition==='2014'&&target.type!=='other'){
    if(evidence) throw Error('UNREQUESTED')
    return {kind:'resolved',slots,health:{...target.health},amount:0} as const
  }
  const quantity=base+(rank-1)*extra
  if(!evidence) return {kind:'roll',edition,id,sides,quantity,purpose:'healing'} as const
  if(evidence.edition!==edition||evidence.id!==id||!Array.isArray(evidence.faces)||evidence.faces.length!==quantity)
    throw Error('ROLL_BINDING')
  let total=modifier
  for(const face of evidence.faces) total+=bounded(face,1,sides)
  const amount=Math.max(0,total)
  return {kind:'resolved',slots,amount,health:changeHealth(target.health,{kind:'heal',amount})} as const
}

import {bounded,resolveSource} from './registry.ts'
import type {character} from './character.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'

type Catalog=Parameters<typeof character>[0]
function requireRule(catalog:Catalog,key:string){
  const {index,rules,load}=catalog
  const ids=index.progression['travel:'+key]
  if(ids?.length!==1||rules.source!==index.source) throw Error('TRAVEL_RULE')
  resolveSource(index,rules.edition,ids[0],load)
}

// The world supplies continuous days at this elevation and whether the creature
// is subject to thin air. Returns duration units, never extra distance.
export function durationUnits(catalog:Catalog,feet:number,days:number,native:boolean,susceptible:boolean){
  requireRule(catalog,'altitude')
  bounded(feet,-2147483648,2147483647)
  bounded(days,0,2147483647)
  if(typeof native!=='boolean'||typeof susceptible!=='boolean') throw Error('CONTEXT')
  const acclimated=days>=30&&(feet<=20000||native)
  return susceptible&&feet>=10000&&!acclimated?2:1
}

type March={id:string,hour:number,constitutionSave:number,exhaustion:number,advantage:boolean,disadvantage:boolean}
// One completed duration unit. Resolve each save before consuming another unit.
export function march(catalog:Catalog,event:March,evidence?:Evidence){
  requireRule(catalog,'extended')
  const {rules,index:{edition}}=catalog
  const exhaustion=bounded(event.exhaustion,0,5)
  if(bounded(event.hour,1,48)<=8){
    if(evidence) throw Error('UNREQUESTED')
    return {exhaustion}
  }
  const target=10+event.hour-8
  const roll=execute(rules,edition,{op:'d20',purpose:'save',target,id:event.id,
    modifier:event.constitutionSave,advantage:event.advantage,disadvantage:event.disadvantage,exhaustion},evidence)
  if(!evidence) return {target,roll}
  return {target,roll,exhaustion:exhaustion+Number(!(roll as {success:boolean}).success)}
}

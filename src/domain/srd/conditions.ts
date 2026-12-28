import {bounded,resolveSource} from './registry.ts'
import type {character} from './character.ts'
import {execute} from './rules.ts'
import type {Test,Evidence} from './rules.ts'

type Catalog=Parameters<typeof character>[0]
type Relation={fearVisible:boolean,againstGrappler:boolean,againstCharmer:boolean,canSeeInvisible:boolean}
type Status=ReturnType<typeof conditions>

// Stable edition-specific source identities for the persistent consequence
// of falling unconscious, independent of the triggering spell or injury.
const collapse={
  '2014':{prone:'f66d692f9f6132a1b84f2589',unconscious:'22dd2c7b634730f5ccafd00e'},
  '2024':{prone:'a85d5a91508d24f570fcefad',unconscious:'f63e0a0cf13e70e991a731b3'}
} as const
export function collapseRules({index,rules}:Catalog){
  const pair=collapse[index.edition]
  if(index.source!==rules.source||index.edition!==rules.edition||index.conditionKeys[pair.prone]!=='Prone'||
    index.conditionKeys[pair.unconscious]!=='Unconscious') throw Error('COLLAPSE_BINDING')
  return pair
}

// The caller resolves the sources of fear, charms and grapples relative to the
// current target. Distinct sources retain separate lifetimes outside this projection.
export function conditions(catalog:Catalog,ids:readonly string[],unconscious=false){
  const {index,rules,load}=catalog
  if(rules.source!==index.source||rules.edition!==index.edition||ids.length>15) throw Error('CONDITION')
  const names=new Set<string>()
  for(const id of ids){
    const row=resolveSource(index,rules.edition,id,load)
    if(row.category!=='condition') throw Error('CONDITION')
    names.add(index.conditionKeys[id])
  }
  if(unconscious) names.add('Unconscious')
  if(names.has('Unconscious')) names.add('Prone')
  const automatic=['Stunned','Paralyzed','Unconscious','Petrified'].some(n=>names.has(n))
  if(automatic) names.add('Incapacitated')
  if(names.has('Petrified')) names.delete('Poisoned')
  const has=(name:string)=>names.has(name)
  const modern=index.edition==='2024'
  const incapacitated=has('Incapacitated')
  return {source:index.source,automatic,incapacitated,has,
    cannotSpeak:modern?incapacitated:has('Paralyzed')||has('Petrified')||has('Unconscious'),
    zeroSpeed:has('Restrained')||has('Grappled')||has('Paralyzed')||has('Unconscious')||has('Petrified'),
    cannotMove:!modern&&automatic,initiativeDisadvantage:modern&&incapacitated,
    initiativeAdvantage:modern&&has('Invisible'),resistant:has('Petrified'),
    canHear:!has('Deafened'),canSee:!has('Blinded'),dexDisadvantage:has('Restrained'),
    poisoned:has('Poisoned')}
}

export function checkEffects(status:Status,context:{
  needsSight:boolean,needsHearing:boolean,fearVisible:boolean,socialWithCharmedTarget:boolean
}){
  return {automaticFailure:context.needsSight&&!status.canSee||context.needsHearing&&!status.canHear,
    disadvantage:status.poisoned||status.has('Frightened')&&context.fearVisible,
    advantage:context.socialWithCharmedTarget}
}

type AttackContext=Relation&{critical?:number,distance:number,attackerVisibleToTarget:boolean,attackerCanSeeTarget:boolean,
  defenderDodging:boolean,elusive?:boolean}
export function attack(catalog:Catalog,actor:Status,target:Status,context:AttackContext,
  input:Omit<Test,'op'|'purpose'>,proof?:Evidence){
  const {rules,index}=catalog
  if(actor.source!==index.source||target.source!==index.source) throw Error('EDITION')
  if(actor.incapacitated||actor.has('Charmed')&&context.againstCharmer) throw Error('ATTACK_BLOCKED')
  const near=bounded(context.distance,0,2147483647)<=5
  const modern=index.edition==='2024'
  const advantage=input.advantage||target.automatic||target.has('Restrained')||
    !target.canSee||!context.attackerVisibleToTarget||target.has('Prone')&&near||
    actor.has('Invisible')&&(!modern||!context.attackerVisibleToTarget)
  const disadvantage=input.disadvantage||actor.poisoned||!actor.canSee||actor.has('Restrained')||
    actor.has('Prone')||actor.has('Frightened')&&context.fearVisible||
    modern&&actor.has('Grappled')&&!context.againstGrappler||
    !context.attackerCanSeeTarget||target.has('Prone')&&!near||
    target.has('Invisible')&&(!modern||!context.canSeeInvisible)||
    context.defenderDodging&&context.attackerVisibleToTarget&&target.canSee&&!target.incapacitated&&!target.zeroSpeed
  const result=execute(rules,index.edition,{...input,op:'d20',purpose:'attack',
    advantage:advantage&&(!context.elusive||target.incapacitated),disadvantage},proof)
  if(typeof result!=='object'||!('success' in result)) return result
  if(context.critical!==undefined&&result.face!==undefined&&result.face>=bounded(context.critical,18,20))
    return {...result,critical:true,success:true}
  const forced=near&&(target.has('Paralyzed')||target.has('Unconscious'))
  return {...result,critical:result.critical||result.success&&forced}
}

import {bounded,resolveSource} from './registry.ts'
import {planCast} from './casting.ts'
import {attack} from './conditions.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'
import {changeHealth,validateHealth} from './vitality.ts'
import type {Health} from './vitality.ts'

type Intent={
  id:string,level:number,attackModifier:number,dc:number,reach:number,
  actor:Parameters<typeof attack>[1],target:Parameters<typeof attack>[1],
  context:Parameters<typeof attack>[3],advantage:boolean,disadvantage:boolean,exhaustion:number,
  armor:number,object:boolean,flammable:boolean,carriedOrWorn:boolean,undead:boolean,metalArmor:boolean,
  halved?:boolean,blocked:boolean,health:Health,save:{base:number,cover:number,advantage:boolean,disadvantage:boolean,exhaustion:number},
  defenses:{resistant:boolean,vulnerable:boolean,immune:boolean}
}
type Effect={kind:'speedMinus10'|'blockHealing'|'cannotReact'|'cannotOpportunity'|'disadvantageAgainstCaster',
  expiry:'casterStart'|'casterEnd'|'targetStart'}|{kind:'ignite'}

// Distance, visibility, clear path and active defenses are authoritative inputs.
// Return timed effects to the turn owner alongside the damage transition.
export function cantrip(catalog:Parameters<typeof planCast>[0],cast:Parameters<typeof planCast>[1],
  resources:Parameters<typeof planCast>[2],input:Intent,proof:{test?:Evidence,damage?:Evidence}={}){
  const plan=planCast(catalog,cast,resources)
  const {index,rules,load}=catalog
  const {edition}=index
  const modern=edition==='2024'
  const spec=resolveSource(index,edition,cast.spell,load).casting?.cantrip
  if(!spec||!input.id||input.id.length>110) throw Error('CANTRIP')
  const {name,range,mode}=spec
  const distance=bounded(input.context.distance,0,2147483647)
  const visible=input.actor.canSee&&input.context.attackerCanSeeTarget
  if(input.blocked||distance>(range==='touch'?bounded(input.reach,0,2147483647):range)||
    input.object&&name!=='Fire Bolt'&&!(modern&&name==='Chill Touch')||
    mode!=='attack'&&!visible||input.actor.incapacitated) throw Error('TARGET')
  validateHealth(input.health)
  if(!input.object&&input.health.status==='dead') throw Error('TARGET')
  const level=bounded(input.level,1,20)
  const count=level>=17?4:level>=11?3:level>=5?2:1
  const auto=mode==='Dexterity'&&input.target.automatic
  let critical=false
  if(auto&&proof.test) throw Error('UNREQUESTED')
  if(!auto){
    const id=input.id+'/test'
    const save=input.save
    const test=mode==='attack'?attack(catalog,input.actor,input.target,input.context,{
      id,target:input.armor,modifier:input.attackModifier,exhaustion:input.exhaustion,
      advantage:input.advantage||!modern&&name==='Shocking Grasp'&&input.metalArmor,
      disadvantage:input.disadvantage},proof.test):
      execute(rules,edition,{op:'d20',purpose:'save',id,target:bounded(input.dc,1,2147483647),
        modifier:save.base,exhaustion:save.exhaustion,
        advantage:save.advantage||mode==='Dexterity'&&input.context.defenderDodging,
        disadvantage:save.disadvantage||mode==='Dexterity'&&input.target.dexDisadvantage},proof.test)
    if(typeof test!=='object') throw Error('TEST')
    if(!('success' in test)) return {kind:'test',test} as const
    if(test.success!==(mode==='attack')){
      if(proof.damage) throw Error('UNREQUESTED')
      return {kind:'avoided',plan} as const
    }
    critical=mode==='attack'&&test.critical===true
  }
  const amount=execute(rules,edition,{op:'damageDice',id:input.id+'/damage',critical,
    modifier:0,pool:[{count,sides:spec.sides}]},proof.damage)
  if(typeof amount!=='number') return {kind:'damage',roll:amount} as const
  const damage=execute(rules,edition,{...input.defenses,op:'defenses',damage:input.halved?Math.floor(amount/2):amount,
    resistant:input.defenses.resistant||input.target.resistant}) as number
  const effects:Effect[]=[]
  if(name==='Ray of Frost') effects.push({kind:'speedMinus10',expiry:'casterStart'})
  if(name==='Fire Bolt'&&input.object&&input.flammable&&!input.carriedOrWorn) effects.push({kind:'ignite'})
  if(name==='Shocking Grasp') effects.push({kind:modern?'cannotOpportunity':'cannotReact',expiry:'targetStart'})
  if(name==='Chill Touch'){
    effects.push({kind:'blockHealing',expiry:modern?'casterEnd':'casterStart'})
    if(!modern&&input.undead) effects.push({kind:'disadvantageAgainstCaster',expiry:'casterEnd'})
  }
  return {kind:'hit',plan,damage,raw:input.halved?Math.floor(amount/2):amount,type:spec.damage,critical,effects,
    health:input.object?undefined:changeHealth(input.health,{kind:'hit',amount:damage,critical})} as const
}

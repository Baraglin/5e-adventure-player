import {turn} from './combat.ts'
import {bounded,resolveSource} from './registry.ts'
import type {Damage} from './registry.ts'
import {attack} from './conditions.ts'
import {bloodiedEdge,creatureSave,sunPenalty,bloodFrenzy,strikeTraits,packAdvantage,creatureDamage} from './creatures.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'
import {changeHealth,validateHealth} from './vitality.ts'
import type {Health} from './vitality.ts'

type Catalog=Parameters<typeof attack>[0]
type Flags=Parameters<typeof creatureDamage>[5]
type Target={
  kind:'creature'|'object',id:string,armor:number,status:Parameters<typeof attack>[2],
  con?:{modifier:number,advantage:boolean,disadvantage:boolean,exhaustion:number},
  health:Health,statblock?:string,defenses:Partial<Record<Damage,Flags>>
}
type Intent={
  inspirationBonus?:number,
  // The caller authorizes the free second hand before selecting this grip.
  enlarged?:boolean,formSize?:string
  twoHanded?:boolean
  energy?:'Lightning'|'Thunder',charging?:boolean,attackerHealth?:Health,round?:number,heldByAttacker?:boolean,
  halve?:{roundUp:number[]},id:string,attacker:string,submerged?:boolean,sunlight?:boolean,bright?:boolean,form?:string,ranged?:{threatened:boolean},action:string,actor:Parameters<typeof attack>[1],
  allies:Parameters<typeof packAdvantage>[2],context:Parameters<typeof attack>[3],
  advantage:boolean,disadvantage:boolean,exhaustion:number,source:Parameters<typeof creatureDamage>[4],
  target:Target
}
type Proof={poisonSave?:Evidence,poisonDamage?:Evidence,attack:Evidence,damage?:Evidence[],save?:Evidence}

// Authorize the actor, action cost and target before submitting this immutable
// intent. Resolve interruptions before applying the proposed health transition.
export function strike(catalog:Catalog,intent:Intent,proof?:Proof){
  const {index,rules,load}=catalog
  const {id,attacker,action,actor,allies,context,target}=intent
  const row=resolveSource(index,rules.edition,action,load)
  const spec=row.strike
  if(!id||id.length>96||!target.id||!spec||row.data.parent!==attacker||index.source!==rules.source)
    throw Error('STRIKE_BINDING')
  if(spec.openingRound) bounded(intent.round!,1,2147483647)
  if(spec.advantageOnHold&&typeof intent.heldByAttacker!=='boolean') throw Error('HOLD_CONTEXT')
  if(spec.requiresProne&&!target.status.has('Prone')) throw Error('TARGET_PRONE')
  if(spec.forms&&(!intent.form||!spec.forms.includes(intent.form))) throw Error('FORM')
  const ranged=intent.ranged
  if(ranged?(!spec.range||typeof ranged.threatened!=='boolean'):!spec.reach&&!spec.sameSpace) throw Error('ATTACK_MODE')
  const penalty=ranged&&(ranged.threatened||context.distance>spec.range!.normal)
  if(!['object','creature'].includes(target.kind)||target.kind==='object'&&(spec.creatureOnly||target.statblock)||
    spec.sameSpace&&context.distance!==0||context.distance>(ranged?spec.range!.long:spec.reach)||!intent.source.attack) throw Error('TARGET')
  validateHealth(target.health)
  if(intent.twoHanded!==undefined&&typeof intent.twoHanded!=='boolean') throw Error('GRIP')
  if(intent.twoHanded&&(!spec.twoHanded||ranged)) throw Error('GRIP')
  let damageSpec=intent.twoHanded?[spec.twoHanded!,...spec.components.slice(1)]:spec.components
  if(ranged&&spec.rangedDamage) damageSpec=[spec.rangedDamage]
  if(spec.formDamage){
    const small=spec.formDamage.when==='smallerForm'
    if(small?!['Small','Medium','Large'].includes(intent.formSize!):typeof intent.enlarged!=='boolean')
      throw Error('FORM_CONTEXT')
    if(small?intent.formSize!=='Large':intent.enlarged) damageSpec=[spec.formDamage.component]
  }
  if(spec.energyChoice){
    if(intent.energy!=='Lightning'&&intent.energy!=='Thunder') throw Error('ENERGY_CHOICE')
    damageSpec=[damageSpec[0],{...damageSpec[1],damage:intent.energy}]
  }else if(intent.energy!==undefined) throw Error('ENERGY_CHOICE')
  const charge=intent.charging?spec.charge:undefined
  if(charge?.replacement) damageSpec=[charge.replacement]
  if(spec.diminished){
    const hp=intent.attackerHealth
    if(!hp) throw Error('SWARM_HEALTH')
    validateHealth(hp)
    if(hp.status==='dead'||!hp.hp) throw Error('SWARM_HEALTH')
    if(hp.hp<=Math.floor(hp.maximum/2)) damageSpec=[spec.diminished,...spec.components.slice(1)]
  }
  if(target.health.status==='dead'||proof&&!proof.attack) throw Error('STRIKE_CONTEXT')
  const held=!!spec.advantageOnHold&&!!intent.heldByAttacker&&target.status.has('Grappled')
  const rollInput={id:id+'/attack',target:target.armor,modifier:spec.modifier+bounded(intent.inspirationBonus??0,0,12),
    advantage:bloodiedEdge(catalog,attacker,intent.attackerHealth,ranged?'ranged':'melee')||
      intent.advantage||!!spec.openingRound&&intent.round===1||
      held||
      !!spec.advantageAgainstWounded&&target.health.hp<target.health.maximum||
      target.kind==='creature'&&
      bloodFrenzy(catalog,attacker,!!ranged,target.health.hp,target.health.maximum)||packAdvantage(catalog,attacker,allies),
    disadvantage:intent.disadvantage||!!penalty||sunPenalty(catalog,attacker,intent.sunlight,'attack',intent.bright),exhaustion:intent.exhaustion}
  const roll=attack(catalog,actor,target.status,context,rollInput,proof?.attack)
  if(typeof roll!=='object') throw Error('STRIKE_ROLL')
  if(!('success' in roll)) return {kind:'attack',roll} as const
  if(typeof roll.critical!=='boolean') throw Error('STRIKE_ROLL')
  if(!roll.success){
    if(proof?.poisonSave||proof?.poisonDamage||proof?.damage?.length) throw Error('UNREQUESTED')
    return {kind:'miss',roll} as const
  }
  const alt=spec.alternateDamage
  if(alt){
    // Use the effective selection after visibility, conditions and cancellation.
    const request=alt.when==='advantage'?attack(catalog,actor,target.status,context,rollInput):undefined
    const applies=alt.when==='advantage'?typeof request==='object'&&'select' in request&&request.select==='higher':
      target.kind==='creature'&&target.health.hp<=Math.floor(target.health.maximum/2)
    if(applies) damageSpec=alt.extra?[...damageSpec,alt.component]:[alt.component]
  }
  const dice=damageSpec.filter(c=>c.dice)
  if(proof?.damage&&proof.damage.length!==dice.length) throw Error('DAMAGE_EVIDENCE')
  const amounts:number[]=[]
  const pending:unknown[]=[]
  for(const [i,component] of dice.entries()){
    const {count,sides,modifier}=component.dice!
    const evidence=proof?.damage?.[i]
    if(proof?.damage&&!evidence) throw Error('DAMAGE_EVIDENCE')
    const triple=roll.critical&&spec.tripleCritical
    const result=execute(rules,index.edition,{op:'damageDice',id:id+'/damage/'+i,
      critical:roll.critical&&!triple,modifier,pool:[{count:triple?3*count:held?component.heldCount??count:count,sides},...(i===0&&charge?.extra?[charge.extra]:[])]},evidence)
    if(typeof result==='number') amounts.push(result)
    else pending.push(result)
  }
  // The secondary damage is determined by a Constitution save, not the attack die.
  let poisoned:string|undefined
  const toxin=spec.venom??spec.poisonRider
  if(toxin&&target.kind==='creature'){
    const {dc}=toxin
    if(!target.con) throw Error('POISON_CONTEXT')
    const test={...target.con,id:id+'/poison-save',target:dc}
    const save=target.statblock?creatureSave(catalog,target.statblock,'Con',{...test,health:target.health,magical:false,against:'Poison'},proof?.poisonSave):
      execute(rules,index.edition,{...test,op:'d20',purpose:'save'},proof?.poisonSave)
    if(typeof save!=='object') throw Error('SAVE')
    if(!('success' in save)) pending.push(save)
    if(!spec.venom){
      if(proof?.poisonDamage) throw Error('UNREQUESTED')
      if('success' in save&&!save.success) poisoned=toxin.condition
    }else if(spec.venom.negate&&(!('success' in save)||save.success)){
      if(proof?.poisonDamage) throw Error('UNREQUESTED')
    }else{
      const {count,sides}=spec.venom
      const poison=execute(rules,index.edition,{op:'damageDice',id:id+'/poison-damage',critical:false,
        modifier:0,pool:[{count,sides}]},proof?.poisonDamage)
      if(typeof poison!=='number') pending.push(poison)
      if('success' in save&&typeof poison==='number'){
        if(!save.success) poisoned=spec.venom.condition
        damageSpec=[...damageSpec,{damage:'Poison',amount:save.success?Math.floor(poison/2):poison,dice:null}]
      }
    }
  }else if(proof?.poisonSave||proof?.poisonDamage) throw Error('UNREQUESTED')
  if(pending.length) return {kind:'damage',roll,pending} as const
  let amount=0
  // A monster's spell attack is magical but need not be a casting of a spell.
  const source=spec.spellAttack?{...intent.source,weapon:false,magic:true}:intent.source
  const traits=strikeTraits(catalog,attacker,source,target.kind==='object')
  const rawAmounts=damageSpec.map(({dice,amount:fixed})=>
    bounded((dice?amounts.shift()!:fixed)*traits.multiplier,0,2147483647))
  const adjusted=intent.halve?halveAttack(rawAmounts,intent.halve.roundUp):rawAmounts
  const components=damageSpec.map(({damage},i)=>{
    const raw=adjusted[i]
    const flags=target.defenses[damage]
    if(!flags) throw Error('DEFENSE_CONTEXT')
    if(intent.submerged!==undefined&&typeof intent.submerged!=='boolean') throw Error('SUBMERSION')
    const effects={...flags,resistant:flags.resistant||target.status.resistant||
      intent.submerged===true&&damage==='Fire'&&!spec.underwaterFire}
    const value=target.statblock?creatureDamage(catalog,target.statblock,damage,raw,traits.source,effects):
      execute(rules,index.edition,{...effects,op:'defenses',damage:raw}) as number
    amount=bounded(amount+value,0,2147483647)
    return {damage,raw,value}
  })
  // Object destruction and creature death policy belong to the target domain.
  const health=target.kind==='creature'?changeHealth(target.health,{kind:'hit',amount,critical:roll.critical}):undefined
  const prone=charge?.legacy?.condition?{kind:'save' as const,condition:charge.legacy.condition,dc:charge.legacy.dc!}:
    spec.charge&&!charge?undefined:spec.prone
  return {kind:'hit',roll,components,amount,health,prone,poisoned} as const
}

type Battle=Parameters<typeof turn>[1]
type Series={humanoidOrHybrid?:true,repeatForms?:string[],strikeSwap?:import('./registry.ts').SourceRow['strikeSwap'],followOnHit?:string,differentTargets?:true,previousTarget?:string,breathSwap?:import('./registry.ts').SourceRow['breathSwap'],alternative?:string[],oneHanded?:true,mode?:'melee'|'ranged',distinct?:true,requiredTarget?:string,owner:string,round:number,attacker:string,remaining:(string|readonly string[])[],id:string,step:number}

// One attack action, one or more individually targeted rolls. Persist this
// series with the battle. Interruptions resume against current target state.
export function beginSeries(catalog:Catalog,battle:Battle,context:Parameters<typeof turn>[2],
  attacker:string,action:string,id:string,first?:string,ranged=false,blade?:{drawn:boolean,use:boolean}){
  const row=resolveSource(catalog.index,catalog.rules.edition,action,catalog.load)
  if(row.data.parent!==attacker||!id||id.length>90||(!row.multi&&!row.strike)) throw Error('ACTION_BINDING')
  // Shared strikes leave both sequences available until a distinguishing attack resolves.
  const shared=row.alternateSeries?.some(key=>row.multi?.includes(key))
  const secondary=row.meleeSequence==='alternative'?ranged:!shared&&first&&row.alternateSeries?.includes(first)
  const selected=secondary?row.alternateSeries:row.multi
  const series:Series={...(row.humanoidOrHybrid?{humanoidOrHybrid:true as const}:{}),...(row.repeatForms?{repeatForms:row.repeatForms}:{}),...(row.strikeSwap?{strikeSwap:row.strikeSwap}:{}),...(row.followOnHit?{followOnHit:row.followOnHit}:{}),...(row.differentTargets?{differentTargets:true as const}:{}),...(row.breathSwap?{breathSwap:row.breathSwap}:{}),...(shared?{alternative:row.alternateSeries}:{}),...(row.meleeSequence?{mode:secondary?'ranged' as const:'melee' as const}:{}),
    ...(row.meleeSequence==='distinct'?{distinct:true as const}:{}),id,attacker,owner:context.actor,round:battle.round,remaining:selected?.slice()??[action],step:0}
  if(blade!==undefined){
    if(!row.extraBlade||typeof blade.drawn!=='boolean'||typeof blade.use!=='boolean'||blade.use&&!blade.drawn)
      throw Error('BLADE')
    if(blade.drawn) series.oneHanded=true
    if(blade.use) series.remaining.push(row.extraBlade)
  }
  return {state:turn(catalog,battle,context,{kind:'attack'}),series}
}

export function nextStrike(catalog:Catalog,battle:Battle,series:Series,
  intent:Omit<Intent,'attacker'|'id'>&{substitute?:{replace:string,flying?:boolean}},proof?:Proof){
  if(battle.source!==catalog.index.source||battle.round!==series.round||battle.action||
    battle.actors[battle.current].id!==series.owner||!series.remaining.length) throw Error('SERIES')
  if(series.oneHanded&&intent.twoHanded) throw Error('GRIP')
  if(series.differentTargets&&series.previousTarget===intent.target.id) throw Error('SAME_TARGET')
  if(series.requiredTarget&&series.requiredTarget!==intent.target.id) throw Error('FOLLOW_TARGET')
  const swap=intent.substitute
  if(swap&&(!series.strikeSwap||series.strikeSwap.action!==intent.action||
      series.strikeSwap.flying&&swap.flying!==true)) throw Error('STRIKE_SWAP')
  const spent=swap?swap.replace:intent.action
  const position=series.remaining.findIndex(slot=>typeof slot==='string'?
    slot===spent:slot.includes(spent))
  const alternate=series.alternative?.indexOf(spent)??-1
  if(position<0&&alternate<0||series.mode&&!!intent.ranged!==(series.mode==='ranged')) throw Error('ACTION_BINDING')
  if(series.humanoidOrHybrid&&intent.form!=='Humanoid'&&intent.form!=='Hybrid') throw Error('SERIES_FORM')
  if(series.repeatForms&&!series.repeatForms.includes(intent.form!)) throw Error('SERIES_FORM')
  const result=strike(catalog,{...intent,round:battle.round,attacker:series.attacker,id:series.id+'/'+series.step},proof)
  if(result.kind==='attack'||result.kind==='damage') return {result,series}
  const remaining=position<0?series.alternative!.slice():series.remaining.slice()
  remaining.splice(position<0?alternate:position,1)
  const alternative=position>=0&&alternate>=0?series.alternative!.slice():undefined
  alternative?.splice(alternate,1)
  if(series.repeatForms) remaining.fill(intent.action)
  if(series.distinct) for(const [i,slot] of remaining.entries()){
    if(typeof slot==='string') throw Error('DISTINCT_SLOT')
    remaining[i]=slot.filter(id=>id!==intent.action)
  }
  if(swap){
    const next={...series,remaining,alternative,step:series.step+1}
    delete next.strikeSwap
    return {result,series:next}
  }
  if(series.followOnHit&&result.kind==='hit'){
    remaining.push(series.followOnHit)
    const next={...series,remaining,requiredTarget:intent.target.id,step:series.step+1}
    delete next.followOnHit
    return {result,series:next}
  }
  return {result,series:{...series,...(series.differentTargets?{previousTarget:intent.target.id}:{}),remaining,alternative,step:series.step+1}}
}

// Halve one hit before applying type defenses. When more than one component
// is odd, the scenario assigns the otherwise ambiguous residual points.
export function halveAttack(amounts:readonly number[],roundUp:readonly number[]){
  bounded(amounts.length,1,16)
  bounded(roundUp.length,0,amounts.length)
  const odd=amounts.filter(n=>bounded(n,0,2147483647)%2===1).length
  const chosen=new Set(roundUp)
  if(chosen.size!==roundUp.length||chosen.size!==Math.floor(odd/2)||
    roundUp.some(i=>amounts[bounded(i,0,amounts.length-1)]%2!==1)) throw Error('ROUNDING')
  return amounts.map((n,i)=>Math.floor(n/2)+Number(chosen.has(i)))
}

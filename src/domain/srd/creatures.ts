import {validateHealth,type Health} from './vitality.ts'
import type {Damage,Defense,Trait} from './registry.ts'
import {bounded,resolveSource,damageTypes} from './registry.ts'
import type {character} from './character.ts'
import {monsterHP} from './challenge.ts'
import type {Test,Evidence} from './rules.ts'
import {execute} from './rules.ts'

type Catalog=Parameters<typeof character>[0]
type Input=Parameters<typeof monsterHP>[4]|{kind:'avatar',summonerMaximum:number}|
  {kind:'summoned',rank:number}|{kind:'object',size:'Tiny'|'Small'|'Medium'|'Large'|'Huge'}

function stats(catalog:Catalog,id:string){
  const {index,load,rules}=catalog
  const row=resolveSource(index,rules.edition,id,load)
  if(index.source!==rules.source||!row.creature) throw Error('CREATURE')
  return row.creature
}

export function creatureHP(catalog:Catalog,id:string,choice:Input){
  const {hp}=stats(catalog,id)
  if(hp.kind==='fixed'&&(choice.kind==='roll'||choice.kind==='average')){
    const {index,rules,load}=catalog
    const row=resolveSource(index,rules.edition,id,load)
    const constitution=(row.data.abilities as {Con:{score:number}}).Con.score
    const result=monsterHP(catalog,hp.size,hp.count,constitution,choice)
    if(choice.kind==='average'&&result.hp!==hp.average) throw Error('HP_BINDING')
    if(result.hp!==undefined&&result.hp<1) throw Error('HP_REVIEW')
    return result
  }
  if(hp.kind==='object'&&choice.kind==='object'){
    if(!['Tiny','Small','Medium','Large','Huge'].includes(choice.size)) throw Error('SIZE')
    return {hp:choice.size==='Large'?20:choice.size==='Huge'?40:10}
  }
  if(hp.kind==='avatar'&&choice.kind==='avatar')
    return {hp:Math.floor(bounded(choice.summonerMaximum,1,2147483647)/2)}
  if(hp.kind==='summoned'&&choice.kind==='summoned')
    return {hp:hp.base+hp.perLevel*(bounded(choice.rank,hp.minimum,9)-hp.minimum)}
  throw Error('HP_CONTEXT')
}

export function creatureInitiative(catalog:Catalog,id:string,mode:'modifier'|'score'){
  const record=stats(catalog,id)
  if(mode==='modifier') return record.initiative
  if(mode!=='score'||record.score===null) throw Error('NO_PRINTED_SCORE')
  return record.score
}

export function bloodiedEdge(c:Catalog,id:string,health:Health|undefined,roll:'melee'|'ranged'|'save'){
  const entry=trait(c,id,'bloodied')
  if(entry?.kind!=='bloodied'||roll==='save'&&entry.scope!=='attackSave'||roll==='ranged'&&entry.scope==='melee') return false
  if(!health) throw Error('BLOODIED_HEALTH')
  validateHealth(health)
  return health.hp<=Math.floor(health.maximum/2)
}

export function creatureSave(catalog:Catalog,id:string,ability:'Str'|'Dex'|'Con'|'Int'|'Wis'|'Cha',
  test:Omit<Test,'op'|'purpose'|'modifier'>&{health?:Health,magical:boolean,spell?:boolean,illusion?:boolean,against?:'Frightened'|'Charmed'|'Prone'|'Poison'|'Paralyzed'},evidence?:Evidence,bonus=0){
  const modifier=stats(catalog,id).saves[ability]
  if(typeof modifier!=='number') throw Error('SAVE_REVIEW')
  const edge=trait(catalog,id,'saveEdge')
  const rule=edge?.kind==='saveEdge'?edge.against:undefined
  const spell=required(test.spell??false)
  const illusion=required(test.illusion??false)
  const magical=required(test.magical)||spell
  const advantage=bloodiedEdge(catalog,id,test.health,'save')||required(test.advantage)||magical&&Boolean(trait(catalog,id,'magic'))||
    rule==='resilience'&&(spell||illusion||test.against==='Poison'||test.against==='Charmed'||test.against==='Paralyzed')||
    rule==='cunning'&&magical&&['Wis','Int','Cha'].includes(ability)||
    rule==='footing'&&test.against==='Prone'&&(ability==='Str'||ability==='Dex')||
    rule==='devotion'&&test.against==='Charmed'||
    (rule==='devotion'||rule==='brave')&&test.against==='Frightened'
  return execute(catalog.rules,catalog.index.edition,{...test,op:'d20',purpose:'save',modifier:modifier+bounded(bonus,0,12),advantage},evidence)
}

// Source-defined sense ranges only. Actual perception still requires geometry,
// sensory obstructions, target traits and any applicable special features.
export function senses(catalog:Catalog,id:string,context:{deafened:boolean,ratForm:boolean}){
  if(typeof context.deafened!=='boolean'||typeof context.ratForm!=='boolean') throw Error('SENSE_CONTEXT')
  const s=stats(catalog,id).senses
  return {passive:s.passive,blindsight:context.deafened?(trait(catalog,id,'echo')?0:s.deafenedRange??s.blindsight):s.blindsight,
    blindBeyond:s.blindBeyond,darkvision:s.ratOnly&&!context.ratForm?0:s.darkvision,
    magicalDarkness:s.magicalDarkness||!!trait(catalog,id,'devil'),truesight:s.truesight,tremorsense:s.tremorsense}
}

export function creatureSkill(catalog:Catalog,id:string,skill:string,light:'bright'|'dim'|'dark',
  test:Omit<Test,'op'|'purpose'|'modifier'>&{athleticsGear?:5,sunlight?:boolean,hidingInRock?:boolean,hidingInSnow?:boolean,underwater?:boolean,reliesOn:readonly ('sight'|'hearing'|'smell')[]},evidence?:Evidence){
  const {index,load,rules}=catalog
  const record=stats(catalog,id)
  const check=resolveSource(index,rules.edition,skill,load)
  if(check.category!=='skill'||!['bright','dim','dark'].includes(light)) throw Error('SKILL')
  const abilities=resolveSource(index,rules.edition,id,load).data.abilities as Record<string,{modifier:number}>
  const base=abilities[String(check.data.ability).slice(0,3)].modifier
  const trained=record.skills[skill]
  if(test.athleticsGear!==undefined&&(test.athleticsGear!==5||index.progression['travel:Athletics']?.[0]!==skill)) throw Error('SKILL_GEAR')
  const modifier=((light==='bright'?undefined:trained?.lowLight)??trained?.bonus??base)+(test.athleticsGear??0)
  const keen=trait(catalog,id,'keen')
  bounded(test.reliesOn.length,0,3)
  const terrain=record.traits
  const hidden=skill===index.progression['skillTest:Stealth'][0]&&(
    !!terrain.stone&&required(test.hidingInRock)||!!terrain.snow&&required(test.hidingInSnow)||
    !!terrain.underwater&&required(test.underwater))
  const disadvantage=required(test.disadvantage)||sunPenalty(catalog,id,test.sunlight,
    skill===index.progression['skillTest:Perception'][0]&&test.reliesOn.includes('sight')?'visual':'other',light==='bright')
  const advantage=required(test.advantage)||hidden||Boolean(skill===index.progression['skillTest:Perception'][0]&&keen?.kind==='keen'&&
    test.reliesOn.some(s=>keen.senses.includes(s)))
  return execute(rules,index.edition,{...test,op:'d20',purpose:'ability',modifier,advantage,disadvantage},evidence)
}

type Source={
  magic:boolean,attack:boolean,weapon:boolean,silvered:boolean,adamantine:boolean,
  good:boolean,blessed:boolean,spell:boolean,stoneskin?:boolean,mindBlank?:boolean,
  origin?:'Acid'|'Cold'|'Fire'|'Lightning'|'Poison'
}

function required(value:boolean|undefined){
  if(typeof value!=='boolean') throw Error('DEFENSE_CONTEXT')
  return value
}
function applies(rule:Defense,damage:Damage,context:Source){
  if(rule.types.includes('origin')){
    if(!context.origin||!['Acid','Cold','Fire','Lightning','Poison'].includes(context.origin))
      throw Error('ORIGIN')
    return damage===context.origin
  }
  if(rule.types.includes('spell')) return required(context.spell)
  if(!rule.types.includes(damage)) return false
  switch(rule.when){
    case 'always':return true
    case 'mindBlank':return required(context.mindBlank)
    case 'stoneskin':return !required(context.magic)&&required(context.stoneskin)
    case 'blessed':return required(context.weapon)&&required(context.blessed)
    case 'goodMagic':return required(context.magic)&&required(context.weapon)&&required(context.good)
    case 'nonmagical':return required(context.attack)&&!required(context.magic)
    case 'notSilvered':return required(context.attack)&&!required(context.magic)&&!required(context.silvered)
    case 'notAdamantine':return required(context.attack)&&!required(context.magic)&&!required(context.adamantine)
    default:throw Error('DEFENSE')
  }
}

// A single damage component after flat adjustments. Other active sources must
// be combined before halving, never by applying the defense stage twice.
export function creatureDamage(catalog:Catalog,id:string,type:Damage,amount:number,context:Source,
  effects:{immune:boolean,resistant:boolean,vulnerable:boolean}){
  if(!damageTypes.includes(type)) throw Error('DAMAGE_TYPE')
  const flags={...effects}
  for(const entry of stats(catalog,id).defenses){
    if(applies(entry,type,context)) flags[entry.effect]=true
  }
  return execute(catalog.rules,catalog.index.edition,{...flags,op:'defenses',damage:amount}) as number
}

export function conditionImmune(catalog:Catalog,id:string,condition:string,
  context:{mindBlank?:boolean,fromMaster?:boolean}){
  const row=resolveSource(catalog.index,catalog.rules.edition,condition,catalog.load)
  if(row.category!=='condition') throw Error('CONDITION')
  switch(stats(catalog,id).conditionImmunity[condition]){
    case undefined:return false
    case 'always':return true
    case 'mindBlank':return required(context.mindBlank)
    case 'exceptMaster':return !required(context.fromMaster)
    default:throw Error('IMMUNITY')
  }
}

type Form={body?:'normal'|'animal'|'hybrid',prone?:boolean,mageArmor?:boolean,barkskin?:boolean,
  rank?:number,wasp?:boolean,choice?:'fly'|'climb'}
export function creatureProfile(catalog:Catalog,id:string,context:Form){
  const {movement:m,ac,hp}=stats(catalog,id)
  const rank=hp.kind==='summoned'?bounded(context.rank!,hp.minimum,9):0
  let armor=ac.base+(ac.spell?rank:0)
  if(m.animal&&!['normal','animal','hybrid'].includes(context.body!)) throw Error('FORM')
  if(ac.alternative){
    const {when,value}=ac.alternative
    const active=when==='changed'?context.body!=='normal':
      required(when==='mage armor'?context.mageArmor:context[when])
    if(active) armor=value
  }
  const animal=m.animal&&(context.body==='animal'||m.animal.hybrid&&context.body==='hybrid')?m.animal:null
  const speed={walk:animal?.walk??m.walk,climb:animal?.climb??m.climb,swim:m.swim,burrow:m.burrow,fly:m.fly,hover:m.hover}
  if(m.flight==='choice'){
    if(context.choice==='climb'){speed.climb=m.fly;speed.fly=0}
    else if(context.choice!=='fly') throw Error('CHOICE')
  }
  if(m.flight==='wasp'&&!required(context.wasp)||m.flight==='level4'&&rank<4) speed.fly=0
  return {armor,speed}
}

function trait(catalog:Catalog,id:string,kind:Trait['kind']){
  const key=stats(catalog,id).traits[kind]
  if((kind==='reactive'||kind==='regeneration')&&catalog.index.passive[kind][id]!==key)
    throw Error('TRAIT_BINDING')
  if(!key) return
  const row=resolveSource(catalog.index,catalog.rules.edition,key,catalog.load)
  if(row.data.parent!==id||row.trait?.kind!==kind) throw Error('TRAIT_BINDING')
  return row.trait
}

export function packAdvantage(catalog:Catalog,id:string,allies:readonly {distanceToTarget:number,incapacitated:boolean}[]){
  bounded(allies.length,0,255)
  return Boolean(trait(catalog,id,'pack'))&&allies.some(a=>bounded(a.distanceToTarget,0,2147483647)<=5&&!required(a.incapacitated))
}

// Pass the day and uses from the same authoritative encounter clock. A move
// between lair and non-lair never resets the spent count.
export function legendarySave(catalog:Catalog,id:string,save:{success:boolean},inLair:boolean,
  pool:{day:number,spent:number},day:number,elect:boolean){
  const entry=trait(catalog,id,'legendary')
  if(entry?.kind!=='legendary') throw Error('NO_LEGENDARY')
  const maximum=required(inLair)?entry.lair:entry.daily
  bounded(day,bounded(pool.day,0,2147483647),2147483647)
  const spent=day===pool.day?bounded(pool.spent,0,entry.lair):0
  const available=!required(save.success)&&spent<maximum
  if(required(elect)&&!available) throw Error('LEGENDARY_UNAVAILABLE')
  return {success:save.success||elect,pool:{day,spent:spent+Number(elect)}}
}

export function spiderClimb(catalog:Catalog,id:string,hasClimbSpeed:boolean){
  const entry=trait(catalog,id,'spider')
  return entry?.kind==='spider'&&(!entry.requiresClimb||required(hasClimbSpeed))
}

// Return only explicit trait overrides. A creature without a matching trait
// still needs its ordinary respiration rules and other active effects.
export function breathing(catalog:Catalog,id:string,medium:'air'|'water'){
  if(!['air','water'].includes(medium)) throw Error('MEDIUM')
  const amphibious=trait(catalog,id,'amphibious')
  const water=trait(catalog,id,'water')
  const hold=trait(catalog,id,'breath')
  const canBreathe=amphibious?true:water?medium==='water':null
  const holdMinutes=hold?.kind==='breath'?hold.minutes:
    water?.kind==='water'&&medium==='air'?water.outsideMinutes:null
  return {canBreathe,holdMinutes}
}

export function elementalOverlap(c:Catalog,id:string,relation:'ally'|'neutral'|'hostile'){
  const traits=stats(c,id).traits
  return !!traits.fireForm&&(c.index.edition==='2024'||relation==='hostile')||
    !!traits.waterForm&&relation==='hostile'
}

export function fireForm(c:Catalog,id:string){
  return !!trait(c,id,'fireForm')
}

export function agile(c:Catalog,id:string){
  return !!trait(c,id,'agile')
}

export function detectsLie(c:Catalog,id:string){
  return !!trait(c,id,'awareness')
}

export function flyby(c:Catalog,id:string){
  return !!trait(c,id,'flyby')
}

export function strikeTraits(c:Catalog,id:string,source:Source,objectOrStructure:boolean){
  const enchanted=source.attack&&source.weapon&&!!trait(c,id,'enchanted')
  return {source:enchanted?{...source,magic:true}:source,
    multiplier:objectOrStructure&&trait(c,id,'siege')?2:1}
}

export function evade(c:Catalog,id:string,incapacitated:boolean){
  const entry=trait(c,id,'evasion')
  return entry?.kind==='evasion'&&(!entry.requiresCapacity||!required(incapacitated))
}

export function jumpCost(c:Catalog,id:string,mode:'bonus'|'running',feet:number,run:number){
  const entry=trait(c,id,'jump')
  if(entry?.kind!=='jump'||entry.mode!==mode||feet>entry.range||mode==='running'&&run<entry.cost)
    throw Error('LEAP')
  return mode==='bonus'?entry.cost:feet
}

export function standingLeap(c:Catalog,id:string,direction:'long'|'high'){
  const spec=trait(c,id,'leap')
  if(spec?.kind!=='leap'||!['long','high'].includes(direction)) throw Error('LEAP')
  return spec[direction]
}

// Only web contact supplies location. It never grants sight.
export function webContact(c:Catalog,id:string,sameWeb:boolean){
  const spec=trait(c,id,'web')
  const locates=spec?.kind==='web'&&spec.locates||!!trait(c,id,'webSense')
  return {unimpeded:spec?.kind==='web',located:locates&&required(sameWeb)}
}

export function bloodFrenzy(c:Catalog,id:string,ranged:boolean,hp:number,maximum:number){
  const spec=trait(c,id,'frenzy')
  return spec?.kind==='frenzy'&&(!spec.meleeOnly||!ranged)&&hp<maximum
}

export function iceWalk(c:Catalog,id:string){
  return !!trait(c,id,'ice')
}

export function amorphousPassage(c:Catalog,id:string,inches:number){
  if(!Number.isFinite(inches)||inches<0) throw Error('CLEARANCE')
  return inches>=1&&(!!trait(c,id,'amorphous')||fireForm(c,id)||!!trait(c,id,'waterForm'))
}

export function parryBonus(c:Catalog,id:string,held:'melee'|'other',visible:boolean){
  const spec=trait(c,id,'parry')
  if(spec?.kind!=='parry'||!['melee','other'].includes(held)||
    c.index.edition==='2014'&&(!visible||held!=='melee')) throw Error('PARRY')
  return spec.bonus
}

export function reactive(c:Catalog,id:string){
  return !!trait(c,id,'reactive')
}

// Sunlight is a world fact, separate from ordinary bright light.
export function sunPenalty(c:Catalog,id:string,sunlight:boolean|undefined,mode:'attack'|'visual'|'other',bright?:boolean){
  const traits=stats(c,id).traits
  if(!traits.bright&&!traits.sun) return false
  const spec=trait(c,id,traits.bright?'bright':'sun')
  if(spec?.kind==='bright') return (mode==='attack'||mode==='visual'&&spec.visual)&&required(bright)
  return spec?.kind==='sun'&&(spec.allChecks||mode!=='other')&&required(sunlight)
}

export function appearance(c:Catalog,id:string,state:{moving:boolean,flying:boolean,exposed:boolean}){
  const spec=trait(c,id,'appearance')
  if(spec?.kind!=='appearance'||required(state.moving)||spec.except&&required(state[spec.except])) return null
  return spec.form
}

export function illumination(c:Catalog,id:string,feet:number){
  if(!Number.isFinite(feet)||feet<0) throw Error('DISTANCE')
  const spec=trait(c,id,'illumination')
  if(spec?.kind!=='illumination'||feet>spec.bright+spec.dim) return null
  return feet<=spec.bright?'bright':'dim'
}

// The world checks the opening against the individual member's shape.
export function swarmMember(c:Catalog,id:string){
  const entry=trait(c,id,'swarm')
  return entry?.kind==='swarm'?entry.member:null
}

export function relentless(c:Catalog,id:string){
  const entry=trait(c,id,'relentless')
  return entry?.kind==='relentless'?entry.threshold:0
}

export function regeneration(c:Catalog,id:string){
  const entry=trait(c,id,'regeneration')
  if(entry?.kind==='regeneration') return entry
}

export function incorporeal(c:Catalog,id:string){
  return !!trait(c,id,'incorporeal')
}

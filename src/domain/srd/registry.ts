// Domain contract. No PDF, filesystem, network or ambient random source.
export type Edition = '2014'|'2024'
export const editions = {
  '2014': {edition:'5.1', revision:'slice-1'},
  '2024': {edition:'5.2.1', revision:'slice-1'}
} as const
export type Level = {level:number,xp:number,bonus:number}
export type Declaration =
  | {op:'ability', modifiers:number[]}
  | {op:'advancement', levels:Level[]}
  | {op:'d20'|'defenses'|'vitality'|'damageDice'|'deathSave'|'exhaustion'|'restoreDice'}
export type Operation = Declaration['op']
export type RecordBase = {
  id:string, edition:Edition, revision:string, source:string, page:number, line:number,
  category:string, name:string, aliases:string[], dependencies:string[], events:string[],
  tests:string[], attribution:string
}
export type Entry = RecordBase & (
  | {capability:'deterministic', rule:Declaration}
  | {capability:'descriptive', content:string, reason:string}
)
export type Index = Record<string,string[]>
export type Artifact = {
  edition:Edition, revision:string, source:string, attribution:string,
  records:Entry[], primary:Record<string,number>, category:Index, names:Index,
  dependencies:Index, reverse:Index, events:Index, progression:Index, operations:Index
}

export function bounded(value:number, min:number, max:number) {
  if (!Number.isSafeInteger(value)||value<min||value>max) throw Error('RANGE')
  return value
}
export function lookup(data:Artifact,edition:Edition,id:string) {
  if (edition!==data.edition||data.revision!==editions[edition].edition) throw Error('EDITION')
  if (!Object.hasOwn(data.primary,id)) throw Error('UNKNOWN_ID')
  const record=data.records[data.primary[id]]
  if (record.id!==id||record.edition!==edition||record.source!==data.source) throw Error('BINDING')
  return record
}
export function affected(data:Artifact,edition:Edition,event:string) {
  if (data.edition!==edition) throw Error('EDITION')
  const ids=new Set<string>(Object.hasOwn(data.events,event)?data.events[event]:[])
  for (const id of ids) {
    lookup(data,edition,id)
    for (const dependent of data.reverse[id]??[]) ids.add(dependent)
  }
  return [...ids]
}

// Source spans are review data. Execution can resolve only trusted Declaration bindings.
export const damageTypes=['Acid','Bludgeoning','Cold','Fire','Force','Lightning','Necrotic','Piercing',
  'Poison','Psychic','Radiant','Slashing','Thunder'] as const
export type Damage=typeof damageTypes[number]
export type Defense={
  effect:'immune'|'resistant'|'vulnerable'
  types:(Damage|'spell'|'origin')[]
  when:'always'|'nonmagical'|'notSilvered'|'notAdamantine'|'stoneskin'|'blessed'|'goodMagic'|'mindBlank'
}
export type Trait=
  | {kind:'rebuild',anchor:'heart'|'phylactery'|'Far Realm',dice:0|1|5}
  | {kind:'hellish',bless:string,water:string}
  | {kind:'undeadReturn',ac:17,hp:10,size:'Tiny'}
  | {kind:'naga',spell:string,prevent:'Wish'|'Dispel Evil and Good'}
  | {kind:'restoration',home:'Abyss'|'Nine Hells'|'Mount Celestia',remains:'ichor'|'sulfurous smoke'|'none'}
  | {kind:'magic'|'pack'|'amphibious'|'flyby'|'siege'|'enchanted'}
  | {kind:'saveEdge',against:'brave'|'devotion'|'footing'|'cunning'|'resilience'}
  | {kind:'jump',mode:'running'|'bonus',range:number,cost:number}
  | {kind:'evasion',requiresCapacity:boolean}
  | {kind:'waterForm'|'glide'|'tunnel'}
  | {kind:'absorb',damage:'Acid'|'Lightning'|'Fire'}
  | {kind:'waterHarm',roll:boolean}
  | {kind:'fireForm',count:1,sides:10,legacy:boolean}
  | {kind:'heated',count:1|2|3,sides:6|10,aura:boolean}
  | {kind:'fireAura',radius:5|10,count:1|2|3,sides:6|8|10,choose:boolean,conscious:boolean,ignite:boolean}
  | {kind:'throes',ability:'Dex',radius:30,dc:20,count:9|20,sides:6,damage:'Fire'}
  | {kind:'burst',radius:number,dc:number,ability:'Dex'|'Con',effect:
      {kind:'blind',condition:string}|{kind:'damage',count:number,sides:4|6|8,damage:Damage,ignite:boolean,negate:boolean}}
  | {kind:'bloodied',scope:'melee'|'attack'|'attackSave'}
  | {kind:'freeze'}
  | {kind:'relentless',threshold:number}
  | {kind:'regeneration',mode:'living'|'troll'|'vampire',points:number}
  | {kind:'incorporeal'}
  | {kind:'swarm',member:string}
  | {kind:'illumination',bright:number,dim:number}
  | {kind:'appearance',form:string,except:'flying'|'exposed'|null}
  | {kind:'stone'|'snow'|'underwater'|'agile'|'awareness'}
  | {kind:'rush',cost:'action'|'bonus',mode:'swim'|'aggressive'|'charge'|'burrowCharge',half:boolean}
  | {kind:'evasive',access:'cunning'|'nimble'|'shadow'}
  | {kind:'bright',visual:boolean}
  | {kind:'sun',allChecks:boolean}
  | {kind:'parry',bonus:number}
  | {kind:'reactive'|'devil'|'echo'|'webSense'|'amorphous'|'ice'}
  | {kind:'frenzy',meleeOnly:boolean}
  | {kind:'leap',long:number,high:number}
  | {kind:'web',locates:boolean}
  | {kind:'spider',requiresClimb:boolean}
  | {kind:'water',outsideMinutes:number|null}
  | {kind:'breath',minutes:number}
  | {kind:'legendary',daily:number,lair:number}
  | {kind:'keen',senses:string[]}
export type CreatureStats={
  demon?:true
  traits:Partial<Record<Trait['kind'],string>>
  ac:{base:number,spell:boolean,alternative?:{when:'prone'|'mage armor'|'barkskin'|'changed',value:number}}
  movement:{walk:number,fly:number,climb:number,swim:number,burrow:number,hover:boolean,
    flight?:'wasp'|'level4'|'choice',animal?:{walk:number,climb:number,hybrid:boolean}}
  defenses:Defense[]
  conditionImmunity:Record<string,'always'|'mindBlank'|'exceptMaster'>
  skills:Record<string,{bonus:number,lowLight?:number}>
  senses:{passive:number,blindsight:number,deafenedRange?:number,blindBeyond:boolean,
    darkvision:number,magicalDarkness:boolean,ratOnly:boolean,truesight:number,tremorsense:number}
  hp:{kind:'fixed',size:string,count:number,average:number}|
    {kind:'summoned',base:number,perLevel:number,minimum:number}|
    {kind:'object'}|{kind:'avatar'},
  initiative:number,score:number|null,saves:Record<string,number|null>
}
export const sizes=['Tiny','Small','Medium','Large','Huge','Gargantuan'] as const
export type Strike={
  sameSpace?:true
  poisonRider?:{dc:number,condition:string,repeat:boolean}
  venom?:{negate?:true,condition?:string,dc:number,count:number,sides:4|6|8|10|12}
  twoHanded?:Strike['components'][number]
  spellAttack?:true
  momentum?:true,underwaterFire?:true
  displacement?:{max:typeof sizes[number]|null,feet:number,pull:boolean,fixed:boolean,onFailedSave?:true,strengthContest?:true}
  ignite?:true,ignition?:'all'|'unattended'|'elementalFire'|'magminFire'
  timed?:{phase:'start'|'end',turn:'attacker'|'target'}&(
    {kind:'condition',ids:string[],blocksHealing?:true}|{kind:'marked'|'sapped'|'immobile'|'noReaction'|'slow'})
  spikes?:{capacity:number,source:string}
  formDamage?:{when:'enlarged'|'smallerForm',component:Strike['components'][number]}
  rangedDamage?:Strike['components'][number]
  excludesOwnGrapple?:true
  tripleCritical?:true
  lycanthropy?:{dc:number,animal:'bear'|'boar'|'rat'|'tiger'|'wolf'}
  energyChoice?:true
  recharge?:5|6
  alternateDamage?:{when:'advantage'|'bloodied',extra:boolean,component:Strike['components'][number]}
  followBite?:string
  charge?:{feet:number,legacy?:{source:string,bonus?:string,dc?:number,condition?:string,push?:number},extra?:{count:number,sides:4|6|8},replacement?:Strike['components'][number]}
  diminished?:Strike['components'][number]
  openingRound?:true
  advantageOnHold?:string
  advantageAgainstWounded?:true
  requiresProne?:string
  grapple?:{exclusion?:'tail'|'teleport',escapeDisadvantage?:true,condition:string,restrained?:string,dc:number,max:typeof sizes[number],parts:number}
  prone?:{condition:string}&({kind:'size',max:typeof sizes[number]}|{kind:'save',dc:number,max?:typeof sizes[number]})
  modifier:number,reach:number,creatureOnly:boolean,forms?:string[],range?:{normal:number,long:number},
  components:{heldCount?:number,damage:Damage,amount:number,dice:null|{count:number,sides:4|6|8|10|12|20,modifier:number}}[]
}
export type Cantrip={
  name:'Poison Spray'|'Chill Touch'|'Fire Bolt'|'Shocking Grasp'|'Sacred Flame'|'Ray of Frost'
  range:'touch'|number,mode:'Dexterity'|'Constitution'|'attack'
  sides:6|8|10|12,damage:Damage
}
export type Casting={
  cantrip?:Cantrip
  trigger:'Counterspell'|'Feather Fall'|'Hellish Rebuke'|'Shield'|'Divine Smite'|'Ensnaring Strike'|'Searing Smite'|'Shining Smite'|null
  timing:'action'|'bonus'|'reaction'|'extended'|'growth'
  seconds:number
  ritual:boolean
  verbal:boolean
  somatic:boolean
  material:boolean
  specific:boolean
  consumes:boolean
  concentration:boolean
  level:number
  classes:string[]
}
export type Missile='Arrow'|'Bolt'|'Sling Bullet'|'Firearm Bullet'|'Needle'
export type Shot={normal:number,long:number,loading:boolean,ammunition?:Missile,ranged:boolean,fixed:boolean}
export const masteries=['Cleave','Graze','Nick','Push','Sap','Slow','Topple','Vex'] as const
export type Mastery=typeof masteries[number]
export type WeaponProfile={light:boolean,mastery?:{name:Mastery,id:string},count:number,sides:null|4|6|8|10|12,damage:'Bludgeoning'|'Slashing'|'Piercing',
  versatile?:8|10,heavy:boolean,finesse:boolean,reach:boolean,twoHands:boolean,lance:boolean}
export type SourceRow = {
  shot?:Shot
  ranged?:WeaponProfile
  melee?:WeaponProfile
  recipe?:{currency:'gp'|'sp'|'cp',amount:number,tools:string[]}
  scroll?:{days:number,gp:number}
  tariff?:import('./coins.ts').Tariff
  transport?:import('./transport.ts').Transport
  trap?:{save:[number,number],attack:[number,number]}
  severity?:{Setback:number,Dangerous:number,Deadly:number}
  copper?:number[]
  passage?:{hammockSP:number,cabinGP:number,privateDivisor:number}
  capacity?:{carry:number,haul:number}
  durability?:Record<'fragile'|'resilient',{average:number,count:number,sides:4|6|8|10}>
  quarters?:number[]
  creation?:{cost:number,minimum:number}[]
  casting?:Casting
  chargeAttack?:string
  strike?:Strike
  teleport?:{willingDemonReach?:10,bite?:string,range:number,cost:'action'|'bonus'|'legendary',recharge?:4|5}
  saveHit?:{dc:number,count:number,bonus:number}&(
    {kind:'trample',sides:10}|{kind:'pummel',sides:6}|{kind:'lightning',sides:10})
  glare?:{dc:11,range:30}&({mutual:true}|{mutual:false,recharge:5,threshold:20})
  shape?:{cost:'action'|'bonus',natural:'Tiny'|'Medium'|'Large',reverts:boolean,original:string,changesGlaive:boolean,
    seenOnly:boolean,animalProfile:boolean,losesFlight:boolean,forms:[string,'Tiny'|'Small'|'Medium'|'Large',Record<'walk'|'fly'|'swim'|'climb'|'burrow',number>?][]}
  agility?:true
  holyBurst?:{range:120,radius:20,dc:20}
  legendary?:{cost:number,flash?:'arrival'|'departure',wing?:{radius:number,dc:number,bonus:number,prone:string},skill?:string,attack?:string,move:boolean}
  openingPresence?:string
  presence?:{dc:number,radius:number,condition:string,sightPenalty:boolean}
  slowing?:{dc:number,length:number}
  controlBreath?:{dc:number,length:number,seconds:number,first?:string,condition:string,prone?:string}
  repulsion?:{length:number,dc:number,feet:number,prone?:string}
  breath?:Breath&{requiresFreeJaws?:true,recharge:5|6,steam:boolean,slow:boolean}
  followOnHit?:string
  differentTargets?:true
  humanoidOrHybrid?:true
  repeatForms?:string[]
  strikeSwap?:{action:string,flying:boolean}
  breathSwap?:{action:string,eligible:string[],cost:1|2}
  alternateSeries?:string[]
  extraBlade?:string
  meleeSequence?:'free'|'distinct'|'paired'|'alternative'
  repeat?:{sides:4,attack:string}
  multi?:(string|readonly string[])[]
  creature?:CreatureStats
  trait?:Trait
  id:string, name:string, location:[number,number], span:[number,number],
  category:string, data:Record<string,unknown>
}
export type Armor={timing:{action:'action'|'utilize'}|{don:number,doff:number},kind:'Light'|'Medium'|'Heavy'|'Shield',ac:number,strength:number,stealth:boolean}
export type ItemRule=
  | {kind:'floor',ability:'Strength'|'Constitution'|'Intelligence',score:number}
  | {kind:'belt',scores:number[]}
  | {kind:'study',ability:'Strength'|'Dexterity'|'Constitution'|'Intelligence'|'Wisdom'|'Charisma',raisesLimit:boolean}
  | {kind:'duration',effect:'water'|'climb',seconds:number}
  | {kind:'giant',scores:number[]}
  | {kind:'evasion'}
  | {kind:'resistance',form:'Armor'|'Ring'|'Potion',attune:boolean,options:string[]}
  | {kind:'liquidSurface'}
  | {kind:'minute',range:1,darkvision:boolean}
  | {kind:'thievery',bonus:5}
  | {kind:'eagle',attune:boolean,detailFeet:2}
  | {kind:'elvenCloak',hood:boolean}
  | {kind:'manta',attune:boolean,speed:60}
  | {kind:'aquaticGloves',grantSpeed:boolean,bonus:5}
  | {kind:'swimming',speed:40}
  | {kind:'night',bonus:60}
  | {kind:'silent',movementOnly:boolean}
  | {kind:'slippers'}
  | {kind:'feather'}
  | {kind:'bracers',bonus:2}
  | {kind:'protection',bonus:number}
  | {kind:'potion',doses:{count:number,bonus:number}[]}
export type SpellBinding=
  | {op:'groupHeal',base:number,rank:3|5,sides:4|8,area:'sphere'|'visible'}
  | {op:'word',effect:'stun'|'heal'|'kill'}
  | {op:'massHeal'|'aid'|'stride'|'faith'|'restore'|'touchHeal'|'visibleHeal'|'heal'|'climb'|'blur'|'protection'|'barkskin'|'invisibility'|'darkvision'|'detectInvisible'|'falseLife'|'retreat'|'stabilize'|'wish'}
  | {op:'blast'|'guide'|'wounds'|'sickness'|'scorch'|'mockery'|'missiles'|'berries'|'sensory'|'color'|'splash'|'shatter'|'freeze'|'fireSphere'|'deathSphere'|'fireCone'|'lightningLine'|'wave'}
  | {op:'teleportSelf'|'revive'|'reaction'}
// Parameter payloads stay in their typed source partition or primitive record.
// Contextual source links never imply a mandatory evaluation dependency.
// Keys select structured parameters in the immutable source partition.
// Compound legacy actions can grant more than one operation on the same ID.
export const actionEvents={
  breath:'breath.damage',controlBreath:'breath.control',slowing:'breath.slow',repulsion:'breath.repel',
  shape:'form.change',teleport:'position.teleport',presence:'fear.request',saveHit:'save.attack',
  glare:'glare.request',holyBurst:'burst.holy',legendary:'legendary.request',agility:'agility.request'
} as const satisfies Partial<Record<keyof SourceRow,string>>
export type ActionKey=keyof typeof actionEvents
export const actionKeys=Object.freeze(Object.keys(actionEvents) as ActionKey[])
export function actionSpec<K extends ActionKey>(row:SourceRow,owner:string|undefined,key:K):SourceRow[K]|undefined{
  if(!owner||row.category!=='creaturePart'||row.data.parent!==owner||!Object.hasOwn(actionEvents,key)) return
  return row[key]
}

export const marketEvents=Object.freeze({
  passage:'passage.book',copper:'price.convert',tariff:'service.quote',transport:'transport.quote'
} as const)
export type MarketKey=keyof typeof marketEvents
export const marketKeys=Object.freeze(Object.keys(marketEvents) as MarketKey[])
export function marketSpec<K extends MarketKey>(row:SourceRow,key:K):SourceRow[K]|undefined{
  if(key==='passage') return row.category==='section'?row[key]:undefined
  if(key==='transport'&&row.category==='armor'&&row.transport?.kind==='barding') return row[key]
  if(!Object.hasOwn(marketEvents,key)||row.category!==(key==='copper'?'table':'tableRow')) return
  return row[key]
}

export type Capability={op:`market.${MarketKey}`}|Declaration|SpellBinding|{op:`action.${ActionKey}`}|
  {op:'strike'|'series'|'regeneration'|'reactive'|'recharge'|'magicalCunning'|'eldritchMaster'|'naturalRecovery'|'bardicInspiration'|'fontOfInspiration'|'superiorInspiration'|'pointBuy'|'forecast'|'cantrip'|'planCast'}|
  {op:`trait.${Trait['kind']}`|`item.${ItemRule['kind']}`}
export type SourceIndex = {
  requires:Index,consumers:Index,
  events:Index,
  recharge:Partial<Record<string,{owner:string,threshold:4|5|6}>>,
  passive:Record<'regeneration'|'reactive',Partial<Record<string,string>>>,
  classes:Record<string,{book:boolean,ritual:boolean,half:boolean,pact:boolean,
    ability:'Intelligence'|'Wisdom'|'Charisma',drills:boolean,meleeOnly:boolean}>,
  reviewSpells:Partial<Record<string,true>>,
  styles:Record<string,string>,
  lands:Record<string,string>,
  resistanceTypes:Record<string,Damage>,
  conditionKeys:Record<string,string>,
  tails:Partial<Record<string,true>>,
  spells:Partial<Record<string,SpellBinding>>,
  operations:Index,
  items:Record<string,ItemRule>,
  armor:Record<string,Armor>,
  healing:Record<string,{sides:4|8,base:number,extra:number,mode:'touch'|'visible'}>,
  edition:Edition, revision:string, source:string, attribution:string, rules:string,
  primary:Record<string,string>, category:Index, names:Index, dependencies:Index,
  reverse:Index, progression:Index, pages:string[], citations?:string, findings?:string
}
export type Partition<T>={edition:Edition,source:string,values:T}

// Callers verify the partition digest on cache fill. A miss does not switch editions.
export function resolveSource(index:SourceIndex,edition:Edition,id:string,
  load:(digest:string)=>Partition<Record<string,SourceRow>>) {
  if(index.edition!==edition||index.revision!==editions[edition].edition) throw Error('EDITION')
  if(!Object.hasOwn(index.primary,id)) throw Error('UNKNOWN_ID')
  const part=load(index.primary[id])
  if(part.edition!==edition||part.source!==index.source||part.values[id]?.id!==id) throw Error('BINDING')
  return part.values[id]
}

// Trusted support declarations refine the existing immutable spell tag.
// A mode mismatch cannot route a fixed effect through a rolled heal.
type SupportPolicy={range:'touch'|30|60,visible:boolean,limit:1|3|256|'slot',
  outcome:'roll'|'resolved',delta:'health'|'health-and-effects'|'effects'|'focus-and-effects'}
const support={
  touchHeal:{range:'touch',visible:false,limit:1,outcome:'roll',delta:'health'},
  visibleHeal:{range:60,visible:true,limit:1,outcome:'roll',delta:'health'},
  aid:{range:30,visible:false,limit:3,outcome:'resolved',delta:'health-and-effects'},
  stride:{range:'touch',visible:false,limit:'slot',outcome:'resolved',delta:'effects'},
  faith:{range:60,visible:false,limit:1,outcome:'resolved',delta:'focus-and-effects'},
  restore:{range:'touch',visible:false,limit:1,outcome:'resolved',delta:'effects'},
  massHeal:{range:60,visible:true,limit:256,outcome:'resolved',delta:'health-and-effects'},
  heal:{range:60,visible:true,limit:1,outcome:'resolved',delta:'health-and-effects'}
} as const satisfies Partial<Record<SpellBinding['op'],SupportPolicy>>

export function supportBinding(index:SourceIndex,id:string){
  const op=index.spells[id]?.op
  const dice=index.healing[id]
  if(!op||!Object.hasOwn(support,op)){
    if(dice) throw Error('HEAL_BINDING')
    return
  }
  const key=op as keyof typeof support
  const policy=support[key]
  if(policy.outcome==='roll'?dice?.mode!==(policy.range==='touch'?'touch':'visible'):!!dice)
    throw Error('HEAL_BINDING')
  return {op:key,...policy}
}

export type Breath={
  ability:'Dex'|'Con',dc:number,length:number,width:number|null,
  count:number,sides:4|6|8|10|12,damage:Damage
}

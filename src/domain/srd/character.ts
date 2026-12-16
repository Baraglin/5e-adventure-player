import {bounded,resolveSource} from './registry.ts'
import type {Armor,Artifact,Edition,SourceIndex,Partition,SourceRow} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence,Test} from './rules.ts'

export const abilities=['Strength','Dexterity','Constitution','Intelligence','Wisdom','Charisma'] as const
type Ability=typeof abilities[number]
type Scores=Record<Ability,number>
type Training='none'|'proficient'|'expertise'
type Catalog={index:SourceIndex,rules:Artifact,load:(digest:string)=>Partition<Record<string,SourceRow>>}
type LevelChoice={classId:string,hp:'fixed'|number}
export type Progression={edition:Edition,source:string,scores:Scores,choices:LevelChoice[]}
type ClassStats={classAbilities:Ability[],combination:'any'|'all',hitDie:number,saves:Ability[],levels:string[]}

export function character(catalog:Catalog,edition:Edition) {
  const {index,rules,load}=catalog
  if(index.edition!==edition||rules.edition!==edition||rules.source!==index.source) throw Error('EDITION')
  function get(id:string,kind:string) {
    const row=resolveSource(index,edition,id,load)
    if(row.category!==kind) throw Error('KIND')
    return row
  }
  function modifier(score:number) {
    return execute(rules,edition,{op:'ability',score}) as number
  }
  function checkScores(scores:Scores) {
    if(Object.keys(scores).length!==6) throw Error('SCORES')
    for(const key of abilities) bounded(scores[key],1,30)
  }
  function table(key:string,field:string){
    const ids=index.progression[key]
    if(ids?.length!==1) throw Error('TABLE_BINDING')
    const cells=get(ids[0],'tableRow').data.cells as Record<string,number>
    return bounded(cells[field],0,30)
  }
  function pointBuy(scores:Scores){
    if(edition!=='2024') throw Error('EDITION')
    checkScores(scores)
    const cost=abilities.reduce((sum,key)=>sum+table('cost:'+bounded(scores[key],8,15),'cost'),0)
    return {cost,remaining:bounded(27-cost,0,27)}
  }
  function eligible(id:string,scores:Scores) {
    checkScores(scores)
    const {classAbilities,combination}=get(id,'class').data as ClassStats
    return classAbilities[combination==='any'?'some':'every'](key=>scores[key]>=13)
  }
  function slots(level:number) {
    const ids=index.progression['multiclass:'+bounded(level,1,20)]
    if(ids?.length!==1) throw Error('SLOT_BINDING')
    return [...get(ids[0],'multiclassSlots').data.slots as number[]]
  }
  // Input scores are constant for this progression. Ability changes require a separate history.
  const feature=(key:string)=>index.progression['feature:'+key][0]
  const barbarian=feature('Barbarian:Unarmored Defense')
  const monk=feature('Monk:Unarmored Defense')
  const scales=feature('Sorcerer:Draconic Resilience')
  function derive(state:Progression) {
    const {scores,choices}=state
    if(state.edition!==edition||state.source!==index.source) throw Error('EDITION')
    checkScores(scores)
    if(!Array.isArray(choices)) throw Error('CHOICES')
    const level=bounded(choices.length,1,20)
    const levels=new Map<string,number>()
    const features=new Set<string>()
    const hitDice:Record<number,number>={}
    const con=modifier(scores.Constitution)
    let maximum=0
    const start=get(choices[0].classId,'class').data as ClassStats
    for(const [i,{classId,hp}] of choices.entries()) {
      const cls=get(classId,'class').data as ClassStats
      if(i&&!levels.has(classId)&&(!eligible(classId,scores)||[...levels.keys()].some(id=>!eligible(id,scores))))
        throw Error('MULTICLASS')
      const n=(levels.get(classId)??0)+1
      levels.set(classId,n)
      const row=get(cls.levels[n-1],'classLevel')
      if(row.data.level!==n||row.data.parent!==classId) throw Error('PROGRESSION')
      for(const field of ['featureRefs','subclassRefs'])
        for(const ref of row.data[field] as string[]){
          if(edition==='2014'&&(ref===monk||ref===barbarian)&&(features.has(monk)||features.has(barbarian))) continue
          features.add(ref)
        }
      const die=cls.hitDie
      hitDice[die]=(hitDice[die]??0)+1
      if(!i&&hp!=='fixed') throw Error('FIRST_HP')
      const fixed=edition==='2024'?table((i?'fixed:':'first:')+classId,'base'):i?die/2+1:die
      const gain=hp==='fixed'?fixed:bounded(hp,1,die)
      if(edition==='2014'&&gain+con<1) throw Error('HP_REVIEW')
      maximum+=Math.max(1,gain+con)
    }
    if(features.has(scales)) maximum+=levels.get(index.progression['class:Sorcerer'][0])!
    const bonus=Number(get(start.levels[level-1],'classLevel').data.proficiency)
    let full=0,half=0,casters=0
    let spellSlots:number[]=Array(9).fill(0)
    let pact={level:0,count:0}
    for(const [id,n] of levels){
      const cls=get(id,'class').data as ClassStats
      const {slots9,slots5,pact:count,slotLevel}=get(cls.levels[n-1],'classLevel').data
      if(count!==undefined) pact={count:Number(count),level:parseInt(String(slotLevel),10)}
      if(!slots9&&!slots5) continue
      if(slots5&&edition==='2014'&&n===1) continue
      casters++
      if(slots9) full+=n
      else half+=n
      spellSlots=slots9?[...slots9 as number[]]:[...slots5 as number[],0,0,0,0]
    }
    if(casters>1) spellSlots=slots(full+(edition==='2014'?Math.floor:Math.ceil)(half/2))
    const saves=Object.fromEntries(abilities.map(a=>[a,modifier(scores[a])+(start.saves.includes(a)?bonus:0)]))
    return {level,bonus,maximum,hitDice,saves,features:[...features],levels:Object.fromEntries(levels),spellSlots,pact}
  }
  function skill(state:Progression,id:string,training:Training,alternate?:Ability) {
    const ability=alternate??get(id,'skill').data.ability as Ability
    if(alternate!==undefined) get(id,'skill')
    if(!abilities.includes(ability)||!['none','proficient','expertise'].includes(training)) throw Error('TRAINING')
    const {bonus}=derive(state)
    return modifier(state.scores[ability])+bonus*(training==='none'?0:training==='expertise'?2:1)
  }
  function dexterityTraits(state:Progression,status:{incapacitated:boolean,canSee:boolean,canHear:boolean},visible?:boolean){
    const sheet=derive(state)
    const has=(key:string)=>sheet.features.includes(index.progression['training:'+key][0])
    const danger=has('Barbarian:Danger Sense')&&!status.incapacitated
    if(danger&&edition==='2014'&&status.canSee&&status.canHear&&typeof visible!=='boolean') throw Error('VISIBILITY')
    return {
      advantage:danger&&(edition==='2024'||status.canSee&&status.canHear&&visible===true),
      evasion:(edition==='2014'||!status.incapacitated)&&(has('Monk:Evasion')||has('Rogue:Evasion'))
    }
  }
  function abilityCheck(state:Progression,check:{kind:'skill'|'tool'|'other',proficient:boolean,
    reliable:boolean,jack:boolean},test:Omit<Test,'op'|'purpose'>,proof?:Evidence){
    const sheet=derive(state)
    if(!['skill','tool','other'].includes(check.kind)||
      ![check.jack,check.reliable,check.proficient].every(v=>typeof v==='boolean')) throw Error('CHECK')
    const trained=(key:string)=>sheet.features.includes(index.progression['training:'+key][0])
    if(check.reliable&&(!trained('Rogue:Reliable Talent')||!check.proficient||
      edition==='2024'&&check.kind==='other')) throw Error('RELIABLE')
    if(check.jack&&(!trained('Bard:Jack of All Trades')||check.proficient||
      edition==='2024'&&check.kind!=='skill')) throw Error('JACK')
    const modifier=test.modifier+(check.jack?Math.floor(sheet.bonus/2):0)
    const result=execute(rules,edition,{...test,op:'d20',purpose:'ability',modifier},proof)
    if(!check.reliable||typeof result!=='object'||!('face' in result)) return result
    if(typeof result.face!=='number'||typeof result.total!=='number') throw Error('ABILITY_RESULT')
    if(result.face>=10) return result
    const total=bounded(result.total+10-result.face,-2147483648,2147483647)
    return {...result,original:result.face,face:10,total,success:total>=test.target}
  }
  function skillTest(state:Progression,id:string,training:Training,
    test:Omit<Test,'op'|'modifier'|'purpose'>,evidence?:Evidence,options?:{jack:boolean,reliable:boolean}){
    const modifier=skill(state,id,training)
    if(options) return abilityCheck(state,{...options,kind:'skill',proficient:training!=='none'},{...test,modifier},evidence)
    return execute(rules,edition,{...test,op:'d20',purpose:'ability',modifier},evidence)
  }
  function advance(state:Progression,choice:LevelChoice,xp:number){
    const attained=execute(rules,edition,{op:'advancement',xp}) as {level:number}
    if(attained.level<=state.choices.length) throw Error('XP')
    const next={...state,choices:[...state.choices,choice]}
    derive(next)
    return next
  }
  // Standard base AC only. Alternative formulas and magical bonuses require
  // feature resolution before selecting a final AC.
  function armor(scores:Scores,suit:string|null,shield:string|null,
    training:readonly Armor['kind'][],speed:number,ignoreStrengthPenalty:boolean){
    checkScores(scores)
    bounded(speed,0,2147483647)
    if(typeof ignoreStrengthPenalty!=='boolean') throw Error('SPEED')
    function worn(key:string,isShield:boolean){
      if(!Object.hasOwn(index.armor,key)) throw Error('ARMOR')
      const row=index.armor[key]
      if((row.kind==='Shield')!==isShield) throw Error('ARMOR_SLOT')
      return row
    }
    const body=suit===null?null:worn(suit,false)
    const guard=shield===null?null:worn(shield,true)
    const dex=modifier(scores.Dexterity)
    const untrained=Boolean(body&&!training.includes(body.kind)||
      edition==='2014'&&guard&&!training.includes('Shield'))
    const bonus=guard&&(edition==='2014'||training.includes('Shield'))?guard.ac:0
    const ac=(body?.ac??10)+bonus+(body?.kind==='Heavy'?0:body?.kind==='Medium'?Math.min(2,dex):dex)
    const penalty=body&&scores.Strength<body.strength&&!ignoreStrengthPenalty?10:0
    return {ac,speed:Math.max(0,speed-penalty),stealthDisadvantage:untrained||Boolean(body?.stealth),
      strengthDexterityDisadvantage:untrained,castingBlocked:untrained}
  }
  // The chosen base formula replaces the default. Equipment bonuses apply once.
  function defense(state:Progression,base:string|null,equipment:{
    suit:string|null,shield:string|null,training:readonly Armor['kind'][],speed:number,ignoreStrengthPenalty:boolean
  }){
    const sheet=derive(state)
    const {suit,shield,training,speed,ignoreStrengthPenalty}=equipment
    const result=armor(state.scores,suit,shield,training,speed,ignoreStrengthPenalty)
    if(base===null) return result
    if(suit!==null||!sheet.features.includes(base)||base===monk&&shield!==null) throw Error('AC_BASE')
    let change:number
    if(base===barbarian) change=modifier(state.scores.Constitution)
    else if(base===monk) change=modifier(state.scores.Wisdom)
    else if(base===scales) change=edition==='2014'?3:modifier(state.scores.Charisma)
    else throw Error('AC_BASE')
    return {...result,ac:result.ac+change}
  }
  return {dexterityTraits,abilityCheck,defense,armor,pointBuy,derive,advance,skill,skillTest,eligible,slots}
}

// The caller resolves cast eligibility before committing slot expenditure.
export function spend(capacity:readonly number[],spent:readonly number[],rank:number){
  const i=bounded(rank,1,9)-1
  if(capacity.length!==9||spent.length!==9) throw Error('POOL')
  return Array.from(spent,(n,k)=>bounded(bounded(n,0,4)+Number(k===i),0,bounded(capacity[k],0,4)))
}

export type SlotUse={spell:number[],pact:number}
type Capacity={spellSlots:number[],pact:{count:number,level:number}}
type SlotEvent={kind:'shortRest'|'longRest'}|{kind:'cast',pool:'spell'|'pact',rank:number,spellLevel:number}

export function changeSlots(capacity:Capacity,state:SlotUse,event:SlotEvent):SlotUse {
  const {spellSlots,pact}=capacity
  if(spellSlots.length!==9||state.spell.length!==9) throw Error('POOL')
  const used=Array.from(state.spell,(n,i)=>bounded(n,0,bounded(spellSlots[i],0,4)))
  bounded(state.pact,0,bounded(pact.count,0,4))
  bounded(pact.level,pact.count?1:0,pact.count?5:0)
  switch(event.kind){
    case 'longRest':return {spell:Array(9).fill(0),pact:0}
    case 'shortRest':return {spell:used,pact:0}
    case 'cast':
      bounded(event.rank,bounded(event.spellLevel,1,9),9)
      if(event.pool==='spell') return {spell:spend(spellSlots,used,event.rank),pact:state.pact}
      if(event.pool!=='pact'||event.rank!==pact.level) throw Error('PACT')
      return {spell:used,pact:bounded(state.pact+1,0,pact.count)}
    default:throw Error('EVENT')
  }
}

// The caller supplies the actor's acquired trait ID and elected die. The returned
// replacement is final even when another 1 is rolled. Never mutate the evidence.
export function halflingReroll(catalog:Catalog,trait:string,test:Test,original:Evidence,
  die:number,replacement?:Evidence){
  const {index,rules,load}=catalog
  const {edition}=index
  if(rules.source!==index.source||index.progression['halfling:luck']?.length!==1||
    index.progression['halfling:luck'][0]!==trait||
    resolveSource(index,edition,trait,load).category!=='inlineDefinition') throw Error('TRAIT')
  execute(rules,edition,test,original)
  bounded(die,0,original.faces.length-1)
  if(original.faces[die]!==1) throw Error('REROLL')
  const id=test.id+'/luck/'+die
  if(id.length>128) throw Error('REQUEST')
  if(!replacement) return {edition,id,purpose:test.purpose,sides:20,quantity:1,select:'single'}
  if(replacement.id!==id||replacement.edition!==edition||!Array.isArray(replacement.faces)||
    replacement.faces.length!==1) throw Error('ROLL_BINDING')
  const faces=original.faces.slice()
  faces[die]=bounded(replacement.faces[0],1,20)
  return execute(rules,edition,test,{...original,faces})
}

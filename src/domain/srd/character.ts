import {tableKey} from './tableBinding.ts'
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
export type Progression={styles?:Record<string,string>,startingTrinket?:string,edition:Edition,source:string,scores:Scores,choices:LevelChoice[]}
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
    const cost=abilities.reduce((sum,key)=>sum+table(tableKey(edition,{op:'pointBuy',score:scores[key]}),'cost'),0)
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
  function trinket(id:string,proof?:Evidence){
    if(edition!=='2024'||typeof id!=='string'||!id||id.length>128) throw Error('TRINKET')
    if(!proof) return {kind:'roll' as const,id,edition,purpose:'trinket',sides:[100]}
    if(proof.id!==id||proof.edition!==edition||!Array.isArray(proof.faces)||proof.faces.length!==1)
      throw Error('ROLL_BINDING')
    const face=bounded(proof.faces[0],1,100)
    const ids=index.progression['trinket:'+face]
    if(ids?.length!==1) throw Error('TRINKET')
    const row=get(ids[0],'tableRow')
    const cells=row.data.cells as {roll:number,trinket:string}
    if(cells.roll!==face) throw Error('TRINKET')
    return {kind:'item' as const,row:row.id,size:'Tiny' as const,description:cells.trinket}
  }
  function grantTrinket(state:Progression,id:string,proof:Evidence){
    derive(state)
    if(state.choices.length!==1||state.startingTrinket!==undefined) throw Error('CREATION_GRANT')
    const item=trinket(id,proof)
    if(item.kind!=='item') throw Error('ROLL_BINDING')
    return {state:{...state,startingTrinket:item.row},item}
  }
  function derive(state:Progression) {
    const {scores,choices}=state
    if(state.edition!==edition||state.source!==index.source) throw Error('EDITION')
    checkScores(scores)
    if(!Array.isArray(choices)) throw Error('CHOICES')
    if(state.startingTrinket!==undefined){
      const row=get(state.startingTrinket,'tableRow')
      const face=(row.data.cells as {roll:number}).roll
      if(edition!=='2024'||index.progression['trinket:'+face]?.[0]!==row.id) throw Error('TRINKET')
    }
    const level=bounded(choices.length,1,20)
    const levels=new Map<string,number>()
    const features=new Set<string>()
    const hitDice:Record<number,number>={}
    const con=modifier(scores.Constitution)
    let maximum=0,monkSpeed=0,discipline=0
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
      if(row.data.movement&&row.data.movement!=='—'){
        monkSpeed=bounded(parseInt(String(row.data.movement)),10,30)
        discipline=bounded(Number(row.data.ki??row.data.focus),2,20)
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
    const acquired=(name:string)=>features.has(index.progression['passive:'+name][0])
    const proficient=new Set(start.saves)
    if(acquired('Slippery Mind')){
      proficient.add('Wisdom')
      if(edition==='2024') proficient.add('Charisma')
    }
    if(acquired(edition==='2014'?'Diamond Soul':'Disciplined Survivor'))
      for(const ability of abilities) proficient.add(ability)
    const styles=new Set<string>()
    if(state.styles){
      const picks=Object.entries(state.styles)
      bounded(picks.length,0,4)
      for(const [feature,id] of picks){
        if(!index.progression['style:feature'].includes(feature)||!features.has(feature)) throw Error('STYLE_FEATURE')
        const style=get(id,edition==='2014'?'classSection':'feat')
        if(!index.progression['style:'+index.styles[id]]?.includes(id)||styles.has(index.styles[id])||
          edition==='2014'&&get(feature,'classSection').data.owner!==style.data.owner) throw Error('STYLE')
        styles.add(index.styles[id])
      }
    }
    const saves=Object.fromEntries(abilities.map(a=>[a,modifier(scores[a])+(proficient.has(a)?bonus:0)]))
    const critical=features.has(index.progression['champion:Superior Critical'][0])?18:
      features.has(index.progression['champion:Improved Critical'][0])?19:20
    return {level,bonus,maximum,hitDice,saves,critical,styles:[...styles],monkSpeed,discipline,features:[...features],levels:Object.fromEntries(levels),spellSlots,pact}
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
    test:Omit<Test,'op'|'modifier'|'purpose'>,evidence?:Evidence,options?:{jack:boolean,reliable:boolean,athleticsGear?:5,thievery?:5}){
    if(options?.athleticsGear!==undefined&&(options.athleticsGear!==5||index.progression['travel:Athletics']?.[0]!==id)||
      options?.thievery!==undefined&&(options.thievery!==5||edition!=='2024'||index.progression['travel:Sleight of Hand']?.[0]!==id)) throw Error('SKILL_GEAR')
    const modifier=skill(state,id,training)+(options?.athleticsGear??options?.thievery??0)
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
    const acquired=(name:string)=>sheet.features.includes(index.progression['passive:'+name][0])
    const fast=acquired('Fast Movement')&&(suit===null||index.armor[suit]?.kind!=='Heavy')
    const unarmored=suit===null&&shield===null&&acquired('Unarmored Movement')
    const adjusted=speed+Number(fast)*10+(unarmored?sheet.monkSpeed:0)
    const result={...armor(state.scores,suit,shield,training,adjusted,ignoreStrengthPenalty),
      surfaces:unarmored&&(edition==='2024'?acquired('Acrobatic Movement'):sheet.levels[index.progression['class:Monk'][0]]>=9)}
    if(suit!==null&&sheet.styles.includes('Defense')) result.ac++
    if(base===null) return result
    if(suit!==null||!sheet.features.includes(base)||base===monk&&shield!==null) throw Error('AC_BASE')
    let change:number
    if(base===barbarian) change=modifier(state.scores.Constitution)
    else if(base===monk) change=modifier(state.scores.Wisdom)
    else if(base===scales) change=edition==='2014'?3:modifier(state.scores.Charisma)
    else throw Error('AC_BASE')
    return {...result,ac:result.ac+change}
  }
  // The caller supplies uninterrupted elapsed time or the action already spent by the turn owner.
  function changeArmor(state:Progression,equipment:Parameters<typeof defense>[2],base:string|null,
    key:string,mode:'don'|'doff',payment:{seconds:number,assisted:boolean}|{action:'action'|'utilize'}){
    if(!Object.hasOwn(index.armor,key)||!['don','doff'].includes(mode)) throw Error('ARMOR')
    const {timing,kind}=index.armor[key]
    const slot=kind==='Shield'?'shield':'suit'
    if(equipment[slot]!== (mode==='don'?null:key)) throw Error('ARMOR_SLOT')
    if('action' in timing){
      if(!('action' in payment)||payment.action!==timing.action) throw Error('ARMOR_ACTION')
    }else{
      if(!('seconds' in payment)||typeof payment.assisted!=='boolean') throw Error('ARMOR_TIME')
      const half=edition==='2014'&&mode==='doff'&&payment.assisted
      const required=timing[mode]/(half?2:1)
      if(bounded(payment.seconds,0,2147483647)<required) throw Error('ARMOR_TIME')
    }
    const worn={...equipment,[slot]:mode==='don'?key:null}
    return {equipment:worn,defense:defense(state,base,worn)}
  }
  return {trinket,grantTrinket,changeArmor,dexterityTraits,abilityCheck,defense,armor,pointBuy,derive,advance,skill,skillTest,eligible,slots}
}

// The caller resolves cast eligibility before committing slot expenditure.
export function spend(capacity:readonly number[],spent:readonly number[],rank:number){
  const i=bounded(rank,1,9)-1
  if(capacity.length!==9||spent.length!==9) throw Error('POOL')
  return Array.from(spent,(n,k)=>bounded(bounded(n,0,4)+Number(k===i),0,bounded(capacity[k],0,4)))
}

export type SlotUse={spell:number[],pact:number,created?:number[]}
type Capacity={spellSlots:number[],pact:{count:number,level:number}}
type SlotEvent={kind:'recoverPact',count:number}|{kind:'shortRest'|'longRest'}|{kind:'cast',pool:'spell'|'pact'|'created',rank:number,spellLevel:number}

export function changeSlots(capacity:Capacity,state:SlotUse,event:SlotEvent):SlotUse {
  const {spellSlots,pact}=capacity
  if(spellSlots.length!==9||state.spell.length!==9) throw Error('POOL')
  const used=Array.from(state.spell,(n,i)=>bounded(n,0,bounded(spellSlots[i],0,4)))
  bounded(state.pact,0,bounded(pact.count,0,4))
  bounded(pact.level,pact.count?1:0,pact.count?5:0)
  if(state.created&&state.created.length!==5) throw Error('CREATED_SLOTS')
  const extra=state.created?{created:Array.from(state.created,v=>bounded(v,0,2147483647))}:{}
  switch(event.kind){
    case 'recoverPact':return {...extra,spell:used,pact:state.pact-bounded(event.count,1,state.pact)}
    case 'longRest':return {spell:Array(9).fill(0),pact:0}
    case 'shortRest':return {...extra,spell:used,pact:0}
    case 'cast':
      bounded(event.rank,bounded(event.spellLevel,1,9),9)
      if(event.pool==='created'){
        if(!extra.created?.[event.rank-1]) throw Error('CREATED_SLOTS')
        extra.created[event.rank-1]--
        return {...extra,spell:used,pact:state.pact}
      }
      if(event.pool==='spell') return {...extra,spell:spend(spellSlots,used,event.rank),pact:state.pact}
      if(event.pool!=='pact'||event.rank!==pact.level) throw Error('PACT')
      return {...extra,spell:used,pact:bounded(state.pact+1,0,pact.count)}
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

// The SRD has one subclass per class. Expanded choices are eligible for
// learning only. They never enter the automatically prepared repertoire.
export function subclassSpells(c:Catalog,state:Progression,classId:string,land?:string){
  const {index,load}=c
  const get=(id:string)=>resolveSource(index,state.edition,id,load)
  const sheet=character(c,state.edition).derive(state)
  const level=sheet.levels[classId]
  if(!level||get(classId).category!=='class') throw Error('CLASS')
  const lands=index.progression['land:'+classId]
  if(lands&&(level>=3&&land===undefined||land!==undefined&&!lands.includes(land))) throw Error('LAND')
  const rows=index.progression['grant:'+classId+':'+(lands&&land?index.lands[land]:'')]??[]
  const prepared=new Set<string>(),expanded=new Set<string>()
  for(const id of rows){
    const row=get(id)
    const cells=row.data.cells as {threshold:number,spells:string[],mode:'expanded'|'prepared'}
    const limit=cells.mode==='expanded'?sheet.pact.level:level
    if(limit<cells.threshold) continue
    for(const spell of cells.spells) (cells.mode==='expanded'?expanded:prepared).add(spell)
  }
  return {prepared,expanded}
}

// Limits use the chosen class's own progression, even when multiclass
// spell slots permit upcasting a lower-level spell.
export function spellTraining(c:Catalog,state:Progression,classId:string,land?:string){
  const {index,load}=c
  const get=(id:string)=>resolveSource(index,state.edition,id,load)
  const sheet=character(c,state.edition).derive(state)
  const level=sheet.levels[classId]
  const cls=get(classId)
  if(!level||cls.category!=='class') throw Error('CLASS')
  const name=cls.name
  const table=get((cls.data.levels as string[])[level-1]).data
  const modern=state.edition==='2024'
  const {half,pact,ability}=index.classes[classId]
  const slots=(table.slots9??table.slots5) as number[]|undefined
  if(!pact&&(!slots||!modern&&half&&level===1)) throw Error('CASTER_LEVEL')
  const highest=pact?sheet.pact.level:slots!.findLastIndex(n=>n>0)+1
  const modifier=Math.floor((state.scores[ability]-10)/2)
  const count=modern?Number(table.prepared):table.known!==undefined?Number(table.known):
    Math.max(1,modifier+(half?Math.floor(level/2):level))
  const cantrips=Number(table.cantrips??0)
  return {name,ability,modifier,attack:modifier+sheet.bonus,dc:8+modifier+sheet.bonus,
    level,highest:bounded(highest,1,9),count:bounded(count,1,30),cantrips:bounded(cantrips,0,10),
    ...subclassSpells(c,state,classId,land)}
}

export function prepareClass(c:Catalog,state:Progression,classId:string,
  selection:{land?:string,cantrips:string[],spells:string[],book?:ReadonlySet<string>}){
  const limits=spellTraining(c,state,classId,selection.land)
  const {cantrips,spells,book}=selection
  if(cantrips.length!==limits.cantrips||spells.length!==limits.count||
    c.index.classes[classId].book!==!!book) throw Error('SELECTION')
  const seen=new Set<string>()
  for(const list of [cantrips,spells]){
    for(const id of list){
      const row=resolveSource(c.index,state.edition,id,c.load)
      if(!row.casting||seen.has(id)||limits.prepared.has(id)) throw Error('DUPLICATE_OR_INVALID')
      if(!row.casting.classes.includes(classId)&&!limits.expanded.has(id)) throw Error('SPELL_LIST')
      if((list===cantrips)!==(row.casting.level===0)||row.casting.level>limits.highest) throw Error('SPELL_LEVEL')
      if(book&&list===spells&&!book.has(id)) throw Error('SPELLBOOK')
      if(c.index.reviewSpells[id])
        throw Error('SOURCE_REVIEW')
      seen.add(id)
    }
  }
  return [...seen,...limits.prepared].map(spell=>({spell,classId,modifier:limits.modifier}))
}

export function naturalRecovery(c:Catalog,training:Progression){
  const features=c.index.operations.naturalRecovery
  if(features?.length!==1) throw Error('NATURAL_BINDING')
  const [feature]=features
  const cls=c.index.requires[feature]?.find(id=>Object.hasOwn(c.index.classes,id))
  const sheet=character(c,c.index.edition).derive(training)
  if(!cls||!sheet.levels[cls]||!sheet.features.includes(feature)) throw Error('NATURAL_FEATURE')
  return {feature,cls,level:sheet.levels[cls]}
}

// Both recovery features select spent ordinary slots up to rank five.
export function recoverRanks(spent:SlotUse,ranks:readonly number[],level:number){
  let remaining=Math.ceil(bounded(level,1,20)/2)
  bounded(ranks.length,1,remaining)
  const spell=spent.spell.slice()
  for(const n of ranks){
    const rank=bounded(n,1,Math.min(5,remaining))
    if(!spell[rank-1]) throw Error('UNSPENT')
    spell[rank-1]--
    remaining-=rank
  }
  return {...spent,spell}
}

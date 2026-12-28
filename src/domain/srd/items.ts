import {execute} from './rules.ts'
import {turn} from './combat.ts'
import {bounded,resolveSource} from './registry.ts'
import type {character,Progression} from './character.ts'
import type {Health} from './vitality.ts'
import {changeHealth,validateHealth} from './vitality.ts'
import type {Evidence} from './rules.ts'

type Catalog=Parameters<typeof character>[0]
type Bond={instance:string,item:string,owner:string}
type Focus={uninterrupted:boolean,focused:boolean}
type Event=
  | {kind:'attune',bond:Bond,rest:Focus,contact:boolean,identifiedDuringRest:boolean,eligible:boolean}
  | {kind:'end',instance:string,rest:Focus,cursed:boolean}
  | {kind:'distance',instance:string,continuousMinutesBeyond100Feet:number}
  | {kind:'ineligible',instance:string}
  | {kind:'death',owner:string}

function rule(catalog:Catalog,id:string){
  const {index,rules,load}=catalog
  if(rules.source!==index.source||!Object.hasOwn(index.items,id)) throw Error('ITEM_BINDING')
  resolveSource(index,rules.edition,id,load)
  return index.items[id]
}

export function validateBonds(catalog:Catalog,bonds:readonly Bond[]){
  bounded(bonds.length,0,768)
  const instances=new Set<string>()
  const owners=new Map<string,Set<string>>()
  for(const {owner,instance,item} of bonds){
    const entry=rule(catalog,item)
    if(!owner||!instance||instances.has(instance)||['liquidSurface','minute','thievery','night','silent','swimming','potion','study','duration','giant'].includes(entry.kind)||(entry.kind==='resistance'||entry.kind==='manta'||entry.kind==='eagle')&&!entry.attune) throw Error('BOND')
    instances.add(instance)
    const keys=owners.get(owner)??new Set<string>()
    if(keys.has(item)||keys.size>=3) throw Error('ATTUNEMENT_LIMIT')
    keys.add(item)
    owners.set(owner,keys)
  }
}

// Supply a complete authoritative bond set for the affected owners and items.
// A failed attempt leaves the previous bond intact.
export function attune(catalog:Catalog,bonds:readonly Bond[],event:Event):Bond[]{
  validateBonds(catalog,bonds)
  if(event.kind==='death') return bonds.filter(b=>b.owner!==event.owner)
  const instance=event.kind==='attune'?event.bond.instance:event.instance
  const old=bonds.find(b=>b.instance===instance)
  const rest=bonds.filter(b=>b.instance!==instance)
  if(event.kind==='attune'){
    if(old&&old.item!==event.bond.item) throw Error('INSTANCE')
    if(event.rest.uninterrupted!==true||event.rest.focused!==true||event.contact!==true||
      event.identifiedDuringRest!==false||event.eligible!==true) throw Error('ATTUNEMENT')
    const next=[...rest,{...event.bond}]
    validateBonds(catalog,next)
    return next
  }
  if(!old) throw Error('INSTANCE')
  switch(event.kind){
    case 'distance':return bounded(event.continuousMinutesBeyond100Feet,0,2147483647)>=1440?rest:[...bonds]
    case 'ineligible':return rest
    case 'end':
      if(event.rest.uninterrupted!==true||event.rest.focused!==true||event.cursed!==false) throw Error('END')
      return rest
    default:throw Error('EVENT')
  }
}

const giants=['hill','stone','frost','fire','cloud','storm'] as const
type Worn={instance:string,giant?:typeof giants[number]}

// Recompute from unmodified scores. Removing gear cannot leave a permanent increase.
export function wornEffects(catalog:Catalog,bonds:readonly Bond[],owner:string,worn:readonly Worn[],
  scores:Progression['scores'],equipment?:{suit:string|null,shield:string|null}){
  validateBonds(catalog,bonds)
  bounded(worn.length,0,3)
  const seen=new Set<string>()
  const effective={...scores}
  let protection=0,bracers=0
  for(const {instance,giant} of worn){
    const bond=bonds.find(b=>b.owner===owner&&b.instance===instance)
    if(!bond||seen.has(instance)) throw Error('NOT_BOUND')
    seen.add(instance)
    const item=rule(catalog,bond.item)
    if(item.kind==='belt'){
      effective.Strength=Math.max(effective.Strength,giantScore(item.scores,giant))
    }else if(item.kind==='floor') effective[item.ability]=Math.max(effective[item.ability],item.score)
    else if(item.kind==='bracers'){
      if(!equipment) throw Error('EQUIPMENT')
      if(equipment.suit===null&&equipment.shield===null) bracers=item.bonus
    }
    else if(item.kind==='protection') protection+=item.bonus
    else throw Error('SPECIFIC_ITEM_RULE')
  }
  return {effective,acBonus:protection+bracers,saveBonus:protection}
}

type Dose={item:string,potency:'common'|'greater'|'superior'|'supreme',quantity:number,
  action:'action'|'bonus',id:string,health:Health}
export function drink(catalog:Catalog,dose:Dose,evidence?:Evidence){
  const item=rule(catalog,dose.item)
  const edition=catalog.index.edition
  if(item.kind!=='potion'||dose.action!==(edition==='2014'?'action':'bonus')) throw Error('POTION')
  const tier=['common','greater','superior','supreme'].indexOf(dose.potency)
  const {count,bonus}=item.doses[bounded(tier,0,3)]
  const {id,health}=dose
  validateHealth(health)
  if(!id||id.length>128||health.status==='dead') throw Error('TARGET')
  const remaining=bounded(dose.quantity,1,2147483647)-1
  if(!evidence) return {kind:'roll',edition,id,quantity:count,sides:4,purpose:'healing'} as const
  if(evidence.edition!==edition||evidence.id!==id||!Array.isArray(evidence.faces)||evidence.faces.length!==count)
    throw Error('ROLL_BINDING')
  let amount=bonus
  for(const face of evidence.faces) amount+=bounded(face,1,4)
  return {kind:'resolved',remaining,health:changeHealth(health,{kind:'heal',amount})} as const
}

type Selection={kind:'gm',damage:string}|{kind:'roll',id:string,evidence?:Evidence}
export function resistanceOption(catalog:Catalog,item:string,choice:Selection){
  const binding=rule(catalog,item)
  if(binding.kind!=='resistance') throw Error('RESISTANCE')
  const {index,load}=catalog
  const get=(key:string)=>resolveSource(index,index.edition,key,load)
  let option
  if(choice.kind==='gm') option=binding.options.map(get).find(row=>index.resistanceTypes[row.id]===choice.damage)
  else if(choice.kind==='roll'){
    const {id,evidence}=choice
    if(!id||id.length>128) throw Error('REQUEST')
    if(!evidence) return {kind:'roll',id,edition:index.edition,sides:10,quantity:1,purpose:'resistance'} as const
    if(evidence.id!==id||evidence.edition!==index.edition||!Array.isArray(evidence.faces)||evidence.faces.length!==1)
      throw Error('ROLL_BINDING')
    option=get(binding.options[bounded(evidence.faces[0],1,10)-1])
  }
  if(!option) throw Error('OPTION')
  return {kind:'selected',option:option.id,damage:index.resistanceTypes[option.id],gem:option.data.gem} as const
}

type Source={kind:'worn',instance:string,option:string}|{kind:'dose',option:string,startsAt:number}
export function consumeResistance(catalog:Catalog,option:string,quantity:number,now:number,action:'action'|'bonus'){
  const row=resolveSource(catalog.index,catalog.rules.edition,option,catalog.load)
  const item=rule(catalog,String(row.data.parent))
  if(item.kind!=='resistance'||item.form!=='Potion'||!item.options.includes(option)||
    action!==(catalog.index.edition==='2014'?'action':'bonus')) throw Error('POTION')
  const startsAt=bounded(now,0,Number.MAX_SAFE_INTEGER-3600)
  return {remaining:bounded(quantity,1,2147483647)-1,source:{kind:'dose',option,startsAt} as const}
}

// Times in elapsed game seconds. Multiple matching sources still halve only once.
export function resist(catalog:Catalog,bonds:readonly Bond[],owner:string,sources:readonly Source[],now:number,
  damage:{type:string,amount:number,immune:boolean,resistant:boolean,vulnerable:boolean}){
  validateBonds(catalog,bonds)
  bounded(sources.length,0,256)
  bounded(now,0,Number.MAX_SAFE_INTEGER)
  let resistant=damage.resistant
  for(const source of sources){
    const row=resolveSource(catalog.index,catalog.rules.edition,source.option,catalog.load)
    const item=String(row.data.parent)
    const binding=rule(catalog,item)
    if(binding.kind!=='resistance'||!binding.options.includes(source.option)) throw Error('OPTION')
    if(source.kind==='dose'){
      if(binding.form!=='Potion') throw Error('POTION')
      if(now-bounded(source.startsAt,0,now)>=3600) continue
    }else if(source.kind!=='worn'||!source.instance||binding.form==='Potion'||binding.attune&&
        !bonds.some(b=>b.owner===owner&&b.instance===source.instance&&b.item===item)) throw Error('NOT_BOUND')
    if(catalog.index.resistanceTypes[row.id]===damage.type) resistant=true
  }
  return execute(catalog.rules,catalog.index.edition,{op:'defenses',damage:damage.amount,
    resistant,immune:damage.immune,vulnerable:damage.vulnerable})
}

type Ring={instance:string,item:string,charges:number,lastDawn:number}
export function dawn(catalog:Catalog,ring:Ring,day:number,id:string,proof?:Evidence){
  if(rule(catalog,ring.item).kind!=='evasion'||!id||id.length>128) throw Error('RING')
  bounded(ring.charges,0,3)
  bounded(day,bounded(ring.lastDawn,-1,2147483646)+1,2147483647)
  const edition=catalog.index.edition
  if(!proof) return {kind:'roll',edition,id,quantity:1,sides:6,purpose:'rechargeD3'} as const
  if(proof.id!==id||proof.edition!==edition||!Array.isArray(proof.faces)||proof.faces.length!==1) throw Error('ROLL_BINDING')
  const recovered=Math.ceil(bounded(proof.faces[0],1,6)/2)
  return {kind:'resolved',ring:{...ring,lastDawn:day,charges:Math.min(3,ring.charges+recovered)}} as const
}

export function evade(catalog:Catalog,bonds:readonly Bond[],worn:Ring,state:Parameters<typeof turn>[1],
  context:Parameters<typeof turn>[2],save:{id:string,ability:string,success:boolean}){
  validateBonds(catalog,bonds)
  if(rule(catalog,worn.item).kind!=='evasion'||!bonds.some(b=>b.owner===context.actor&&
    b.instance===worn.instance&&b.item===worn.item)) throw Error('RING')
  if(save.ability!=='Dexterity'||save.success!==false) throw Error('SAVE')
  const charges=bounded(worn.charges,1,3)-1
  const battle=turn(catalog,state,context,{kind:'react',trigger:save.id})
  return {battle,ring:{...worn,charges},save:{...save,success:true}}
}

type Giant=typeof giants[number]
function giantScore(scores:number[],giant?:Giant){
  if(!giant||!giants.includes(giant)) throw Error('GIANT')
  const n=giants.indexOf(giant)
  return scores[n<2?n:n-1]
}

type TimedDose={item:string,giant?:Giant,quantity:number,action:'action'|'bonus',now:number}
export function timedDose(catalog:Catalog,event:TimedDose){
  const entry=rule(catalog,event.item)
  if(event.action!==(catalog.index.edition==='2014'?'action':'bonus')) throw Error('ACTION')
  if(entry.kind!=='duration'&&entry.kind!=='giant') throw Error('POTION')
  if(entry.kind==='giant') giantScore(entry.scores,event.giant)
  else if(event.giant!==undefined) throw Error('GIANT')
  const start=bounded(event.now,0,Number.MAX_SAFE_INTEGER-86400)
  const remaining=bounded(event.quantity,1,2147483647)-1
  return {remaining,effect:{item:event.item,start,giant:event.giant}}
}

export function doseActive(catalog:Catalog,dose:ReturnType<typeof timedDose>['effect'],now:number){
  const entry=rule(catalog,dose.item)
  if(entry.kind!=='giant'&&entry.kind!=='duration') throw Error('POTION')
  return now-bounded(dose.start,0,now)<(entry.kind==='giant'?3600:entry.seconds)
}

export function potionEffects(catalog:Catalog,effects:readonly ReturnType<typeof timedDose>['effect'][],
  now:number,strength:number,speed:number){
  bounded(effects.length,0,256)
  bounded(now,0,Number.MAX_SAFE_INTEGER)
  let score=bounded(strength,1,30)
  let water=false,climb=false
  for(const dose of effects){
    const entry=rule(catalog,dose.item)
    if(!doseActive(catalog,dose,now)) continue
    if(entry.kind==='giant'){
      score=Math.max(score,giantScore(entry.scores,dose.giant))
    }else if(entry.kind==='duration'){
      if(entry.effect==='water') water=true
      else climb=true
    }else throw Error('POTION')
  }
  return {strength:score,waterBreathing:water,climbSpeed:climb?bounded(speed,0,2147483647):null,
    climbAthleticsAdvantage:climb}
}

// A completed interval represents both study and practice by the same reader.
// Calendar conversion is supplied by the campaign, including leap days.
type StudyLog={item:string,reader:string,periods:readonly [number,number][],availableAt:number}
export function studyBook(catalog:Catalog,log:StudyLog,score:number,maximum:number,
  centuryAfter:(minute:number)=>number){
  const book=rule(catalog,log.item)
  if(book.kind!=='study'||!log.reader) throw Error('BOOK')
  bounded(maximum,1,30)
  bounded(score,1,book.raisesLimit?maximum:30)
  bounded(log.periods.length,1,8640)
  let previous=bounded(log.availableAt,0,Number.MAX_SAFE_INTEGER)
  let minutes=0
  for(const [start,end] of log.periods){
    bounded(start,previous,Number.MAX_SAFE_INTEGER)
    bounded(end,start+1,Number.MAX_SAFE_INTEGER)
    bounded(end-log.periods[0][0],1,6*1440)
    minutes+=end-start
    previous=end
  }
  if(minutes!==48*60) throw Error('STUDY_DURATION')
  const next=book.raisesLimit?Math.min(30,maximum+2):maximum
  return {reader:log.reader,item:log.item,ability:book.ability,score:Math.min(30,score+2),
    maximum:next,availableAt:bounded(centuryAfter(previous),previous+1,Number.MAX_SAFE_INTEGER)}
}

// Resolve the currently worn travel items from the inventory owner's snapshot.
// Removing an item or losing attunement takes effect on the next projection.
export function travelGear(c:Catalog,owner:string,worn:readonly Bond[],bonds:readonly Bond[],
  context:{darkvision:number,swimSpeed:number,movingSilently:boolean,slippery:boolean,raised?:readonly string[]}){
  validateBonds(c,bonds)
  bounded(worn.length,0,6)
  const seen=new Set<string>()
  const instances=new Set<string>()
  let liquidSurface=false,near=0,concealedGloves:string|undefined,thievery:0|5=0,handwear=false,eyewear=false
  let cloak=false,camouflage=false,detailFeet:number|undefined
  let underwater=false,gloves:0|5=0,grantSpeed=false
  let footwear=false,silent=false,stealthAdvantage=false,spider=false
  let darkvision=bounded(context.darkvision,0,2147483647)
  let swimSpeed=bounded(context.swimSpeed,0,2147483647)
  for(const entry of worn){
    const {item,instance}=entry
    if(!instance||!owner||entry.owner!==owner||seen.has(item)||instances.has(instance)) throw Error('WORN')
    seen.add(item)
    instances.add(instance)
    const spec=rule(c,item)
    if(['minute','night','eagle'].includes(spec.kind)){
      if(eyewear) throw Error('EYEWEAR')
      eyewear=true
    }
    if(['aquaticGloves','thievery'].includes(spec.kind)){
      if(handwear) throw Error('HANDWEAR')
      handwear=true
    }
    switch(spec.kind){
      case 'liquidSurface':liquidSurface=true;break
      case 'minute':
        near=spec.range
        if(spec.darkvision) darkvision=Math.max(darkvision,near)
        break
      case 'thievery':
        concealedGloves=instance
        thievery=spec.bonus
        break
      case 'night':darkvision=bounded(darkvision+spec.bonus,0,2147483647);break
      case 'eagle':
        if(!spec.attune||bonds.some(b=>b.owner===owner&&b.instance===instance&&b.item===item)) detailFeet=spec.detailFeet
        break
      case 'elvenCloak':
        if(cloak) throw Error('CLOAK')
        cloak=true
        camouflage=(!spec.hood||!!context.raised?.includes(instance))&&
          bonds.some(b=>b.owner===owner&&b.instance===instance&&b.item===item)
        break
      case 'manta':
        if(cloak) throw Error('CLOAK')
        cloak=true
        underwater=spec.attune?bonds.some(b=>b.owner===owner&&b.instance===instance&&b.item===item):
          !!context.raised?.includes(instance)
        if(underwater) swimSpeed=Math.max(swimSpeed,spec.speed)
        break
      case 'aquaticGloves':
        if(bonds.some(b=>b.owner===owner&&b.instance===instance&&b.item===item)){
          gloves=spec.bonus
          grantSpeed=spec.grantSpeed
        }
        break
      case 'swimming':swimSpeed=Math.max(swimSpeed,spec.speed);break
      case 'silent':case 'slippers':
        if(footwear) throw Error('FOOTWEAR')
        footwear=true
        if(spec.kind==='silent'){
          silent=true
          stealthAdvantage=!spec.movementOnly||context.movingSilently===true
        }else spider=context.slippery===false&&bonds.some(b=>b.owner===owner&&b.instance===instance&&b.item===item)
        break
      default:throw Error('TRAVEL_ITEM')
    }
  }
  return {liquidSurface,near,concealedGloves,thievery,darkvision,swimSpeed,silent,stealthAdvantage,spider,underwater,gloves,grantSpeed,camouflage,detailFeet}
}

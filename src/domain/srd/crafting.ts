import {bounded,resolveSource} from './registry.ts'
import {prepareClass,spellTraining,type Progression} from './character.ts'
import type {Catalog} from './effects.ts'

type Project={owner:string,spell:string,classId:string,days:number,lastDay:number}
type Work={day:number,hours:number}
type Supplies={owner:string,inscriptionGP:number,components:Record<string,number>,project?:Project}
type Scribe=Work&{arcana:boolean,calligraphy:boolean,spell:string,classId:string,
  prepared:Parameters<typeof prepareClass>[3]}

function rule(c:Catalog,key:string){
  const ids=c.index.progression[key]
  if(c.rules.edition!=='2024'||c.rules.source!==c.index.source||ids?.length!==1) throw Error('CRAFT_RULE')
  return resolveSource(c.index,c.rules.edition,ids[0],c.load)
}
function work(input:Work){
  bounded(input.day,0,2147483647)
  bounded(input.hours,8,24)
}

// Supplies are dedicated to this project. A component unit is the complete
// matching material set for that spell, verified by the inventory owner.
export function scribe(c:Catalog,hero:Progression,supplies:Supplies,input:Scribe){
  rule(c,'craft:Scribing Spell Scrolls')
  work(input)
  const {day,spell,classId,prepared}=input
  const {owner,project,components}=supplies
  if(typeof owner!=='string'||!owner||owner.length>128||Object.keys(components).length>1024) throw Error('SUPPLIES')
  if(project&&(project.owner!==owner||project.spell!==spell||project.classId!==classId||
    bounded(project.lastDay,0,2147483647)>=day)) throw Error('PROJECT')
  if(input.arcana!==true&&input.calligraphy!==true) throw Error('PROFICIENCY')
  const ready=prepareClass(c,hero,classId,prepared)
  if(!ready.some(row=>row.spell===spell)) throw Error('PREPARED')
  const spec=resolveSource(c.index,c.rules.edition,spell,c.load).casting
  if(!spec) throw Error('SPELL')
  const cost=rule(c,'scroll:'+spec.level).scroll
  if(!cost) throw Error('COST')
  const days=project?bounded(project.days,1,cost.days-1)+1:1
  const inscriptionGP=bounded(supplies.inscriptionGP,cost.gp,2147483647)
  if(spec.material&&(!Object.hasOwn(components,spell)||!Number.isSafeInteger(components[spell])||
    components[spell]<1)) throw Error('MATERIAL')
  if(days<cost.days) return {kind:'working' as const,supplies:{...supplies,project:{owner,spell,classId,days,lastDay:day}}}
  const training=spellTraining(c,hero,classId,prepared.land)
  const left={...components}
  if(spec.consumes) left[spell]--
  const remaining:Supplies={owner,inscriptionGP:inscriptionGP-cost.gp,components:left}
  return {kind:'complete' as const,supplies:remaining,scroll:{source:c.index.source,spell,dc:training.dc,
    attack:training.attack,...(spec.level===0?{cantripLevel:hero.choices.length}:{})}}
}

export function brew(c:Catalog,input:Work&{proficient:boolean,herbalismKit:boolean,rawMaterialsGP:number}){
  rule(c,'craft:Brewing Potions of Healing')
  work(input)
  if(input.proficient!==true||input.herbalismKit!==true) throw Error('HERBALISM')
  return {rawMaterialsGP:bounded(input.rawMaterialsGP,25,2147483647)-25,item:rule(c,'craft:potion').id}
}

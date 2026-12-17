import {copper} from './coins.ts'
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

type Assignment={item:string,tool:string,authority:'scenario'|'authorized',reference:string}
type Worker={id:string,proficient:boolean}
type Workshop={owner:string,item:string,tool:string,remainingMinutes:number,lastDay:number}
type Shift={day:number,minutes:number,workers:Worker[],item:string,tool:string,toolPresent:boolean,
  materialsCopper:number,assignment?:Assignment,assistance?:Assignment&{maximum:number}}

function authorized(input:Shift,decision?:Assignment){
  return decision&&decision.item===input.item&&decision.tool===input.tool&&
    ['scenario','authorized'].includes(decision.authority)&&typeof decision.reference==='string'&&
    decision.reference.trim().length>0&&decision.reference.length<=128
}

export function craft(c:Catalog,input:Shift,prior?:Workshop){
  rule(c,'work:Crafting Nonmagical Items')
  const {item,tool,workers,day,minutes}=input
  const recipe=resolveSource(c.index,c.rules.edition,item,c.load).recipe
  if(!recipe) throw Error('RECIPE')
  if(resolveSource(c.index,c.rules.edition,tool,c.load).category!=='tool'||input.toolPresent!==true)
    throw Error('TOOL')
  if(recipe.tools.length){
    if(!recipe.tools.includes(tool)||input.assignment!==undefined) throw Error('TOOL')
  }else if(!authorized(input,input.assignment)) throw Error('TOOL_RULING')
  bounded(day,0,2147483647)
  bounded(minutes,1,480)
  bounded(workers.length,1,256)
  if(workers.length>2&&(!authorized(input,input.assistance)||
    bounded(input.assistance!.maximum,3,256)<workers.length)) throw Error('ASSISTANCE_RULING')
  const ids=new Set<string>()
  for(const worker of workers){
    if(typeof worker.id!=='string'||!worker.id||worker.id.length>128||ids.has(worker.id)||worker.proficient!==true)
      throw Error('WORKER')
    ids.add(worker.id)
  }
  const owner=workers[0].id
  const cost=copper(c,{edition:c.index.edition,counts:{cp:0,sp:0,ep:0,gp:0,pp:0,[recipe.currency]:recipe.amount}})
  const total=Math.ceil(cost/1000)*480
  if(prior&&(prior.item!==item||prior.tool!==tool||prior.owner!==owner||
    bounded(prior.lastDay,0,2147483647)>=day)) throw Error('PROJECT')
  const remaining=prior?bounded(prior.remainingMinutes,1,total):total
  const paid=prior?0:Math.floor(cost/2)
  const materialsCopper=bounded(input.materialsCopper,paid,2147483647)-paid
  const required=remaining/workers.length
  if(minutes<Math.min(480,required)) throw Error('WORKDAY')
  if(required<=minutes) return {kind:'complete' as const,item,materialsCopper,workerMinutes:remaining,workers:workers.length}
  return {kind:'working' as const,materialsCopper,
    project:{owner,item,tool,remainingMinutes:remaining-minutes*workers.length,lastDay:day}}
}

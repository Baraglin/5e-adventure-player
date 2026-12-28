import {recordDeath,Transition,pay,syncMaximum} from './effects.ts'
import type {Frame,Catalog,Unit} from './effects.ts'
import {bounded,resolveSource,sizes} from './registry.ts'
import {character} from './character.ts'
import {execute} from './rules.ts'
import {conditionImmune,creatureSave} from './creatures.ts'
import type {Evidence} from './rules.ts'

// The world supplies the current daily intake interval and confirms physical
// access. Passing an item between hands is separate from eating it.
export function goodberry(c:Catalog,f:Frame,revision:number,cmd:Parameters<typeof pay>[1],count:number){
  const t=new Transition(c,f,revision)
  const caster=t.get(cmd.actor)
  pay(t,cmd)
  if(c.index.spells[cmd.spell]?.op!=='berries') throw Error('BERRY_SPELL')
  const batches=caster.berries??=[]
  if(batches.length>=128) throw Error('BERRY_LIMIT')
  const n=bounded(count,c.index.edition==='2014'?1:10,10)
  batches.push({source:cmd.spell,count:n,expires:bounded(f.time+86400,1,Number.MAX_SAFE_INTEGER)})
  return t.frame
}

export function eatBerry(c:Catalog,f:Frame,revision:number,actor:string,holder:string,batch:number,day:number,
  accessible:(actor:string,holder:string)=>boolean){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const batches=t.get(holder).berries
  if(!batches?.length||accessible(actor,holder)!==true) throw Error('BERRY_ACCESS')
  const item=batches[bounded(batch,0,batches.length-1)]
  if(c.index.spells[resolveSource(c.index,c.index.edition,item.source,c.load).id]?.op!=='berries') throw Error('BERRY_SPELL')
  bounded(day,0,2147483647)
  if(u.nutrition&&u.nutrition.day+1!==day||u.nourishedDay!==undefined&&u.nourishedDay!==day) throw Error('DAY')
  t.action(actor,c.index.edition==='2014'?'action':'bonus')
  if(!--item.count) batches.splice(batch,1)
  t.heal(actor,1)
  u.nourishedDay=day
  return t.frame
}

export type Nutrition={day:number,missedHalves:number,foodLocks:number,waterLocks:number}
type Supply={
  day:number,foodOunces:number,waterFluidOunces:number,hot:boolean,
  first:'water'|'food',proof?:Evidence,
  // Legacy text does not assign intermediate quantities to ration bands.
  foodRuling?:'none'|'half',waterRuling?:'half'|'full'
}
export function dailyNeeds(c:Catalog,size:Unit['size'],hot:boolean){
  if(typeof hot!=='boolean') throw Error('WEATHER')
  const {index,load}=c
  function quantity(key:'food'|'water',full:number){
    const ids=index.progression['needs:'+key]
    if(ids?.length!==1) throw Error('NEEDS')
    resolveSource(index,c.rules.edition,ids[0],load)
    if(index.edition==='2014') return key==='water'&&hot?full*2:full
    if(!size||!sizes.includes(size)) throw Error('SIZE')
    const table=index.progression['needs:'+key+'Table'][0]
    const row=resolveSource(index,c.rules.edition,table,load)
    if(!row.quarters||!index.dependencies[ids[0]].includes(table)) throw Error('NEEDS')
    return row.quarters[sizes.indexOf(size)]*full/4
  }
  return {food:quantity('food',16),water:quantity('water',128)}
}

// The world supplies one complete day's intake and simultaneous event order.
// No intake, counter or exhaustion change is committed while a save is pending.
export function provision(c:Catalog,f:Frame,revision:number,actor:string,s:Supply){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  const modern=c.index.edition==='2024'
  const needs=dailyNeeds(c,u.size,s.hot)
  const day=bounded(s.day,0,2147483647)
  const state=u.nutrition??{day:day-1,missedHalves:0,foodLocks:0,waterLocks:0}
  if(state.day!==day-1||u.health.status==='dead'||!['food','water'].includes(s.first)) throw Error('DAY')
  bounded(u.exhaustion,0,5)
  bounded(state.foodLocks,0,u.exhaustion)
  bounded(state.waterLocks,0,u.exhaustion-state.foodLocks)
  bounded(state.missedHalves,0,2147483645)
  const intake=bounded(s.foodOunces,0,2147483647)
  if(u.nourishedDay!==undefined&&u.nourishedDay!==day) throw Error('DAY')
  const food=u.nourishedDay===day?Math.max(intake,needs.food):intake
  delete u.nourishedDay
  const water=bounded(s.waterFluidOunces,0,2147483647)
  const immune=u.statblock&&conditionImmune(c,u.statblock,c.index.progression['needs:exhaustion'][0],{})||
    modern&&u.hero&&character(c,c.index.edition).derive(u.hero.training)
    .features.includes(c.index.progression['passive:Self-Restoration'][0])
  const fullFood=food>=needs.food,fullWater=water>=needs.water
  if(fullFood&&(modern||fullWater)) state.foodLocks=0
  if(fullWater&&(modern||fullFood)) state.waterLocks=0
  let hunger=false,thirst=false
  let save:'food'|'water'|undefined
  if(modern){
    if(s.foodRuling||s.waterRuling) throw Error('RULING')
    state.missedHalves=food?0:state.missedHalves+2
    hunger=state.missedHalves>=10
    thirst=water*2<needs.water
    if(food&&food*2<needs.food) save='food'
  }else{
    if(!u.hero) throw Error('HERO')
    const half=food*2===needs.food
    const irregular=!!food&&!fullFood&&!half
    if(irregular?!['none','half'].includes(s.foodRuling!):s.foodRuling!==undefined) throw Error('RATION')
    const partial=water*2>needs.water&&!fullWater
    if(partial?!['half','full'].includes(s.waterRuling!):s.waterRuling!==undefined) throw Error('RATION')
    state.missedHalves=fullFood?0:state.missedHalves+(half||s.foodRuling==='half'?1:2)
    const limit=Math.max(1,3+Math.floor((u.hero.training.scores.Constitution-10)/2))
    hunger=state.missedHalves>2*limit
    thirst=water*2<needs.water
    if(water*2===needs.water||s.waterRuling==='half') save='water'
  }
  let used=false
  const order=s.first==='water'?['water','food']:['food','water']
  if(!immune) for(const cause of order){
    let gain=cause==='food'?hunger:thirst
    if(cause===save){
      const test={id:t.id+'/needs/'+day,target:modern?10:15,exhaustion:u.exhaustion,
        advantage:u.saveAdvantage,disadvantage:u.saveDisadvantage}
      const roll=u.statblock?creatureSave(c,u.statblock,'Con',{...test,health:u.health,magical:false},s.proof):
        execute(c.rules,c.index.edition,{...test,op:'d20',purpose:'save',modifier:u.constitutionSave},s.proof)
      if(typeof roll!=='object') throw Error('SAVE')
      if(!('success' in roll)) return {kind:'roll',request:roll} as const
      used=true
      gain=!roll.success
    }
    if(!gain) continue
    const n=Math.min(6-u.exhaustion,!modern&&cause==='water'&&u.exhaustion>0?2:1)
    if(cause==='water') state.waterLocks+=n
    else state.foodLocks+=n
    u.exhaustion+=n
    if(u.exhaustion===6){
      u.health={...u.health,hp:0,status:'dead',successes:0,failures:0}
      recordDeath(u,f.time)
      break
    }
  }
  if(!used&&s.proof) throw Error('UNREQUESTED')
  state.day=day
  u.nutrition=state
  syncMaximum(c,u)
  t.refresh(actor)
  return {kind:'resolved',frame:t.frame} as const
}

import {collapseRules} from './conditions.ts'
import {studyWeapons} from './mastery.ts'
import {character,naturalRecovery,recoverRanks} from './character.ts'
import {project,unit} from './projection.ts'
import {Transition,lockedExhaustion,syncMaximum,recoverPools} from './effects.ts'
import type {Frame,Catalog} from './effects.ts'
import {bounded} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'
import {changeHealth} from './vitality.ts'

type Ledger={
  start:number,kind:'short'|'long',startingHP:number,
  segments:readonly Segment[]
}
export type RestPrefix=Ledger
type Segment={kind:'sleep'|'light'|'exertion'|'initiative'|'cantrip'|'spell'|'damage',seconds:number}
type Spending={die:number,proof?:Evidence}
type Options={
  mastery?:Parameters<typeof studyWeapons>[2][],
  meditationSeconds?:number,sorcery?:number,spend?:Spending[],restore?:number[],foodAndDrink?:boolean,
  natural?:{ranks:number[],communed?:true}
  recovery?:Parameters<typeof recoverPools>[5]
}
const hour=3600

// A recorded SRD 5.2.1 sleep interval ends at the next wake or interruption.
// Only finishRest grants recovery. A segment cannot itself issue rest credit.
export function sleepInterval(c:Catalog,f:Frame,revision:number,actor:string,seconds:number){
  const t=new Transition(c,f,revision)
  const u=t.get(actor)
  if(c.index.edition!=='2024'||!u.hero||u.health.hp<1||t.view(actor).status.incapacitated)
    throw Error('SLEEP_ACTOR')
  const source=c.index.progression['rest:Long Rest']?.[0]
  const {unconscious}=collapseRules(c)
  if(!source) throw Error('SLEEP_BINDING')
  const at=f.time+bounded(seconds,1,Number.MAX_SAFE_INTEGER-f.time)
  t.add(actor,{kind:'condition',owner:actor,source,id:unconscious,until:{kind:'time',at}})
  return t.frame
}

// The caller supplies recorded segments from the same clock as the frame.
// Interruptions end a segment. Resume a modern long rest by continuing
// the log, retaining accrued time and the extra hour owed per interruption.
export function restWindow(c:Catalog,log:Ledger,lastLong?:number){
  const modern=c.index.edition==='2024'
  const long=log.kind==='long'
  if(!long&&log.kind!=='short'||(modern||long)&&log.startingHP<1) throw Error('REST_START')
  bounded(log.startingHP,0,2147483647)
  const start=bounded(log.start,0,Number.MAX_SAFE_INTEGER)
  bounded(log.segments.length,1,512)
  if(long&&lastLong!==undefined){
    bounded(lastLong,0,start)
    if(modern&&start-lastLong<16*hour) throw Error('REST_START')
  }
  let end=start,sleep=0,light=0,exertion=0,interruptions=0,rested=0
  const credits:number[]=[],boundaries:number[]=[],stops=new Map<number,number>()
  for(const [index,s] of log.segments.entries()){
    const duration=bounded(s.seconds,0,Number.MAX_SAFE_INTEGER-end)
    end+=duration
    if(s.kind==='sleep'||s.kind==='light'||modern&&s.kind==='cantrip'){
      rested+=duration
      if(s.kind==='sleep') sleep+=duration
      else light+=duration
    }
    else{
      if(!['initiative','cantrip','spell','damage','exertion'].includes(s.kind)) throw Error('SEGMENT')
      if(!long) return {end,eligible:false,credits,boundaries,stops}
      if(!modern){
        exertion+=duration
        if(exertion>=hour) return {end,eligible:false,credits,boundaries,stops}
        continue
      }
      if(s.kind==='exertion'){
        exertion+=duration
        if(exertion<hour) continue
      }
      // Exertion becomes an interruption at the threshold. Instantaneous
      // interrupting events begin before their duration is applied.
      const at=s.kind==='exertion'?end-(exertion-hour):end-duration
      exertion=0
      stops.set(index,at)
      if(rested>=hour){
        credits.push(at)
        boundaries.push(index)
      }
      interruptions++
      rested=0
    }
  }
  const eligible=long?light<=2*hour&&sleep+light>=(8+interruptions)*hour&&sleep>=6*hour&&
    (modern||lastLong===undefined||end-lastLong>=24*hour):sleep+light>=hour
  return {end,eligible,credits,boundaries,stops}
}

// Resolve the chosen dice sequentially. A partial roll sequence stays
// private until every elected die has matching evidence.
export function finishRest(c:Catalog,f:Frame,revision:number,actor:string,log:Ledger,options:Options={}){
  return settleRest(c,f,revision,actor,log,options,false)
}

// The world submits the triggering event at its boundary, before its effects.
// A resumed long rest must extend the exact previously credited segment log.
export function interruptRest(c:Catalog,f:Frame,revision:number,actor:string,log:Ledger,options:Options={},
  mode:'claim'|'record'='claim'){
  return settleRest(c,f,revision,actor,log,options,true,mode)
}

function settleRest(c:Catalog,f:Frame,revision:number,actor:string,log:Ledger,options:Options,interrupt:boolean,mode:'claim'|'record'='claim'){
  const before=unit(f,actor)
  if(!before.hero||before.health.status==='dead'||f.revision!==revision) throw Error('REST_ACTOR')
  const window=restWindow(c,log,before.hero.lastLongRest)
  const previous=before.hero.interruptedRest
  const paid=before.hero.restCredit??0
  const last=log.segments.length-1
  const credited=interrupt&&window.boundaries.at(-1)===last
  const pending=window.credits.length-Number(credited)
  const resumes=!!previous&&log.kind==='long'&&log.start===previous.start
  if(interrupt&&(c.index.edition!=='2024'||log.kind!=='long'||window.stops.get(last)!==f.time||
    (mode!=='record'&&mode!=='claim')||!credited&&mode!=='record')) throw Error('REST_INTERRUPT')
  if(!interrupt&&(window.end!==f.time||!window.eligible)) throw Error('REST_WINDOW')
  if(resumes){
    const prior=previous.segments.length-1
    if(previous.startingHP!==log.startingHP||last<=prior||window.stops.get(prior)!==paid||
      window.boundaries.filter(i=>i<=prior).length!==pending||
      previous.segments.some((s,i)=>s.kind!==log.segments[i].kind||s.seconds!==log.segments[i].seconds))
      throw Error('REST_PREFIX')
  }else if(log.start<paid||pending!==0) throw Error('REST_WINDOW')
  const prefix=():Ledger=>({kind:'long',start:log.start,startingHP:log.startingHP,
    segments:log.segments.map(({kind,seconds})=>({kind,seconds}))})
  if(interrupt&&!credited){
    if(Object.keys(options).length) throw Error('REST_CHOICE')
    const t=new Transition(c,f,revision)
    if(t.interruptSleep(actor)) t.refresh(actor)
    const hero=t.get(actor).hero!
    hero.interruptedRest=prefix()
    hero.restCredit=f.time
    return {kind:'resolved',frame:t.frame} as const
  }
  const kind=interrupt?'short':log.kind
  if(log.kind==='short'&&log.startingHP!==before.health.hp) throw Error('REST_HP')
  const light=log.segments.slice(resumes?previous.segments.length:0).reduce((sum,s)=>s.kind==='light'?sum+s.seconds:sum,0)
  const meditation=bounded(options.meditationSeconds??0,0,light)
  const frame=recoverPools(c,f,revision,actor,kind,options.recovery,options.sorcery,meditation,interrupt)
  const u=unit(frame,actor),h=u.hero!
  const api=character(c,c.index.edition)
  const sheet=api.derive(h.training)
  if(options.natural){
    if(kind!=='short'||h.naturalSpent||c.index.edition==='2014'&&options.natural.communed!==true) throw Error('NATURAL_RECOVERY')
    const {level}=naturalRecovery(c,h.training)
    u.resources.spent=recoverRanks(u.resources.spent,options.natural.ranks,level)
    h.naturalSpent=true
  }
  if(options.mastery){
    if(kind!=='long'||options.mastery.length>5||new Set(options.mastery.map(m=>m.feature)).size!==options.mastery.length)
      throw Error('REST_MASTERY')
    for(const study of options.mastery) h.masteries=studyWeapons(c,h,study,true)
  }
  const spent=h.spentDice??[]
  const stock={...sheet.hitDice}
  for(const sides of spent) if(!Object.hasOwn(stock,sides)||--stock[sides]<0) throw Error('DICE_LEDGER')
  const modern=c.index.edition==='2024'
  if(kind==='short'){
    if(options.restore) throw Error('REST_CHOICE')
    const choices=options.spend??[]
    bounded(choices.length,0,sheet.level-spent.length)
    const modifier=Math.floor((h.training.scores.Constitution-10)/2)
    for(const [i,{die,proof}] of choices.entries()){
      if(!Number.isInteger(die)||!Object.hasOwn(stock,die)||stock[die]--<=0) throw Error('HIT_DIE')
      const id='event/'+revision+'/rest/'+i+'/'+die
      const maximum=modern&&u.effects.some(e=>e.kind==='vitality'&&e.until.kind==='time'&&f.time<e.until.at)
      if(maximum){
        if(proof) throw Error('UNREQUESTED')
        if(!project(c,frame,actor).noHealing) u.health=changeHealth(u.health,{kind:'heal',amount:Math.max(1,die+modifier)})
        spent.push(die)
        continue
      }
      if(!proof) return {kind:'roll',request:{id,edition:c.index.edition,sides:die,quantity:1},
        projectedHP:u.health.hp} as const
      if(proof.id!==id||proof.edition!==c.index.edition||proof.faces.length!==1) throw Error('ROLL_BINDING')
      const amount=Math.max(modern?1:0,bounded(proof.faces[0],1,die)+modifier)
      if(!project(c,frame,actor).noHealing) u.health=changeHealth(u.health,{kind:'heal',amount})
      spent.push(die)
    }
  }else{
    if(options.spend||!modern&&typeof options.foodAndDrink!=='boolean') throw Error('REST_CHOICE')
    const count=execute(c.rules,c.index.edition,{op:'restoreDice',level:sheet.level,spent:spent.length})
    if(typeof count!=='number') throw Error('REST_DICE')
    const selected=options.restore??(count===spent.length||new Set(spent).size<=1?spent.slice(0,count):null)
    if(!selected||selected.length!==count) throw Error('RESTORE_SELECTION')
    for(const die of selected){
      const i=spent.indexOf(die)
      if(i<0) throw Error('RESTORE_SELECTION')
      spent.splice(i,1)
    }
    const locked=lockedExhaustion(u)
    if((modern||options.foodAndDrink)&&u.exhaustion>locked) u.exhaustion--
    syncMaximum(c,u)
    u.health.temporary=0
    if(!project(c,frame,actor).noHealing) u.health=changeHealth(u.health,{kind:'heal',amount:u.health.maximum})
    h.lastLongRest=f.time
  }
  h.spentDice=spent
  if(interrupt) h.interruptedRest=prefix()
  else delete h.interruptedRest
  h.restCredit=f.time
  return {kind:'resolved',frame} as const
}

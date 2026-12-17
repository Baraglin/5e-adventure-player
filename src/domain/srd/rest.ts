import {studyWeapons} from './mastery.ts'
import {character} from './character.ts'
import {syncMaximum,recoverPools,project,unit} from './effects.ts'
import type {Frame,Catalog} from './effects.ts'
import {bounded} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'
import {changeHealth} from './vitality.ts'

type Ledger={
  start:number,kind:'short'|'long',startingHP:number,
  segments:readonly Segment[]
}
type Segment={kind:'sleep'|'light'|'exertion'|'initiative'|'cantrip'|'spell'|'damage',seconds:number}
type Spending={die:number,proof?:Evidence}
type Options={
  mastery?:Parameters<typeof studyWeapons>[2][],
  meditationSeconds?:number,sorcery?:number,spend?:Spending[],restore?:number[],foodAndDrink?:boolean,
  recovery?:Parameters<typeof recoverPools>[5]
}
const hour=3600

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
  const credits:number[]=[]
  for(const s of log.segments){
    const duration=bounded(s.seconds,0,Number.MAX_SAFE_INTEGER-end)
    end+=duration
    if(s.kind==='sleep'||s.kind==='light'||modern&&s.kind==='cantrip'){
      rested+=duration
      if(s.kind==='sleep') sleep+=duration
      else light+=duration
    }
    else{
      if(!['initiative','cantrip','spell','damage','exertion'].includes(s.kind)) throw Error('SEGMENT')
      if(!long) return {end,eligible:false,credits}
      if(!modern){
        exertion+=duration
        if(exertion>=hour) return {end,eligible:false,credits}
        continue
      }
      if(s.kind==='exertion'){
        exertion+=duration
        if(exertion<hour) continue
        exertion=0
      }
      if(rested>=hour) credits.push(end-duration)
      interruptions++
      rested=0
    }
  }
  const eligible=long?light<=2*hour&&sleep+light>=(8+interruptions)*hour&&sleep>=6*hour&&
    (modern||lastLong===undefined||end-lastLong>=24*hour):sleep+light>=hour
  return {end,eligible,credits}
}

// Resolve the chosen dice sequentially. A partial roll sequence stays
// private until every elected die has matching evidence.
export function finishRest(c:Catalog,f:Frame,revision:number,actor:string,log:Ledger,options:Options={}){
  const before=unit(f,actor)
  if(!before.hero||before.health.status==='dead'||f.revision!==revision) throw Error('REST_ACTOR')
  const window=restWindow(c,log,before.hero.lastLongRest)
  if(window.end!==f.time||!window.eligible||log.start<(before.hero.restCredit??0)) throw Error('REST_WINDOW')
  if(log.kind==='short'&&log.startingHP!==before.health.hp) throw Error('REST_HP')
  const light=log.segments.reduce((sum,s)=>s.kind==='light'?sum+s.seconds:sum,0)
  const meditation=bounded(options.meditationSeconds??0,0,light)
  const frame=recoverPools(c,f,revision,actor,log.kind,options.recovery,options.sorcery,meditation)
  const u=unit(frame,actor),h=u.hero!
  const api=character(c,c.index.edition)
  const sheet=api.derive(h.training)
  if(options.mastery){
    if(log.kind!=='long'||options.mastery.length>5||new Set(options.mastery.map(m=>m.feature)).size!==options.mastery.length)
      throw Error('REST_MASTERY')
    for(const study of options.mastery) h.masteries=studyWeapons(c,h,study,true)
  }
  const spent=h.spentDice??[]
  const stock={...sheet.hitDice}
  for(const sides of spent) if(!Object.hasOwn(stock,sides)||--stock[sides]<0) throw Error('DICE_LEDGER')
  const modern=c.index.edition==='2024'
  if(log.kind==='short'){
    if(options.restore) throw Error('REST_CHOICE')
    const choices=options.spend??[]
    bounded(choices.length,0,sheet.level-spent.length)
    const modifier=Math.floor((h.training.scores.Constitution-10)/2)
    for(const [i,{die,proof}] of choices.entries()){
      if(!Number.isInteger(die)||!Object.hasOwn(stock,die)||stock[die]--<=0) throw Error('HIT_DIE')
      const id='event/'+revision+'/rest/'+i+'/'+die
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
    const locked=(u.nutrition?.foodLocks??0)+(u.nutrition?.waterLocks??0)
    bounded(locked,0,u.exhaustion)
    if((modern||options.foodAndDrink)&&u.exhaustion>locked) u.exhaustion--
    syncMaximum(c,u)
    u.health.temporary=0
    if(!project(c,frame,actor).noHealing) u.health=changeHealth(u.health,{kind:'heal',amount:u.health.maximum})
    h.lastLongRest=f.time
  }
  h.spentDice=spent
  h.restCredit=f.time
  return {kind:'resolved',frame} as const
}

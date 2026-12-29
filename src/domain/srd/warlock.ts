import {Transition,type Frame,type Catalog} from './effects.ts'
import {bounded,resolveSource} from './registry.ts'
import {character,changeSlots} from './character.ts'

// The authoritative activity log supplies the start of an uninterrupted rite.
export function pactRite(c:Catalog,f:Frame,revision:number,actor:string,started:number,
  operation:'magicalCunning'|'eldritchMaster'){
  const t=new Transition(c,f,revision)
  const {index,load}=c
  const u=t.get(actor),h=u.hero
  const modern=index.edition==='2024'
  if(operation!==(modern?'magicalCunning':'eldritchMaster')) throw Error('EDITION')
  if(!h||h.riteSpent||t.view(actor).status.incapacitated) throw Error('RITE_UNAVAILABLE')
  if(f.time-bounded(started,h.restCredit??0,f.time)!==60) throw Error('RITE_TIME')
  const base=index.operations[operation],upgrade=index.operations.eldritchMaster
  if(base?.length!==1||upgrade?.length!==1||modern&&!index.requires[upgrade[0]]?.includes(base[0]))
    throw Error('RITE_BINDING')
  const sheet=character(c,index.edition).derive(h.training)
  const data=resolveSource(index,index.edition,base[0],load).data
  const owner=modern?data.parent:data.owner
  if(typeof owner!=='string'||!sheet.levels[owner]||!sheet.features.includes(base[0])) throw Error('RITE_FEATURE')
  const {pact}=sheet
  const r=u.resources
  if(pact.count!==r.capacity.pact.count||pact.level!==r.capacity.pact.level) throw Error('PACT_CAPACITY')
  const master=sheet.features.includes(upgrade[0])
  const restored=Math.min(r.spent.pact,master?pact.count:Math.ceil(pact.count/2))
  if(!restored) throw Error('NO_SPENT_PACT')
  r.spent=changeSlots(r.capacity,r.spent,{kind:'recoverPact',count:restored})
  h.riteSpent=true
  return {frame:t.frame,restored,source:base[0],upgrade:modern&&master?upgrade[0]:undefined}
}

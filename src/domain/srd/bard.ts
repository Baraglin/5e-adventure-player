import {bounded} from './registry.ts'
import {character,changeSlots} from './character.ts'
import {distance} from './distance.ts'
import {execute,type Test,type Evidence} from './rules.ts'
import type {Transition} from './effects.ts'

function pool(t:Transition,actor:string){
  const c=t.catalog,{index,rules}=c
  const hero=t.get(actor).hero
  if(!hero) throw Error('BARD')
  const [source]=index.operations.bardicInspiration
  const sheet=character(c,index.edition).derive(hero.training)
  const cls=index.requires[source].find(id=>Object.hasOwn(index.classes,id))
  if(!cls||!sheet.features.includes(source)||!sheet.levels[cls]) throw Error('BARD_FEATURE')
  const modifier=execute(rules,index.edition,{op:'ability',score:hero.training.scores.Charisma}) as number
  const maximum=Math.max(1,modifier)
  const spent=bounded(hero.inspirationSpent??0,0,maximum)
  const level=sheet.levels[cls]
  return {hero,source,spent,maximum,level,font:sheet.features.includes(index.operations.fontOfInspiration[0]),
    superior:sheet.features.includes(index.operations.superiorInspiration[0])}
}

export function inspire(t:Transition,actor:string,target:string,senses:{hears:boolean,sees:boolean}){
  const {hero,source,spent,maximum,level}=pool(t,actor)
  const modern=t.catalog.index.edition==='2024'
  const other=t.get(target),status=t.view(target).status
  if(actor===target||other.health.status==='dead'||status.has('Unconscious')||
    distance(t.get(actor).position,other.position)>60||
    !(senses.hears===true&&status.canHear||modern&&senses.sees===true&&status.canSee))
    throw Error('INSPIRATION_TARGET')
  if(other.effects.some(e=>e.kind==='inspiration')||spent>=maximum) throw Error('INSPIRATION_POOL')
  t.action(actor,'bonus')
  t.add(target,{kind:'inspiration',owner:actor,source,sides:level>=15?12:level>=10?10:level>=5?8:6,
    until:{kind:'time',at:t.frame.time+(modern?3600:600)}})
  hero.inspirationSpent=spent+1
}

export type InspirationChoice={window:'beforeDisclosure'|'failure',proof:Evidence}

// Validate the choice window and the second roll against the pending test.
export function inspirationBonus(t:Transition,actor:string,testId:string,failed:boolean,
  window:InspirationChoice['window'],proof?:Evidence){
  const {index}=t.catalog
  const u=t.get(actor),die=u.effects.find(e=>e.kind==='inspiration')
  if(!die||die.source!==index.operations.bardicInspiration[0]||die.until.kind!=='time'||
    die.until.at<=t.frame.time||![6,8,10,12].includes(die.sides)) throw Error('INSPIRATION_DIE')
  if(index.edition==='2024'?window!=='failure'||!failed:window!=='beforeDisclosure')
    throw Error('INSPIRATION_WINDOW')
  const id=t.id+'/inspire/'+actor+'/'+testId
  if(!proof) return {kind:'roll',request:{edition:index.edition,id,purpose:'inspiration',sides:die.sides,quantity:1}} as const
  if(proof.id!==id||proof.edition!==index.edition||!Array.isArray(proof.faces)||proof.faces.length!==1)
    throw Error('ROLL_BINDING')
  const bonus=bounded(proof.faces[0],1,die.sides)
  u.effects=u.effects.filter(e=>e!==die)
  return {kind:'applied',bonus} as const
}

// Called inside the same authoritative test resolution, before committing
// its consequences. Never expose the legacy outcome before the decision.
export function inspiredTest(t:Transition,actor:string,test:Test,roll:Evidence,
  window:'beforeDisclosure'|'failure',proof?:Evidence){
  const {index,rules}=t.catalog
  const original=execute(rules,index.edition,test,roll)
  if(typeof original!=='object'||!('success' in original)) throw Error('TEST')
  const applied=inspirationBonus(t,actor,test.id,!original.success,window,proof)
  if(applied.kind==='roll') return applied
  const {bonus}=applied
  const result=execute(rules,index.edition,{...test,modifier:test.modifier+bonus},roll)
  if(typeof result!=='object'||!('success' in result)) throw Error('TEST')
  return {kind:'resolved',bonus,result} as const
}

export function refreshInspiration(t:Transition,actor:string,event:'long'|'short'|'initiative'){
  if(!t.get(actor).hero?.inspirationSpent) return
  const {hero,font,superior,maximum,spent}=pool(t,actor)
  if(event==='long'||event==='short'&&font) delete hero.inspirationSpent
  if(event==='initiative'&&superior){
    hero.inspirationSpent=t.catalog.index.edition==='2014'?
      (spent===maximum?spent-1:spent):Math.min(spent,Math.max(0,maximum-2))
  }
}

export function fontExchange(t:Transition,actor:string,slot:{pool:'spell'|'created'|'pact',rank:number}){
  const {hero,font,spent}=pool(t,actor)
  if(!font||!spent||t.catalog.index.edition!=='2024') throw Error('FONT_EXCHANGE')
  const r=t.get(actor).resources
  r.spent=changeSlots(r.capacity,r.spent,{kind:'cast',pool:slot.pool,rank:slot.rank,spellLevel:1})
  hero.inspirationSpent=spent-1
}

// Resolve the unmodified roll exactly once, then retain the bonus across
// any defensive response. Pending commands discard their staged transition.
export function withInspiration<T>(t:Transition,actor:string,id:string,choice:InspirationChoice|undefined,
  resolve:(bonus:number)=>T){
  const first=resolve(0)
  if(choice===undefined) return {result:first,bonus:0}
  if(!choice?.proof||!first||typeof first!=='object'||!('success' in first)||typeof first.success!=='boolean')
    throw Error('INSPIRATION_ROLL')
  const extra=inspirationBonus(t,actor,id,!first.success,choice.window,choice.proof)
  if(extra.kind!=='applied') throw Error('INSPIRATION_ROLL')
  return {result:resolve(extra.bonus),bonus:extra.bonus}
}

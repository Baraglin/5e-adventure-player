import {bounded,resolveSource} from './registry.ts'
import {character} from './character.ts'
import type {Progression} from './character.ts'
import {execute} from './rules.ts'
import type {Evidence,Test} from './rules.ts'
import {changeHealth} from './vitality.ts'
import type {Health} from './vitality.ts'

type Catalog=Parameters<typeof character>[0]
type Spent={wind:number,surge:number,indomitable:number,lastSurgeTurn:number|null}
type Prior={test:Test,evidence:Evidence}
type Study=ReadonlyMap<string,number>

export function fighter(catalog:Catalog,progression:Progression){
  const {index,rules,load}=catalog
  const edition=index.edition
  const modern=edition==='2024'
  const state=character(catalog,edition).derive(progression)
  const classId=index.progression['fighter:class'][0]
  const level=bounded(state.levels[classId],1,20)
  const levels=resolveSource(index,edition,classId,load).data.levels as string[]
  const row=resolveSource(index,edition,levels[level-1],load)
  const owns=(title:string)=>state.features.includes(index.progression['fighter:'+title]?.[0])
  const limits={
    wind:modern?Number(row.data.secondWind):1,
    surge:!owns('Action Surge')?0:level>=17?2:1,
    indomitable:!owns('Indomitable')?0:level>=17?3:level>=13?2:1
  }
  const attacks=modern?(owns('Three Extra Attacks')?4:owns('Two Extra Attacks')?3:owns('Extra Attack')?2:1):
    level>=20?4:level>=11?3:owns('Extra Attack')?2:1
  function validate(spent:Spent){
    for(const key of ['wind','surge','indomitable'] as const) bounded(spent[key],0,limits[key])
    if(spent.lastSurgeTurn!==null) bounded(spent.lastSurgeTurn,0,Number.MAX_SAFE_INTEGER)
  }
  function recover(spent:Spent,rest:'short'|'long'){
    validate(spent)
    if(rest!=='short'&&rest!=='long') throw Error('REST')
    return {wind:modern&&rest==='short'?Math.max(0,spent.wind-1):0,surge:0,lastSurgeTurn:null,
      indomitable:rest==='long'?0:spent.indomitable}
  }
  function surge(spent:Spent,turn:number,action:'magic'|'other'){
    validate(spent)
    bounded(turn,0,Number.MAX_SAFE_INTEGER)
    if(!['magic','other'].includes(action)||modern&&action==='magic'||spent.surge>=limits.surge||
      spent.lastSurgeTurn!==null&&turn<=spent.lastSurgeTurn) throw Error('SURGE')
    return {...spent,surge:spent.surge+1,lastSurgeTurn:turn}
  }
  function failed(prior:Prior,purpose:'ability'|'save'){
    if(prior.test.op!=='d20'||prior.test.purpose!==purpose||!prior.evidence) throw Error('PRIOR')
    const result=execute(rules,edition,prior.test,prior.evidence)
    if(typeof result!=='object'||!('success' in result)||result.success!==false) throw Error('PRIOR')
    return result.total!
  }
  function indomitable(spent:Spent,prior:Prior,evidence?:Evidence){
    validate(spent)
    failed(prior,'save')
    if(spent.indomitable>=limits.indomitable) throw Error('INDOMITABLE')
    const input={...prior.test,id:prior.test.id+'/indomitable',modifier:prior.test.modifier+(modern?level:0)}
    const roll=execute(rules,edition,input,evidence)
    return {roll,spent:evidence?{...spent,indomitable:spent.indomitable+1}:spent}
  }
  type Wind={kind:'heal',id:string,health:Health,speed:number,bonusAvailable:boolean}|
    {kind:'mind',prior:Prior}
  function wind(spent:Spent,event:Wind,evidence?:Evidence){
    validate(spent)
    if(!owns('Second Wind')||spent.wind>=limits.wind) throw Error('WIND')
    if(event.kind==='mind'&&!owns('Tactical Mind')) throw Error('TACTICAL')
    if(event.kind==='heal'&&(!event.bonusAvailable||event.health.status!=='alive')) throw Error('BONUS')
    const priorTotal=event.kind==='mind'?failed(event.prior,'ability'):0
    const id=event.kind==='mind'?event.prior.test.id+'/mind':event.id
    if(!id||id.length>128) throw Error('REQUEST')
    if(!evidence) return {kind:'roll',edition,id,quantity:1,sides:10,purpose:event.kind} as const
    if(evidence.edition!==edition||evidence.id!==id||!Array.isArray(evidence.faces)||evidence.faces.length!==1)
      throw Error('ROLL_BINDING')
    const face=bounded(evidence.faces[0],1,10)
    const used={...spent,wind:spent.wind+1}
    if(event.kind==='mind'){
      const total=bounded(priorTotal+face,-2147483648,2147483647)
      const success=total>=event.prior.test.target
      return {kind:'mind',total,success,spent:success?used:spent} as const
    }
    const safeMovement=owns('Tactical Shift')?Math.floor(bounded(event.speed,0,2147483647)/2):0
    return {kind:'heal',spent:used,health:changeHealth(event.health,{kind:'heal',amount:face+level}),
      bonusAvailable:false,safeMovement} as const
  }
  // Turn is the number of this fighter's turns begun. End the benefit at
  // the end of the next turn, including attacks made between turns.
  function study(previous:Study,target:string,turn:number,turnEnded:boolean,hit?:boolean){
    if(!owns('Studied Attacks')||!target||target.length>128) throw Error('STUDY')
    bounded(turn,0,2147483646)
    bounded(previous.size,0,256)
    const active=new Map([...previous].filter(([,expiry])=>turnEnded?expiry>turn:expiry>=turn))
    const advantage=active.has(target)
    if(hit===undefined) return {advantage,active}
    active.delete(target)
    if(!hit) active.set(target,turn+1)
    bounded(active.size,0,256)
    return {advantage,active}
  }
  return {limits,attacks,recover,surge,indomitable,wind,study}
}

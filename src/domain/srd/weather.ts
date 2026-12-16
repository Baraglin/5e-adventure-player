import type {Catalog} from './effects.ts'
import {bounded,resolveSource,type Edition} from './registry.ts'
import type {Evidence} from './rules.ts'

const axes=['Temperature','Wind','Precipitation'] as const
type Conditions=Record<typeof axes[number],number>&{direction:number}
type Environment={outdoors:boolean,sky:boolean,concentrating:boolean}
type Control={edition:Edition,until:number,time:number,current:Conditions,pending?:{at:number,next:Conditions}}

export function forecast(c:Catalog,state:Conditions){
  bounded(state.direction,0,359)
  return axes.map(axis=>{
    const stage=bounded(state[axis],1,axis==='Temperature'?6:5)
    const ids=c.index.progression['weather:'+axis+':'+stage]
    if(ids?.length!==1) throw Error('WEATHER_TABLE')
    const row=resolveSource(c.index,c.rules.edition,ids[0],c.load)
    const cells=row.data.cells as {stage:number,condition:string}
    if(cells.stage!==stage||typeof cells.condition!=='string') throw Error('WEATHER_STAGE')
    return cells.condition
  })
}

// Seconds since session epoch. The world supplies local conditions and handles gradual restoration.
export function beginWeather(c:Catalog,time:number,current:Conditions,env:Environment):Control{
  bounded(time,0,2147483647-28800)
  forecast(c,current)
  if(env.outdoors!==true||env.concentrating!==true||typeof env.sky!=='boolean'||
    c.index.edition==='2014'&&!env.sky) throw Error('WEATHER_EXPOSURE')
  return {edition:c.index.edition,time,until:time+28800,current:{...current}}
}

export function advanceWeather(c:Catalog,state:Control,time:number,env:Environment,first?:'end'|'change'){
  if(state.edition!==c.index.edition) throw Error('EDITION')
  bounded(time,state.time,2147483647)
  if([env.outdoors,env.sky,env.concentrating].some(v=>typeof v!=='boolean')) throw Error('ENVIRONMENT')
  const ends=!env.concentrating||(state.edition==='2014'?!env.sky:!env.outdoors)||time>=state.until
  const p=state.pending
  const tie=p&&ends&&p.at===Math.min(time,state.until)
  if(tie&&first!=='end'&&first!=='change') throw Error('WEATHER_ORDER_RULING')
  const current=p&&(tie?first==='change':p.at<=time&&p.at<state.until)?p.next:state.current
  forecast(c,current)
  if(ends) return {kind:'gradualReturn' as const,from:{...current}}
  const active:Control={...state,time,current:{...current}}
  if(p&&p.at<=time) delete active.pending
  return {kind:'active' as const,state:active}
}

export function changeWeather(c:Catalog,state:Control,next:Conditions,id:string,proof?:Evidence){
  if(state.edition!==c.index.edition||state.pending||state.time>=state.until||
    typeof id!=='string'||!id||id.length>128) throw Error('WEATHER_REQUEST')
  forecast(c,state.current)
  forecast(c,next)
  const changes=axes.filter(axis=>next[axis]!==state.current[axis])
  if(!changes.length||changes.some(axis=>Math.abs(next[axis]-state.current[axis])!==1)||
    next.direction!==state.current.direction&&!changes.includes('Wind')) throw Error('WEATHER_STEP')
  if(!proof) return {kind:'roll' as const,id,edition:state.edition,sides:[4],purpose:'weatherDelay'}
  if(proof.id!==id||proof.edition!==state.edition||!Array.isArray(proof.faces)||proof.faces.length!==1)
    throw Error('ROLL_BINDING')
  const at=state.time+600*bounded(proof.faces[0],1,4)
  return {kind:'scheduled' as const,state:{...state,pending:{at,next:{...next}}}}
}

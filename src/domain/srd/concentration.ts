import {bounded,resolveSource} from './registry.ts'
import type {character} from './character.ts'
import type {Evidence} from './rules.ts'
import {execute} from './rules.ts'

type Save={id:string,modifier:number,advantage:boolean,disadvantage:boolean,exhaustion:number}
type Event=
  | {kind:'begin',effect:string,expiresAt:number|null}
  | {kind:'release'|'death'|'incapacitated'|'time'}
  | ({kind:'damage',amount:number}|{kind:'environment',ruling:string})&Save
type Focus={source:string,effect:string,expiresAt:number|null}
type Catalog=Parameters<typeof character>[0]

// One event per damage source. The active effect remains unchanged pending
// evidence. All times use the same monotone game clock supplied by the caller.
export function concentrate(catalog:Catalog,focus:Focus|null,now:number,event:Event,evidence?:Evidence){
  const {index,rules,load}=catalog
  const ids=index.progression['casting:concentration']
  if(ids?.length!==1||rules.source!==index.source||focus&&focus.source!==index.source) throw Error('FOCUS')
  resolveSource(index,rules.edition,ids[0],load)
  bounded(now,0,Number.MAX_SAFE_INTEGER)
  const active=focus&&(focus.expiresAt===null||bounded(focus.expiresAt,0,Number.MAX_SAFE_INTEGER)>now)?focus:null
  const finish=(next:Focus|null)=>{
    if(evidence) throw Error('UNREQUESTED')
    return {kind:'resolved' as const,focus:next,ended:focus!==next?focus?.effect:null}
  }
  switch(event.kind){
    case 'begin':
      if(!event.effect||event.effect.length>128||event.effect===focus?.effect) throw Error('EFFECT')
      if(event.expiresAt!==null) bounded(event.expiresAt,now+1,Number.MAX_SAFE_INTEGER)
      return finish({source:index.source,effect:event.effect,expiresAt:event.expiresAt})
    case 'time':return finish(active)
    case 'death':case 'incapacitated':case 'release':return finish(null)
    case 'damage':case 'environment':{
      if(event.kind==='environment'&&(index.edition!=='2014'||!event.ruling)) throw Error('RULING')
      if(!active||event.kind==='damage'&&!bounded(event.amount,0,2147483647)) return finish(active)
      const dc=event.kind==='environment'?10:Math.max(10,Math.floor(event.amount/2))
      const target=index.edition==='2024'?Math.min(dc,30):dc
      const roll=execute(rules,index.edition,{op:'d20',purpose:'save',target,id:event.id,
        modifier:event.modifier,advantage:event.advantage,disadvantage:event.disadvantage,
        exhaustion:event.exhaustion},evidence)
      if(!evidence) return {kind:'pending' as const,focus,roll,target}
      if(typeof roll!=='object'||!('success' in roll)) throw Error('SAVE')
      return {kind:'resolved' as const,focus:roll.success?active:null,ended:roll.success?null:active.effect,roll,target}
    }
    default:throw Error('EVENT')
  }
}

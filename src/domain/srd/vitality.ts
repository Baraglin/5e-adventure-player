import {bounded} from './registry.ts'

// Character HP transitions after defenses and effect-specific exceptions.
export type Health = {
  status:'alive'|'dying'|'stable'|'dead', maximum:number, hp:number,
  temporary:number, successes:number, failures:number
}
export type HealthChange =
  | {kind:'hit',amount:number,critical:boolean}
  | {kind:'heal',amount:number}
  | {kind:'temporary',amount:number,accept:boolean}
  | {kind:'stabilize'}

export function validateHealth(state:Health) {
  bounded(state.maximum,1,2147483647)
  bounded(state.hp,0,state.maximum)
  bounded(state.temporary,0,2147483647)
  bounded(state.successes,0,2)
  bounded(state.failures,0,2)
  if (!['alive','dying','stable','dead'].includes(state.status) ||
      (state.status==='alive')!==(state.hp>0) ||
      state.status!=='dying'&&(state.successes!==0||state.failures!==0)) throw Error('HEALTH')
}

export function changeHealth(state:Health,event:HealthChange):Health {
  validateHealth(state)
  if (state.status==='dead') throw Error('DEAD')
  if (event.kind==='stabilize') {
    if (state.status!=='dying') throw Error('NOT_DYING')
    return {...state,status:'stable',successes:0,failures:0}
  }
  const amount=bounded(event.amount,0,2147483647)
  if (event.kind==='temporary') {
    if (typeof event.accept!=='boolean') throw Error('TEMP_CHOICE')
    return {...state,temporary:event.accept?amount:state.temporary}
  }
  if (event.kind==='heal') return amount===0?{...state}:
    {...state,hp:Math.min(state.maximum,state.hp+amount),status:'alive',successes:0,failures:0}
  if (event.kind!=='hit'||typeof event.critical!=='boolean') throw Error('DAMAGE_INPUT')
  if (!amount) return {...state}
  const temporary=Math.max(0,state.temporary-amount)
  const remaining=Math.max(0,amount-state.temporary)
  const hp=Math.max(0,state.hp-remaining)
  if (hp>0) return {...state,hp,temporary}
  const failures=state.hp===0?state.failures+(event.critical?2:1):0
  if (remaining-state.hp>=state.maximum||failures>=3)
    return {...state,hp,temporary,status:'dead',successes:0,failures:0}
  return {...state,hp,temporary,status:'dying',failures}
}

import {bounded,resolveSource,type Edition} from './registry.ts'
import type {Catalog} from './effects.ts'

export const coins=['cp','sp','ep','gp','pp'] as const
type Counts=Record<typeof coins[number],number>
type Purse={edition:Edition,counts:Counts}

function check(counts:Counts){
  if(Object.keys(counts).length!==coins.length) throw Error('COINS')
  for(const key of coins){
    if(!Object.hasOwn(counts,key)) throw Error('DENOMINATION')
    bounded(counts[key],0,2147483647)
  }
}

export function copper(c:Catalog,purse:Purse){
  const ids=c.index.progression.coins
  if(purse.edition!==c.rules.edition||ids?.length!==1) throw Error('COIN_TABLE')
  const rates=resolveSource(c.index,purse.edition,ids[0],c.load).copper
  if(!rates) throw Error('RATES')
  check(purse.counts)
  return coins.reduce((sum,key,i)=>bounded(sum+rates[i]*purse.counts[key],0,Number.MAX_SAFE_INTEGER),0)
}

// Exact tender and change are selected by the parties. Never mint unavailable coins.
export function settle(c:Catalog,buyer:Purse,seller:Purse,priceCopper:number,tender:Counts,change:Counts){
  const edition=c.index.edition
  if(buyer===seller||buyer.counts===seller.counts) throw Error('SELF_PAYMENT')
  const before=copper(c,buyer)+copper(c,seller)
  if(copper(c,{edition,counts:tender})-copper(c,{edition,counts:change})!==
    bounded(priceCopper,0,Number.MAX_SAFE_INTEGER)) throw Error('PRICE')
  function transfer(from:Purse,out:Counts,incoming:Counts){
    const counts={...from.counts}
    for(const key of coins){
      if(counts[key]<out[key]) throw Error('FUNDS')
      counts[key]+=incoming[key]-out[key]
    }
    return {edition,counts}
  }
  const paid=transfer(buyer,tender,change),received=transfer(seller,change,tender)
  if(copper(c,paid)+copper(c,received)!==before) throw Error('BALANCE')
  return {buyer:paid,seller:received}
}

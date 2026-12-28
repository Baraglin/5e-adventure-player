import {bounded,resolveSource,marketSpec,type Edition} from './registry.ts'
import type {Catalog} from './effects.ts'

export const coins=['cp','sp','ep','gp','pp'] as const
type Counts=Record<typeof coins[number],number>
export type Purse={edition:Edition,counts:Counts}

function check(counts:Counts){
  if(Object.keys(counts).length!==coins.length) throw Error('COINS')
  for(const key of coins){
    if(!Object.hasOwn(counts,key)) throw Error('DENOMINATION')
    bounded(counts[key],0,2147483647)
  }
}

// SRD 5.1 p62 and 5.2.1 p89. Compare in fiftieths of an ounce so
// fractional loads never round down or accumulate per-denomination rounding.
export function exceedsLoad(c:Catalog,limit:number,otherOunces:number,purse?:Purse){
  bounded(otherOunces,0,2147483647)
  if(purse===undefined) return otherOunces>limit
  if(purse.edition!==c.index.edition||c.rules.edition!==purse.edition) throw Error('EDITION')
  check(purse.counts)
  const count=coins.reduce((n,key)=>n+purse.counts[key],0)
  return otherOunces*50+count*16>limit*50
}

export function copper(c:Catalog,purse:Purse){
  const ids=c.index.progression.coins
  if(purse.edition!==c.rules.edition||ids?.length!==1) throw Error('COIN_TABLE')
  const rates=marketSpec(resolveSource(c.index,purse.edition,ids[0],c.load),'copper')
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

export type Tariff={currency:typeof coins[number],amount:number}&(
  {kind:'rate',unit:'day'|'mile'|'each',minimum:boolean}|
  {kind:'casting',settlement:'village'|'town'|'city'})
type Service={kind:'rate',unit:'day'|'mile'|'each',quantity:number,agreedCopper?:number}|
  {kind:'casting',settlement:'village'|'town'|'city',rank:number,componentsCopper:number}

export function fee(c:Catalog,id:string,service:Service){
  const rate=marketSpec(resolveSource(c.index,c.rules.edition,id,c.load),'tariff')
  if(!rate) throw Error('TARIFF')
  const base=copper(c,{edition:c.index.edition,counts:{cp:0,sp:0,ep:0,gp:0,pp:0,[rate.currency]:rate.amount}})
  if(rate.kind==='casting'&&service.kind==='casting'){
    const towns=['village','town','city']
    const rank=bounded(service.rank,0,9)
    if(c.index.edition!=='2024'||c.index.progression['castingFee:'+rank]?.[0]!==id||
      towns.indexOf(service.settlement)<towns.indexOf(rate.settlement)) throw Error('AVAILABILITY')
    return base+bounded(service.componentsCopper,0,Number.MAX_SAFE_INTEGER-base)
  }
  if(rate.kind!=='rate'||service.kind!=='rate'||service.unit!==rate.unit) throw Error('SERVICE_UNIT')
  const amount=service.agreedCopper??base
  bounded(amount,base,rate.minimum?2147483647:base)
  return bounded(amount*bounded(service.quantity,1,2147483647),0,Number.MAX_SAFE_INTEGER)
}

export function payService(c:Catalog,id:string,service:Service,buyer:Purse,provider:Purse,tender:Counts,change:Counts){
  const cost=fee(c,id,service)
  return {...settle(c,buyer,provider,cost,tender,change),receipt:{id,cost,service:{...service}}}
}

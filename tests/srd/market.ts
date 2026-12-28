import {verifyCoins} from './coins.ts'
import {verifyTransport} from './transport.ts'
import assert from 'node:assert/strict'
import {marketEvents,marketKeys,marketSpec,resolveSource} from '../../src/domain/srd/registry.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'
import {impactClosure} from './evidence.ts'

export function verifyMarket(c:Catalog,local=false){
  const {index,load}=c
  if(local){
    verifyCoins(c,new Map(),new Map())
    verifyTransport(c,new Map(),new Map())
  }
  const [table]=index.progression.coins
  const rates=index.requires[table]
  assert.equal(rates.length,5)
  const affected=impactClosure(index,[rates[0]])
  for(const key of marketKeys){
    const ids=index.operations['market.'+key]
    if(key==='passage'&&index.edition==='2014'){
      assert.equal(ids,undefined)
      assert.equal(index.events[marketEvents[key]],undefined)
      continue
    }
    assert(ids.length)
    assert.deepEqual(ids,index.events[marketEvents[key]])
    for(const id of ids){
      const row=resolveSource(index,index.edition,id,load)
      assert(marketSpec(row,key))
      assert.equal(marketSpec({...row,category:'spell'},key),undefined)
      assert(affected.has(id))
      if(key!=='copper') assert(index.requires[id].includes(table))
    }
  }
  for(const rate of rates){
    assert.equal(resolveSource(index,index.edition,rate,load).data.parent,table)
    assert(!affected.has(rate)||rate===rates[0])
  }
  assert(index.operations['market.transport'].some(id=>index.category.armor.includes(id)))
}

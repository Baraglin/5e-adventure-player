import assert from 'node:assert/strict'
import {coins,copper,settle} from '../../src/domain/srd/coins.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'

export function verifyCoins(c:Catalog,verified:Map<string,string>){
  const {edition,progression,reverse}=c.index
  const empty={cp:0,sp:0,ep:0,gp:0,pp:0}
  const buyer={edition,counts:{...empty,pp:1}},seller={edition,counts:{...empty,sp:3,ep:1}}
  for(const [i,key] of coins.entries()){
    assert.equal(copper(c,{edition,counts:{...empty,[key]:1}}),[1,10,50,100,1000][i])
  }
  const result=settle(c,buyer,seller,920,buyer.counts,seller.counts)
  assert.deepEqual(result,{buyer:seller,seller:buyer})
  assert.equal(buyer.counts.pp,1)
  assert.throws(()=>settle(c,buyer,seller,921,buyer.counts,seller.counts),/PRICE/)
  assert.throws(()=>settle(c,buyer,seller,1000,{...empty,gp:10},empty),/FUNDS/)
  assert.throws(()=>settle(c,buyer,seller,999,buyer.counts,{...empty,cp:1}),/FUNDS/)
  assert.throws(()=>copper(c,{edition:edition==='2014'?'2024':'2014',counts:empty}))
  for(const cp of [-1,0.5,2147483648]) assert.throws(()=>copper(c,{edition,counts:{...empty,cp}}))
  const table=progression.coins[0]
  const rows=reverse[table].filter(id=>c.index.category.tableRow.includes(id))
  assert.equal(rows.length,5)
  for(const id of [table,...rows]) verified.set(id,'copper')
}

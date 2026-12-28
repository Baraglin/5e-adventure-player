import {loadLimit} from '../../src/domain/srd/objects.ts'
import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {coins,copper,settle,fee,payService} from '../../src/domain/srd/coins.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'

export function verifyCoins(c:Catalog,verified:Map<string,string>,cases:Witnesses){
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
  const capacity=150*16
  const pack=(counts:typeof empty)=>({edition,counts})
  for(const key of coins){
    const limit=pack({...empty,[key]:50})
    assert(loadLimit(c,'Medium',10,'carry',capacity-16,30,limit).allowed)
    assert.equal(loadLimit(c,'Medium',10,'push',capacity-16,30,limit).speed,30)
    limit.counts[key]++
    assert(!loadLimit(c,'Medium',10,'carry',capacity-16,30,limit).allowed)
    assert.equal(loadLimit(c,'Medium',10,'push',capacity-16,30,limit).speed,5)
  }
  const mixed=pack({cp:1,sp:1,ep:1,gp:0,pp:0})
  assert(loadLimit(c,'Medium',10,'carry',capacity-1,30,mixed).allowed)
  assert(!loadLimit(c,'Medium',10,'carry',capacity-1,30,result.buyer).allowed)
  assert(loadLimit(c,'Medium',10,'carry',capacity-1,30,buyer).allowed)
  assert.throws(()=>loadLimit(c,'Medium',10,'carry',0,30,{...mixed,edition:edition==='2014'?'2024':'2014'}),/EDITION/)
  assert.throws(()=>loadLimit(c,'Medium',10,'carry',0,30,pack({...empty,cp:-1})),/RANGE/)
  const rows=reverse[table].filter(id=>c.index.category.tableRow.includes(id))
  assert.equal(rows.length,5)
  rows.sort((a,b)=>resolveSource(c.index,edition,a,c.load).span[0]-resolveSource(c.index,edition,b,c.load).span[0])
  const rates=[1,10,50,100,1000]
  for(const [i,key] of coins.entries()){
    const name=['Copper','Silver','Electrum','Gold','Platinum'][i]
    const modern=edition==='2024'
    const label=modern?name+' Piece ('+key.toUpperCase()+')':name+' ('+key+')'
    const ratios=(modern?[3]:[0,1,2,3,4]).map(j=>{
      const a=rates[i],b=rates[j]
      const left=copper(c,{edition,counts:{...empty,[key]:b}})
      assert.equal(left,copper(c,{edition,counts:{...empty,[coins[j]]:a}}))
      return a<b?'1/'+(b/a).toLocaleString('en-US'):(a/b).toLocaleString('en-US')
    })
    assert.throws(()=>copper(c,{edition,counts:{...empty,[key]:-1}}),/RANGE/)
    cases.set(rows[i],{family:'coinRate',positive:['unit','exchange-ratios'],negative:['negative-count'],
      expected:{printed:[label,...ratios].join(' ')}})
  }
  cases.set(table,{family:'copper',positive:['exact-change','coin-weight','mixed-denominations','post-payment-load'],negative:['price-mismatch','unavailable-tender','over-capacity','foreign-purse','negative-count'],expected:rates})
  for(const id of [table,...rows]) verified.set(id,'copper')
}

import {resolveSource} from '../../src/domain/srd/registry.ts'

export function verifyServices(c:Catalog,verified:Map<string,string>,cases:Witnesses){
  const {edition,category,progression}=c.index,modern=edition==='2024'
  const get=(id:string)=>resolveSource(c.index,edition,id,c.load)
  const rates=category.tableRow.map(get).filter(row=>row.tariff?.kind==='rate')
  function check(title:string,expected:number[],days:number[],miles:number[],minimum:number[]){
    const rows=rates.filter(row=>get(String(row.data.parent)).name===title).sort((a,b)=>a.span[0]-b.span[0])
    assert.equal(rows.length,expected.length)
    for(const [i,row] of rows.entries()){
      const unit=days.includes(i)?'day':miles.includes(i)?'mile':'each'
      const request={kind:'rate' as const,unit,quantity:3} as const
      assert.equal(fee(c,row.id,request),expected[i]*3,row.name)
      assert.throws(()=>fee(c,row.id,{...request,unit:unit==='day'?'each':'day'}))
      assert.throws(()=>fee(c,row.id,{...request,agreedCopper:expected[i]-1}))
      const higher=()=>fee(c,row.id,{...request,agreedCopper:expected[i]+1})
      if(minimum.includes(i)) assert.equal(higher(),3*(expected[i]+1))
      else assert.throws(higher)
      const counts={cp:3*expected[i],sp:0,ep:0,gp:0,pp:0}
      const change={...counts,cp:0}
      const paid=payService(c,row.id,request,{edition,counts},{edition,counts:change},counts,change)
      assert.equal(paid.seller.counts.cp,3*expected[i])
      assert.equal(paid.buyer.counts.cp,0)
      verified.set(row.id,'payService')
      cases.set(row.id,{family:'service',positive:['seller-credit','buyer-debit'],
        negative:['wrong-unit','underpayment'],expected:{unit,copper:expected[i]}})
    }
  }
  if(modern){
    check('Food, Drink, and Lodging',[4,2,10,7,10,50,80,200,400,1,2,10,20,30,60,20,1000],[3,4,5,6,7,8],[],[])
    check('Hirelings',[200,20,2],[0,1],[2],[0])
    const food=category.table.map(get).find(r=>r.name==='Food, Drink, and Lodging')!
    const fleet=category.table.map(get).find(r=>r.name==='Airborne and Waterborne Vehicles')!
    assert.equal((food.data.continuation as number[])[0],fleet.span[1])
    const fees=new Map<string,{ranks:number[],gp:number,place:string}>()
    for(const [rank,gp] of [30,50,200,300,2000,2000,20000,20000,20000,100000].entries()){
      const ids=progression['castingFee:'+rank]
      assert.equal(ids.length,1)
      for(const [size,settlement] of (['village','town','city'] as const).entries()){
        const quote=()=>fee(c,ids[0],{kind:'casting',rank,settlement,componentsCopper:17})
        if(size<(rank<3?0:rank<6?1:2)) assert.throws(quote)
        else assert.equal(quote(),gp*100+17)
      }
      assert.throws(()=>fee(c,ids[0],{kind:'casting',rank:rank===9?0:9,settlement:'city',componentsCopper:0}))
      verified.set(ids[0],'fee')
      const place=rank<3?'Village, town, or city':rank<6?'Town or city only':'City only'
      const group=fees.get(ids[0])??{ranks:[],gp,place}
      assert(group.gp===gp&&group.place===place)
      group.ranks.push(rank)
      fees.set(ids[0],group)
    }
    for(const [id,{ranks,gp,place}] of fees){
      const label=ranks.length>1?ranks[0]+'–'+ranks.at(-1):ranks[0]||'Cantrip'
      cases.set(id,{family:'castingFee',positive:ranks.map(k=>'quote-'+k),negative:ranks.map(k=>'wrong-rank-'+k),
        expected:{printed:[label,place,gp.toLocaleString('en-US'),'GP'].join(' ')}})
    }
  }else{
    check('Food, Drink, and Lodging',[20,4,1000,2,10,7,10,50,80,200,400,3,6,30,50,80,200,30,20,1000],
      [5,6,7,8,9,10,11,12,13,14,15,16],[],[])
    check('Services',[3,1,200,20,2,1,10],[2,3],[0,4,6],[2])
    check('Lifestyle Expenses',[0,10,20,100,200,400,1000],[0,1,2,3,4,5,6],[],[6])
    assert.equal(progression['castingFee:0'],undefined)
  }
}

import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {trapArea,trapAttack} from '../../src/domain/srd/area.ts'
import type {Frame,Catalog} from '../../src/domain/srd/effects.ts'

export function verifyTraps(c:Catalog,f:Frame,verified:Map<string,string>,cases:Witnesses){
  const {edition,progression}=c.index
  const shot=(bonus:number)=>trapAttack(c,1,'Setback',bonus,'bolt',13,false,false)
  if(edition==='2024'){
    assert.throws(()=>shot(3),/TRAP/)
    return
  }
  const response={modifier:0,cover:0 as const,advantage:false,disadvantage:false,
    defenses:{immune:false,vulnerable:false,resistant:false}}
  for(const [i,danger] of (['Setback','Dangerous','Deadly'] as const).entries()){
    const [low,high,min,max]=[[10,11,3,5],[12,15,6,8],[16,20,9,12]][i]
    const attack=(bonus:number)=>trapAttack(c,1,danger,bonus,'bolt',min+10,false,false,{edition,id:'bolt',faces:[10]})
    for(const n of [min,max]){
      const {result}=attack(n)
      assert('success' in result&&result.success)
    }
    for(const n of [min-1,max+1]) assert.throws(()=>attack(n))
    for(let level=1;level<=20;level++){
      const count=[[1,2,4],[2,4,10],[4,10,18],[10,18,24]][level<=4?0:level<=10?1:level<=16?2:3][i]
      const area=(dc:number,face:number):ReturnType<typeof trapArea>=>trapArea(c,f,0,{level,danger,dc,ability:'Dex',damage:'Fire',targets:['b']},
        new Map([['b',{...response,save:{edition,id:'event/0/save/0',faces:[face]}}]]),
        {edition,id:'event/0/damage',faces:Array(count).fill(1)})
      for(const dc of [low,high]){
        for(const face of [dc-1,dc]){
          const out=area(dc,face)
          assert(out.kind==='resolved')
          assert.equal(out.frame.units.b.health.hp,30-(face===dc?Math.floor(count/2):count))
          assert.equal(out.frame.units.a.health.hp,30)
          assert.equal(f.units.b.health.hp,30)
        }
      }
      assert.throws(()=>area(low-1,1))
      assert.throws(()=>area(high+1,1))
      verified.set(progression['trap:'+level][0],'trapArea')
    }
    cases.set(progression['trap:'+danger][0],{family:'trapAttack',positive:['low','high'],negative:['below','above'],expected:{low,high,min,max}})
    verified.set(progression['trap:'+danger][0],'trapAttack')
  }
  for(const [low,high] of [[1,4],[5,10],[11,16],[17,20]]){
    const row=progression['trap:'+low][0]
    for(let level=low;level<=high;level++) assert.deepEqual(progression['trap:'+level],[row])
    cases.set(row,{family:'trapArea',positive:['failed-save','half-damage'],negative:['invalid-dc'],expected:{low,high}})
  }
}

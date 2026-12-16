import assert from 'node:assert/strict'
import {dailyNeeds,provision} from '../../src/domain/srd/needs.ts'
import {finishRest} from '../../src/domain/srd/rest.ts'
import {project} from '../../src/domain/srd/effects.ts'
import type {Frame,Catalog} from '../../src/domain/srd/effects.ts'
import {sizes} from '../../src/domain/srd/registry.ts'

export function verifyNeeds(c:Catalog,player:Frame){
  const {edition}=c.index
  const modern=edition==='2024'
  for(const [i,size] of sizes.entries()){
    const food=modern?[4,16,16,64,256,1024][i]:16
    assert.deepEqual(dailyNeeds(c,size,false),{food,water:food*8})
    assert.equal(dailyNeeds(c,size,true).water,modern?food*8:256)
  }
  const start=structuredClone(player)
  start.units.a.size='Medium'
  const supply=(f:Frame,foodOunces:number,waterFluidOunces:number,face?:number)=>{
    const day=(f.units.a.nutrition?.day??0)+1
    return provision(c,f,f.revision,'a',{day,foodOunces,waterFluidOunces,hot:false,first:'food',
      proof:face?{id:'event/'+f.revision+'/needs/'+day,edition,faces:[face]}:undefined})
  }
  const test=(face?:number)=>modern?supply(start,7,128,face):supply(start,16,64,face)
  assert.equal(test().kind,'roll')
  assert.equal(test(modern?10:15).frame!.units.a.exhaustion,0)
  assert.equal(test(modern?9:14).frame!.units.a.exhaustion,1)
  assert.equal(start.units.a.nutrition,undefined)
  const dry=supply(start,16,63).frame!
  assert.equal(dry.units.a.exhaustion,1)
  assert.throws(()=>provision(c,dry,1,'a',{day:1,foodOunces:16,waterFluidOunces:128,hot:false,first:'food'}),/DAY/)
  const worse=supply(dry,16,0).frame!
  assert.equal(worse.units.a.exhaustion,modern?2:3)
  assert.equal(project(c,worse,'a').speed,modern?20:15)
  const rest=(f:Frame)=>{
    const end=structuredClone(f)
    end.time=28800
    return finishRest(c,end,f.revision,'a',{kind:'long',start:0,startingHP:30,
      segments:[{kind:'sleep',seconds:28800}]},{foodAndDrink:true}).frame!
  }
  assert.equal(rest(dry).units.a.exhaustion,1)
  assert.equal(rest(supply(dry,16,128).frame!).units.a.exhaustion,0)
  let hungry=start
  // CON 14 permits five days in 2014. In 2024 the fifth empty day is penalized.
  for(let day=1;day<=6;day++){
    hungry=supply(hungry,0,128).frame!
    assert.equal(hungry.units.a.exhaustion,Math.max(0,day-(modern?4:5)))
  }
  const fed=supply(hungry,16,128).frame!.units.a.nutrition!
  assert.equal(fed.missedHalves,0)
  assert.equal(fed.foodLocks,0)
  let half=start
  for(let i=0;i<11;i++) half=supply(half,8,128).frame!
  assert.equal(half.units.a.exhaustion,modern?0:1)
  if(!modern){
    assert.throws(()=>supply(start,9,128),/RATION/)
    const starving=supply(worse,16,0).frame!
    assert.equal(starving.units.a.health.maximum,400)
    assert.equal(project(c,starving,'a').speed,0)
  }else{
    assert.equal(supply(start,8,64).frame!.units.a.exhaustion,0)
    const block=c.index.category.statblock.find(id=>c.load(c.index.primary[id]).values[id].creature!
      .conditionImmunity[c.index.progression['needs:exhaustion'][0]]==='always')!
    assert(block)
    const creature=structuredClone(start)
    delete creature.units.a.hero
    creature.units.a.statblock=block
    assert.equal(supply(creature,0,0).frame!.units.a.exhaustion,0)
    const monk=structuredClone(start)
    monk.units.a.hero!.training.choices=Array(10).fill({classId:c.index.progression['class:Monk'][0],hp:'fixed'})
    assert.equal(supply(monk,1,0).frame!.units.a.exhaustion,0)
  }
  let empty=start
  for(let n=0;n<(modern?6:4);n++) empty=supply(empty,16,0).frame!
  assert.equal(empty.units.a.health.status,'dead')
  assert.equal(empty.units.a.exhaustion,6)
}

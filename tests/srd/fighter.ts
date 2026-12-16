import assert from 'node:assert/strict'
import {fighter} from '../../src/domain/srd/fighter.ts'

export function verifyFighter(catalog:Parameters<typeof fighter>[0]){
  const {index}=catalog
  const {edition,source}=index
  const modern=edition==='2024'
  const classId=index.progression['fighter:class'][0]
  const scores={Strength:16,Dexterity:10,Constitution:14,Intelligence:10,Wisdom:10,Charisma:10}
  const choice={classId,hp:'fixed' as const}
  const build=(level:number)=>fighter(catalog,{edition,source,scores,choices:Array(level).fill(choice)})
  const empty={surge:0,wind:0,indomitable:0,lastSurgeTurn:null}
  const health={status:'alive' as const,hp:1,maximum:100,successes:0,failures:0,temporary:0}
  const heal={kind:'heal',id:'heal',speed:35,bonusAvailable:true,health} as const
  const proof=(id:string,n:number)=>({edition,id,faces:[n]})
  const prior={test:{id:'old',op:'d20' as const,purpose:'save' as const,target:15,modifier:1,
    advantage:false,disadvantage:false,exhaustion:0},evidence:proof('old',9)}
  for(let n=1;n<=20;n++){
    const f=build(n)
    const wind=modern?(n<4?2:n<10?3:4):1
    assert.deepEqual(f.limits,{wind,surge:n<2?0:n<17?1:2,indomitable:n<9?0:n<13?1:n<17?2:3})
    assert.equal(f.attacks,n<5?1:n<11?2:n<20?3:4)
    const result=f.wind(empty,heal,proof('heal',6))
    assert.equal(result.kind,'heal')
    assert.equal(result.health.hp,7+n)
    assert.equal(result.spent.wind,1)
    assert(!result.bonusAvailable)
    assert.equal(result.safeMovement,modern&&n>=5?17:0)
    assert.throws(()=>f.wind({...empty,wind},heal),/WIND/)
    assert.equal(f.recover({...empty,wind},'short').wind,wind-1)
    assert.deepEqual(f.recover({...empty,wind},'long'),empty)
    if(n>=9){
      const request=f.indomitable(empty,prior)
      assert.deepEqual(request.spent,empty)
      const second=f.indomitable(empty,prior,proof('old/indomitable',5))
      const total=6+(modern?n:0)
      assert.deepEqual(second.roll,{face:5,total,success:total>=15,critical:false})
      assert.equal(f.recover(second.spent,'short').indomitable,1)
      assert.deepEqual(f.recover(second.spent,'long'),empty)
    }else assert.throws(()=>f.indomitable(empty,prior),/INDOMITABLE/)
  }
  const f=build(17)
  const used=f.surge(empty,1,'other')
  assert.throws(()=>f.surge(used,1,'other'),/SURGE/)
  assert.equal(f.surge(used,2,'other').surge,2)
  assert.deepEqual(f.recover(used,'short'),empty)
  if(modern) assert.throws(()=>f.surge(empty,1,'magic'),/SURGE/)
  else assert.equal(f.surge(empty,1,'magic').surge,1)
  const mind={kind:'mind' as const,prior:{...prior,test:{...prior.test,purpose:'ability' as const}}}
  if(!modern){
    assert.throws(()=>f.wind(empty,mind),/TACTICAL/)
    return
  }
  for(const n of [4,5]){
    const result=f.wind(empty,mind,proof('old/mind',n))
    assert.equal(result.kind,'mind')
    assert.equal(result.success,n===5)
    assert.equal(result.spent.wind,n-4)
  }
  const missed=f.study(new Map(),'a',1,false,false).active
  assert(!f.study(missed,'b',1,false).advantage)
  assert(f.study(missed,'a',2,false).advantage)
  assert(!f.study(missed,'a',2,true).advantage)
  const landed=f.study(missed,'a',2,false,true)
  assert(!f.study(landed.active,'a',2,false).advantage)
}

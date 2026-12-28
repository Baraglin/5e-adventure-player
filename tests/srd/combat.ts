import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {occupied,initiative,turn,dodge,opportunity} from '../../src/domain/srd/combat.ts'

export function verifyCombat(catalog:Parameters<typeof initiative>[0],cases:Witnesses){
  const {edition}=catalog.index
  const legacy=edition==='2014'
  const a={members:['a'],controller:'players' as const,modifier:1,advantage:false,
    disadvantage:false,exhaustion:0,surprised:true}
  const b={...a,members:['b'],controller:'gm' as const,surprised:false}
  const proof=[{edition,id:'init/0',faces:legacy?[12]:[16,12]},{edition,id:'init/1',faces:[10]}]
  const requests=initiative(catalog,'init',[a,b])
  assert.equal(requests.kind,'rolls')
  assert.deepEqual(requests.rolls[0],{edition,id:'init/0',purpose:'ability',sides:20,
    quantity:legacy?1:2,select:legacy?'single':'lower'})
  const tie=[proof[0],{...proof[1],faces:[12]}]
  assert.deepEqual(initiative(catalog,'init',[a,b],tie),{kind:'decision',pending:[{total:13,authority:'gm'}]})
  const choice={total:13,authority:'players' as const,order:['b','a']}
  assert.throws(()=>initiative(catalog,'init',[a,b],tie,[choice]),/TIE/)
  const resolved=initiative(catalog,'init',[a,{...b,controller:'players'}],tie,[choice])
  assert.equal(resolved.kind,'ready')
  assert.equal(resolved.state.actors[0].id,'b')
  const group=initiative(catalog,'init',[a,{...b,members:['b','c']}],proof,
    [{total:11,authority:'gm',order:['c','b']}])
  assert.equal(group.kind,'ready')
  assert.equal(group.state.actors.length,3)
  const start=initiative(catalog,'init',[a,b],proof)
  assert.equal(start.kind,'ready')
  const alice={actor:'a',speed:30,incapacitated:false}
  const bob={...alice,actor:'b'}
  const end={kind:'end'} as const
  const reaction={kind:'react',trigger:'test'} as const
  const dash={kind:'act',effect:'Dash',cost:'action',bonusGranted:false} as const
  const move={kind:'move',feet:15,difficult:true} as const
  const crossing={mover:'a',hostile:true,visible:true,leavesReach:true,cause:'movement'} as const
  let state=start.state
  assert.throws(()=>turn(catalog,state,bob,dash),/TURN/)
  if(legacy){
    assert.throws(()=>turn(catalog,state,alice,dash),/SURPRISE/)
    assert.throws(()=>turn(catalog,state,alice,move),/SURPRISE/)
    assert.throws(()=>turn(catalog,state,alice,reaction),/REACTION/)
  }else assert(turn(catalog,state,alice,dash).dashes.length===1)
  state=turn(catalog,state,alice,end)
  state=turn(catalog,state,alice,reaction)
  assert.throws(()=>turn(catalog,state,alice,reaction),/REACTION/)
  state=turn(catalog,state,bob,end)
  assert.equal(state.round,2)
  assert(!state.actors[0].reactionUsed)
  assert(opportunity(catalog,state,bob,crossing))
  for(const key of catalog.index.category.creaturePart){
    const row=catalog.load(catalog.index.primary[key]).values[key]
    if(row.trait?.kind==='agile'){
      cases.set(key,{family:'opportunity',positive:['hostile-exit'],negative:['nonhostile-exit'],expected:false})
      const move={...crossing,statblock:String(row.data.parent)}
      assert(!opportunity(catalog,state,bob,move))
      assert(opportunity(catalog,state,bob,{...move,hostile:false}))
    }
    if(row.name==='Flyby')
      assert(!opportunity(catalog,state,bob,{...crossing,flyingStatblock:String(row.data.parent)}))
  }
  assert.equal(opportunity(catalog,state,bob,{...crossing,hostile:false}),!legacy)
  for(const cause of ['teleport','forced'] as const) assert(!opportunity(catalog,state,bob,{...crossing,cause}))
  const ally={size:2,occupantSize:2,relation:'ally',incapacitated:false} as const
  assert.equal(occupied(catalog,ally).proneOnOverlap,!legacy)
  assert.equal(occupied(catalog,{...ally,size:0}).proneOnOverlap,false)
  assert.equal(occupied(catalog,{...ally,relation:'neutral'}).pass,legacy)
  assert.equal(occupied(catalog,{...ally,relation:'hostile',incapacitated:true}).pass,!legacy)
  assert.equal(occupied(catalog,{...ally,relation:'hostile',occupantSize:4}).pass,true)
  assert.equal(turn(catalog,state,alice,{...move,space:ally,difficult:false}).spent,legacy?30:15)
  assert.equal(turn(catalog,state,alice,{...move,space:ally}).spent,30)
  assert.throws(()=>turn(catalog,state,alice,{...move,space:ally,stopInside:true}),/OCCUPIED/)
  assert.throws(()=>turn(catalog,state,alice,{...move,space:{...ally,relation:'hostile'}}),/OCCUPIED/)
  const moved=turn(catalog,state,alice,move)
  assert.equal(moved.spent,30)
  assert.throws(()=>turn(catalog,moved,alice,move),/MOVEMENT/)
  const dashed=turn(catalog,moved,alice,dash)
  assert.equal(turn(catalog,dashed,alice,move).spent,60)
  assert.throws(()=>turn(catalog,dashed,alice,dash),/ACTION/)
  assert.throws(()=>turn(catalog,dashed,alice,{...dash,cost:'bonus'}),/BONUS/)
  const safe=turn(catalog,dashed,alice,{...dash,effect:'Disengage',cost:'bonus',bonusGranted:true})
  assert(!opportunity(catalog,safe,bob,crossing))
  assert(!turn(catalog,safe,alice,end).disengaged)
  const defended=turn(catalog,state,alice,{...dash,effect:'Dodge'})
  assert.deepEqual(dodge(defended,'a',false),{dexteritySaveAdvantage:true,attackDisadvantage:false})
  assert(dodge(defended,'a',true).attackDisadvantage)
  for(const context of [{...alice,speed:0},{...alice,incapacitated:true}]){
    const lost=turn(catalog,defended,context,{kind:'condition'})
    assert(!dodge(lost,'a',true).dexteritySaveAdvantage)
  }
  assert(!dodge(turn(catalog,turn(catalog,defended,alice,end),bob,end),'a',true).attackDisadvantage)
  assert(!state.actors[0].dodging)
  for(const [name,positive,negative] of [
    ['Disengage','crossing','expired'],['Dodge','visible','incapacitated'],
    ['Difficult Terrain','double-cost','over-budget']
  ]) cases.set(catalog.index.progression['combat:'+name][0],{family:'turn',positive:[positive],negative:[negative],expected:name})
}

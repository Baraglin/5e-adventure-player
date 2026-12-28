import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {conditions,attack,checkEffects} from '../../src/domain/srd/conditions.ts'
import {concentrate} from '../../src/domain/srd/concentration.ts'

export function verifyConditions(catalog:Parameters<typeof conditions>[0],cases:Witnesses){
  const {index,load}=catalog
  const {edition}=index
  const modern=edition==='2024'
  const ids=new Map(index.category.condition.map(id=>[load(index.primary[id]).values[id].name.split(' ')[0],id]))
  const status=(...names:string[])=>conditions(catalog,names.map(n=>ids.get(n)!))
  const clear=status()
  const check={needsSight:true,needsHearing:false,fearVisible:false,socialWithCharmedTarget:false}
  assert(checkEffects(status('Blinded'),check).automaticFailure)
  assert(!checkEffects(status('Deafened'),check).automaticFailure)
  assert(checkEffects(status('Deafened'),{...check,needsHearing:true}).automaticFailure)
  assert(checkEffects(status('Poisoned'),check).disadvantage)
  assert(checkEffects(status('Frightened'),{...check,fearVisible:true}).disadvantage)
  assert(!checkEffects(status('Frightened'),check).disadvantage)
  const context={distance:5,attackerVisibleToTarget:true,attackerCanSeeTarget:true,defenderDodging:false,
    againstGrappler:false,fearVisible:true,againstCharmer:false,canSeeInvisible:true}
  const input={id:'strike',modifier:3,target:15,advantage:false,disadvantage:false,exhaustion:0}
  const select=(a:typeof clear,t:typeof clear,c=context)=>{
    const roll=attack(catalog,a,t,c,input)
    assert(typeof roll==='object'&&'select' in roll)
    return roll.select
  }
  assert.equal(select(clear,clear),'single')
  for(const name of ['Restrained','Poisoned','Blinded']){
    cases.set(ids.get(name)!,{family:'attack',positive:['disadvantage'],negative:['clear-control'],expected:'lower'})
  }
  cases.set(ids.get('Deafened')!,{family:'checks',positive:['hearing-failure'],negative:['sight-only'],expected:true})
  for(const name of ['Restrained','Poisoned','Blinded','Prone','Frightened'])
    assert.equal(select(status(name),clear),'lower')
  for(const name of ['Restrained','Blinded','Prone','Paralyzed','Stunned','Petrified','Unconscious'])
    assert.equal(select(clear,status(name)),'higher')
  assert.equal(select(clear,status('Prone'),{...context,distance:6}),'lower')
  assert.equal(select(status('Grappled'),clear),modern?'lower':'single')
  assert.equal(select(status('Grappled'),clear,{...context,againstGrappler:true}),'single')
  assert.equal(select(status('Invisible'),clear),modern?'single':'higher')
  assert.equal(select(status('Poisoned'),status('Restrained')),'single')
  assert.equal(select(clear,clear,{...context,defenderDodging:true}),'lower')
  assert.throws(()=>attack(catalog,status('Charmed'),clear,{...context,againstCharmer:true},input),/BLOCKED/)
  for(const name of ['Incapacitated','Paralyzed','Stunned','Unconscious','Petrified']){
    assert.throws(()=>attack(catalog,status(name),clear,context,input),/BLOCKED/)
    assert.equal(status(name).automatic,name!=='Incapacitated')
    assert.equal(status(name).initiativeDisadvantage,modern)
  }
  assert.equal(status('Incapacitated').cannotSpeak,modern)
  assert.equal(status('Stunned').cannotMove,!modern)
  assert(status('Restrained').zeroSpeed&&status('Restrained').dexDisadvantage)
  for(const name of ['Paralyzed','Unconscious']){
    const proof={edition,id:'strike',faces:[2,12]}
    assert.deepEqual(attack(catalog,clear,status(name),context,input,proof),
      {face:12,total:15,success:true,critical:true})
    assert.deepEqual(attack(catalog,clear,status(name),{...context,distance:10},input,name==='Unconscious'?{...proof,faces:[12]}:proof),
      {face:12,total:15,success:true,critical:false})
  }
  const begin={kind:'begin',effect:'one',expiresAt:60} as const
  const active=concentrate(catalog,null,0,begin).focus!
  assert.equal(concentrate(catalog,active,59,{kind:'time'}).focus,active)
  for(const kind of ['time','death','release','incapacitated'] as const)
    assert.equal(concentrate(catalog,active,kind==='time'?60:1,{kind}).focus,null)
  const replacement=concentrate(catalog,active,2,{...begin,effect:'two'})
  assert.equal(replacement.focus?.effect,'two')
  const event={kind:'damage',amount:0,id:'save',modifier:0,advantage:false,disadvantage:false,exhaustion:0} as const
  assert.equal(concentrate(catalog,active,1,event).focus,active)
  for(const [amount,dc] of [[1,10],[21,10],[23,11],[60,30],[80,modern?30:40]]){
    const save={...event,amount,modifier:dc-10}
    const pending=concentrate(catalog,active,1,save)
    assert.equal(pending.kind,'pending')
    assert.equal(pending.target,dc)
    for(const n of [9,10]) assert.equal(concentrate(catalog,active,1,save,{edition,id:'save',faces:[n]}).focus,n===9?null:active)
  }
  const environmental={...event,kind:'environment',ruling:'wave'} as const
  if(modern) assert.throws(()=>concentrate(catalog,active,1,environmental),/RULING/)
  else assert.equal(concentrate(catalog,active,1,environmental,{edition,id:'save',faces:[9]}).focus,null)
}

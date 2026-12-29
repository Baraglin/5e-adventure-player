import {marketEvents,marketKeys,marketSpec,actionEvents,actionKeys,actionSpec,supportBinding} from '../../src/domain/srd/registry.ts'
import assert from 'node:assert/strict'
import type {SourceIndex,SourceRow,Capability,Index} from '../../src/domain/srd/registry.ts'

// Only trusted structured fields can contribute a dispatch key. A subscription
// identifies a capability, never completion of the underlying source entry.
export function subscribe(index:{operations:Index,events:Index},id:string,rule:Capability,events:string[]){
  const append=(map:Index,key:string)=>{
    assert(!Object.hasOwn(Object.prototype,key)&&key.trim())
    ;(map[key]??=[]).push(id)
  }
  append(index.operations,rule.op)
  for(const event of events) append(index.events,event)
}

export function linkSource(index:SourceIndex,row:SourceRow,tableRows:ReadonlyMap<string,SourceRow[]>){
  const {id,trait}=row
  const bind=(rule:Capability,event:string)=>subscribe(index,id,rule,[event])
  const item=index.items[id]
  if(item) bind({op:`item.${item.kind}`},'item.resolve')
  if(trait&&trait.kind!=='regeneration'&&trait.kind!=='reactive')
    bind({op:`trait.${trait.kind}`},'trait.resolve')
  if(index.healing[id]||index.spells[id]) supportBinding(index,id)
  const spell=index.spells[id]
  if(spell) bind(spell,'spell.resolve')
  if(row.casting) bind({op:'planCast'},'cast.request')
  if(row.casting?.cantrip) bind({op:'cantrip'},'cantrip.resolve')
  if(row.strike) bind({op:'strike'},'attack.request')
  if(row.multi) bind({op:'series'},'series.request')
  if(row.category==='creaturePart'){
    for(const key of actionKeys){
      if(row[key]===undefined) continue
      const owner=row.data.parent
      assert(typeof owner==='string'&&Object.hasOwn(index.primary,owner))
      assert(actionSpec(row,owner,key)!==undefined)
      bind({op:`action.${key}`},actionEvents[key])
    }
  }
  // The exchange table derives from its printed rows. Quotes consume the
  // compiled rates, so edits to a rate invalidate both kinds of quote.
  const pricing:string[]=[]
  for(const key of marketKeys){
    if(row[key]===undefined) continue
    assert(marketSpec(row,key))
    bind({op:`market.${key}`},marketEvents[key])
    if(key==='copper'){
      const parts=tableRows.get(id)
      assert(parts?.length===row.copper!.length)
      pricing.push(...parts.map(part=>part.id))
    }else{
      assert.equal(index.progression.coins?.length,1)
      pricing.push(index.progression.coins[0])
    }
  }
  // 5.2.1 p72. Bind the upgrade to the base feature rather than treating
  // level 20 as a separate slot-granting action.
  const featureDependencies:string[]=[]
  if(index.edition==='2024'&&row.category==='levelFeature'&&
    (row.name==='Magical Cunning'||row.name==='Eldritch Master')){
    const master=row.name==='Eldritch Master'
    assert.equal(row.data.level,master?20:2)
    assert.equal(row.data.parent,'a814b1113496c65e096cb611')
    bind({op:master?'eldritchMaster':'magicalCunning'},'pact.rite')
    featureDependencies.push(String(row.data.parent))
    if(master) featureDependencies.push('f9dd559880b4d622dd65839e')
  }
  if(index.edition==='2014'&&row.category==='classSection'&&row.name==='Eldritch Master'){
    assert.equal(row.data.owner,'94b062c7437b6d3c1e50bd7b')
    bind({op:'eldritchMaster'},'pact.rite')
    featureDependencies.push(String(row.data.owner))
  }
  if(row.name==='Natural Recovery'&&(row.category==='levelFeature'||row.category==='classSection')){
    const modern=index.edition==='2024'
    const owner=modern?'d2bdd607b64a358b80a08d92':'54218a155c8d2802608322c6'
    assert.equal(modern?row.data.parent:row.data.owner,modern?'18032c3520f2f4a63ebd1b1b':owner)
    subscribe(index,id,{op:'naturalRecovery'},modern?['rest.short','circle.cast']:['rest.short'])
    featureDependencies.push(owner)
  }
  if((row.category==='levelFeature'||row.category==='classSection')&&
    ['Bardic Inspiration','Font of Inspiration','Superior Inspiration'].includes(row.name)){
    const modern=index.edition==='2024'
    const owner=modern?'8e1d604255094ae54c121684':'efbb240dcdb173d435479135'
    assert.equal(modern?row.data.parent:row.data.owner,owner)
    featureDependencies.push(owner)
    if(row.name==='Bardic Inspiration') subscribe(index,id,{op:'bardicInspiration'},['bard.grant','bard.roll'])
    else{
      featureDependencies.push(modern?'debeb1a77619fd544cdd2247':'9a2c7a5108a39f3a213eea8a')
      if(row.name==='Font of Inspiration') bind({op:'fontOfInspiration'},'rest.short')
      else bind({op:'superiorInspiration'},'initiative.roll')
    }
  }
  const strike=row.strike
  const required=new Set([
    ...pricing,...featureDependencies,
    ...row.multi?.flat()??[],...row.alternateSeries??[],row.extraBlade,row.followOnHit,
    row.breathSwap?.action,row.strikeSwap?.action,row.openingPresence,row.repeat?.attack,
    row.teleport?.bite,row.legendary?.attack,row.legendary?.skill,row.legendary?.wing?.prone,
    row.presence?.condition,row.controlBreath?.first,row.controlBreath?.prone,row.controlBreath?.condition,row.repulsion?.prone,
    strike?.requiresProne,strike?.followBite,strike?.grapple?.condition,strike?.grapple?.restrained,
    strike?.venom?.condition,strike?.poisonRider?.condition,
    ...(strike?.timed?.kind==='condition'?strike.timed.ids:[]),
    ...Object.values(row.creature?.traits??{}),...(item?.kind==='resistance'?item.options:[])
  ])
  for(const key of required){
    if(key===undefined) continue
    assert(key!==id&&Object.hasOwn(index.primary,key),'mechanical dependency '+id)
    const forward=index.requires[id]??=[]
    const reverse=index.consumers[key]??=[]
    forward.push(key)
    reverse.push(id)
  }
  const threshold=row.breath?.recharge??row.strike?.recharge??row.teleport?.recharge??
    (row.glare&&!row.glare.mutual?row.glare.recharge:undefined)
  if(threshold){
    const owner=String(row.data.parent)
    assert(index.category.statblock.includes(owner))
    index.recharge[id]={owner,threshold}
    bind({op:'recharge'},'turn.start')
  }
  if(trait?.kind==='reactive'||trait?.kind==='regeneration'){
    const owner=String(row.data.parent)
    const byOwner=index.passive[trait.kind]
    assert(index.category.statblock.includes(owner)&&!byOwner[owner])
    byOwner[owner]=id
    bind({op:trait.kind},trait.kind==='reactive'?'turn.end':'turn.start')
  }
}

// Only the compiler owns the mutable index. Families get validated links
// and references to the original row and its partition-local destination.
export type RowContext={
  index:SourceIndex,rows:ReadonlyMap<string,SourceRow>,
  edge:(field:string,target:unknown,kinds:string[])=>void,
  put:(index:Index,key:string,id:string)=>void
}

export const put=(map:Index,k:string,v:string)=>{
  assert(k.trim()&&!Object.hasOwn(Object.prototype,k))
  const list=map[k]??=[]
  list.push(v)
}

export function rowLinks({id,data}:SourceRow,index:SourceIndex,rows:ReadonlyMap<string,SourceRow>){
  function edge(key:string,target:unknown,kinds:string[]) {
    assert(typeof target==='string'&&rows.has(target),'unknown '+key)
    assert(kinds.includes(rows.get(target)!.category),'wrong '+key+' kind')
    put(index.dependencies,id,target)
    put(index.reverse,target,id)
  }
  function children(key:string,expected:string,count?:number) {
    const values=data[key]
    assert(Array.isArray(values)&&new Set(values).size===values.length)
    if(count!==undefined) assert.equal(values.length,count)
    for(const value of values) {
      assert.equal(rows.get(value)?.category,expected)
      assert.equal(rows.get(value)?.data.parent,id)
    }
  }
  return {edge,children}
}

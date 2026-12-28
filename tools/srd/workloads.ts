import {tick} from '../../src/domain/srd/temporal.ts'
import {openCatalog} from './catalog.ts'
import {duel} from '../../tests/srd/duel.ts'
import {Transition} from '../../src/domain/srd/effects.ts'
import {character} from '../../src/domain/srd/character.ts'
import {resolveSource} from '../../src/domain/srd/registry.ts'
import {forecast} from '../../src/domain/srd/weather.ts'

function medianUs(run:()=>unknown){
  const times=[]
  for(let i=0;i<7;i++){
    const start=performance.now()
    for(let n=0;n<100;n++) run()
    if(i) times.push((performance.now()-start)*10)
  }
  return +times.sort((a,b)=>a-b)[3].toFixed(2)
}
for(const edition of ['2014','2024'] as const){
  global.gc?.()
  const heap=process.memoryUsage().heapUsed
  const start=performance.now()
  const c=openCatalog(edition)
  const openMs=performance.now()-start
  const {index,load}=c
  const classId=index.names.fighter.find(k=>index.category.class.includes(k))!
  const api=character(c,edition)
  const state={edition,source:index.source,scores:{Strength:13,Dexterity:14,Constitution:16,Intelligence:18,Wisdom:15,Charisma:20},
    choices:[{classId,hp:'fixed' as const}]}
  const timing={
    lookup:medianUs(()=>resolveSource(index,edition,classId,load)),
    forecast:medianUs(()=>forecast(c,{Temperature:1,Wind:1,Precipitation:1,direction:0})),
    derive:medianUs(()=>api.derive(state)),
    initiative:medianUs(()=>duel(c))}
  const boundaries=[0,8,64].map(count=>{
    const f=duel(c)
    for(let i=0;i<count;i++) f.units.a.effects.push({kind:'speed',amount:10,owner:'a',source:String(i),until:{kind:'time',at:10}})
    return {count,clone:medianUs(()=>structuredClone(f)),turn:medianUs(()=>new Transition(c,f,0).advance(10,true))}
  })
  // Include staging but exclude downstream battle refresh to isolate fan-out.
  const expiry=[2,16,64].map(size=>{
    const f=duel(c)
    for(let i=2;i<size;i++){
      const id='actor'+i
      f.units[id]=structuredClone(f.units.a)
      f.battle.actors.push({...f.battle.actors[0],id})
    }
    const ids=Object.keys(f.units)
    for(const [i,id] of ids.entries()){
      const u=f.units[id]
      u.focus={source:index.source,effect:'boost',expiresAt:10}
      u.effects.push({kind:'speed',amount:10,owner:ids[(i+1)%size],source:'boost',focus:'boost',until:{kind:'time',at:60}})
    }
    const stagedTick=medianUs(()=>{
      const tx=new Transition(c,f,0)
      tx.frame.time=10
      tick(tx,10,undefined,undefined)
    })
    return {size,stagedTick}
  })
  global.gc?.()
  console.log(JSON.stringify({edition,openMs,heapDelta:process.memoryUsage().heapUsed-heap,us:timing,boundaries,expiry}))
}

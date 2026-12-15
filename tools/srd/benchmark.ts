import {readFileSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import {directory,json,sha} from './build.ts'
import type {Edition,Artifact} from '../../src/domain/srd/registry.ts'
import {lookup,affected} from '../../src/domain/srd/registry.ts'
import {execute,updateAbility} from '../../src/domain/srd/rules.ts'

const progress=json('tools/srd/progress.json')
const edition=process.argv[2] as Edition
if (!Object.hasOwn(progress.editions,edition)) throw Error('EDITION')
const pin=progress.editions[edition].artifact
const file=directory(edition)+pin.digest+'.json'
global.gc?.()
const before=process.memoryUsage()
const start=performance.now()
const bytes=readFileSync(file)
if (sha(bytes)!==pin.digest) throw Error('ARTIFACT')
const data:Artifact=JSON.parse(bytes.toString())
const coldUs=(performance.now()-start)*1000
global.gc?.()
const after=process.memoryUsage()
let sink:any
function time(fn:(i:number)=>unknown) {
  for (let i=0;i<5000;i++) sink=fn(i)
  const batches=[]
  for(let b=0;b<9;b++){
    const t=performance.now()
    for(let i=0;i<50000;i++) sink=fn(i)
    batches.push((performance.now()-t)*1e6/50000)
  }
  return Math.round(batches.sort((a,b)=>a-b)[4])
}
const ids=Object.keys(data.primary)
const cache=new Map([[pin.digest,data]])
const result={edition,coldUs:Math.round(coldUs),heapDelta:after.heapUsed-before.heapUsed,rss:after.rss,
  warmNs:time(()=>cache.get(pin.digest)),
  lookupNs:time(i=>lookup(data,edition,ids[i%ids.length])),
  linearNs:time(i=>{
    const id=ids[i%ids.length]
    const record=data.records.find(r=>r.id===id)
    if (!record||record.edition!==edition||record.source!==data.source) throw Error('BINDING')
    return record
  }),
  eventNs:time(()=>affected(data,edition,'score.changed')),
  d20Ns:time(i=>execute(data,edition,{op:'d20',id:'r',purpose:'ability',target:12,modifier:i%6,
    advantage:false,disadvantage:false,exhaustion:0},{edition,id:'r',faces:[10]})),
  updateNs:time(i=>updateAbility(data,edition,[10,10,10,10,10,10],i%6,12))}
if(!sink) throw Error('BENCHMARK')
console.log(result)

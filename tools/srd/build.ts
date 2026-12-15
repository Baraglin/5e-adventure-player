import {readFileSync} from 'node:fs'
import {compileSource,hashBytes,immutable} from './content.ts'
import assert from 'node:assert/strict'
import {editions} from '../../src/domain/srd/registry.ts'
import type {Artifact,Edition,Entry,Index,Operation,Level} from '../../src/domain/srd/registry.ts'

export const sha=hashBytes
export const json=(path:string)=>JSON.parse(readFileSync(path,'utf8'))
export const pins=json('tools/srd/sources.json')
export const directory=(edition:Edition)=>'.srd-cache/'+pins[edition].sha256+'/'
type Candidate={id:string,name:string,page:number,line:number,category:string}
type Spec = [Operation,number,number,string,string[],Operation[]]
// Reviewed physical page and extraction line. Individual capabilities, not entire sections.
const bindings:Record<Edition,Spec[]>={
  '2014':[
    ['advancement',56,38,'Character Advancement',['xp.changed'],[]],
    ['ability',76,41,'Ability Scores and Modifiers',['score.changed'],[]],
    ['exhaustion',358,34,'Exhaustion',['exhaustion.changed'],[]],
    ['d20',77,39,'Ability Checks',['test.requested'],['advancement','ability','exhaustion']],
    ['damageDice',96,95,'Critical Hits',['damage.requested'],[]],
    ['vitality',97,96,'Dropping to 0 Hit Points',['health.changed'],['defenses']],
    ['defenses',97,54,'Damage Resistance and',['damage.adjusted'],[]],
    ['deathSave',98,18,'Death Saving Throws',['death.save'],[]],
    ['restoreDice',87,77,'Long Rest',['longRest.finished'],['advancement']]
  ],
  '2024':[
    ['advancement',23,29,'Character Advancement',['xp.changed'],[]],
    ['ability',6,3,'Ability Modifiers',['score.changed'],[]],
    ['exhaustion',181,102,'Exhaustion [Condition]',['exhaustion.changed'],[]],
    ['d20',6,77,'Ability Checks',['test.requested'],['advancement','ability','exhaustion']],
    ['damageDice',16,76,'Critical Hits',['damage.requested'],[]],
    ['vitality',17,59,'Dropping to 0 Hit Points',['health.changed'],['defenses']],
    ['defenses',17,14,'Resistance and Vulnerability',['damage.adjusted'],[]],
    ['deathSave',17,90,'Death Saving Throws',['death.save'],[]],
    ['restoreDice',185,17,'Long Rest',['longRest.finished'],['advancement']]
  ]
}
export function normalize(edition:Edition):Entry[] {
  const dir=directory(edition)
  const pin=pins[edition]
  assert.equal(sha(readFileSync(dir+'source.pdf')),pin.sha256)
  assert.equal(pin.revision,editions[edition].edition)
  const inventory=json(dir+'inventory.json')
  assert.equal(inventory.source,pin.sha256)
  assert.equal(inventory.edition,edition)
  const candidates:Candidate[]=inventory.records
  const lines=new Map(candidates.map(r=>[r.page+':'+r.line,r]))
  assert.equal(lines.size,candidates.length)
  assert.equal(new Set(candidates.map(c=>c.id)).size,candidates.length)
  const {levels,scores}=json(dir+'tables.json')
  const ids=new Map<Operation,string>()
  for (const [op,page,line] of bindings[edition]) ids.set(op,lines.get(page+':'+line)!.id)
  return bindings[edition].map(([op,page,line,name,events,deps])=>{
    const row=lines.get(page+':'+line)
    assert(row&&row.name===name,name)
    return {id:row.id,edition,revision:pin.revision,source:pin.sha256,page,line,name,
      aliases:[],category:row.category,attribution:pin.license,events,
      dependencies:deps.map(d=>{const id=ids.get(d);assert(id);return id}),
      tests:[edition+'/'+op],capability:'deterministic',
      rule:op==='advancement'?{op,levels}:op==='ability'?{op,modifiers:scores}:{op}}
  })
}
function add(index:Index,key:string,id:string) {
  assert(key.trim()&& !Object.hasOwn(Object.prototype,key))
  const list=index[key]??=[]
  assert(!list.includes(id))
  list.push(id)
}
export function compile(edition:Edition,entries:Entry[]):Artifact {
  const pin=pins[edition]
  const records=entries.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
  const data:Artifact={edition,revision:pin.revision,source:pin.sha256,attribution:pin.notice,
    records,primary:{},category:{},names:{},dependencies:{},reverse:{},events:{},progression:{},operations:{}}
  assert.equal(records.length,bindings[edition].length)
  records.forEach((r,i)=>{
    const {id}=r
    assert.deepEqual(Object.keys(r).sort(),[
      'aliases','attribution','capability','category','dependencies','edition','events',
      'id','line','name','page','revision','rule','source','tests'
    ])
    assert(r.category.trim()&&r.aliases.every(a=>a.trim()&&a.length<=128))
    assert(!Object.hasOwn(data.primary,id),'DUPLICATE')
    assert.equal(r.edition,edition)
    assert.equal(r.revision,pin.revision)
    assert.equal(r.source,pin.sha256)
    assert.equal(id,sha(pin.sha256+':'+r.page+':'+r.line).slice(0,24))
    assert(r.capability==='deterministic')
    const op=r.rule.op
    const spec=bindings[edition].find(s=>s[0]===op)
    assert(spec&&r.page===spec[1]&&r.line===spec[2]&&r.name===spec[3])
    assert.deepEqual(r.events,spec[4])
    assert.equal(r.attribution,pin.license)
    assert.deepEqual(r.tests,[edition+'/'+op])
    assert.deepEqual(Object.keys(r.rule).sort(),op==='ability'?['modifiers','op']:op==='advancement'?['levels','op']:['op'])
    data.primary[id]=i
    add(data.category,r.category,id)
    for (const name of [r.name,...r.aliases]) add(data.names,name.normalize('NFC').toLowerCase(),id)
    for (const event of r.events) add(data.events,event,id)
    add(data.operations,op,id)
    if (r.rule.op==='ability') {
      assert.equal(r.rule.modifiers.length,30)
      r.rule.modifiers.forEach((n,j)=>assert.equal(n,Math.floor((j+1-10)/2)))
    }
    if (r.rule.op==='advancement') {
      const levels=r.rule.levels
      assert.equal(levels.length,20)
      levels.forEach(({level,xp,bonus}:Level,j)=>{
        assert.deepEqual(Object.keys(levels[j]).sort(),['bonus','level','xp'])
        assert(level===j+1&&Number.isSafeInteger(xp)&&(j?xp>levels[j-1].xp:xp===0))
        assert.equal(bonus,2+Math.floor(j/4))
        add(data.progression,String(level),id)
      })
    }
  })
  for (const r of records) {
    assert(r.capability==='deterministic')
    const op=r.rule.op
    const spec=bindings[edition].find(s=>s[0]===op)!
    assert.deepEqual(r.dependencies,spec[5].map(d=>data.operations[d][0]))
    for (const dep of r.dependencies) {
      assert(Object.hasOwn(data.primary,dep),'UNKNOWN_DEPENDENCY')
      add(data.dependencies,r.id,dep)
      add(data.reverse,dep,r.id)
    }
  }
  return data
}
export function build(edition:Edition) {
  const entries=normalize(edition)
  const artifact=compile(edition,entries)
  const bytes=JSON.stringify(artifact)
  assert.equal(JSON.stringify(compile(edition,entries.slice().reverse())),bytes)
  const dir=directory(edition)
  const digest=immutable(dir,bytes)
  const input=json(dir+'semantic.json')
  const {index,...content}=compileSource(input,edition,pins[edition],digest,b=>immutable(dir,b))
  const reversed=compileSource({...input,records:input.records.slice().reverse()},edition,pins[edition],digest,sha)
  assert.equal(reversed.digest,content.digest)
  for(const r of entries) assert(index.primary[r.id],'unmapped primitive: '+r.id)
  const {records,source,revision,attribution,edition:_,...indexes}=artifact
  return {digest,content,bytes:Buffer.byteLength(bytes),normalized:Buffer.byteLength(JSON.stringify(entries)),
    indexes:Buffer.byteLength(JSON.stringify(indexes)),records}
}
if (import.meta.main) for (const e of Object.keys(editions) as Edition[]) {
  const {records,...stats}=build(e)
  console.log(e,records.length,stats)
}

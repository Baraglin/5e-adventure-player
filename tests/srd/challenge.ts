import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {standardRating,monsterHP,budget,difficultyClass} from '../../src/domain/srd/challenge.ts'

export function verifyTables(catalog:Parameters<typeof standardRating>[0],raw:string){
  const evidence:Witnesses=new Map()
  const {index,load}=catalog
  const {edition}=index
  const legacy=edition==='2014'
  const text=raw.replace(/\s+/gu,' ').replaceAll(',','')
  const start=text.lastIndexOf('Experience Points by Challenge Rating ')
  assert(start>=0)
  const xp=text.slice(start).split('0 0 or 10 ')[1].replace('CR XP CR XP ','').split(' ')
  const seen=new Set<string>()
  for(let n=0;n<66;n+=2){
    const cr=xp[n]
    const value=Number(xp[n+1])
    const proficiency=cr.includes('/')?2:Math.ceil(Number(cr)/4)+1
    assert.deepEqual(standardRating(catalog,cr),{xp:value,proficiency})
    assert.throws(()=>standardRating(catalog,cr,{attacks:true}),/ZERO_CONTEXT/)
    seen.add(cr)
  }
  assert.equal(seen.size,33)
  for(const printed of [0,10] as const)
    assert.deepEqual(standardRating(catalog,'0',legacy?{attacks:printed===10}:{printed}),{xp:printed,proficiency:2})
  assert.throws(()=>standardRating(catalog,'0'),/ZERO_CONTEXT/)
  assert.throws(()=>standardRating(catalog,'0',legacy?{printed:10}:{attacks:true}),/ZERO_CONTEXT/)
  assert.throws(()=>standardRating(catalog,'1/3'),/TABLE_BINDING/)
  for(const cr of [...seen,'0']){
    for(const key of ['pb','xp']){
      const id=index.progression[key+':'+cr][0]
      const entry=evidence.get(id)??{family:'rating',positive:[],negative:[],expected:key}
      entry.positive.push('rating-'+cr)
      entry.negative.push('invalid-context-'+cr)
      evidence.set(id,entry)
    }
  }
  const difficulties=['Very easy','Easy','Medium','Hard','Very hard','Nearly impossible']
  for(const [i,name] of difficulties.entries()) assert.equal(difficultyClass(catalog,name),5*(i+1))
  assert.throws(()=>difficultyClass(catalog,'Impossible'),/TABLE_BINDING/)
  for(const [i,name] of difficulties.entries())
    evidence.set(index.progression['dc:'+name][0],{family:'difficulty',positive:['printed-dc'],
      negative:['out-of-domain'],expected:{name,dc:5*(i+1)}})
  for(const [i,size] of ['Tiny','Small','Medium','Large','Huge','Gargantuan'].entries()){
    const sides=[4,6,8,10,12,20][i]
    evidence.set(index.progression['die:'+size][0],{family:'monsterHP',positive:['average','recorded-dice'],
      negative:['invalid-face'],expected:{size,sides}})
    assert.equal(monsterHP(catalog,size,2,12,{kind:'average'}).hp,sides+3)
    const request={kind:'roll',id:'hp'} as const
    assert.deepEqual(monsterHP(catalog,size,2,12,request),{edition,id:'hp',quantity:2,sides,purpose:'monsterHP'})
    assert.equal(monsterHP(catalog,size,2,12,{...request,evidence:{edition,id:'hp',faces:[sides,1]}}).hp,sides+3)
    assert.throws(()=>monsterHP(catalog,size,2,12,{...request,evidence:{edition,id:'hp',faces:[sides+1,1]}}),/RANGE/)
  }
  if(legacy){
    assert.throws(()=>budget(catalog,1,1,'low',[]),/BUDGET/)
    return evidence
  }
  const expected=text.slice(text.lastIndexOf('XP Budget per Character ')).split('Low Moderate High ')[1].split(' ')
  for(let level=1;level<=20;level++){
    assert.equal(Number(expected.shift()),level)
    assert.throws(()=>budget(catalog,level,0,'low',[]),/RANGE/)
    evidence.set(index.progression['budget:'+level][0],{family:'budget',positive:['low','moderate','high'],
      negative:['empty-party'],expected:expected.slice(0,3).map(Number)})
    for(const mode of ['low','moderate','high'] as const){
      const total=Number(expected.shift())*4
      assert.deepEqual(budget(catalog,level,4,mode,[]),{total,remaining:total,over:false})
    }
  }
  const id=index.names.aboleth.find(k=>load(index.primary[k]).values[k].category==='statblock')!
  assert.deepEqual(budget(catalog,1,4,'high',[{id,inLair:true}]),{total:400,remaining:-6800,over:true})
  return evidence
}

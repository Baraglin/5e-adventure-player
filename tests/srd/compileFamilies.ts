import assert from 'node:assert/strict'
import {compileItem} from '../../tools/srd/compileItem.ts'
import {compileTableRow} from '../../tools/srd/compileTableRow.ts'
import {put,rowLinks} from '../../tools/srd/dispatch.ts'
import type {Corpus} from '../../tools/srd/content.ts'
import {resolveSource,type SourceIndex} from '../../src/domain/srd/registry.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'

// Reuse the pinned catalogue as a read-only oracle. Rebuild only the selected
// outputs and compare every produced edge and row with the aggregate artifact.
export function verifyCompilation(c:Catalog,input:Corpus,category:'magicItem'|'tableRow'){
  const expected=c.index
  assert.equal(input.source,expected.source)
  assert.equal(input.edition,expected.edition)
  assert.equal(input.revision,expected.revision)
  const rows=new Map(input.records.map(row=>[row.id,row]))
  assert.equal(rows.size,input.records.length)
  const conditionIds=new Map(Object.entries(expected.conditionKeys).map(([id,k])=>[k,id]))
  const index:SourceIndex={...expected,items:{},lands:{},progression:{},dependencies:{},reverse:{},events:{},operations:{}}
  const keys=expected.category[category]
  assert.equal(input.records.filter(r=>r.category===category).length,keys.length)
  for(const id of keys){
    const row=rows.get(id)!
    assert.equal(row.category,category)
    const {edge,children}=rowLinks(row,index,rows)
    const ctx={index,rows,edge,put}
    const result={...row}
    if(category==='magicItem'){
      compileItem(row,{...ctx,lines:input.lines,conditionIds,children})
      assert.deepEqual(index.items[id],expected.items[id])
    }else compileTableRow(row,{...ctx,compiled:()=>result})
    assert.deepEqual(result,resolveSource(expected,expected.edition,id,c.load))
  }
  const family=new Set(keys)
  for(const [key,all] of Object.entries(expected.reverse)){
    const subset=all.filter(id=>family.has(id))
    assert.deepEqual(index.reverse[key]??[],subset,'reverse/'+key)
  }
  for(const key of Object.keys(index.reverse)) assert(Object.hasOwn(expected.reverse,key))
  for(const field of ['progression','dependencies','operations','events'] as const)
    for(const [key,ids] of Object.entries(index[field]))
      assert.deepEqual(ids,expected[field][key],field+'/'+key)
  if(category==='tableRow') assert.deepEqual(index.lands,expected.lands)
}

import {createHash} from 'node:crypto'
import {existsSync, readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {editions} from '../../src/domain/srd/registry.ts'
import type {SourceIndex,SourceRow,Edition,Index} from '../../src/domain/srd/registry.ts'

export type Corpus={
  edition:Edition,revision:string,source:string,lines:string[],records:SourceRow[],
  pageOffsets:number[],findings:unknown[],citations:{at:number,title:string,matches:string[]}[]
}
export const hashBytes=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
export function immutable(root:string,bytes:string) {
  const digest=hashBytes(bytes)
  const file=root+digest+'.json'
  if (existsSync(file)) assert.equal(hashBytes(readFileSync(file)),digest)
  else writeFileSync(file,bytes,{flag:'wx'})
  return digest
}

export function compileSource(corpus:Corpus,edition:Edition,pin:{sha256:string,notice:string,pages:number},
  rules:string,save:(bytes:string)=>string) {
  const {revision,source,pageOffsets,lines}=corpus
  assert.equal(edition,corpus.edition)
  assert.equal(revision,editions[edition].edition)
  assert.equal(source,pin.sha256)
  assert.equal(pageOffsets.length,pin.pages+1)
  assert.equal(pageOffsets[0],0)
  assert.equal(pageOffsets.at(-1),lines.length)
  assert(lines.length<=100000&&lines.every(line=>typeof line==='string'))
  assert(corpus.records.length<=lines.length)
  const index:SourceIndex={edition,revision,source,rules,attribution:pin.notice,
    primary:{},category:{},names:{},dependencies:{},reverse:{},progression:{},pages:[]}
  const rows=new Map<string,SourceRow>()
  const groups=new Map<number,Record<string,SourceRow>>()
  const coverage=new Int32Array(lines.length+1)
  const put=(map:Index,k:string,v:string)=>{
    assert(k.trim()&&!Object.hasOwn(Object.prototype,k))
    const list=map[k]??=[]
    list.push(v)
  }
  let size=0
  function partition(values:unknown) {
    const bytes=JSON.stringify({edition,source,values})
    const length=Buffer.byteLength(bytes)
    assert(length<=262144,'source partition exceeds local build budget')
    size+=length
    return save(bytes)
  }
  for(let n=0;n<pin.pages;n++){
    const start=pageOffsets[n],end=pageOffsets[n+1]
    assert(Number.isInteger(end)&&end>start&&end<=lines.length)
    index.pages.push(partition({start,lines:lines.slice(start,end)}))
  }
  const sorted=corpus.records.slice().sort((a,b)=>a.span[0]-b.span[0])
  for(const row of sorted) {
    const {id,span:[start,end],location:[page,line],category,name}=row
    assert(!rows.has(id),'duplicate source identifier')
    assert(Number.isInteger(page)&&page>=1&&page<=pin.pages)
    assert(Number.isInteger(line)&&line>=3)
    assert.equal(pageOffsets[page-1]+line-3,start)
    assert(start<pageOffsets[page]&&Number.isInteger(end)&&end>start&&end<=lines.length)
    assert.equal(id,hashBytes(source+':'+page+':'+line).slice(0,24))
    assert(name.trim()&&/^[a-z][A-Za-z]+$/.test(category))
    rows.set(id,row)
    put(index.category,category,id)
    put(index.names,name.normalize('NFC').toLowerCase(),id)
    const group=Math.floor((page-1)/8)
    if(!groups.has(group)) groups.set(group,{})
    groups.get(group)![id]=row
    coverage[start]++
    coverage[end]--
  }
  let depth=0
  for(let j=0;j<lines.length;j++){
    depth+=coverage[j]
    assert(depth>0||!lines[j].trim(),'unmapped source line')
  }
  for(const row of sorted){
    const {id,category,data}=row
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
    switch(category) {
      case 'contents':
        if (Array.isArray(data.statblocks)) for(const target of data.statblocks) edge('statblocks',target,['statblock'])
        break
      case 'class':
        children('levels','classLevel',20)
        assert([6,8,10,12].includes(Number(data.hitDie)) && data.abilityMinimum===13)
        assert(Array.isArray(data.saves)&&data.saves.length===2)
        if(edition==='2024') edge('traitTable',data.traitTable,['table'])
        assert.equal(rows.get(String(data.subclass))?.data.parent,id)
        assert.equal(rows.get(String(data.subclass))?.category,'subclass')
        break
      case 'subrace':edge('ancestor',data.ancestor,['race']);break
      case 'background':
        assert(Array.isArray(data.skills)&&data.skills.length===2)
        for(const target of data.skills) edge('skills',target,['skill'])
        if(edition==='2024') edge('feat',data.feat,['feat'])
        break
      case 'classSection':
        edge('owner',data.owner,['class'])
        if(data.subclass) edge('subclass',data.subclass,['subclass'])
        break
      case 'classLevel': {
        edge('parent',data.parent,['class'])
        for(const field of ['featureRefs','subclassRefs']) {
          const targets=data[field]
          assert(Array.isArray(targets)&&targets.length===new Set(targets).size)
          for(const target of targets) {
            edge(field,target,['classSection','levelFeature'])
            const record=rows.get(target)!
            const owner=record.data.subclass??record.data.owner??record.data.parent
            const parent=rows.get(String(data.parent))!
            assert.equal(owner,field==='featureRefs'?data.parent:parent.data.subclass)
          }
        }
        break
      }
      case 'subclass':
        edge('parent',data.parent,['class'])
        break
      case 'levelFeature':
        edge('parent',data.parent,['class','subclass'])
        break
      case 'creatureOption':edge('parent',data.parent,['creaturePart']);break
      case 'creaturePart':edge('parent',data.parent,['statblock']);break
      case 'statblock':children('parts','creaturePart');break
      case 'spell':
        assert(Array.isArray(data.lists))
        assert(typeof data.level==='number'&&Number.isInteger(data.level)&&data.level>=0&&data.level<=9)
        assert(typeof data.description==='number'&&data.description>row.span[0]&&data.description<row.span[1])
        for(const target of data.lists) edge('lists',target,['class'])
        break
      case 'spellListRow':
        edge('parent',data.parent,['class'])
        edge('spell',data.spell,['spell'])
        assert((rows.get(String(data.spell))!.data.lists as string[]).includes(String(data.parent)))
        break
      default:
        if(data.parent!==undefined) edge('parent',data.parent,['table'])
    }
    if(['classLevel','multiclassSlots','levelFeature'].includes(category)){
      const n=data.level
      assert(typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=20)
      put(index.progression,String(data.parent??'multiclass')+':'+n,id)
    }
  }
  for (const citation of corpus.citations) {
    assert(citation.at>=0&&citation.at<lines.length&&citation.title.trim())
    for(const id of citation.matches) assert(rows.has(id),'invalid citation')
  }
  index.citations=partition(corpus.citations)
  index.findings=partition(corpus.findings)
  for(const part of groups.values()){
    const digest=partition(part)
    for(const id of Object.keys(part)) index.primary[id]=digest
  }
  const encoded=JSON.stringify(index)
  return {index,digest:save(encoded),indexBytes:Buffer.byteLength(encoded),partitionBytes:size}
}

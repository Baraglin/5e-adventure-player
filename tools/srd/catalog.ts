import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {operations} from '../../src/domain/srd/amp.ts'
import {editions} from '../../src/domain/srd/registry.ts'
import type {Artifact,Edition,SourceIndex,SourceRow,Partition} from '../../src/domain/srd/registry.ts'

export const hash=(b:string|Buffer)=>createHash('sha256').update(b).digest('hex')
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'))
const progress=read('tools/srd/progress.json')
const sources=read('tools/srd/sources.json')
function freeze<T>(value:T):T{
  if(value&&typeof value==='object'){
    for(const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
// Trusted local pins only. Neither paths nor artifact identities come from AMP.
export function openCatalog(edition:Edition){
  if(!Object.hasOwn(editions,edition)) throw Error('EDITION')
  const source:string=sources[edition].sha256
  const root='.srd-cache/'+source+'/'
  const artifact=progress.editions[edition].artifact
  const {revision,edition:srd}=editions[edition]
  const identity=hash(JSON.stringify([edition,srd,revision,source,artifact.digest,artifact.content.digest,operations]))
  function loadBytes(key:string){
    if(!/^[a-f0-9]{64}$/.test(key)) throw Error('KEY')
    const bytes=readFileSync(root+key+'.json')
    if(hash(bytes)!==key) throw Error('DIGEST')
    const value=JSON.parse(bytes.toString())
    if(value.edition!==edition||value.source!==source) throw Error('EDITION')
    return freeze(value)
  }
  const index:SourceIndex=loadBytes(artifact.content.digest)
  const rules:Artifact=loadBytes(artifact.digest)
  if(index.rules!==artifact.digest||index.revision!==srd||rules.revision!==srd) throw Error('PIN')
  type Page=Partition<Record<string,SourceRow>>
  const pages=new Map<string,Page>()
  function load(key:string):Page{
    const hit=pages.get(key)
    if(hit) return hit
    const page:Page=loadBytes(key)
    if(pages.size>=32) pages.delete(pages.keys().next().value!)
    pages.set(key,page)
    return page
  }
  function lines(key:string):string[]{
    return loadBytes(key).values.lines
  }
  return Object.freeze({index,rules,load,lines,identity,root})
}

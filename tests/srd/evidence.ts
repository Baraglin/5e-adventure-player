import type {SourceIndex,Index} from '../../src/domain/srd/registry.ts'

// A successful behavioral witness makes no assertion about omitted clauses.
export type Witness={family:string,positive:string[],negative:string[],expected:unknown}
export type Witnesses=Map<string,Witness>

// A printed pair can close only its own reviewed scope. Consumers of
// unresolved publisher evidence are rejected by the matrix dependency gate.
export function printedComplete(review:'pending'|'pair-confirmed',witness:Witness|null){
  return review==='pair-confirmed'&&!!witness?.positive.length&&!!witness.negative.length&&
    witness.expected!==undefined
}

// A second writer must combine its cases explicitly at the owning suite.
export class WitnessLedger extends Map<string,Witness>{
  override set(id:string,value:Witness){
    if(this.has(id)) throw Error('DUPLICATE_WITNESS:'+id+':'+value.family)
    const keys=[...value.positive,...value.negative]
    if(!value.family||!value.positive.length||!value.negative.length||keys.some(k=>!k.trim())||
      new Set(keys).size!==keys.length) throw Error('INVALID_WITNESS:'+id)
    return super.set(id,value)
  }
}


// Only mandatory links propagate an invalidation. An unreviewed relationship
// still requires the aggregate gate and cannot authorize selective reuse.
export function impactClosure(index:Pick<SourceIndex,'primary'|'consumers'>,changed:readonly string[]){
  const affected=new Set(changed)
  for(const id of affected){
    if(!Object.hasOwn(index.primary,id)) throw Error('UNKNOWN_DEPENDENCY:'+id)
    for(const consumer of index.consumers[id]??[]) affected.add(consumer)
  }
  return affected
}

export function evidenceIndex(index:SourceIndex){
  function invert(entries:Index){
    const map=new Map<string,string[]>()
    for(const [key,ids] of Object.entries(entries)){
      for(const id of new Set(ids)){
        if(!Object.hasOwn(index.primary,id)) throw Error('UNREGISTERED_BINDING:'+key)
        const list=map.get(id)??[]
        list.push(key)
        map.set(id,list)
      }
    }
    return map
  }
  const ops=invert(index.operations),events=invert(index.events),selectors=invert(index.progression)
  return (id:string)=>({
    partition:index.primary[id],operations:ops.get(id)??[],events:events.get(id)??[],
    selectors:selectors.get(id)??[]
  })
}

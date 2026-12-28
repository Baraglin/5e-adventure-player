// A successful behavioral witness makes no assertion about omitted clauses.
export type Witness={family:string,positive:string[],negative:string[],expected:unknown}
export type Witnesses=Map<string,Witness>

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

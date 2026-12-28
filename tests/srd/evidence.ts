// A successful behavioral witness makes no assertion about omitted clauses.
export type Witness={family:string,positive:string[],negative:string[],expected:unknown}
export type Witnesses=Map<string,Witness>

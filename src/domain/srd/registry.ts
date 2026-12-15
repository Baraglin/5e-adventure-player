// Domain contract. No PDF, filesystem, network or ambient random source.
export type Edition = '2014'|'2024'
export const editions = {
  '2014': {edition:'5.1', revision:'slice-1'},
  '2024': {edition:'5.2.1', revision:'slice-1'}
} as const
export type Level = {level:number,xp:number,bonus:number}
export type Declaration =
  | {op:'ability', modifiers:number[]}
  | {op:'advancement', levels:Level[]}
  | {op:'d20'|'defenses'|'vitality'|'damageDice'|'deathSave'|'exhaustion'|'restoreDice'}
export type Operation = Declaration['op']
export type RecordBase = {
  id:string, edition:Edition, revision:string, source:string, page:number, line:number,
  category:string, name:string, aliases:string[], dependencies:string[], events:string[],
  tests:string[], attribution:string
}
export type Entry = RecordBase & (
  | {capability:'deterministic', rule:Declaration}
  | {capability:'descriptive', content:string, reason:string}
)
export type Index = Record<string,string[]>
export type Artifact = {
  edition:Edition, revision:string, source:string, attribution:string,
  records:Entry[], primary:Record<string,number>, category:Index, names:Index,
  dependencies:Index, reverse:Index, events:Index, progression:Index, operations:Index
}

export function bounded(value:number, min:number, max:number) {
  if (!Number.isSafeInteger(value)||value<min||value>max) throw Error('RANGE')
  return value
}
export function lookup(data:Artifact,edition:Edition,id:string) {
  if (edition!==data.edition||data.revision!==editions[edition].edition) throw Error('EDITION')
  if (!Object.hasOwn(data.primary,id)) throw Error('UNKNOWN_ID')
  const record=data.records[data.primary[id]]
  if (record.id!==id||record.edition!==edition||record.source!==data.source) throw Error('BINDING')
  return record
}
export function affected(data:Artifact,edition:Edition,event:string) {
  if (data.edition!==edition) throw Error('EDITION')
  const ids=new Set<string>(Object.hasOwn(data.events,event)?data.events[event]:[])
  for (const id of ids) {
    lookup(data,edition,id)
    for (const dependent of data.reverse[id]??[]) ids.add(dependent)
  }
  return [...ids]
}

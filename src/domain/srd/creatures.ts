import {bounded,resolveSource} from './registry.ts'
import type {character} from './character.ts'
import {monsterHP} from './challenge.ts'
import type {Test,Evidence} from './rules.ts'
import {execute} from './rules.ts'

type Catalog=Parameters<typeof character>[0]
type Input=Parameters<typeof monsterHP>[4]|{kind:'avatar',summonerMaximum:number}|
  {kind:'summoned',rank:number}|{kind:'object',size:'Tiny'|'Small'|'Medium'|'Large'|'Huge'}

function stats(catalog:Catalog,id:string){
  const {index,load,rules}=catalog
  const row=resolveSource(index,rules.edition,id,load)
  if(index.source!==rules.source||!row.creature) throw Error('CREATURE')
  return row.creature
}

export function creatureHP(catalog:Catalog,id:string,choice:Input){
  const {hp}=stats(catalog,id)
  if(hp.kind==='fixed'&&(choice.kind==='roll'||choice.kind==='average')){
    const {index,rules,load}=catalog
    const row=resolveSource(index,rules.edition,id,load)
    const constitution=(row.data.abilities as {Con:{score:number}}).Con.score
    const result=monsterHP(catalog,hp.size,hp.count,constitution,choice)
    if(choice.kind==='average'&&result.hp!==hp.average) throw Error('HP_BINDING')
    if(result.hp!==undefined&&result.hp<1) throw Error('HP_REVIEW')
    return result
  }
  if(hp.kind==='object'&&choice.kind==='object'){
    if(!['Tiny','Small','Medium','Large','Huge'].includes(choice.size)) throw Error('SIZE')
    return {hp:choice.size==='Large'?20:choice.size==='Huge'?40:10}
  }
  if(hp.kind==='avatar'&&choice.kind==='avatar')
    return {hp:Math.floor(bounded(choice.summonerMaximum,1,2147483647)/2)}
  if(hp.kind==='summoned'&&choice.kind==='summoned')
    return {hp:hp.base+hp.perLevel*(bounded(choice.rank,hp.minimum,9)-hp.minimum)}
  throw Error('HP_CONTEXT')
}

export function creatureInitiative(catalog:Catalog,id:string,mode:'modifier'|'score'){
  const record=stats(catalog,id)
  if(mode==='modifier') return record.initiative
  if(mode!=='score'||record.score===null) throw Error('NO_PRINTED_SCORE')
  return record.score
}

export function creatureSave(catalog:Catalog,id:string,ability:'Str'|'Dex'|'Con'|'Int'|'Wis'|'Cha',
  test:Omit<Test,'op'|'purpose'|'modifier'>,evidence?:Evidence){
  const modifier=stats(catalog,id).saves[ability]
  if(typeof modifier!=='number') throw Error('SAVE_REVIEW')
  return execute(catalog.rules,catalog.index.edition,{...test,op:'d20',purpose:'save',modifier},evidence)
}

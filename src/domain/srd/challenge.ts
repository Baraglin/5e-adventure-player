import type {character} from './character.ts'
import {resolveSource} from './registry.ts'

// Only fixed printed ratings. Determining defeat, summoning exceptions and
// splitting an award are separate decisions made before XP is committed.
export function challenge(catalog:Parameters<typeof character>[0],id:string,inLair:boolean){
  const {index,rules,load}=catalog
  if(rules.source!==index.source||typeof inLair!=='boolean') throw Error('CONTEXT')
  const row=resolveSource(index,rules.edition,id,load)
  if(row.category!=='statblock') throw Error('KIND')
  const rating=row.data.rating as {xp:number,inLair:number|null,proficiency:number,review:boolean}|undefined
  if(!rating) throw Error('NO_FIXED_RATING')
  if(rating.review) throw Error('XP_REVIEW')
  return {challenge:row.data.challenge,proficiency:rating.proficiency,
    xp:inLair&&rating.inLair!==null?rating.inLair:rating.xp}
}

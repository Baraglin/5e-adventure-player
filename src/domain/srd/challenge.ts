import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'
import type {character} from './character.ts'
import {bounded,resolveSource} from './registry.ts'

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

type Catalog=Parameters<typeof character>[0]
function cells(catalog:Catalog,key:string){
  const {index,rules,load}=catalog
  const ids=index.progression[key]
  if(index.source!==rules.source||ids?.length!==1) throw Error('TABLE_BINDING')
  const row=resolveSource(index,rules.edition,ids[0],load)
  if(row.category!=='tableRow') throw Error('TABLE_KIND')
  return row.data.cells as Record<string,unknown>
}

// A CR zero creature needs explicit evidence. The 2024 table alone does not
// select either value. Use the printed statblock for actual encounters.
export function standardRating(catalog:Catalog,cr:string,zero?:{attacks:boolean}|{printed:0|10}){
  if(typeof cr!=='string'||cr.length>3) throw Error('CR')
  const proficiency=cells(catalog,'pb:'+cr).bonus as number
  const xp=cells(catalog,'xp:'+cr).xp
  if(cr!=='0'){
    if(zero!==undefined) throw Error('ZERO_CONTEXT')
    return {proficiency,xp:xp as number}
  }
  if(catalog.index.edition==='2014'&&zero&&'attacks' in zero&&typeof zero.attacks==='boolean')
    return {proficiency,xp:zero.attacks?10:0}
  if(catalog.index.edition==='2024'&&zero&&'printed' in zero&&(zero.printed===0||zero.printed===10))
    return {proficiency,xp:zero.printed}
  throw Error('ZERO_CONTEXT')
}

export function budget(catalog:Catalog,level:number,count:number,difficulty:'low'|'moderate'|'high',
  opponents:readonly {id:string,inLair:boolean}[]){
  if(catalog.index.edition!=='2024'||!['low','moderate','high'].includes(difficulty)) throw Error('BUDGET')
  const row=cells(catalog,'budget:'+bounded(level,1,20))
  const total=bounded(count,1,256)*(row[difficulty] as number)
  bounded(opponents.length,0,1024)
  let remaining=total
  for(const enemy of opponents) remaining-=challenge(catalog,enemy.id,enemy.inLair).xp
  return {total,remaining,over:remaining<0}
}

export function difficultyClass(catalog:Catalog,difficulty:string){
  if(typeof difficulty!=='string'||difficulty.length>32) throw Error('DIFFICULTY')
  return cells(catalog,'dc:'+difficulty).dc as number
}

// Standard monster construction. Specific printed HP and exceptions take precedence.
export function monsterHP(catalog:Catalog,size:string,count:number,constitution:number,
  choice:{kind:'average'}|{kind:'roll',id:string,evidence?:Evidence}){
  if(typeof size!=='string'||size.length>16) throw Error('SIZE')
  const sides=Number(String(cells(catalog,'die:'+size).die).slice(1))
  const {rules,index:{edition}}=catalog
  bounded(count,1,512)
  const modifier=execute(rules,edition,{op:'ability',score:constitution}) as number
  const adjustment=count*modifier
  if(choice.kind==='average') return {hp:Math.floor(count*(sides+1)/2)+adjustment}
  if(choice.kind!=='roll'||!choice.id||choice.id.length>128) throw Error('ROLL')
  const {id,evidence}=choice
  if(!evidence) return {edition,id,quantity:count,sides,purpose:'monsterHP'}
  if(evidence.id!==id||evidence.edition!==edition||!Array.isArray(evidence.faces)||evidence.faces.length!==count)
    throw Error('ROLL_BINDING')
  let hp=adjustment
  for(const face of evidence.faces) hp+=bounded(face,1,sides)
  return {hp}
}

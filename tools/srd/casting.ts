import assert from 'node:assert/strict'
import {damageTypes} from '../../src/domain/srd/registry.ts'
import type {Cantrip,SourceRow,Casting,Edition} from '../../src/domain/srd/registry.ts'

export function compileCasting(row:SourceRow,edition:Edition,lines:string[]):Casting{
  const {data}=row
  const head=String(data.casting).split(',')[0].toLowerCase().replace(/ or ritual$/,'')
  const duration=/^(\d+) (minute|hour)s?$/.exec(head)
  let timing:Casting['timing']
  let seconds=0
  if(duration){
    timing='extended'
    seconds=Number(duration[1])*(duration[2]==='hour'?3600:60)
  }else if(row.name==='Plant Growth'&&head.includes('8 hours')) timing='growth'
  else{
    const label=head.replace(/^1 /,'')
    assert(['action','bonus action','reaction'].includes(label))
    timing=label==='bonus action'?'bonus':label==='reaction'?'reaction':'action'
  }
  const components=String(data.components)
  const kinds=components.split('(')[0].trim().split(/\s*,\s*/)
  assert.deepEqual(kinds,data.componentKinds)
  const consumes=/consum/i.test(components)
  const specific=consumes||/\b(?:worth|gp|sp|cp|gold pieces?|silver pieces?|copper pieces?)\b/i.test(components)
  assert.equal(data.ritual,edition==='2014'?String(data.heading).toLowerCase().includes('ritual'):
    String(data.casting).endsWith('or Ritual'))
  assert(Array.isArray(data.lists)&&typeof data.level==='number'&&typeof data.concentration==='boolean')
  const conditional=String(data.casting).includes(', which')
  if(conditional) assert(['Counterspell','Feather Fall','Hellish Rebuke','Shield','Divine Smite',
    'Ensnaring Strike','Searing Smite','Shining Smite'].includes(row.name))
  assert(timing!=='reaction'||conditional)
  let cantrip:Cantrip|undefined
  if(['Poison Spray','Chill Touch','Fire Bolt','Shocking Grasp','Sacred Flame','Ray of Frost'].includes(row.name)){
    const body=lines.slice(Number(data.description),row.span[1]).join(' ').replaceAll('- ','')
    const match=/1d(\d+) (\w+) damage/i.exec(body)
    assert(match&&data.level===0)
    const damage=damageTypes.find(d=>d.toLowerCase()===match[2].toLowerCase())
    assert(damage)
    const sides=Number(match[1]) as Cantrip['sides']
    assert([6,8,10,12].includes(sides))
    for(const [i,n] of [5,11,17].entries()) assert(body.includes(String(n))&&body.includes((i+2)+'d'+sides))
    const range=data.range==='Touch'?'touch':parseInt(String(data.range))
    assert(range==='touch'||Number.isInteger(range))
    const mode=body.includes('Dexterity saving')?'Dexterity':body.includes('Constitution saving')?'Constitution':'attack'
    assert(mode!=='attack'||body.includes('spell attack'))
    cantrip={name:row.name as Cantrip['name'],range,mode,damage,sides}
  }
  return {...cantrip?{cantrip}:{},trigger:conditional?row.name as Casting['trigger']:null,timing,seconds,ritual:Boolean(data.ritual),verbal:kinds.includes('V'),somatic:kinds.includes('S'),
    material:kinds.includes('M'),specific,consumes,concentration:data.concentration,level:data.level,classes:data.lists}
}

import assert from 'node:assert/strict'
import type {CreatureStats,Edition,SourceRow} from '../../src/domain/srd/registry.ts'

export function compileStats(row:SourceRow,edition:Edition):CreatureStats{
  const {name,data}=row
  const attributes=data.attributes as Record<string,string>
  const abilities=data.abilities as Record<string,{modifier:number,score:number,save?:number|string}>
  const saves:CreatureStats['saves']={}
  for(const key of ['Str','Dex','Con','Int','Wis','Cha']){
    const {score,modifier,save}=abilities[key]
    assert.equal(modifier,Math.floor((score-10)/2))
    if(edition==='2014') saves[key]=modifier
    else if(typeof save==='number'&&Number.isInteger(save)) saves[key]=save
    else {
      assert(name==='Young White Dragon'&&key==='Int'&&save==='2')
      saves[key]=null
    }
  }
  if(edition==='2014'&&attributes['Saving Throws']){
    for(const entry of attributes['Saving Throws'].split(', ')){
      const match=/^(Str|Dex|Con|Int|Wis|Cha) ([+−-]\d+)$/.exec(entry)
      assert(match)
      saves[match[1]]=Number(match[2].replace('−','-'))
    }
  }
  let initiative=abilities.Dex.modifier
  let score:number|null=null
  if(data.initiative!==null){
    const digits=/^([+−-]\d+) \((\d+)\)$/.exec(String(data.initiative))
    assert(edition==='2024'&&digits)
    initiative=Number(digits[1].replace('−','-'))
    score=Number(digits[2])
  }
  const value=String(data.hitPoints)
  const match=/^(\d+) \((\d+)d(\d+)(?: ([+−-]) (\d+))?\)$/.exec(value)
  let hp:CreatureStats['hp']
  if(match){
    const [average,count,sides]=match.slice(1,4).map(Number)
    const adjustment=Number(match[5]??0)*(match[4]===undefined||match[4]==='+'?1:-1)
    assert.equal(adjustment,count*abilities.Con.modifier)
    assert.equal(average,Math.max(1,Math.floor(count*(sides+1)/2)+adjustment))
    hp={kind:'fixed',size:String(data.identity).split(' ')[0],count,average}
  }else if(name==='Avatar of Death'){
    assert(/^half the (hit point|HP) maximum of its summoner$/i.test(value))
    hp={kind:'avatar'}
  }else{
    assert.equal(edition,'2024')
    if(name==='Animated Object'){
      assert.equal(value,'10 (Medium or smaller), 20 (Large), 40 (Huge)')
      hp={kind:'object'}
    }else{
      const formula=/^(\d+) \+ (\d+) (?:per spell level |for each spell level above (\d+))/.exec(value)
      assert(formula)
      const minimum=Number(formula[3]??2)
      hp={kind:'summoned',base:Number(formula[1])+(formula[3]?0:minimum*Number(formula[2])),
        minimum,perLevel:Number(formula[2])}
    }
  }
  return {hp,initiative,score,saves}
}

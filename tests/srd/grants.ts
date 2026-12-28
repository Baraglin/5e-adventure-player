import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {subclassSpells,spellTraining} from '../../src/domain/srd/character.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'

export function verifyGrants(c:Catalog,lines:string[],cases:Witnesses){
  const {index,load}=c
  const {edition,source}=index
  const get=(id:string)=>load(index.primary[id]).values[id]
  const checked=new Set<string>()
  const scores={Strength:14,Dexterity:14,Constitution:14,Intelligence:14,Wisdom:14,Charisma:14}
  const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
  const old=edition==='2014'
  const owners:Record<string,string>={
    'Life Domain Spells':'Cleric','Oath of Devotion Spells':'Paladin',
    'Fiend Expanded Spells':'Warlock','Fiend Spells':'Warlock','Draconic Spells':'Sorcerer'
  }
  const lands=old?['Arctic','Coast','Desert','Forest','Grassland','Mountain','Swamp']:
    ['Arid Land','Polar Land','Temperate Land','Tropical Land']
  for(const name of lands) owners[name]='Druid'
  for(const table of index.category.table.map(get)){
    const cls=owners[table.name]
    if(!cls) continue
    const classId=index.category.class.find(id=>get(id).name===cls)!
    const land=cls==='Druid'?table.id:undefined
    const rows=index.progression['grant:'+classId+':'+(land?table.name:'')].map(get)
    const expanded=old&&cls==='Warlock'
    const expected=cls==='Paladin'?[3,5,9,13,17]:old&&cls==='Cleric'?[1,3,5,7,9]:
      expanded?[1,2,3,4,5]:[3,5,7,9]
    const parsed=rows.map(row=>{
      const [level,...printed]=lines.slice(...row.span)
      const spells=printed.join(' ').split(',').map(normalize)
      const cells=row.data.cells as {spells:string[]}
      assert.deepEqual(cells.spells.map(id=>normalize(get(id).name)),spells)
      assert.equal(row.data.parent,table.id)
      checked.add(row.id)
      return {level:parseInt(level),spells}
    }).sort((a,b)=>a.level-b.level)
    assert.deepEqual(parsed.map(r=>r.level),expected)
    assert.throws(()=>subclassSpells(c,{edition,source,scores,choices:[]},classId,land))
    for(const row of rows) cases.set(row.id,{family:'grant',positive:['printed-list','levels-1-20'],
      negative:['wrong-pool','missing-class'],expected:{expanded,level:row.data.cells}})
    for(let n=1;n<=20;n++){
      const state={edition,source,scores,choices:Array(n).fill({classId,hp:'fixed'})}
      const {prepared,expanded:options}=subclassSpells(c,state,classId,land)
      const threshold=expanded?Math.min(5,Math.ceil(n/2)):n
      const names=parsed.filter(r=>r.level<=threshold).flatMap(r=>r.spells).sort()
      assert.deepEqual([...(expanded?options:prepared)].map(id=>normalize(get(id).name)).sort(),names)
      assert.equal((expanded?prepared:options).size,0)
      if(land&&n===3) assert.throws(()=>subclassSpells(c,state,classId,'invalid'),/LAND/)
    }
  }
  assert.equal(checked.size,old?43:33)
  for(const name of ['Bard','Cleric','Druid','Paladin','Ranger','Sorcerer','Warlock','Wizard']){
    const classId=index.category.class.find(id=>get(id).name===name)!
    const half=name==='Paladin'||name==='Ranger'
    for(let n=1;n<=20;n++){
      const state={edition,source,scores,choices:Array(n).fill({classId,hp:'fixed'})}
      const land=name==='Druid'&&n>=3?index.progression['land:'+classId][0]:undefined
      if(old&&half&&n===1){
        assert.throws(()=>spellTraining(c,state,classId),/CASTER_LEVEL/)
        continue
      }
      const result=spellTraining(c,state,classId,land)
      const highest=half?Math.ceil(n/4):Math.min(name==='Warlock'?5:9,Math.ceil(n/2))
      assert.equal(result.highest,highest)
      assert.equal(result.attack,4+Math.floor((n-1)/4))
      assert.equal(result.dc,result.attack+8)
      if(old&&['Wizard','Cleric','Druid','Paladin'].includes(name))
        assert.equal(result.count,2+(half?Math.floor(n/2):n))
      if(n===20){
        const counts:Record<string,number[]>={Bard:[22,22],Cleric:[22,22],Druid:[22,22],Paladin:[12,15],
          Ranger:[11,15],Sorcerer:[15,22],Warlock:[15,15],Wizard:[22,25]}
        assert.equal(result.count,counts[name][old?0:1])
      }
    }
  }
  return checked
}

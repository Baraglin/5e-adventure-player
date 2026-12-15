import assert from 'node:assert/strict'
import {creatureHP,creatureInitiative,creatureSave} from '../../src/domain/srd/creatures.ts'

export function verifyCreatures(catalog:Parameters<typeof creatureHP>[0]){
  const {index,load}=catalog
  const {edition}=index
  const test={id:'save',target:12,advantage:false,disadvantage:false,exhaustion:0}
  const proof={edition,id:'save',faces:[10]}
  let fixed=0,saves=0,printed=0
  for(const key of index.category.statblock){
    const row=load(index.primary[key]).values[key]
    const {data,name}=row
    if(name==='Avatar of Death'){
      assert.equal(creatureHP(catalog,key,{kind:'avatar',summonerMaximum:51}).hp,25)
    }else if(name==='Animated Object'){
      for(const size of ['Tiny','Small','Medium','Large','Huge'] as const)
        assert.equal(creatureHP(catalog,key,{kind:'object',size}).hp,size==='Huge'?40:size==='Large'?20:10)
    }else if(edition==='2024'&&['Otherworldly Steed','Giant Insect','Draconic Spirit'].includes(name)){
      const minimum=name==='Otherworldly Steed'?2:name==='Giant Insect'?4:5
      for(let rank=minimum;rank<=9;rank++)
        assert.equal(creatureHP(catalog,key,{kind:'summoned',rank}).hp,
          10*rank+(name==='Otherworldly Steed'?5:name==='Giant Insect'?-10:0))
      assert.throws(()=>creatureHP(catalog,key,{kind:'summoned',rank:minimum-1}),/RANGE/)
    }else{
      const [average,count,sides]=String(data.hitPoints).match(/\d+/g)!.map(Number)
      assert.equal(creatureHP(catalog,key,{kind:'average'}).hp,average)
      const request={kind:'roll',id:'health'} as const
      assert.deepEqual(creatureHP(catalog,key,request),{edition,id:'health',quantity:count,sides,purpose:'monsterHP'})
      const high=creatureHP(catalog,key,{...request,evidence:{edition,id:'health',faces:Array(count).fill(sides)}})
      assert.equal(high.hp,average+Math.ceil(count*(sides-1)/2))
      fixed++
    }
    const abilities=data.abilities as Record<string,{score:number,save:number}>
    const initiative=String(data.initiative).replace('−','-')
    assert.equal(creatureInitiative(catalog,key,'modifier'),
      data.initiative===null?Math.floor((abilities.Dex.score-10)/2):parseInt(initiative))
    if(data.initiative===null) assert.throws(()=>creatureInitiative(catalog,key,'score'),/NO_PRINTED_SCORE/)
    else {
      assert.equal(creatureInitiative(catalog,key,'score'),parseInt(initiative.split('(')[1]))
      printed++
    }
    for(const ability of ['Str','Dex','Con','Int','Wis','Cha'] as const){
      if(edition==='2024'&&name==='Young White Dragon'&&ability==='Int'){
        assert.throws(()=>creatureSave(catalog,key,ability,test,proof),/SAVE_REVIEW/)
        continue
      }
      const trained=String((data.attributes as Record<string,string>)['Saving Throws']).split(', ')
        .find(s=>s.startsWith(ability+' '))
      const modifier=edition==='2024'?abilities[ability].save:
        trained?Number(trained.slice(4).replace('−','-')):Math.floor((abilities[ability].score-10)/2)
      const result=creatureSave(catalog,key,ability,test,proof)
      assert.deepEqual(result,{face:10,total:10+modifier,success:modifier>=2,critical:false})
      saves++
    }
  }
  assert.equal(fixed,edition==='2014'?318:331)
  assert.equal(printed,edition==='2014'?0:332)
  assert.equal(saves,edition==='2014'?1914:2015)
  return {fixed,printed,saves}
}

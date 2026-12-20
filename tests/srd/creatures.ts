import assert from 'node:assert/strict'
import {damageTypes} from '../../src/domain/srd/registry.ts'
import {creatureProfile,conditionImmune,creatureDamage,creatureSkill,senses,creatureHP,creatureInitiative,creatureSave} from '../../src/domain/srd/creatures.ts'

export function verifyCreatures(catalog:Parameters<typeof creatureHP>[0]){
  const {index,load}=catalog
  const {edition}=index
  const test={health:{hp:10,maximum:10,temporary:0,successes:0,failures:0,status:'alive' as const},sunlight:false,hidingInRock:false,hidingInSnow:false,underwater:false,magical:false,reliesOn:[],id:'save',target:12,advantage:false,disadvantage:false,exhaustion:0}
  const proof={edition,id:'save',faces:[10]}
  const source={magic:false,attack:true,weapon:true,silvered:false,adamantine:false,
    good:false,blessed:false,spell:false,stoneskin:false,mindBlank:false,origin:'Fire' as const}
  const none={immune:false,resistant:false,vulnerable:false}
  let immunityChecks=0,damageChecks=0
  let skillChecks=0,trainedChecks=0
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
    const standard={rank:5,body:'normal' as const,prone:false,mageArmor:false,barkskin:false,wasp:true,choice:'fly' as const}
    const profile=creatureProfile(catalog,key,standard)
    const armor=String(data.armor)
    const movement=String(data.speed).toLowerCase()
    assert.equal(profile.armor,parseInt(armor)+(armor.includes('spell')?5:0))
    assert.equal(profile.speed.walk,parseInt(movement))
    assert.equal(profile.speed.hover,movement.includes('hover'))
    for(const mode of ['fly','swim','climb','burrow'] as const){
      const segment=movement.split(mode+' ')[1]
      assert.equal(profile.speed[mode],segment&&!segment.startsWith('or ')&&!movement.includes('bear')?parseInt(segment):0)
    }
    const attrs=data.attributes as Record<string,string>
    for(const condition of index.category.condition){
      const label=load(index.primary[condition]).values[condition].name.split(' ')[0]
      const printed=attrs['Condition Immunities']??attrs.Immunities??''
      const expected=printed.toLowerCase().split(/[,;] /).includes(label.toLowerCase())
      assert.equal(conditionImmune(catalog,key,condition,{mindBlank:false,fromMaster:true}),expected,name+' '+label)
      if(name==='Vampire Familiar'&&label==='Charmed') assert(conditionImmune(catalog,key,condition,{fromMaster:false}))
      if(name==='Archmage'&&edition==='2024'&&label==='Charmed') assert(conditionImmune(catalog,key,condition,{mindBlank:true}))
      immunityChecks++
    }
    for(const type of damageTypes){
      const matches=(field:string)=>{
        const value=(attrs['Damage '+field]??attrs[field]??'').toLowerCase()
        if(name==='Half-Dragon'&&field==='Resistances'&&edition==='2024') return type==='Fire'
        if(name==='Archmage'&&type==='Psychic'&&edition==='2024') return false
        if(name==='Rakshasa'&&field==='Vulnerabilities') return false
        return new RegExp('\\b'+type.toLowerCase()+'\\b').test(value)
      }
      const expected=matches('Immunities')?0:(matches('Resistances')?4:9)*(matches('Vulnerabilities')?2:1)
      assert.equal(creatureDamage(catalog,key,type,9,source,none),expected,name+' '+type)
      damageChecks++
    }
    const sight=senses(catalog,key,{deafened:false,ratForm:true})
    assert.equal(sight.passive,Number(attrs.Senses.split('Perception ')[1]))
    for(const mode of ['blindsight','darkvision','truesight','tremorsense'] as const){
      const segment=attrs.Senses.toLowerCase().split(mode+' ')[1]
      assert.equal(sight[mode],segment?parseInt(segment):0)
    }
    const limited=senses(catalog,key,{deafened:true,ratForm:false})
    if(attrs.Senses.includes('while deafened')) assert.equal(limited.blindsight,10)
    if(attrs.Senses.includes('rat form only')) assert.equal(limited.darkvision,0)
    const devil=row.creature!.traits.devil
    assert.equal(sight.magicalDarkness,attrs.Senses.includes('unimpeded')||
      !!devil&&load(index.primary[devil]).values[devil].name==='Devil’s Sight')
    assert.equal(sight.blindBeyond,attrs.Senses.includes('blind beyond'))
    for(const skill of index.category.skill){
      const def=load(index.primary[skill]).values[skill]
      const printed=attrs.Skills?.split(', ').find(x=>x.startsWith(def.name+' '))
      const score=abilities[String(def.data.ability).slice(0,3)].score
      const bonus=printed?parseInt(printed.slice(def.name.length+1)):Math.floor((score-10)/2)
      const result=creatureSkill(catalog,key,skill,'bright',test,proof)
      assert.deepEqual(result,{face:10,total:10+bonus,success:bonus>=2,critical:false})
      skillChecks++
      if(printed){
        assert(index.dependencies[key].includes(skill))
        trainedChecks++
      }
      if(edition==='2014'&&name==='Shadow'&&def.name==='Stealth'){
        for(const light of ['dim','dark'] as const)
          assert.deepEqual(creatureSkill(catalog,key,skill,light,test,proof),{face:10,total:16,success:true,critical:false})
      }
    }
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
  const monster=(name:string)=>index.names[name].find(k=>load(index.primary[k]).values[k].category==='statblock')!
  const bear=monster('werebear')
  const hybrid=creatureProfile(catalog,bear,{body:'hybrid'})
  assert.equal(hybrid.speed.climb,edition==='2014'?30:0)
  assert.equal(hybrid.speed.walk,edition==='2014'?40:30)
  assert.equal(creatureProfile(catalog,bear,{body:'animal'}).speed.climb,30)
  if(edition==='2014'){
    assert.equal(hybrid.armor,11)
    assert.equal(creatureProfile(catalog,monster('ankheg'),{prone:true}).armor,11)
    assert.equal(creatureProfile(catalog,monster('mage'),{mageArmor:true}).armor,15)
    assert.equal(creatureProfile(catalog,monster('dryad'),{barkskin:true}).armor,16)
  }else{
    const swarm=monster('swarm of insects')
    assert.throws(()=>creatureProfile(catalog,swarm,{}),/CHOICE/)
    assert.equal(creatureProfile(catalog,swarm,{choice:'climb'}).speed.fly,0)
    assert.equal(creatureProfile(catalog,swarm,{choice:'climb'}).speed.climb,20)
    const steed=monster('otherworldly steed')
    assert.equal(creatureProfile(catalog,steed,{rank:3}).speed.fly,0)
    assert.equal(creatureProfile(catalog,steed,{rank:4}).speed.fly,60)
    assert.equal(creatureProfile(catalog,monster('giant insect'),{rank:4,wasp:false}).speed.fly,0)
  }
  const rakshasa=monster('rakshasa')
  assert.equal(creatureDamage(catalog,rakshasa,'Piercing',9,{...source,good:true,magic:true},none),edition==='2014'?18:9)
  assert.equal(creatureDamage(catalog,rakshasa,'Piercing',9,{...source,blessed:true},none),edition==='2014'?0:18)
  if(edition==='2014'){
    assert.equal(creatureDamage(catalog,monster('barbed devil'),'Slashing',9,{...source,silvered:true},none),9)
    assert.equal(creatureDamage(catalog,monster('gargoyle'),'Slashing',9,{...source,adamantine:true},none),9)
    assert.equal(creatureDamage(catalog,monster('deva'),'Piercing',9,{...source,magic:true},none),9)
    assert.equal(creatureDamage(catalog,monster('archmage'),'Cold',9,{...source,spell:true},none),4)
    assert.equal(creatureDamage(catalog,monster('archmage'),'Piercing',9,{...source,stoneskin:true},none),4)
  }else{
    assert.equal(creatureDamage(catalog,monster('archmage'),'Psychic',9,{...source,mindBlank:true},none),0)
    assert.throws(()=>creatureDamage(catalog,monster('archmage'),'Psychic',9,{...source,mindBlank:undefined},none),/CONTEXT/)
    assert.throws(()=>creatureDamage(catalog,monster('half-dragon'),'Fire',9,{...source,origin:undefined},none),/ORIGIN/)
  }
  return {fixed,printed,saves,skillChecks,trainedChecks,immunityChecks,damageChecks}
}

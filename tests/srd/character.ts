import {WitnessLedger} from './evidence.ts'
import {heal} from '../../src/domain/srd/healing.ts'
import {challenge} from '../../src/domain/srd/challenge.ts'
import {march,durationUnits} from '../../src/domain/srd/travel.ts'
import {verifyAmp} from './amp.ts'
import assert from 'node:assert/strict'
import {character,spend,abilities,changeSlots,halflingReroll} from '../../src/domain/srd/character.ts'
import type {Progression} from '../../src/domain/srd/character.ts'

export function verifyCharacter(catalog:Parameters<typeof character>[0],raw:string){
  const evidence=new WitnessLedger()
  const {index,load}=catalog
  const {edition,source}=index
  const get=(id:string)=>load(index.primary[id]).values[id]
  const api=character(catalog,edition)
  let fixed=0
  for(const key of index.category.statblock){
    const row=get(key)
    const cr=row.data.challenge
    if(cr===null||cr==='None'||cr==='—'){
      assert.throws(()=>challenge(catalog,key,false),/NO_FIXED_RATING/)
      continue
    }
    if(edition==='2024'&&row.name==='Archmage'){
      assert.throws(()=>challenge(catalog,key,false),/XP_REVIEW/)
      continue
    }
    const result=challenge(catalog,key,false)
    const printed=(row.data.attributes as Record<string,string>)[edition==='2014'?'Challenge':'CR']
    const amounts=printed.replaceAll(',','').match(/\d+/g)!
    const offset=String(cr).includes('/')?2:1
    assert.equal(result.xp,Number(amounts[offset]))
    assert.equal(result.proficiency,Math.max(2,Math.ceil(parseInt(String(cr))/4)+1))
    assert.equal(challenge(catalog,key,true).xp,printed.includes('in lair')?Number(amounts[offset+1]):result.xp)
    if(row.name==='Aboleth') assert.equal(challenge(catalog,key,true).xp,edition==='2014'?5900:7200)
    fixed++
  }
  assert.equal(fixed,edition==='2014'?317:330)
  const id=(name:string)=>index.names[name.toLowerCase()].find(k=>get(k).category==='class')!
  const choice=(name:string)=>({classId:id(name),hp:'fixed' as const})
  const scores={Strength:13,Dexterity:14,Constitution:16,Intelligence:18,Wisdom:15,Charisma:20}
  const create=(...classes:string[]):Progression=>({edition,source,scores,choices:classes.map(choice)})
  // Class Hit Points and Core Traits. Every class follows the total-level bonus table.
  const dice:Record<string,number>={Barbarian:12,Bard:8,Cleric:8,Druid:8,Fighter:10,Monk:8,
    Paladin:10,Ranger:10,Rogue:8,Sorcerer:6,Warlock:8,Wizard:6}
  if(edition==='2024'){
    for(const [die,group] of [[12,'Barbarian'],[10,'Fighter, Paladin, or Ranger'],
      [8,'Bard, Cleric, Druid, Monk, Rogue, or Warlock'],[6,'Sorcerer or Wizard']] as const){
      const names=group.split(/, or |, | or /)
      for(const stage of ['first','fixed']){
        const first=stage==='first',base=first?die:die/2+1
        const row=index.progression[stage+':'+id(names[0])][0]
        const cells=get(row).data.cells as {classes:string[],base:number}
        assert.equal(cells.base,base)
        assert.deepEqual([...cells.classes].sort(),names.map(id).sort())
        for(const name of names){
          assert.deepEqual(index.progression[stage+':'+id(name)],[row])
          const hero=first?create(name):create(name,name)
          assert.equal(api.derive(hero).maximum,base+3+(first?0:die+3))
          hero.choices[hero.choices.length-1]={classId:id(name),hp:die+1}
          assert.throws(()=>api.derive(hero),first?/FIRST_HP/:/RANGE/)
        }
        evidence.set(row,{family:'classHP',positive:names.map(n=>stage+'-'+n),
          negative:names.map(n=>'invalid-'+stage+'-'+n),expected:{group,base,first}})
      }
    }
  }
  const wizard=get(id('Wizard')).data.levels as string[]
  for(const [name,die] of Object.entries(dice)){
    let state=create(name)
    for(let n=1;n<=20;n++){
      if(n>1) state=api.advance(state,choice(name),355000)
      const actual=api.derive(state)
      assert.equal(actual.level,n)
      const extra=name==='Sorcerer'&&(edition==='2014'||n>=3)?n:0
      assert.equal(actual.maximum,die+3+(die/2+4)*(n-1)+extra)
      assert.equal(actual.hitDice[die],n)
      assert.equal(actual.bonus,Math.ceil(n/4)+1)
      if(name==='Warlock') assert.deepEqual(actual.pact,{
        count:n===1?1:n<11?2:n<17?3:4,level:Math.min(5,Math.ceil(n/2))})
      // Independent full-caster table in the Wizard chapter.
      assert.deepEqual(api.slots(n),get(wizard[n-1]).data.slots9)
    }
    assert.throws(()=>api.advance(state,choice(name),355000),/XP/)
    assert.deepEqual(api.derive(JSON.parse(JSON.stringify(state))),api.derive(state))
  }
  for(let n=1;n<=20;n++){
    const expected=get(wizard[n-1]).data.slots9
    assert.throws(()=>api.slots(n+0.5),/RANGE/)
    const copy=api.slots(n)
    copy[0]++
    assert.deepEqual(api.slots(n),expected)
    evidence.set(index.progression['multiclass:'+n][0],{family:'slots',
      positive:['full-caster-crosscheck'],negative:['fractional-level','mutated-copy'],expected})
  }
  const base=create('Fighter')
  if(edition==='2014') assert.throws(()=>api.trinket('creation'))
  else{
    // Independent Poppler page stream, including the repeated column heading.
    const source=raw.slice(raw.indexOf('01 A mummified goblin hand'),raw.indexOf('00 A metal urn containing the ashes of a hero')+
      '00 A metal urn containing the ashes of a hero'.length)
      .replace(/System Reference Document 5\.2\.1\s+27\s+/,'').replaceAll('1d100 Trinket','')
    const rows=source.split(/^(?=\d\d )/m)
    assert.equal(rows.length,100)
    const request=api.trinket('creation')
    assert(request.kind==='roll')
    assert.deepEqual(request.sides,[100])
    for(const [i,text] of rows.entries()){
      const proof={edition,id:'creation',faces:[i+1]}
      const {state,item}=api.grantTrinket(base,'creation',proof)
      assert.equal(item.size,'Tiny')
      assert.equal(text.slice(0,2),String((i+1)%100).padStart(2,'0'))
      assert.equal(item.description,text.slice(3).replace(/\s+/gu,' ').trim())
      assert.equal(state.startingTrinket,item.row)
      assert.throws(()=>api.grantTrinket(state,'creation',proof),/CREATION_GRANT/)
      const restored=JSON.parse(JSON.stringify(state))
      assert.equal(api.advance(restored,choice('Fighter'),300).startingTrinket,item.row)
      evidence.set(item.row,{family:'trinket',positive:['percentile-description','restored-advancement'],
        negative:['duplicate-grant'],expected:{face:i+1,description:item.description}})
    }
    assert.throws(()=>api.derive({...base,startingTrinket:index.category.tableRow.find(k=>!get(k).data.cells||
      !Object.hasOwn(get(k).data.cells as object,'trinket'))!}))
    for(const face of [0,101]) assert.throws(()=>api.trinket('creation',{edition,id:'creation',faces:[face]}))
  }
  const trainedAs=(name:string,n:number)=>create(...Array(n).fill(name))
  const roll={id:'ability',modifier:4,advantage:false,disadvantage:false,target:14,exhaustion:0}
  const choiceProof={id:'ability',edition,faces:[2]}
  const reliable={kind:'skill' as const,proficient:true,reliable:true,jack:false}
  const acquired=edition==='2014'?11:7
  const rogue=trainedAs('Rogue',acquired)
  assert.throws(()=>api.abilityCheck(trainedAs('Rogue',acquired-1),reliable,roll,choiceProof),/RELIABLE/)
  assert.throws(()=>api.abilityCheck(rogue,{...reliable,proficient:false},roll,choiceProof),/RELIABLE/)
  for(const kind of ['skill','tool','other'] as const){
    const checked=()=>api.abilityCheck(rogue,{...reliable,kind},roll,choiceProof)
    if(kind==='other'&&edition==='2024') assert.throws(checked,/RELIABLE/)
    else assert.deepEqual(checked(),{original:2,face:10,total:14,success:true,critical:false})
  }
  assert.deepEqual(api.abilityCheck(rogue,reliable,{...roll,advantage:true},{...choiceProof,faces:[1,15]}),
    {face:15,total:19,success:true,critical:false})
  const jack={kind:'skill' as const,proficient:false,reliable:false,jack:true}
  assert.throws(()=>api.abilityCheck(create('Bard'),jack,roll,choiceProof),/JACK/)
  const bard=trainedAs('Bard',5)
  assert.throws(()=>api.abilityCheck(bard,{...jack,proficient:true},roll,choiceProof),/JACK/)
  for(const kind of ['skill','tool','other'] as const){
    const checked=()=>api.abilityCheck(bard,{...jack,kind},roll,choiceProof)
    if(kind!=='skill'&&edition==='2024') assert.throws(checked,/JACK/)
    else assert.deepEqual(checked(),{face:2,total:7,success:false,critical:false})
  }
  const alert={incapacitated:false,canSee:true,canHear:true}
  const barbarian2=trainedAs('Barbarian',2)
  assert.equal(api.dexterityTraits(create('Barbarian'),alert,true).advantage,false)
  assert.equal(api.dexterityTraits(barbarian2,alert,true).advantage,true)
  for(const state of [{...alert,canSee:false},{...alert,canHear:false},alert])
    assert.equal(api.dexterityTraits(barbarian2,state,false).advantage,edition==='2024')
  assert.equal(api.dexterityTraits(barbarian2,{...alert,incapacitated:true},true).advantage,false)
  // Armor table order. Test both sides of the medium Dexterity cap and Strength thresholds.
  const trained=['Light','Medium','Heavy','Shield'] as const
  evidence.set(index.progression['training:Rogue:Reliable Talent'][0],{family:'reliable',positive:['floor'],negative:['untrained','early'],expected:10})
  evidence.set(index.progression['training:Bard:Jack of All Trades'][0],{family:'jack',positive:['half-bonus'],negative:['proficient','early'],expected:7})
  const armor=index.category.armor
  const equipment={suit:null,shield:null,training:trained,speed:30,ignoreStrengthPenalty:false}
  const barbarian=index.progression['feature:Barbarian:Unarmored Defense'][0]
  const monk=index.progression['feature:Monk:Unarmored Defense'][0]
  const scales=index.progression['feature:Sorcerer:Draconic Resilience'][0]
  for(let n=1;n<=20;n++){
    const barbarian=trainedAs('Barbarian',n)
    const monk=trainedAs('Monk',n)
    const rogue=trainedAs('Rogue',n)
    const monkBonus=n<2?0:n<6?10:n<10?15:n<14?20:n<18?25:30
    assert.equal(api.defense(barbarian,null,equipment).speed,n>=5?40:30)
    assert.equal(api.defense(barbarian,null,{...equipment,suit:armor[11],ignoreStrengthPenalty:true}).speed,30)
    assert.equal(api.defense(monk,null,equipment).speed,30+monkBonus)
    assert.equal(api.defense(monk,null,equipment).surfaces,n>=9)
    assert.equal(api.defense(monk,null,{...equipment,shield:armor[12]}).speed,30)
    const bonus=2+Math.floor((n-1)/4)
    const saves=api.derive(rogue).saves
    assert.equal(saves.Wisdom,2+(n>=15?bonus:0))
    assert.equal(saves.Charisma,5+(n>=15&&edition==='2024'?bonus:0))
    assert.equal(api.derive(monk).saves.Intelligence,4+(n>=14?bonus:0))
  }
  const mixedDefense=create('Barbarian','Monk')
  const shielded={...equipment,shield:armor[12]}
  assert.equal(api.defense(mixedDefense,barbarian,shielded).ac,17)
  assert.equal(api.defense(create('Monk'),monk,equipment).ac,14)
  assert.throws(()=>api.defense(create('Monk'),monk,shielded),/AC_BASE/)
  if(edition==='2014') assert.throws(()=>api.defense(mixedDefense,monk,equipment),/AC_BASE/)
  else assert.equal(api.defense(mixedDefense,monk,equipment).ac,14)
  const dragon=create('Sorcerer','Sorcerer','Sorcerer','Fighter')
  assert.equal(api.defense(dragon,scales,equipment).ac,edition==='2014'?15:17)
  assert.equal(api.derive(dragon).maximum,35)
  assert.throws(()=>api.defense(dragon,scales,{...equipment,suit:armor[0]}),/AC_BASE/)
  assert.throws(()=>api.defense(base,barbarian,equipment),/AC_BASE/)
  evidence.set(barbarian,{family:'unarmored',positive:['shield'],negative:['non-barbarian'],expected:17})
  evidence.set(monk,{family:'unarmored',positive:['unarmored'],negative:['shield'],expected:14})
  evidence.set(scales,{family:'scales',positive:['ac','maximum'],negative:['armor'],expected:edition==='2014'?15:17})
  evidence.set(index.progression['passive:Slippery Mind'][0],{family:'saves',positive:['wisdom'],negative:['early'],expected:15})
  evidence.set(index.progression['passive:Fast Movement'][0],{family:'speed',positive:['level-five'],negative:['heavy-armor'],expected:40})
  if(edition==='2024') evidence.set(index.progression['passive:Unarmored Movement'][0],{family:'speed',positive:['level-scaling'],negative:['shield'],expected:20})
  assert.equal(armor.length,13)
  for(const [i,key] of armor.entries()){
    if(i===12){
      const action=edition==='2014'?'action' as const:'utilize' as const
      const guard=api.changeArmor(base,equipment,null,key,'don',{action})
      assert.equal(guard.defense.ac,api.defense(base,null,equipment).ac+2)
      assert.deepEqual(api.changeArmor(base,guard.equipment,null,key,'doff',{action}).equipment,equipment)
      assert.throws(()=>api.changeArmor(base,equipment,null,key,'don',{action:edition==='2014'?'utilize':'action'}))
      continue
    }
    const don=i<3?60:i<8?300:600,doff=i<8?60:300
    for(const assisted of [false,true]){
      const remove=assisted&&edition==='2014'?doff/2:doff
      assert.throws(()=>api.changeArmor(base,equipment,null,key,'don',{seconds:don-1,assisted}),/ARMOR_TIME/)
      const worn=api.changeArmor(base,equipment,null,key,'don',{seconds:don,assisted})
      assert.equal(worn.equipment.suit,key)
      assert.deepEqual(worn.defense,api.defense(base,null,{...equipment,suit:key}))
      assert.throws(()=>api.changeArmor(base,worn.equipment,null,key,'doff',{seconds:remove-1,assisted}),/ARMOR_TIME/)
      assert.deepEqual(api.changeArmor(base,worn.equipment,null,key,'doff',{seconds:remove,assisted}).equipment,equipment)
    }
  }
  if(edition==='2014'){
    for(const [i,label] of [[0,'Light Armor'],[3,'Medium Armor'],[8,'Heavy Armor'],[12,'Shield']] as const){
      const ids=index.dependencies[armor[i]].filter(k=>get(k).name===label)
      assert.equal(ids.length,1)
      evidence.set(ids[0],{family:'changeArmor',positive:['don','doff'],negative:[i===12?'wrong-action':'short-time'],expected:label})
    }
  }
  for(const [i,key] of armor.slice(0,12).entries()){
    for(const dex of [8,18]){
      const equipment=api.armor({...scores,Dexterity:dex},key,null,trained,30,false)
      const expected=dex===8?[10,10,11,11,12,13,13,14,14,16,17,18]:[15,15,16,14,15,16,16,17,14,16,17,18]
      assert.equal(equipment.ac,expected[i])
      assert.equal(equipment.speed,i>=10?20:30)
      assert.equal(equipment.stealthDisadvantage,[0,5,7,8,9,10,11].includes(i))
      assert.equal(api.armor(scores,key,armor[12],[],30,false).castingBlocked,true)
    }
  }
  assert.equal(api.armor(scores,armor[11],armor[12],trained,30,true).ac,20)
  assert.equal(api.armor(scores,armor[11],armor[12],trained,30,true).speed,30)
  const shield=api.armor(scores,null,armor[12],[],30,false)
  assert.equal(shield.ac,edition==='2014'?14:12)
  assert.equal(shield.castingBlocked,edition==='2014')
  assert.throws(()=>api.armor(scores,armor[12],null,trained,30,false),/ARMOR_SLOT/)
  verifyAmp(catalog,base)
  const travel={id:'march',hour:8,constitutionSave:1,exhaustion:0,advantage:false,disadvantage:false}
  assert.deepEqual(march(catalog,travel),{exhaustion:0})
  assert.equal(march(catalog,{...travel,hour:9}).target,11)
  const proof={edition,id:'march',faces:[10]}
  assert.equal(march(catalog,{...travel,hour:9},proof).exhaustion,0)
  assert.equal(march(catalog,{...travel,hour:10},proof).exhaustion,1)
  assert.throws(()=>march(catalog,travel,proof),/UNREQUESTED/)
  if(edition==='2024'){
    for(const [feet,days,native,units] of [[9999,0,false,1],[10000,29,false,2],[10000,30,false,1],
      [20000,30,false,1],[20001,30,false,2],[20001,30,true,1]] as const)
      assert.equal(durationUnits(catalog,feet,days,native,true),units)
  } else assert.throws(()=>durationUnits(catalog,10000,30,false,true),/TRAVEL_RULE/)
  const trait=index.progression['halfling:luck'][0]
  assert.equal(get(trait).name,edition==='2014'?'Lucky':'Luck')
  const test={op:'d20',purpose:'ability',id:'luck',target:14,modifier:0,
    advantage:true,disadvantage:false,exhaustion:0} as const
  const original={edition,id:'luck',faces:[1,13]}
  evidence.set(trait,{family:'luck',positive:['reroll'],negative:['bad-index','wrong-binding'],expected:edition})
  const reroll=halflingReroll(catalog,trait,test,original,0)
  assert.deepEqual(reroll,{edition,id:'luck/luck/0',purpose:'ability',sides:20,quantity:1,select:'single'})
  for(const purpose of ['ability','save','attack'] as const){
    for(const mode of ['higher','lower','single']){
      const input={...test,purpose,advantage:mode==='higher',disadvantage:mode==='lower'}
      const evidence=mode==='single'?{...original,faces:[1]}:original
      for(let n=1;n<=20;n++){
        const result=halflingReroll(catalog,trait,input,evidence,0,{edition,id:'luck/luck/0',faces:[n]})
        const face=mode==='higher'?Math.max(13,n):mode==='lower'?Math.min(13,n):n
        assert.deepEqual(result,{face,total:face,success:face>=14,critical:purpose==='attack'&&face===20})
      }
    }
  }
  assert.deepEqual(original.faces,[1,13])
  assert.throws(()=>halflingReroll(catalog,trait,test,original,1),/REROLL/)
  assert.throws(()=>halflingReroll(catalog,trait,test,original,0,original),/ROLL_BINDING/)
  assert.throws(()=>halflingReroll(catalog,id('Wizard'),test,original,0),/TRAIT/)
  assert.equal(api.derive(base).saves.Constitution,5)
  assert.equal(api.derive(base).saves.Charisma,5)
  assert.throws(()=>api.advance(base,choice('Rogue'),299),/XP/)
  assert.equal(api.advance(base,choice('Rogue'),300).choices.length,2)
  assert.equal(base.choices.length,1)
  const poor={...scores,Strength:12}
  assert(api.eligible(id('Fighter'),poor))
  assert(!api.eligible(id('Paladin'),poor))
  assert.throws(()=>api.derive({...create('Barbarian','Wizard'),scores:poor}),/MULTICLASS/)
  assert.throws(()=>api.derive({...create('Wizard','Paladin'),scores:poor}),/MULTICLASS/)
  assert.throws(()=>api.derive({...base,source:'foreign'}),/EDITION/)
  assert.throws(()=>api.derive({...base,edition:edition==='2014'?'2024':'2014'}),/EDITION/)
  assert.throws(()=>api.derive({...base,choices:[choice('Fighter'),{classId:id('Wizard'),hp:7}]}),/RANGE/)
  const mixed=api.derive(create('Wizard','Paladin','Paladin','Paladin','Warlock'))
  assert.equal(mixed.bonus,3)
  assert.deepEqual(mixed.spellSlots,api.slots(edition==='2014'?2:3))
  assert.deepEqual(mixed.pact,{level:1,count:1})
  assert.equal(mixed.saves.Intelligence,7)
  assert.equal(mixed.saves.Charisma,5)
  assert(mixed.features.includes((get(wizard[0]).data.featureRefs as string[])[0]))
  const empty={spell:Array(9).fill(0),pact:0}
  const caster=api.derive(create(...Array(20).fill('Cleric')))
  assert.equal(Object.keys(index.healing).length,2)
  for(const spell of Object.keys(index.healing)){
    const touch=get(spell).name==='Cure Wounds'
    const target={health:{status:'dying' as const,hp:0,maximum:200,successes:1,failures:1,temporary:4},
      type:'other' as const,visible:true,touched:true,feet:60}
    const request={spell,id:'restore',rank:1,pool:'spell' as const,modifier:3,verbal:true,
      somatic:true,castingBlocked:false,target}
    const sides=touch?8:4
    for(let rank=1;rank<=9;rank++){
      const count=edition==='2014'?rank:rank*2
      const cast={...request,rank}
      assert.deepEqual(heal(catalog,caster,empty,cast),{kind:'roll',edition,id:'restore',sides,quantity:count,purpose:'healing'})
      const resolved=heal(catalog,caster,empty,cast,{edition,id:'restore',faces:Array(count).fill(sides)})
      assert.equal(resolved.kind,'resolved')
      assert.equal(resolved.health.hp,count*sides+3)
      assert.equal(resolved.health.failures,0)
      assert.equal(resolved.health.temporary,4)
      assert.equal(resolved.slots.spell[rank-1],1)
    }
    for(const type of ['construct','undead'] as const){
      const effect=heal(catalog,caster,empty,{...request,target:{...target,type}})
      assert.equal(effect.kind,edition==='2014'?'resolved':'roll')
      if(effect.kind==='resolved') assert.deepEqual(effect.health,target.health)
    }
    assert.throws(()=>heal(catalog,caster,empty,{...request,verbal:false}),/COMPONENT/)
    assert.throws(()=>heal(catalog,caster,empty,{...request,target:{...target,touched:false,feet:61}}),/RANGE/)
    assert.throws(()=>heal(catalog,caster,empty,request,{edition,id:'bad',faces:[1]}),/ROLL_BINDING/)
  }
  const cast={kind:'cast',pool:'spell',rank:1,spellLevel:1} as const
  const normal=changeSlots(mixed,empty,cast)
  const both=changeSlots(mixed,normal,{...cast,pool:'pact'})
  assert.deepEqual(changeSlots(mixed,both,{kind:'shortRest'}),normal)
  assert.deepEqual(changeSlots(mixed,both,{kind:'longRest'}),empty)
  assert.throws(()=>changeSlots(mixed,both,{...cast,pool:'pact'}),/RANGE/)
  assert.throws(()=>changeSlots(mixed,both,{...cast,spellLevel:2}),/RANGE/)
  assert.throws(()=>changeSlots(mixed,both,{...cast,pool:'pact',rank:2}),/PACT/)
  assert.equal(empty.spell[0],0)
  const array={Strength:15,Dexterity:14,Constitution:13,Intelligence:12,Wisdom:10,Charisma:8}
  if(edition==='2024'){
    const minimum={Strength:8,Dexterity:8,Constitution:8,Intelligence:8,Wisdom:8,Charisma:8}
    for(const [offset,cost] of [0,1,2,3,4,5,7,9].entries())
      assert.equal(api.pointBuy({...minimum,Strength:8+offset}).cost,cost)
    assert.deepEqual(api.pointBuy(array),{cost:27,remaining:0})
    assert.equal(api.pointBuy({...array,Strength:9,Dexterity:11}).remaining,12)
    assert.throws(()=>api.pointBuy({...array,Charisma:9}),/RANGE/)
    assert.throws(()=>api.pointBuy({...array,Strength:16}),/RANGE/)
  } else assert.throws(()=>api.pointBuy(array),/EDITION/)
  const spent=spend(mixed.spellSlots,Array(9).fill(0),1)
  assert.equal(spent[0],1)
  assert.throws(()=>spend(mixed.spellSlots,spent,9),/RANGE/)
  // Skill table defaults, with an explicit alternate ability when adjudicated.
  const groups=['Athletics','Acrobatics|Sleight of Hand|Stealth','',
    'Arcana|History|Investigation|Nature|Religion','Animal Handling|Insight|Medicine|Perception|Survival',
    'Deception|Intimidation|Performance|Persuasion']
  for(const key of index.category.skill){
    const i=groups.findIndex(group=>group.split('|').includes(get(key).name))
    assert(i>=0)
    const expected=Math.floor((scores[abilities[i]]-10)/2)
    assert.equal(api.skill(base,key,'none'),expected)
    assert.equal(api.skill(base,key,'proficient'),expected+2)
    assert.equal(api.skill(base,key,'expertise'),expected+4)
    assert.equal(api.skill(base,key,'none','Strength'),1)
    const test={id:'check',target:expected+12,advantage:false,disadvantage:false,exhaustion:0}
    for(const face of [9,10]) assert.deepEqual(api.skillTest(base,key,'proficient',test,{edition,id:'check',faces:[face]}),
      {face,total:expected+2+face,success:face===10,critical:false})
  }
  return evidence
}

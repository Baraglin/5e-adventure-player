import {WitnessLedger} from './evidence.ts'
import {studyBook,timedDose,potionEffects} from '../../src/domain/srd/items.ts'
import {initiative} from '../../src/domain/srd/combat.ts'
import {resistanceOption,consumeResistance,resist,evade,dawn} from '../../src/domain/srd/items.ts'
import assert from 'node:assert/strict'
import {travelGear,attune,drink,wornEffects} from '../../src/domain/srd/items.ts'

export function verifyItems(catalog:Parameters<typeof attune>[0]){
  const evidence=new WitnessLedger()
  const {index}=catalog
  const {edition}=index
  const keys=Object.keys(index.items)
  assert.equal(keys.length,32)
  const id=(name:string)=>index.names[name].find(k=>keys.includes(k))!
  const rest={uninterrupted:true,focused:true}
  const equip=(item:string,instance=item,owner='a')=>({kind:'attune' as const,rest,contact:true,eligible:true,
    identifiedDuringRest:false,bond:{item,instance,owner}})
  const goggles=equip(id('goggles of night')).bond
  const fins=equip(id('ring of swimming')).bond
  const boots=equip(id('boots of elvenkind')).bond
  const slippers=equip(id('slippers of spider climbing')).bond
  const travelContext={darkvision:0,swimSpeed:0,movingSilently:false,slippery:false}
  const travel=[goggles,fins,boots]
  for(const entry of travel) assert.throws(()=>attune(catalog,[],equip(entry.item)),/BOND/)
  const active=travelGear(catalog,'a',travel,[],travelContext)
  assert.deepEqual(active,{liquidSurface:false,near:0,concealedGloves:undefined,thievery:0,camouflage:false,detailFeet:undefined,underwater:false,grantSpeed:false,gloves:0,darkvision:60,swimSpeed:40,silent:true,stealthAdvantage:edition==='2024',spider:false})
  const enhanced=travelGear(catalog,'a',travel,[],{...travelContext,darkvision:90,swimSpeed:60,movingSilently:true})
  assert.equal(enhanced.darkvision,150)
  assert.equal(enhanced.swimSpeed,60)
  assert.equal(enhanced.stealthAdvantage,true)
  assert.throws(()=>travelGear(catalog,'a',[boots,slippers],[slippers],travelContext),/FOOTWEAR/)
  assert.throws(()=>travelGear(catalog,'b',travel,[],travelContext),/WORN/)
  assert.equal(travelGear(catalog,'a',[slippers],[],travelContext).spider,false)
  assert.equal(travelGear(catalog,'a',[slippers],[slippers],travelContext).spider,true)
  assert.equal(travelGear(catalog,'a',[slippers],[slippers],{...travelContext,slippery:true}).spider,false)
  for(const [entry,property,value] of [[boots,'silent',true],[fins,'swimSpeed',40],[goggles,'darkvision',60]] as const){
    assert.equal(travelGear(catalog,'a',[entry],[],travelContext)[property],value)
    evidence.set(entry.item,{family:'travelGear',positive:[property],negative:['invalid-bond'],expected:value})
  }
  evidence.set(slippers.item,{family:'travelGear',positive:['bonded-climb'],negative:['unbound','slippery'],expected:true})
  const scores={Strength:11,Dexterity:12,Constitution:13,Intelligence:14,Wisdom:15,Charisma:16}
  const ring=id('ring of protection')
  const cloak=id('cloak of protection')
  const belt=id('belt of giant strength')
  const bracers=id('bracers of defense')
  const bound=attune(catalog,[],equip(bracers))
  const wear=(suit:string|null,shield:string|null)=>wornEffects(catalog,bound,'a',[{instance:bracers}],scores,{suit,shield})
  assert.deepEqual(wear(null,null),{effective:scores,acBonus:2,saveBonus:0})
  assert.equal(wear(null,index.category.armor[12]).acBonus,0)
  assert.equal(wear(index.category.armor[0],null).acBonus,0)
  assert.throws(()=>wornEffects(catalog,bound,'a',[{instance:bracers}],scores),/EQUIPMENT/)
  evidence.set(bracers,{family:'wornEffects',positive:['unarmored'],negative:['shield','armor','unknown-equipment'],expected:2})
  const one=attune(catalog,[],equip(ring))
  const two=attune(catalog,one,equip(cloak))
  const three=attune(catalog,two,equip(belt))
  assert.throws(()=>attune(catalog,one,equip(ring,'copy')),/LIMIT/)
  assert.throws(()=>attune(catalog,three,equip(id('amulet of health'))),/LIMIT/)
  assert.throws(()=>attune(catalog,one,{...equip(cloak),identifiedDuringRest:true}),/ATTUNEMENT/)
  assert.throws(()=>attune(catalog,one,{...equip(cloak),rest:{...rest,uninterrupted:false}}),/ATTUNEMENT/)
  assert.equal(attune(catalog,one,equip(ring,ring,'b'))[0].owner,'b')
  assert.equal(one[0].owner,'a')
  for(const instance of [ring,cloak]){
    assert.deepEqual(wornEffects(catalog,three,'a',[{instance}],scores),{effective:scores,acBonus:1,saveBonus:1})
    assert.throws(()=>wornEffects(catalog,[],'a',[{instance}],scores),/NOT_BOUND/)
    evidence.set(instance,{family:'wornEffects',positive:['ac-and-save','stack-distinct'],negative:['unbound'],expected:1})
  }
  for(const minutes of [1439,1440,1441])
    assert.equal(attune(catalog,one,{kind:'distance',instance:ring,continuousMinutesBeyond100Feet:minutes}).length,minutes<1440?1:0)
  assert.deepEqual(attune(catalog,three,{kind:'death',owner:'a'}),[])
  assert.deepEqual(attune(catalog,one,{kind:'ineligible',instance:ring}),[])
  assert.throws(()=>attune(catalog,one,{kind:'end',rest,instance:ring,cursed:true}),/END/)
  assert.deepEqual(attune(catalog,one,{kind:'end',rest,instance:ring,cursed:false}),[])
  for(const [i,giant] of (['hill','stone','frost','fire','cloud','storm'] as const).entries()){
    const worn=[{instance:belt,giant},{instance:ring},{instance:cloak}]
    const result=wornEffects(catalog,three,'a',worn,scores)
    assert.equal(result.effective.Strength,[21,23,23,25,27,29][i])
    assert.equal(result.acBonus,2)
    assert.equal(result.saveBonus,2)
    assert.equal(wornEffects(catalog,three,'a',worn,{...scores,Strength:30}).effective.Strength,30)
  }
  assert.deepEqual(wornEffects(catalog,three,'a',[],scores),{effective:scores,acBonus:0,saveBonus:0})
  assert.throws(()=>wornEffects(catalog,three,'b',[{instance:ring}],scores),/NOT_BOUND/)
  for(const [name,ability] of [['gauntlets of ogre power','Strength'],['amulet of health','Constitution'],
    ['headband of intellect','Intelligence']] as const){
    const instance=id(name)
    const bonds=attune(catalog,[],equip(instance))
    evidence.set(instance,{family:'wornEffects',positive:['raise-score'],negative:['equal-score','higher-score'],expected:{ability,floor:19}})
    for(const n of [10,19,21]){
      const current={...scores,[ability]:n}
      assert.deepEqual(wornEffects(catalog,bonds,'a',[{instance}],current).effective,
        {...scores,[ability]:n===10?19:n})
    }
  }
  evidence.set(belt,{family:'wornEffects',positive:['six-giant-forms'],negative:['higher-score'],expected:[21,23,23,25,27,29]})
  const item=id(edition==='2014'?'potion of healing':'potions of healing')
  assert.throws(()=>attune(catalog,[],equip(item)),/BOND/)
  const health={status:'dying' as const,maximum:100,hp:0,temporary:1,successes:1,failures:2}
  for(const [i,potency] of (['common','greater','superior','supreme'] as const).entries()){
    const dose={item,potency,quantity:1,action:edition==='2014'?'action' as const:'bonus' as const,id:'use',health}
    const count=[2,4,8,10][i]
    assert.deepEqual(drink(catalog,dose),{kind:'roll',edition,id:'use',quantity:count,sides:4,purpose:'healing'})
    for(const face of [1,4]){
      const result=drink(catalog,dose,{id:'use',edition,faces:Array(count).fill(face)})
      assert.equal(result.kind,'resolved')
      assert.equal(result.remaining,0)
      assert.equal(result.health.hp,(face===1?[4,8,16,30]:[10,20,40,60])[i])
      assert.equal(result.health.status,'alive')
      assert.equal(result.health.failures,0)
    }
    assert.throws(()=>drink(catalog,{...dose,action:edition==='2014'?'bonus':'action'}),/POTION/)
    assert.throws(()=>drink(catalog,{...dose,quantity:0}),/RANGE/)
    assert.throws(()=>drink(catalog,dose,{id:'use',edition,faces:[5]}),/ROLL_BINDING/)
  }
  evidence.set(item,{family:'drink',positive:['minimum','maximum','revive'],negative:['empty','wrong-action','bad-face'],expected:[2,4,8,10]})
  const types=['Acid','Cold','Fire','Force','Lightning','Necrotic','Poison','Psychic','Radiant','Thunder']
  const gems=['Pearl','Tourmaline','Garnet','Sapphire','Citrine','Jet','Amethyst','Jade','Topaz','Spinel']
  for(const form of ['ring','armor','potion']){
    const item=id(form+' of resistance')
    evidence.set(item,{family:'resist',positive:['matching-damage','all-ten-options'],negative:['other-damage','nonstacking'],expected:4})
    const required=form==='armor'||form==='ring'&&edition==='2014'
    const bonds=required?attune(catalog,[],equip(item)):[]
    if(!required) assert.throws(()=>attune(catalog,[],equip(item)),/BOND/)
    for(const [i,type] of types.entries()){
      const choice=resistanceOption(catalog,item,{kind:'roll',id:'type',evidence:{edition,id:'type',faces:[i+1]}})
      assert.equal(choice.kind,'selected')
      assert.equal(choice.damage,type)
      assert.equal(choice.gem,form==='ring'?gems[i]:null)
      assert.deepEqual(resistanceOption(catalog,item,{kind:'gm',damage:type}),choice)
      const option=choice.option
      const damage={type,amount:9,immune:false,resistant:false,vulnerable:false}
      const source=form==='potion'?consumeResistance(catalog,option,1,1,edition==='2014'?'action':'bonus').source:
        {kind:'worn' as const,instance:item,option}
      assert.equal(resist(catalog,bonds,'a',[source],3600,damage),4)
      assert.equal(resist(catalog,bonds,'a',[source],3600,{...damage,resistant:true}),4)
      assert.equal(resist(catalog,bonds,'a',[source],3600,{...damage,type:'Slashing'}),9)
      assert.equal(resist(catalog,bonds,'a',[source],3601,damage),form==='potion'?9:4)
      if(required) assert.throws(()=>resist(catalog,[],'a',[source],1,damage),/NOT_BOUND/)
      evidence.set(option,{family:'resistance',positive:['roll-and-select','matching-damage','duration'],
        negative:['different-damage','nonstacking'],expected:{form,type,face:i+1,gem:form==='ring'?gems[i]:null}})
    }
  }
  const evasion=id('ring of evasion')
  const worn={instance:evasion,item:evasion,charges:3,lastDawn:0}
  const bonds=attune(catalog,[],equip(evasion))
  const context={actor:'a',speed:30,incapacitated:false}
  const event={id:'save',success:false,ability:'Dexterity'}
  const combat=initiative(catalog,'start',[{members:['a'],controller:'players',modifier:0,
    advantage:false,disadvantage:false,surprised:false,exhaustion:0}],[{id:'start/0',edition,faces:[5]}])
  assert.equal(combat.kind,'ready')
  const used=evade(catalog,bonds,worn,combat.state,context,event)
  assert(used.save.success&&used.battle.actors[0].reactionUsed)
  assert.equal(used.ring.charges,2)
  assert.throws(()=>evade(catalog,bonds,used.ring,used.battle,context,event),/REACTION/)
  assert.throws(()=>evade(catalog,bonds,worn,combat.state,context,{...event,success:true}),/SAVE/)
  assert.throws(()=>evade(catalog,bonds,{...worn,charges:0},combat.state,context,event),/RANGE/)
  for(let n=1;n<=6;n++){
    const result=dawn(catalog,{...worn,charges:0},1,'d',{edition,id:'d',faces:[n]})
    assert.equal(result.kind,'resolved')
    assert.equal(result.ring.charges,[1,1,2,2,3,3][n-1])
    assert.throws(()=>dawn(catalog,result.ring,1,'d'),/RANGE/)
  }
  evidence.set(evasion,{family:'evade',positive:['reaction','dawn'],negative:['spent','successful-save','empty','duplicate-dawn'],expected:[1,1,2,2,3,3]})
  const action=edition==='2014'?'action' as const:'bonus' as const
  const dose={action,now:0,quantity:1,item:id('potion of water breathing')}
  const water=timedDose(catalog,dose)
  assert.equal(water.remaining,0)
  const duration=edition==='2014'?3600:86400
  assert(potionEffects(catalog,[water.effect],duration-1,12,25).waterBreathing)
  assert(!potionEffects(catalog,[water.effect],duration,12,25).waterBreathing)
  const climb=timedDose(catalog,{...dose,item:id('potion of climbing')})
  assert.equal(potionEffects(catalog,[climb.effect],3599,12,25).climbSpeed,25)
  assert(potionEffects(catalog,[climb.effect],3599,12,25).climbAthleticsAdvantage)
  assert.equal(potionEffects(catalog,[climb.effect],3600,12,25).climbSpeed,null)
  for(const [i,giant] of (['hill','stone','frost','fire','cloud','storm'] as const).entries()){
    const potion=timedDose(catalog,{...dose,item:id('potion of giant strength'),giant})
    const effects=[potion.effect]
    assert.equal(potionEffects(catalog,effects,0,10,30).strength,[21,23,23,25,27,29][i])
    assert.equal(potionEffects(catalog,effects,3599,30,30).strength,30)
    assert.equal(potionEffects(catalog,effects,3600,10,30).strength,10)
  }
  evidence.set(dose.item,{family:'timedDose',positive:['water-breathing'],negative:['expiration'],expected:duration})
  evidence.set(id('potion of climbing'),{family:'timedDose',positive:['speed','advantage'],negative:['expiration'],expected:3600})
  evidence.set(id('potion of giant strength'),{family:'timedDose',positive:['six-giant-forms'],negative:['higher-score','expiration'],expected:3600})
  for(const [title,ability] of Object.entries({
    'manual of bodily health':'Constitution','manual of gainful exercise':'Strength',
    'manual of quickness of action':'Dexterity','tome of clear thought':'Intelligence',
    'tome of leadership and influence':'Charisma','tome of understanding':'Wisdom'})){
    const book=id(title)
    const century=(t:number)=>t+100*365*1440
    const days:[number,number][]=Array.from({length:6},(_,n)=>[n*1440,n*1440+480])
    const log={item:book,reader:'a',availableAt:0,periods:days}
    assert.deepEqual(studyBook(catalog,log,17,20,century),
      {item:book,reader:'a',ability,availableAt:century(7680),maximum:edition==='2014'?22:20,score:19})
    assert.equal(studyBook(catalog,log,29,30,century).score,30)
    assert.throws(()=>studyBook(catalog,{...log,periods:days.slice(1)},10,20,century),/DURATION/)
    assert.throws(()=>studyBook(catalog,{...log,availableAt:1},10,20,century),/RANGE/)
    assert.throws(()=>studyBook(catalog,{...log,periods:[[0,1440],[7201,8641]]},10,20,century),/RANGE/)
    assert.throws(()=>studyBook(catalog,{...log,periods:[[0,1440],[1439,2879]]},10,20,century),/RANGE/)
    assert.throws(()=>attune(catalog,[],equip(book)),/BOND/)
    evidence.set(book,{family:'studyBook',positive:['48-hours','century','cap'],negative:['duration','overlap','unavailable'],expected:{ability,maximum:edition==='2014'?22:20}})
  }
  return evidence
}

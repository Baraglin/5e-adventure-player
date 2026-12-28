import assert from 'node:assert/strict'
import type {SourceRow} from '../../src/domain/srd/registry.ts'

import type {RowContext} from './dispatch.ts'
import {abilities} from '../../src/domain/srd/character.ts'

export function compileItem(row:SourceRow,ctx:RowContext&{lines:string[],conditionIds:ReadonlyMap<string,string>,children:(key:string,expected:string,count?:number)=>void}){
  const {index,rows,edge,put,lines,conditionIds,children}=ctx
  const {edition}=index
  const {id,data,name}=row
  if(edition==='2024'&&['Potion of Invulnerability','Potion of Longevity','Potion of Vitality'].includes(name)){
    put(index.progression,'dose:'+name.slice(10).toLowerCase(),id)
    if(name==='Potion of Vitality') edge('condition',conditionIds.get('Poisoned'),['condition'])
  }
  if(name==='Bag of Tricks') put(index.progression,'bag:item',id)
  const body=lines.slice(...row.span).join(' ')
  const stat=name==='Gauntlets of Ogre Power'?'Strength':name==='Headband of Intellect'?'Intelligence':
    name==='Amulet of Health'?'Constitution':undefined
  if(/^(Manual of (Bodily Health|Gainful Exercise|Quickness of Action)|Tome of (Clear Thought|Leadership and Influence|Understanding))$/.test(name)){
    const words=body.replaceAll('- ','')
    const ability=abilities.find(a=>words.includes('your '+a))
    assert(ability&&words.includes('48 hours')&&words.includes('6 days or fewer')&&
      words.includes('increases by 2')&&words.endsWith('in a century.'))
    assert(words.includes(edition==='2014'?'as does your maximum':'maximum of 30'))
    index.items[id]={kind:'study',ability,raisesLimit:edition==='2014'}
  }else if(name==='Potion of Climbing'||name==='Potion of Water Breathing'){
    const hours=/for (\d+) hours?/.exec(body)
    assert(hours&&[1,24].includes(Number(hours[1])))
    index.items[id]={kind:'duration',effect:name==='Potion of Climbing'?'climb':'water',seconds:3600*Number(hours[1])}
  }else if(name==='Potion of Giant Strength'){
    const scores=[...body.matchAll(/\b(2[13579])\b/g)].map(m=>Number(m[1]))
    assert(body.includes('1 hour'))
    assert.deepEqual(scores,[21,23,25,27,29])
    index.items[id]={kind:'giant',scores}
  }else if(name==='Ring of Evasion'){
    assert(body.includes('3 charges')&&body.includes('1d3')&&body.includes('daily at dawn'))
    index.items[id]={kind:'evasion'}
  }else if(['Armor of Resistance','Potion of Resistance','Ring of Resistance'].includes(name)){
    const form=data.itemType
    assert(form==='Armor'||form==='Ring'||form==='Potion')
    children('options','resistanceOption',10)
    const options=data.options as string[]
    assert.equal(new Set(options.map(k=>rows.get(k)!.name)).size,10)
    if(form==='Potion') assert(body.includes('1 hour'))
    const attune=form==='Armor'||form==='Ring'&&edition==='2014'
    assert.equal(data.attunementMention,attune)
    index.items[id]={kind:'resistance',form,options,attune}
  }else if(stat){
    assert(body.includes(stat)&&body.includes('19 while you wear')&&body.includes('19 or higher'))
    index.items[id]={kind:'floor',ability:stat,score:19}
  }else if(name==='Belt of Giant Strength'){
    const scores=[...body.matchAll(/\b(2[13579])\b/g)].map(m=>Number(m[1]))
    assert.deepEqual(scores,[21,23,25,27,29])
    index.items[id]={kind:'belt',scores}
  }else if(name==='Ring of Water Walking'&&edition==='2014'){
    assert(body.includes('stand on and move across any liquid surface as if it were solid ground'))
    index.items[id]={kind:'liquidSurface'}
  }else if(name==='Eyes of Minute Seeing'){
    const words=body.replaceAll('- ','')
    assert(words.includes('range of 1 foot')&&/advantage on Intelligence \(Investigation\) checks/i.test(words))
    assert.equal(words.includes('Darkvision'),edition==='2024')
    assert(words.includes(edition==='2014'?'rely on sight while searching an area or studying an object':'made to examine something'))
    index.items[id]={kind:'minute',range:1,darkvision:edition==='2024'}
  }else if(name==='Gloves of Thievery'){
    assert(edition==='2024'&&body.includes('imperceptible while worn')&&body.includes('+5 bonus to Dexterity (Sleight of Hand) checks'))
    index.items[id]={kind:'thievery',bonus:5}
  }else if(name==='Eyes of the Eagle'){
    const words=body.replaceAll('- ','')
    assert(/advantage on Wisdom \(Perception\) checks that rely on sight/i.test(words)&&words.includes('as small as 2 feet across'))
    index.items[id]={kind:'eagle',detailFeet:2,attune:edition==='2014'}
  }else if(name==='Cloak of Elvenkind'){
    const words=body.replaceAll('- ','')
    assert(words.includes(edition==='2014'?'made to see you have disadvantage':'made to perceive you have Disadvantage'))
    assert.equal(words.includes('checks made to hide'),edition==='2014')
    assert.equal(words.includes('Pulling the hood up or down requires an action'),edition==='2014')
    index.items[id]={kind:'elvenCloak',hood:edition==='2014'}
  }else if(name==='Cloak of the Manta Ray'){
    const words=body.replaceAll('- ','')
    assert(/breathe underwater/.test(words)&&/swim(ming)? speed of 60 feet/i.test(words))
    assert.equal(body.includes('Pulling the hood up or down requires an action'),edition==='2014')
    index.items[id]={kind:'manta',speed:60,attune:edition==='2024'}
  }else if(name==='Gloves of Swimming and Climbing'){
    const words=body.replaceAll('- ','')
    assert(words.includes('+5 bonus to Strength (Athletics) checks made to climb or swim'))
    assert(words.includes(edition==='2024'?'Climb Speed and a Swim Speed equal to your Speed':'climbing and swimming don’t cost you extra movement'))
    index.items[id]={kind:'aquaticGloves',grantSpeed:edition==='2024',bonus:5}
  }else if(name==='Ring of Swimming'){
    assert(/swim(ming)? speed of 40 feet/i.test(body))
    index.items[id]={kind:'swimming',speed:40}
  }else if(name==='Goggles of Night'){
    assert.equal(body.match(/60 feet/g)?.length,2)
    index.items[id]={kind:'night',bonus:60}
  }else if(name==='Boots of Elvenkind'){
    assert(body.includes('steps make no sound')&&body.includes('Dexterity (Stealth)'))
    assert.equal(body.includes('moving silently'),edition==='2014')
    index.items[id]={kind:'silent',movementOnly:edition==='2014'}
  }else if(name==='Slippers of Spider Climbing'){
    assert(body.includes('hands free')&&body.includes('ice or oil'))
    index.items[id]={kind:'slippers'}
  }else if(name==='Ring of Feather Falling'){
    assert(body.includes('60 feet per round')&&body.includes('no damage from falling'))
    index.items[id]={kind:'feather'}
  }else if(name==='Bracers of Defense'){
    assert(/\+2 bonus to (AC|Armor Class) if you are wearing no armor and using no [Ss]hield/.test(body))
    index.items[id]={kind:'bracers',bonus:2}
  }else if(name==='Cloak of Protection'||name==='Ring of Protection'){
    assert(/\+1 bonus to (AC|Armor Class) and saving throws/.test(body))
    index.items[id]={kind:'protection',bonus:1}
  }else if(name===(edition==='2014'?'Potion of Healing':'Potions of Healing')){
    const doses=[...body.matchAll(/(\d+)d4 \+ (\d+)/g)].map(m=>({count:Number(m[1]),bonus:Number(m[2])}))
    assert.equal(doses.length,4)
    assert(doses.every(d=>d.count>0&&d.count<=10&&d.bonus<=20))
    index.items[id]={kind:'potion',doses}
  }
  if(index.items[id]&&(['liquidSurface','minute','thievery','night','swimming','silent'].includes(index.items[id].kind)||name==='Cloak of the Manta Ray'&&edition==='2014'||name==='Eyes of the Eagle'&&edition==='2024')) assert(!data.attunementMention)
  else if(index.items[id]&&index.items[id].kind!=='resistance'&&index.items[id].kind!=='study'&&data.itemType!=='Potion') assert(/requires attunement/i.test(body))
}

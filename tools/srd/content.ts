import {compileTableRow} from './compileTableRow.ts'
import {compileItem} from './compileItem.ts'
import {linkSource,put,rowLinks} from './dispatch.ts'
import {compileActions} from './actions.ts'
import {spellBinding} from './spellBindings.ts'
import {pounds,money} from './measures.ts'
import {coins} from '../../src/domain/srd/coins.ts'
import {createHash} from 'node:crypto'
import {existsSync, readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {compileCasting} from './casting.ts'
import {compileBurst,compileControl,compileBreath,compileStats,compileTrait,compileStrike} from './creatures.ts'
import {abilities} from '../../src/domain/srd/character.ts'
import {damageTypes,editions,sizes,masteries} from '../../src/domain/srd/registry.ts'
import type {SourceIndex,SourceRow,Edition} from '../../src/domain/srd/registry.ts'

export type Corpus={
  edition:Edition,revision:string,source:string,lines:string[],records:SourceRow[],
  pageOffsets:number[],findings:unknown[],citations:{at:number,title:string,matches:string[]}[]
}
export const hashBytes=(bytes:string|Buffer)=>createHash('sha256').update(bytes).digest('hex')
export function immutable(root:string,bytes:string) {
  const digest=hashBytes(bytes)
  const file=root+digest+'.json'
  if (existsSync(file)) assert.equal(hashBytes(readFileSync(file)),digest)
  else writeFileSync(file,bytes,{flag:'wx'})
  return digest
}

export function compileSource(corpus:Corpus,edition:Edition,pin:{sha256:string,notice:string,pages:number},
  rules:string,save:(bytes:string)=>string) {
  const {revision,source,pageOffsets,lines}=corpus
  assert.equal(edition,corpus.edition)
  assert.equal(revision,editions[edition].edition)
  assert.equal(source,pin.sha256)
  assert.equal(pageOffsets.length,pin.pages+1)
  assert.equal(pageOffsets[0],0)
  assert.equal(pageOffsets.at(-1),lines.length)
  assert(lines.length<=100000&&lines.every(line=>typeof line==='string'))
  assert(corpus.records.length<=lines.length)
  const index:SourceIndex={edition,revision,source,rules,attribution:pin.notice,
    requires:{},consumers:{},events:{},recharge:{},passive:{regeneration:{},reactive:{}},
    classes:{},reviewSpells:{},styles:{},lands:{},resistanceTypes:{},conditionKeys:{},tails:{},spells:{},operations:{},items:{},armor:{},healing:{},primary:{},category:{},names:{},dependencies:{},reverse:{},progression:{},pages:[]}
  const rows=new Map<string,SourceRow>()
  const groups=new Map<number,Record<string,SourceRow>>()
  const coverage=new Int32Array(lines.length+1)
  let size=0
  function partition(values:unknown) {
    const bytes=JSON.stringify({edition,source,values})
    const length=Buffer.byteLength(bytes)
    assert(length<=262144,'source partition exceeds local build budget')
    size+=length
    return save(bytes)
  }
  for(let n=0;n<pin.pages;n++){
    const start=pageOffsets[n],end=pageOffsets[n+1]
    assert(Number.isInteger(end)&&end>start&&end<=lines.length)
    index.pages.push(partition({start,lines:lines.slice(start,end)}))
  }
  // Physical source anchors distinguish combat rules from repeated glossary labels.
  const combat:Record<string,string>=edition==='2014'?
    {'92:35':'Moving Around Other Creatures','95:50':'Opportunity Attacks','90:30':'Surprise','90:50':'Initiative','90:70':'Your Turn','90:86':'Bonus Actions',
      '91:27':'Reactions','91:79':'Difficult Terrain','93:34':'Dash','93:45':'Disengage','93:49':'Dodge'}:
    {'14:99':'Moving around Other Creatures','15:91':'Opportunity Attacks','13:67':'Surprise','13:59':'Initiative','13:83':'Your Turn','10:61':'Bonus Actions',
      '10:78':'Reactions','14:47':'Difficult Terrain','180:86':'Dash','181:69':'Disengage','181:73':'Dodge'}
  const sorted=corpus.records.slice().sort((a,b)=>a.span[0]-b.span[0])
  const tableRows=new Map<string,SourceRow[]>()
  for(const row of sorted) if(row.category==='tableRow'){
    const parent=String(row.data.parent)
    if(!tableRows.has(parent)) tableRows.set(parent,[])
    tableRows.get(parent)!.push(row)
  }
  const dressing=edition==='2014'?tableRows.get(sorted.find(r=>r.category==='table'&&r.name==='Donning and Doffing Armor')!.id):undefined
  if(edition==='2014') assert.equal(dressing?.length,4)
  const prevention=new Map<string,string>()
  for(const row of sorted) if(row.category==='spell'&&['Wish','Dispel Evil and Good','Bless'].includes(row.name)||
    row.category==='gear'&&row.name==='Holy Water'){
    assert(!prevention.has(row.name))
    prevention.set(row.name,row.id)
  }
  const conditionIds=new Map(sorted.filter(r=>r.category==='condition').map(r=>[r.name.split(' ')[0],r.id]))
  for(const [key,id] of conditionIds) index.conditionKeys[id]=key
  for(const r of sorted) if(r.category==='creaturePart'&&r.name==='Tail') index.tails[r.id]=true
  for(const label of ['Stealth','Perception']){
    const row=sorted.find(r=>r.category==='skill'&&r.name===label)
    assert(row)
    put(index.progression,'skillTest:'+label,row.id)
  }
  const skillIds=new Map(sorted.filter(r=>r.category==='skill').map(r=>[r.name,r.id]))
  if(edition==='2024') put(index.progression,'hide:invisible',conditionIds.get('Invisible')!)
  assert.equal(skillIds.size,18)
  for(const row of sorted) {
    const {id,span:[start,end],location:[page,line],category,name}=row
    assert(!rows.has(id),'duplicate source identifier')
    assert(Number.isInteger(page)&&page>=1&&page<=pin.pages)
    assert(Number.isInteger(line)&&line>=3)
    assert.equal(pageOffsets[page-1]+line-3,start)
    assert(start<pageOffsets[page]&&Number.isInteger(end)&&end>start&&end<=lines.length)
    assert.equal(id,hashBytes(source+':'+page+':'+line).slice(0,24))
    assert(name.trim()&&/^[a-z][A-Za-z]+$/.test(category))
    rows.set(id,row)
    put(index.category,category,id)
    put(index.names,name.normalize('NFC').toLowerCase(),id)
    const group=Math.floor((page-1)/8)
    if(!groups.has(group)) groups.set(group,{})
    groups.get(group)![id]=category==='spell'?{...row,casting:compileCasting(row,edition,lines)}:category==='statblock'?{...row,creature:compileStats(row,edition,skillIds,conditionIds)}:category==='table'||category==='tableRow'||category==='armor'||category==='weapon'||category==='gear'?{...row}:row
    coverage[start]++
    coverage[end]--
  }
  for(const row of sorted){
    if(row.category!=='creaturePart') continue
    if(edition==='2014'&&row.name==='Frightful Presence'&&row.data.section==='Actions'){
      const text=lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')
      const m=/^Frightful Presence\. Each creature of the (dragon|tarrasque)’s choice (?:that is )?within (\d+) feet of (?:the dragon|it) and aware of it must succeed on a DC (\d+) Wisdom saving throw or become frightened for 1 minute\. A creature can repeat the saving throw at the end of each of its turns(, with disadvantage if the tarrasque is within line of sight)?, ending the effect on itself on a success\. If a creature’s saving throw is successful or the effect ends for it, the creature is immune to the \1’s Frightful Presence for the next 24 hours\.$/.exec(text)
      assert(m&&Boolean(m[4])===(m[1]==='tarrasque'))
      const condition=conditionIds.get('Frightened')!
      assert(condition)
      put(index.dependencies,row.id,condition)
      put(index.reverse,condition,row.id)
      groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...row,presence:{
        condition,radius:Number(m[2]),dc:Number(m[3]),sightPenalty:!!m[4]}}
      continue
    }
    if(row.data.section==='Actions'&&(edition==='2024'?['Sleep Breath','Paralyzing Breath','Repulsion Breath','Slowing Breath'].includes(row.name):row.name==='Breath Weapons (Recharge 5–6)')){
      const text=lines.slice(...row.span).join(' ').replace(/[\u00ad\u2010\u2011]/g,'').replace(/- foot/g,'-foot').replace(/- (?=[a-z])/g,'')
      const modern=edition==='2024'
      const slow=modern?
        /^Slowing Breath\. Constitution Saving Throw: DC (\d+), each creature in a (\d+)-foot Cone\. Failure: The target can’t take Reactions; its Speed is halved; and it can take either an action or a Bonus Action on its turn, not both\. This effect lasts until the end of its next turn\.$/.exec(text):
        / Slowing Breath\. The dragon exhales gas in a (\d+)-foot cone\. Each creature in that area must succeed on a DC (\d+) Constitution saving throw\. On a failed save, the creature can’t use reactions, its speed is halved, and it can’t make more than one attack on its turn\. In addition, the creature can use either an action or a bonus action on its turn, but not both\. These effects last for 1 minute\. The creature can repeat the saving throw at the end of each of its turns, ending the effect on itself with a successful save\.$/.exec(text)
      if(slow){
        const slowing={dc:Number(slow[modern?1:2]),length:Number(slow[modern?2:1])}
        const group=groups.get(Math.floor((row.location[0]-1)/8))!
        if(modern) group[row.id]={...row,slowing}
        else{
          const prefix=row.name+'. The dragon uses one of the following breath weapons. Acid Breath. '
          assert(text.startsWith(prefix))
          const name='Acid Breath (Recharge 5–6)'
          const breath=compileBreath({...row,name,span:[0,1]},[name+'. '+text.slice(prefix.length,slow.index)],edition)
          assert(breath&&breath.damage==='Acid')
          group[row.id]={...row,breath,slowing}
        }
        continue
      }
      const control=compileControl(row,text,edition,conditionIds)
      if(control){
        const {condition,first,prone}=control.controlBreath
        for(const ref of [condition,first,prone]) if(ref){
          put(index.dependencies,row.id,ref)
          put(index.reverse,ref,row.id)
        }
        groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...row,...control}
        continue
      }
      const effect=modern?
        /^Repulsion Breath\. Strength Saving Throw: DC (\d+), each creature in a (\d+)-foot Cone\. Failure: The target is pushed up to (\d+) feet straight away from the dragon and has the Prone condition\.$/.exec(text):
        / Repulsion Breath\. The dragon exhales repulsion energy in a (\d+)-foot cone\. Each creature in that area must succeed on a DC (\d+) Strength saving throw\. On a failed save, the creature is pushed (\d+) feet away from the dragon\.$/.exec(text)
      if(effect){
        const repulsion={length:Number(effect[modern?2:1]),dc:Number(effect[modern?1:2]),feet:Number(effect[3])}
        const group=groups.get(Math.floor((row.location[0]-1)/8))!
        if(modern){
          const prone=conditionIds.get('Prone')!
          assert(prone)
          put(index.dependencies,row.id,prone)
          put(index.reverse,prone,row.id)
          group[row.id]={...row,repulsion:{...repulsion,prone}}
        }else{
          const prefix=row.name+'. The dragon uses one of the following breath weapons. Lightning Breath. '
          assert(text.startsWith(prefix))
          const name='Lightning Breath (Recharge 5–6)'
          const breath=compileBreath({...row,name,span:[0,1]},[name+'. '+text.slice(prefix.length,effect.index)],edition)
          assert(breath&&breath.damage==='Lightning')
          group[row.id]={...row,breath,repulsion}
        }
        continue
      }
    }
    const breath=compileBreath(row,lines,edition)
    if(breath){
      groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...row,breath}
      continue
    }
    const strike=compileStrike(row,lines,edition,conditionIds)
    if(strike){
      if(strike.ignite&&edition==='2024'){
        const ids=index.names['burning [hazard]']
        assert.equal(ids.length,1)
        put(index.dependencies,row.id,ids[0])
        put(index.reverse,ids[0],row.id)
      }
      if(strike.charge&&lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'').endsWith('and the allosaurus can make one Bite attack against it.')){
        const parent=rows.get(String(row.data.parent))!
        const bites=(parent.data.parts as string[]).map(k=>rows.get(k)!).filter(p=>p.name==='Bite')
        assert(parent.name==='Allosaurus'&&bites.length===1&&compileStrike(bites[0],lines,edition,conditionIds))
        strike.followBite=bites[0].id
        put(index.dependencies,row.id,strike.followBite)
        put(index.reverse,strike.followBite,row.id)
      }
      for(const ref of new Set([...(strike.timed?.kind==='condition'?strike.timed.ids:[]),strike.advantageOnHold,strike.venom?.condition,strike.poisonRider?.condition,strike.grapple?.condition,strike.grapple?.restrained])){
        if(!ref) continue
        put(index.dependencies,row.id,ref)
        put(index.reverse,ref,row.id)
      }
      if(strike.requiresProne){
        put(index.dependencies,row.id,strike.requiresProne)
        put(index.reverse,strike.requiresProne,row.id)
      }
      if(strike.prone){
        put(index.dependencies,row.id,strike.prone.condition)
        put(index.reverse,strike.prone.condition,row.id)
      }
      groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...row,strike}
      continue
    }
    const trait=row.name==='Death Burst'?compileBurst(row,lines,edition,conditionIds):compileTrait(row,lines,edition,prevention)
    if(trait?.kind==='evasive'&&edition==='2014'){
      const hide=index.names.hiding.filter(id=>rows.get(id)!.category==='sidebar')
      assert.equal(hide.length,1)
      for(const id of [hide[0],skillIds.get('Stealth'),skillIds.get('Perception')]){
        assert(id)
        put(index.dependencies,row.id,id)
        put(index.reverse,id,row.id)
      }
    }
    if(trait?.kind==='evasive'&&edition==='2024'){
      const hide=index.names['hide [action]']
      assert.equal(hide.length,1)
      const text=lines.slice(...rows.get(hide[0])!.span).join(' ').replaceAll('- ','')
      assert(text.includes('DC 15 Dexterity (Stealth)')&&text.includes('Invisible condition')&&
        text.includes('louder than a whisper')&&text.includes('Verbal component'))
      for(const id of [hide[0],conditionIds.get('Invisible'),skillIds.get('Stealth'),skillIds.get('Perception')]){
        assert(id)
        put(index.dependencies,row.id,id)
        put(index.reverse,id,row.id)
      }
    }
    if(trait?.kind==='snow'||trait?.kind==='underwater'||trait?.kind==='stone'){
      const skill=skillIds.get('Stealth')!
      put(index.dependencies,row.id,skill)
      put(index.reverse,skill,row.id)
    }
    if(trait?.kind==='fireAura'&&trait.ignite){
      const ids=index.names['burning [hazard]']
      assert.equal(ids.length,1)
      put(index.dependencies,row.id,ids[0])
      put(index.reverse,ids[0],row.id)
    }
    if(trait?.kind==='hellish') for(const id of [trait.bless,trait.water]){
      put(index.dependencies,row.id,id)
      put(index.reverse,id,row.id)
    }
    if(trait?.kind==='naga'){
      put(index.dependencies,row.id,trait.spell)
      put(index.reverse,trait.spell,row.id)
    }
    if(trait?.kind==='burst'&&trait.effect.kind==='blind'){
      put(index.dependencies,row.id,trait.effect.condition)
      put(index.reverse,trait.effect.condition,row.id)
    }
    if(!trait) continue
    const owner=rows.get(String(row.data.parent))
    assert(owner?.category==='statblock')
    const creature=groups.get(Math.floor((owner.location[0]-1)/8))![owner.id].creature!
    if(trait.kind==='absorb') assert(creature.defenses.some(d=>d.effect==='immune'&&d.when==='always'&&
      d.types.some(type=>type===trait.damage)),'Absorption requires verified native immunity')
    assert(!creature.traits[trait.kind])
    creature.traits[trait.kind]=row.id
    groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...row,trait}
  }
  for(const cls of sorted.filter(r=>r.category==='class')){
    const title=new Map([['Barbarian','Unarmored Defense'],['Monk','Unarmored Defense'],
      ['Sorcerer','Draconic Resilience'],['Wizard','Arcane Recovery']]).get(cls.name)
    if(!title) continue
    const level=cls.name==='Sorcerer'&&edition==='2024'?3:1
    const data=rows.get((cls.data.levels as string[])[level-1])!.data
    const found=[...data.featureRefs as string[],...data.subclassRefs as string[]].filter(id=>rows.get(id)!.name===title)
    assert.equal(found.length,1)
    put(index.progression,'feature:'+cls.name+':'+title,found[0])
    put(index.progression,'class:'+cls.name,cls.id)
  }
  const fighter=sorted.find(r=>r.category==='class'&&r.name==='Fighter')!
  const fighterFeatures=new Set(['Second Wind','Action Surge','Indomitable','Extra Attack',
    'Tactical Mind','Tactical Shift','Studied Attacks','Two Extra Attacks','Three Extra Attacks'])
  for(const key of fighter.data.levels as string[]){
    const data=rows.get(key)!.data
    if(edition==='2024') assert(/^[234]$/.test(String(data.secondWind)))
    for(const ref of data.featureRefs as string[]){
      const title=rows.get(ref)!.name
      if(fighterFeatures.has(title)&&!index.progression['fighter:'+title]) put(index.progression,'fighter:'+title,ref)
    }
  }
  put(index.progression,'fighter:class',fighter.id)
  const compiled=(row:SourceRow)=>groups.get(Math.floor((row.location[0]-1)/8))![row.id]
  if(edition==='2024'){
    const passengers=rows.get('bc227aab508cc083f656e7b3')!
    const text=lines.slice(...passengers.span).join(' ').replaceAll('- ','')
    assert(text.includes('Small and Medium')&&text.includes('one-fifth as many passengers'))
    const prices=/(\d+) SP per day for a hammock.*small private cabin usually costs (\d+) GP per day/.exec(text)
    assert(prices)
    compiled(passengers).passage={hammockSP:Number(prices[1]),cabinGP:Number(prices[2]),privateDivisor:5}
  }
  compileActions({index,lines,rows,sorted,compiled,put,conditionIds,skillIds,
    replace(row,value){groups.get(Math.floor((row.location[0]-1)/8))![row.id]=value}})
  // Match printed tool lists once. Preserve all alternatives and explicit class exceptions.
  const properties=new Map(sorted.filter(r=>r.category==='section'&&r.location[0]===90).map(r=>[r.name,r.id]))
  const craftTools=new Map<string,string[]>()
  if(edition==='2024'){
    const goods=sorted.filter(r=>['weapon','armor','gear'].includes(r.category))
    const names=new Map(goods.map(r=>[r.name.split(', ').reverse().join(' '),r]))
    for(const tool of sorted.filter(r=>r.category==='tool')){
      const list=lines.slice(...tool.span).join(' ').replaceAll('- ','').split('Craft: ')[1]
      if(!list) continue
      for(const token of list.split(/, (?![^()]*\))/)){
        const matches=token==='Any Melee weapon (except Club, Greatclub, Quarterstaff, and Whip)'?
          goods.filter(r=>r.category==='weapon'&&String(r.data.group).includes('Melee')&&
            !['Club','Greatclub','Quarterstaff','Whip'].includes(r.name)):
          token==='Ranged weapons (except Pistol, Musket, and Sling)'?
          goods.filter(r=>r.category==='weapon'&&String(r.data.group).includes('Ranged')&&
            !['Pistol','Musket','Sling'].includes(r.name)):
          token==='Medium armor (except Hide)'||token==='Heavy armor'?
          goods.filter(r=>r.category==='armor'&&String(r.data.group).startsWith(token.split(' ')[0])&&r.name!=='Hide Armor'):
          names.has(token)?[names.get(token)!]:[]
        if(!matches.length){
          assert(['Spell Scroll','Firearm Bullets','Sling Bullets','Arrows','Bolts','Needles'].includes(token),token)
          continue
        }
        for(const target of matches){
          if(!craftTools.has(target.id)) craftTools.set(target.id,[])
          craftTools.get(target.id)!.push(tool.id)
        }
      }
    }
  }
  let depth=0
  for(let j=0;j<lines.length;j++){
    depth+=coverage[j]
    assert(depth>0||!lines[j].trim(),'unmapped source line')
  }
  for(const row of sorted){
    const {id,category,data,name}=row
    const {edge,children}=rowLinks(row,index,rows)
    if(edition==='2024'&&category==='section'&&['Crafting Nonmagical Items','Tools','Raw Materials','Time'].includes(name)&&
      row.location[0]===103) put(index.progression,'work:'+name,id)
    if(edition==='2024'&&['weapon','armor','gear'].includes(category)&&
      !['Potion of Healing','Holy Water'].includes(name)&&!name.startsWith('Spell Scroll')){
      const cost=(data.columns as Record<string,string>).Cost
      if(cost!=='Varies'){
        const tools=craftTools.get(id)??[]
        for(const tool of tools) edge('craftTool',tool,['tool'])
        compiled(row).recipe={...money(cost),tools}
      }
    }
    if(name==='Net'&&category===(edition==='2014'?'weapon':'gear')){
      const text=sorted.find(r=>edition==='2014'?r.category==='inlineDefinition'&&r.name==='Net':
        r.category==='section'&&r.name==='Net (1 GP)')
      edge('net rule',text?.id,['inlineDefinition','section'])
      edge('condition',conditionIds.get('Restrained'),['condition'])
      put(index.progression,'net',id)
    }
    if(category==='weapon'&&name!=='Net'){
      const ranged=String(data.group).includes('Ranged')
      const col=data.columns as Record<string,string>
      const hit=/^([12])(?:d(4|6|8|10|12))? (bludgeoning|piercing|slashing)$/.exec(col.Damage.toLowerCase())
      assert(hit)
      const props=col.Properties.toLowerCase().replace(/[-\u00ad‐]/g,'')
      const versatile=/versatile \(1d(8|10)\)/.exec(props)
      assert(!props.includes('versatile')||versatile)
      const damage=hit[3]==='piercing'?'Piercing':hit[3]==='slashing'?'Slashing':'Bludgeoning'
      const fixed=col.Damage.toLowerCase()==='1 piercing'
      assert.equal(fixed,name==='Blowgun')
      assert.equal(!hit[2],fixed)
      const range=/range (\d+)\/(\d+)(?:; (\w+))?\)/.exec(props)
      if(ranged||props.includes('thrown')){
        assert(range)
        const ammo=props.includes('ammunition')
        const ammunition=name==='Sling'?'Sling Bullet':name==='Pistol'||name==='Musket'?'Firearm Bullet':
          name==='Blowgun'?'Needle':name.toLowerCase().includes('crossbow')?'Bolt':'Arrow'
        if(edition==='2024'&&ammo) assert.equal(range[3],ammunition.split(' ').at(-1)!.toLowerCase())
        compiled(row).shot={normal:Number(range[1]),long:Number(range[2]),loading:props.includes('loading'),
          ranged,fixed,...(ammo?{ammunition}:{})}
      }
      const property=masteries.find(m=>m===col.Mastery)
      const ref=property&&properties.get(property)
      if(edition==='2024'){
        assert(property&&ref)
        edge('mastery',ref,['section'])
        if(property==='Topple') edge('condition',conditionIds.get('Prone'),['condition'])
      }
      compiled(row)[ranged?'ranged':'melee']={light:props.includes('light'),
        ...(property&&ref?{mastery:{name:property,id:ref}}:{}),count:Number(hit[1]),sides:fixed?null:Number(hit[2]) as 4|6|8|10|12,damage,
        heavy:props.includes('heavy'),finesse:props.includes('finesse'),reach:props.includes('reach'),
        twoHands:props.includes('twohanded'),lance:name==='Lance',
        ...(versatile?{versatile:Number(versatile[1]) as 8|10}:{})}
    }
    if((category==='levelFeature'||category==='classSection')&&['Improved Critical','Superior Critical','Additional Fighting Style'].includes(name))
      put(index.progression,'champion:'+name,id)
    if(category==='levelFeature'&&name==='Tactical Master') put(index.progression,'mastery:tactical',id)
    if(edition==='2024'&&category==='section'&&['Push','Sap','Slow'].includes(name)&&row.location[0]===90)
      put(index.progression,'mastery:'+name,id)
    if(category==='section'&&((edition==='2014'&&name==='Two-Weapon Fighting')||
      edition==='2024'&&name==='Light'&&row.location[0]===89)) put(index.progression,'attack:light',id)
    if((category==='levelFeature'||category==='classSection')&&['Fighting Style','Additional Fighting Style'].includes(name))
      put(index.progression,'style:feature',id)
    if((edition==='2024'?category==='feat':category==='classSection')&&
      ['Archery','Dueling','Great Weapon Fighting','Two-Weapon Fighting','Defense'].includes(name))
      {index.styles[id]=name;put(index.progression,'style:'+name,id)}
    if(category==='levelFeature'&&name==='Weapon Mastery') put(index.progression,'mastery:feature',id)
    const action=combat[row.location.join(':')]
    if(action){
      assert.equal(name.split(' [')[0],action)
      put(index.progression,'combat:'+action,id)
    }
    if((category==='levelFeature'||category==='classSection')&&
      ['Stillness of Mind','Purity of Body','Self-Restoration','Uncanny Dodge','Survivor','Slippery Mind','Elusive','Fast Movement','Unarmored Movement','Acrobatic Movement',
        'Diamond Soul','Disciplined Survivor'].includes(name)) put(index.progression,'passive:'+name,id)
    if(edition==='2024'&&category==='section'&&['Brewing Potions of Healing','Scribing Spell Scrolls'].includes(name))
      put(index.progression,'craft:'+name,id)
    if(edition==='2024'&&category==='gear'&&name==='Potion of Healing') put(index.progression,'craft:potion',id)
    if(category==='class'&&name==='Paladin') put(index.progression,'class:Paladin',id)
    if((category==='classSection'||category==='levelFeature')&&
      ['lay on hands','divine health','restoring touch'].includes(name.toLowerCase())){
      const owner=rows.get(String(data.owner??data.parent))!
      assert.equal(owner.name,'Paladin')
      put(index.progression,'paladin:'+name.toLowerCase(),id)
      const targets=name==='Restoring Touch'?['Blinded','Charmed','Deafened','Frightened','Paralyzed','Stunned']:
        name==='Divine Health'?[]:['Poisoned']
      for(const effect of targets) edge('condition',conditionIds.get(effect),['condition'])
    }
    if(edition==='2014'&&category==='section'&&name==='Lifting and Carrying'||
      edition==='2024'&&category==='glossary'&&name==='Carrying Capacity') put(index.progression,'capacity:rule',id)
    if(category==='table'&&name===(edition==='2014'?'Standard Exchange Rates':'Coin Values')){
      const parts=tableRows.get(id)!
      assert.match(lines.slice(row.span[0]-2,row.span[0]).join(' '),/so fifty coins weigh a pound\.$/)
      assert.equal(parts.length,coins.length)
      const cells=coins.map(key=>{
        const entry=parts.find(part=>part.name.toLowerCase().endsWith('('+key+')'))
        assert(entry)
        return entry.data.cells as Record<string,string>
      })
      const ratio=(text:string)=>{
        assert(/^(?:[1-9]\d*|1,000)(?:\/(?:[1-9]\d*|1,000))?$/.test(text))
        const [n,d=1]=text.replaceAll(',','').split('/').map(Number)
        return {n,d}
      }
      const base=ratio(cells[0].gp)
      const rates=cells.map(cell=>{
        const {n,d}=ratio(cell.gp)
        const value=n*base.d/(d*base.n)
        assert(Number.isInteger(value)&&value>=1&&value<=100000)
        return value
      })
      if(edition==='2014') cells.forEach((cell,i)=>coins.forEach((key,j)=>{
        const {n,d}=ratio(cell[key])
        assert.equal(n*rates[j],d*rates[i])
      }))
      compiled(row).copper=rates
      put(index.progression,'coins',id)
    }
    if(category==='condition'&&name==='Exhaustion') put(index.progression,'needs:exhaustion',id)
    if(edition==='2024'&&category==='table'&&['Food Needs per Day','Water Needs per Day'].includes(name)){
      const parts=tableRows.get(id)!
      assert.equal(parts.length,6)
      const water=name.startsWith('Water')
      compiled(row).quarters=sizes.map(size=>{
        const entry=parts.find(part=>part.name===size)!
        const [n,unit]=(entry.data.cells as Record<string,string>)[water?'water':'food'].split(' ')
        assert.equal(unit,(water?'gallon':'pound')+(Number(n)>1?'s':''))
        assert(/^(1\/4|1|4|16|64)$/.test(n))
        return n==='1/4'?1:Number(n)*4
      })
      put(index.progression,water?'needs:waterTable':'needs:foodTable',id)
    }
    if(edition==='2024'&&category==='glossary'&&['Dehydration [Hazard]','Malnutrition [Hazard]'].includes(name)){
      const water=name.startsWith('Dehydration')
      put(index.progression,water?'needs:water':'needs:food',id)
      const title=(water?'Water':'Food')+' Needs per Day'
      edge('dailyAmounts',sorted.find(r=>r.category==='table'&&r.name===title)?.id,['table'])
    }
    if(edition==='2014'&&category==='section'&&['Food','Water','Food and Water'].includes(name))
      put(index.progression,'needs:'+name.toLowerCase(),id)
    if(category==='table'&&name==='Creating Spell Slots'){
      const costs=tableRows.get(id)!
      assert.equal(costs.length,5)
      compiled(row).creation=costs.map((entry,i)=>{
        const {rank,points,minimum}=entry.data.cells as Record<string,number>
        assert.equal(rank,i+1)
        assert(Number.isInteger(points)&&points>=2&&points<=7)
        if(edition==='2024') assert(Number.isInteger(minimum)&&minimum>=2&&minimum<=9)
        return {cost:points,minimum:edition==='2014'?2:minimum}
      })
      put(index.progression,'sorcery:creation',id)
    }
    if((category==='classSection'||category==='levelFeature')&&['Font of Magic','Sorcerous Restoration'].includes(name)){
      put(index.progression,'sorcery:'+name,id)
      if(name==='Font of Magic') edge('slotCosts',sorted.find(r=>r.category==='table'&&r.name==='Creating Spell Slots')?.id,['table'])
    }
    if((category==='classSection'||category==='levelFeature')&&['Evasion','Danger Sense','Reliable Talent','Jack of All Trades'].includes(name)){
      const owner=rows.get(String(data.owner??data.parent))!
      assert.equal(owner.category,'class')
      put(index.progression,'training:'+owner.name+':'+name,id)
    }
    if((category==='classSection'||category==='levelFeature')&&name==='Extra Attack') put(index.progression,'attack:extra',id)
    if(edition==='2014'&&category==='section'&&name==='Melee Attacks'&&lines.slice(...row.span).join(' ').includes('unarmed strike')) put(index.progression,'attack:unarmed',id)
    if(edition==='2014'&&category==='section'&&['Grappling','Shoving a Creature'].includes(name)){
      put(index.progression,'contest:'+name,id)
      edge('condition',conditionIds.get(name==='Grappling'?'Grappled':'Prone'),['condition'])
    }
    if(name==='Unarmed Strike'&&category==='glossary'){
      put(index.progression,'attack:unarmed',id)
      for(const effect of ['Grappled','Prone']) edge('condition',conditionIds.get(effect),['condition'])
    }
    if(category==='section'&&['Death Saving Throws','Stabilizing a Creature','Stabilizing a Character'].includes(name)){
      put(index.progression,name==='Death Saving Throws'?'life:death':'life:stable',id)
    }
    if(category===(edition==='2014'?'section':'glossary')&&['Long Rest','Short Rest'].includes(name))
      put(index.progression,'rest:'+name,id)
    if(category==='glossary'&&name==='Crawling') put(index.progression,'travel:Crawling',id)
    if(category==='skill'&&['Athletics','Stealth','Perception','Investigation','Sleight of Hand'].includes(name)) put(index.progression,'travel:'+name,id)
    for(const mode of ['Climbing','Swimming']){
      if(edition==='2014'?category==='section'&&name==='Climbing, Swimming, and Crawling':
        category==='glossary'&&name===mode) put(index.progression,'travel:'+mode,id)
    }
    if(name==='Slow Fall'&&(category==='classSection'||category==='levelFeature'))
      put(index.progression,'monk:slowFall',id)
    if(edition==='2024'&&name==='Burning [Hazard]'&&category==='glossary'){
      const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
      assert(text.includes('1d4 Fire damage at the start')&&text.includes('Prone condition')&&
        text.includes('doused, submerged, or suffocated'))
      put(index.progression,'hazard:burning',id)
      edge('condition',conditionIds.get('Prone'),['condition'])
    }
    if(edition==='2014'?name==='Falling'&&category==='section':name==='Falling [Hazard]'&&category==='glossary'){
      assert(lines.slice(...row.span).join(' ').includes('20d6'))
      put(index.progression,'hazard:falling',id)
      edge('condition',conditionIds.get('Prone'),['condition'])
    }
    if(name==='Concentration'&&row.location[0]===(edition==='2014'?102:179))
      put(index.progression,'casting:concentration',id)
    const march=edition==='2014'?'Forced March':'Extended Travel'
    if(row.name===march&&row.location[0]===(edition==='2014'?84:192))
      put(index.progression,'travel:extended',id)
    if(edition==='2024'&&row.name==='High Altitude'&&row.location[0]===195)
      put(index.progression,'travel:altitude',id)
    const slotVector=(values:unknown,size:number)=>{
      assert(Array.isArray(values)&&values.length===size)
      for(const value of values) assert(Number.isInteger(value)&&value>=0&&value<=4)
    }
    switch(category) {
      case 'resistanceOption':
        {
          const damage=damageTypes.find(d=>d===name)
          assert(damage)
          index.resistanceTypes[id]=damage
        }
        edge('parent',data.parent,['magicItem'])
        assert(Number.isInteger(data.roll)&&Number(data.roll)>=1&&Number(data.roll)<=10)
        assert.equal((rows.get(String(data.parent))!.data.options as string[])[Number(data.roll)-1],id)
        break
      case 'magicItem':
        compileItem(row,{index,rows,edge,put,lines,conditionIds,children})
        break
      case 'armor': {
        edge('parent',data.parent,['table'])
        const col=data.columns as Record<string,string>
        const kind=String(data.group).split(' ')[0]
        assert(kind==='Light'||kind==='Medium'||kind==='Heavy'||kind==='Shield')
        let timing:NonNullable<typeof index.armor[string]['timing']>
        if(edition==='2014'){
          const ref=dressing!.find(r=>r.name===data.group)!
          edge('timing',ref.id,['tableRow'])
          const {don,doff}=ref.data.cells as Record<string,string>
          if(kind==='Shield'){
            assert.equal(don,'1 action')
            assert.equal(doff,don)
            timing={action:'action'}
          }else{
            const seconds=(value:string)=>{
              assert(/^(1 minute|5 minutes|10 minutes)$/.test(value))
              return parseInt(value,10)*60
            }
            timing={don:seconds(don),doff:seconds(doff)}
          }
        }else if(kind==='Shield'){
          assert.equal(data.group,'Shield (Utilize Action to Don or Doff)')
          timing={action:'utilize'}
        }else{
          const match=/Armor \((\d+) Minutes? to Don (?:or Doff|and (\d+) Minutes? to Doff)\)$/.exec(String(data.group))
          assert(match)
          timing={don:Number(match[1])*60,doff:Number(match[2]??match[1])*60}
        }
        if(kind!=='Shield'){
          const cost=money(col.Cost)
          compiled(row).transport={...cost,amount:cost.amount*4,kind:'barding',weight:2*pounds(col.Weight)}
        }
        const raw=col['Armor Class (AC)']
        const ac=parseInt(raw,10)
        const suffix=kind==='Light'?' + Dex modifier':kind==='Medium'?' + Dex modifier (max 2)':''
        assert.equal(raw,kind==='Shield'?'+2':ac+suffix)
        assert(ac>=2&&ac<=18)
        assert(['—','Str 13','Str 15'].includes(col.Strength))
        assert(['—','Disadvantage'].includes(col.Stealth))
        index.armor[id]={kind,ac,timing,strength:col.Strength==='—'?0:Number(col.Strength.slice(4)),
          stealth:col.Stealth==='Disadvantage'}
        break
      }
      case 'inlineDefinition': {
        const [page,line,title]=edition==='2014'?[4,93,'Lucky']:[86,29,'Luck']
        if(row.location[0]===page&&row.location[1]===line){
          assert.equal(row.name,title)
          put(index.progression,'halfling:luck',id)
        }
        break
      }
      case 'tableRow':
        compileTableRow(row,{index,rows,edge,put,compiled})
        break
      case 'skill':
        assert(abilities.some(x=>x===data.ability))
        break
      case 'multiclassSlots':
        slotVector(data.slots,9)
        break
      case 'contents':
        if (Array.isArray(data.statblocks)) for(const target of data.statblocks) edge('statblocks',target,['statblock'])
        break
      case 'class':
        index.classes[id]={
          book:name==='Wizard',ritual:edition==='2024'||['Bard','Cleric','Druid','Wizard'].includes(name),
          half:name==='Paladin'||name==='Ranger',pact:name==='Warlock',
          ability:name==='Wizard'?'Intelligence':['Cleric','Druid','Ranger'].includes(name)?'Wisdom':'Charisma',
          drills:edition==='2024'&&['Barbarian','Fighter'].includes(name),meleeOnly:edition==='2024'&&name==='Barbarian'
        }
        children('levels','classLevel',20)
        assert([6,8,10,12].includes(Number(data.hitDie)) && data.abilityMinimum===13)
        assert(Array.isArray(data.saves)&&data.saves.length===2&&new Set(data.saves).size===2)
        assert(Array.isArray(data.classAbilities)&&data.classAbilities.length>0)
        assert([...data.saves,...data.classAbilities].every(a=>abilities.includes(a)))
        assert(data.combination==='any'||data.combination==='all')
        assert(typeof data.hitDie==='number')
        for(const [i,key] of (data.levels as string[]).entries()) assert.equal(rows.get(key)?.data.level,i+1)
        if(edition==='2024') edge('traitTable',data.traitTable,['table'])
        assert.equal(rows.get(String(data.subclass))?.data.parent,id)
        assert.equal(rows.get(String(data.subclass))?.category,'subclass')
        break
      case 'subrace':edge('ancestor',data.ancestor,['race']);break
      case 'background':
        assert(Array.isArray(data.skills)&&data.skills.length===2)
        for(const target of data.skills) edge('skills',target,['skill'])
        if(edition==='2024') edge('feat',data.feat,['feat'])
        break
      case 'classSection':
        edge('owner',data.owner,['class'])
        if(data.subclass) edge('subclass',data.subclass,['subclass'])
        break
      case 'classLevel': {
        edge('parent',data.parent,['class'])
        const ownerName=rows.get(String(data.parent))!.name
        assert.equal(data.proficiency,2+Math.floor((Number(data.level)-1)/4))
        assert.equal(data.slots9!==undefined,['Bard','Cleric','Druid','Sorcerer','Wizard'].includes(ownerName))
        assert.equal(data.slots5!==undefined,['Paladin','Ranger'].includes(ownerName))
        assert.equal(data.pact!==undefined,ownerName==='Warlock')
        if(data.slots9!==undefined) slotVector(data.slots9,9)
        if(data.slots5!==undefined) slotVector(data.slots5,5)
        if(data.pact!==undefined){
          assert(/^[1-4]$/.test(String(data.pact)))
          assert((edition==='2014'?/^(1st|2nd|3rd|4th|5th)$/:/^[1-5]$/).test(String(data.slotLevel)))
        }
        for(const field of ['featureRefs','subclassRefs']) {
          const targets=data[field]
          assert(Array.isArray(targets)&&targets.length===new Set(targets).size)
          for(const target of targets) {
            edge(field,target,['classSection','levelFeature'])
            const record=rows.get(target)!
            const owner=record.data.subclass??record.data.owner??record.data.parent
            const parent=rows.get(String(data.parent))!
            assert.equal(owner,field==='featureRefs'?data.parent:parent.data.subclass)
          }
        }
        break
      }
      case 'subclass':
        edge('parent',data.parent,['class'])
        break
      case 'levelFeature':
        edge('parent',data.parent,['class','subclass'])
        break
      case 'legendaryBudget':
        edge('parent',data.parent,['statblock'])
        assert(data.uses===3&&(data.lair===3||edition==='2024'&&data.lair===4))
        put(index.progression,'legendary:'+data.parent,row.id)
        break
      case 'creatureOption':edge('parent',data.parent,['creaturePart']);break
      case 'creaturePart':edge('parent',data.parent,['statblock']);break
      case 'statblock': {
        children('parts','creaturePart')
        const rating=data.rating as Record<string,unknown>|undefined
        const cr=data.challenge
        if(cr===null||cr==='—'||cr==='None'){
          assert.equal(rating,undefined)
          break
        }
        assert(rating&&typeof cr==='string')
        edge('xpRef',rating.xpRef,['tableRow'])
        edge('bonusRef',rating.bonusRef,['tableRow'])
        const xp=rows.get(String(rating.xpRef))!.data.cells as Record<string,unknown>
        const pb=rows.get(String(rating.bonusRef))!.data.cells as Record<string,unknown>
        assert.equal(xp.challenge,cr)
        assert.equal(pb.bonus,rating.proficiency)
        if(edition==='2014') assert.equal(pb.challenge,cr)
        else {
          const [low,high]=String(pb.challenge).split('–').map(Number)
          const value=cr.includes('/')?1/Number(cr.slice(2)):Number(cr)
          assert(low<=value&&value<=high)
        }
        assert(Number.isSafeInteger(rating.xp)&&Number(rating.xp)>=0)
        assert(rating.inLair===null||Number.isSafeInteger(rating.inLair)&&Number(rating.inLair)>0)
        assert.equal(rating.review,cr==='0'?![0,10].includes(Number(rating.xp)):rating.xp!==xp.xp)
        break
      }
      case 'spell':
        {
          if(edition==='2024'&&['Flaming Sphere','Phantasmal Force','Mind Spike'].includes(name)) index.reviewSpells[id]=true
          const binding=spellBinding(edition,name)
          if(binding){
            index.spells[id]=binding
          }
        }
        if(name==='Greater Invisibility'){
          edge('condition',conditionIds.get('Invisible'),['condition'])
          put(index.progression,'greater:invisible',conditionIds.get('Invisible')!)
        }
        if(name==='Color Spray'||name==='Blindness/Deafness'){
          const labels=name==='Color Spray'?['Blinded']:['Blinded','Deafened']
          for(const label of labels){
            edge('condition',conditionIds.get(label),['condition'])
            put(index.progression,'sense:'+label,conditionIds.get(label)!)
          }
        }
        if(name==='Ray of Sickness'&&edition==='2024'){
          const body=lines.slice(Number(data.description),row.span[1]).join(' ').replaceAll('- ','')
          assert(body.includes('2d8 Poison damage')&&body.includes('Poisoned condition until the end of your next turn')&&body.includes('1d8 for each spell slot level above 1'))
          edge('condition',conditionIds.get('Poisoned'),['condition'])
          put(index.progression,'sickness:poisoned',conditionIds.get('Poisoned')!)
        }
        if(name==='Power Word Stun'){
          edge('condition',conditionIds.get('Stunned'),['condition'])
          put(index.progression,'power:stunned',conditionIds.get('Stunned')!)
        }
        if(name==='Cure Wounds'||name==='Healing Word'){
          const body=lines.slice(Number(data.description),row.span[1]).join(' ')
          const dice=[...body.matchAll(/\b(\d+)d(\d+)\b/g)]
          const touch=name==='Cure Wounds'
          assert.equal(dice.length,2)
          assert.equal(data.level,1)
          assert.equal(data.range,touch?'Touch':'60 feet')
          assert.equal(data.components,touch?'V, S':'V')
          assert.equal(data.duration,'Instantaneous')
          assert.equal(body.includes('no effect on undead or constructs'),edition==='2014')
          const sides=touch?8:4
          for(const die of dice){
            assert.equal(Number(die[2]),sides)
            assert.equal(Number(die[1]),edition==='2014'?1:2)
          }
          index.healing[id]={sides,base:Number(dice[0][1]),extra:Number(dice[1][1]),mode:touch?'touch':'visible'}
        }
        assert(Array.isArray(data.lists))
        assert(typeof data.level==='number'&&Number.isInteger(data.level)&&data.level>=0&&data.level<=9)
        assert(typeof data.description==='number'&&data.description>row.span[0]&&data.description<row.span[1])
        for(const target of data.lists) edge('lists',target,['class'])
        break
      case 'spellListRow':
        edge('parent',data.parent,['class'])
        edge('spell',data.spell,['spell'])
        assert((rows.get(String(data.spell))!.data.lists as string[]).includes(String(data.parent)))
        break
      default:
        if(data.parent!==undefined) edge('parent',data.parent,['table'])
    }
    if(['classLevel','multiclassSlots','levelFeature'].includes(category)){
      const n=data.level
      assert(typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=20)
      put(index.progression,String(data.parent??'multiclass')+':'+n,id)
    }
  }
  for(const part of groups.values()) for(const row of Object.values(part)){
    for(const key of [...Object.keys(row.creature?.skills??{}),...Object.keys(row.creature?.conditionImmunity??{})]){
      put(index.dependencies,row.id,key)
      put(index.reverse,key,row.id)
    }
    if(row.creature?.hp.kind!=='fixed') continue
    const targets=index.progression['die:'+row.creature.hp.size]
    assert.equal(targets?.length,1)
    put(index.dependencies,row.id,targets[0])
    put(index.reverse,targets[0],row.id)
  }
  for (const citation of corpus.citations) {
    assert(citation.at>=0&&citation.at<lines.length&&citation.title.trim())
    for(const id of citation.matches) assert(rows.has(id),'invalid citation')
  }
  index.citations=partition(corpus.citations)
  index.findings=partition(corpus.findings)
  for(const part of groups.values()){
    const digest=partition(part)
    for(const id of Object.keys(part)) index.primary[id]=digest
  }
  for(const row of sorted) linkSource(index,compiled(row),tableRows)
  const encoded=JSON.stringify(index)
  return {index,digest:save(encoded),indexBytes:Buffer.byteLength(encoded),partitionBytes:size}
}

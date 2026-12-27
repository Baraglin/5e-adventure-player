import {coins} from '../../src/domain/srd/coins.ts'
import {createHash} from 'node:crypto'
import {existsSync, readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {compileCasting} from './casting.ts'
import {compileBurst,compileControl,compileBreath,compileStats,compileTrait,compileStrike,compileMulti} from './creatures.ts'
import {abilities} from '../../src/domain/srd/character.ts'
import {editions,sizes,masteries} from '../../src/domain/srd/registry.ts'
import type {SourceIndex,SourceRow,Edition,Index} from '../../src/domain/srd/registry.ts'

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
    items:{},armor:{},healing:{},primary:{},category:{},names:{},dependencies:{},reverse:{},progression:{},pages:[]}
  const rows=new Map<string,SourceRow>()
  const groups=new Map<number,Record<string,SourceRow>>()
  const coverage=new Int32Array(lines.length+1)
  const put=(map:Index,k:string,v:string)=>{
    assert(k.trim()&&!Object.hasOwn(Object.prototype,k))
    const list=map[k]??=[]
    list.push(v)
  }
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
  const alternatives=new Map<string,[string[],string]>([
    ['multiattack. the devil makes three melee attacks: one with its tail and two with its claws. alternatively, it can use hurl flame twice.',[['Tail','Claw','Claw'],'Hurl Flame']],
    ['multiattack. the medusa makes either three melee attacks—one with its snake hair and two with its shortsword—or two ranged attacks with its longbow.',[['Snake Hair','Shortsword','Shortsword'],'Longbow']],
    ['multiattack. the captain makes three melee attacks: two with its scimitar and one with its dagger. or the captain makes two ranged attacks with its daggers.',[['Scimitar','Scimitar','Dagger'],'Dagger']]
  ])
  const prevention=new Map<string,string>()
  for(const row of sorted) if(row.category==='spell'&&['Wish','Dispel Evil and Good','Bless'].includes(row.name)||
    row.category==='gear'&&row.name==='Holy Water'){
    assert(!prevention.has(row.name))
    prevention.set(row.name,row.id)
  }
  const conditionIds=new Map(sorted.filter(r=>r.category==='condition').map(r=>[r.name.split(' ')[0],r.id]))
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
  function quantity(value:unknown){
    if(value==='—') return 0
    const raw=String(value)
    assert(/^\d+(,\d{3})*$/.test(raw))
    const n=Number(raw.replaceAll(',',''))
    assert(Number.isSafeInteger(n)&&n<=100000)
    return n
  }
  function pounds(value:unknown){
    if(value==='—') return 0
    const match=/^([\d,]+) lb\.$/.exec(String(value))
    assert(match)
    return quantity(match[1])
  }
  function money(value:unknown){
    const m=/^([\d,]+) (gp|sp|cp)$/i.exec(String(value))
    assert(m)
    return {currency:m[2].toLowerCase() as 'gp'|'sp'|'cp',amount:quantity(m[1])}
  }
  const compiled=(row:SourceRow)=>groups.get(Math.floor((row.location[0]-1)/8))![row.id]
  for(const row of sorted){
    if(row.category!=='creaturePart') continue
    if(edition==='2014'&&row.name==='Tail Spike Regrowth'){
      const text=lines.slice(...row.span).join(' ').replace(/[\u00ad\u2010\u2011]/g,'')
      assert.equal(text,'Tail Spike Regrowth. The manticore has twenty-four tail spikes. Used spikes regrow when the manticore finishes a long rest.')
      const parent=rows.get(String(row.data.parent))!
      const hits=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(p=>p.name==='Tail Spike')
      assert(hits.length===1&&hits[0].strike)
      hits[0].strike.spikes={capacity:24,source:row.id}
      put(index.dependencies,hits[0].id,row.id)
      put(index.reverse,row.id,hits[0].id)
      continue
    }
    if(edition==='2014'&&(row.name==='Pounce'||row.name==='Trampling Charge')){
      const text=lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')
      const m=/^(?:Pounce|Trampling Charge)\. If the (\w+) moves at least (\d+) feet straight toward a creature and then hits it with a (\w+) attack on the same turn, that target must succeed on a DC (\d+) Strength saving throw or be knocked prone\. If the target is prone, the \1 can make (?:one (\w+) attack|(?:one|another) attack with its (\w+)) against it as a bonus action\.$/.exec(text)
      if(!m) continue
      const parent=rows.get(String(row.data.parent))!
      const parts=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!))
      const pick=(name:string)=>{
        const matches=parts.filter(p=>p.name.toLowerCase()===name)
        assert(matches.length===1&&matches[0].strike)
        return matches[0]
      }
      const attack=pick(m[3]),bonus=pick(m[5]??m[6]).id
      const condition=conditionIds.get('Prone')!
      assert(condition&&!attack.strike!.charge&&!attack.strike!.prone)
      attack.strike!.charge={feet:Number(m[2]),legacy:{source:row.id,bonus,condition,dc:Number(m[4])}}
      compiled(row).chargeAttack=attack.id
      put(index.progression,'charge:'+parent.id,attack.id)
      for(const ref of new Set([condition,attack.id,bonus])){
        put(index.dependencies,row.id,ref)
        put(index.reverse,ref,row.id)
      }
      continue
    }
    if(edition==='2014'&&row.name==='Charge'){
      const text=lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')
      // The Sea Horse prints “It the target”. Both elk entries specify extra
      // damage without a separate type, added to the single Ram damage roll.
      const m=/^Charge\. If the [a-z ]+ moves at least (\d+) feet straight toward a target and then hits it with a (\w+) attack on the same turn, the target takes an extra (\d+) \((\d+)d(4|6|8)\)(?: (\w+))? damage\.(?: (?:If|It) the target is a creature, it must succeed on a DC (\d+) Strength saving throw or be (?:pushed up to (\d+) feet away and )?knocked prone\.)?$/.exec(text)
      if(!m) continue
      const parent=rows.get(String(row.data.parent))!
      const hits=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(p=>p.name.toLowerCase()===m[2])
      assert(hits.length===1)
      const attack=hits[0],spec=attack.strike!
      assert(spec?.components.length===1&&spec.components[0].dice&&!spec.charge&&!spec.prone)
      assert(m[6]?spec.components[0].damage.toLowerCase()===m[6]:m[2]==='ram')
      const count=Number(m[4]),sides=Number(m[5]) as 4|6|8
      assert.equal(Number(m[3]),Math.floor(count*(sides+1)/2))
      const condition=m[7]?conditionIds.get('Prone'):undefined
      if(m[7]) assert(condition)
      spec.charge={feet:Number(m[1]),extra:{count,sides},legacy:{source:row.id,
        condition,dc:m[7]?Number(m[7]):undefined,push:m[8]?Number(m[8]):undefined}}
      compiled(row).chargeAttack=attack.id
      put(index.progression,'charge:'+parent.id,attack.id)
      for(const ref of [condition,attack.id]) if(ref){
        put(index.dependencies,row.id,ref)
        put(index.reverse,ref,row.id)
      }
      continue
    }
    if(row.name.startsWith('Teleport')){
      const text=lines.slice(...row.span).join(' ')
      const legacy=edition==='2014'&&/^Teleport(?: \(Costs 2 Actions\))?\. The (?:solar|balor|marilith|nalfeshnee|sphinx) magically teleports, along with any equipment it is wearing or carrying, up to 120 feet to an unoccupied space it can see\.$/.test(text)
      const modern=edition==='2024'&&/^Teleport(?: \(Recharge ([45])–6\))?\. The (?:dog|marilith|nalfeshnee) teleports up to (40|120) feet to an unoccupied space it can see\.$/.exec(text)
      if(edition==='2014'&&text==='Teleport (Recharge 4–6). The dog magically teleports, along with any equipment it is wearing or carrying, up to 40 feet to an unoccupied space it can see. Before or after teleporting, the dog can make one bite attack.'){
        const parent=rows.get(String(row.data.parent))!
        const hits=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(p=>p.name==='Bite'&&p.strike)
        assert(hits.length===1&&row.data.section==='Actions')
        const bite=hits[0].id
        compiled(row).teleport={range:40,cost:'action',recharge:4,bite}
        put(index.dependencies,row.id,bite)
        put(index.reverse,bite,row.id)
      }
      if(edition==='2024'&&text==='Teleport. The balor teleports itself or a willing demon within 10 feet of itself up to 60 feet to an unoccupied space the balor can see.'){
        assert.equal(row.data.section,'Bonus Actions')
        compiled(row).teleport={range:60,cost:'bonus',willingDemonReach:10}
      }
      if(legacy||modern){
        assert(['Actions','Bonus Actions','Legendary Actions'].includes(String(row.data.section)))
        compiled(row).teleport={range:modern?Number(modern[2]):120,
          cost:row.data.section==='Actions'?'action':row.data.section==='Bonus Actions'?'bonus':'legendary',
          ...(modern&&modern[1]?{recharge:modern[1]==='4'?4 as const:5 as const}:{})}
      }
    }
    if(edition==='2024'&&['Pummel','Trample','Lightning Strike'].includes(row.name)){
      const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
      const trample=/^Trample\. Dexterity Saving Throw: DC (\d+), one creature within 5 feet that has the Prone condition\. Failure: (\d+) \((\d+)d10 \+ (\d+)\) Bludgeoning damage\. Success: Half damage\.$/.exec(text)
      if(trample&&row.data.section==='Bonus Actions'){
        const [,dc,average,count,bonus]=trample.map(Number)
        assert.equal(Math.floor(count*5.5)+bonus,average)
        compiled(row).saveHit={kind:'trample',dc,count,sides:10,bonus}
      }
      if(row.data.section==='Actions'&&text==='Pummel. Dexterity Saving Throw: DC 17, one creature Grappled by the glabrezu. Failure: 15 (3d6 + 5) Bludgeoning damage. Success: Half damage.')
        compiled(row).saveHit={kind:'pummel',dc:17,count:3,sides:6,bonus:5}
      if(row.data.section==='Actions'&&text==='Lightning Strike. Dexterity Saving Throw: DC 23, one creature the kraken can see within 120 feet. Failure: 33 (6d10) Lightning damage. Success: Half damage.')
        compiled(row).saveHit={kind:'lightning',dc:23,count:6,sides:10,bonus:0}
    }
    if(row.name.startsWith('Death Glare')){
      assert.equal(row.data.section,'Actions')
      const legacy=edition==='2014'
      assert.equal(lines.slice(...row.span).join(' ').replaceAll('- ',''),legacy?
        'Death Glare. The hag targets one frightened creature she can see within 30 feet of her. If the target can see the hag, it must succeed on a DC 11 Wisdom saving throw against this magic or drop to 0 hit points.':
        'Death Glare (Recharge 5–6). Wisdom Saving Throw: DC 11, one Frightened creature the hag can see within 30 feet. Failure: If the target has 20 Hit Points or fewer, it drops to 0 Hit Points. Otherwise, the target takes 13 (3d8) Psychic damage.')
      compiled(row).glare=legacy?{dc:11,range:30,mutual:true}:{dc:11,range:30,mutual:false,recharge:5,threshold:20}
    }
    if(row.name==='Shape-Shift'||row.name==='Change Shape'||row.name==='Shapechanger'){
      const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
      const owner=rows.get(String(row.data.parent))!
      const natural=String(owner.data.identity).split(' ')[0]
      const legacy=edition==='2014'
      const unchanged='. Any equipment it is wearing or carrying isn’t transformed.'
      const forms:NonNullable<SourceRow['shape']>['forms']=[]
      const beast=owner.name==='Imp'||owner.name==='Quasit'
      if(beast){
        const subject=owner.name.toLowerCase()
        const prefix=legacy?'Shapechanger. The '+subject+' can use its action to polymorph into a beast form that resembles a ':
          'Shape-Shift. The '+subject+' shape-shifts to resemble a '
        const suffix=legacy?', or back into its true form. Its statistics are the same in each form, except for the speed changes noted'+unchanged+' It reverts to its true form if it dies.':
          ', or it returns to its true form. Its game statistics are the same in each form, except for its Speed'+unchanged
        assert(text.startsWith(prefix)&&text.endsWith(suffix))
        const choices=text.slice(prefix.length,-suffix.length).toLowerCase().split(/, (?:or )?a /)
        assert.equal(choices.length,3)
        for(const entry of choices){
          const m=/^([a-z]+) \((?:speed )?(\d+) ft\.(?:,? (fly|climb|swim) (\d+) ft\.)?\)$/.exec(entry)
          assert(m)
          const profile={walk:Number(m[2]),fly:0,climb:0,swim:0,burrow:0}
          if(m[3]) profile[m[3] as 'fly'|'climb'|'swim']=Number(m[4])
          forms.push([m[1][0].toUpperCase()+m[1].slice(1),'Tiny',profile])
        }
      }else if(legacy&&row.name==='Shapechanger'&&owner.name!=='Vampire'){
        const source=text.replace(/[-\u00ad\u2010\u2011]+humanoid/g,'-humanoid')
        const end=unchanged+' It reverts to its true form if it dies.'
        assert(source.endsWith(end))
        const clause=source.slice(0,-end.length)
        if(owner.name==='Doppelganger'){
          assert.equal(clause,'Shapechanger. The doppelganger can use its action to polymorph into a Small or Medium humanoid it has seen, or back into its true form. Its statistics, other than its size, are the same in each form')
          forms.push(['Humanoid','Small'],['Humanoid','Medium'])
        }else if(owner.name==='Mimic'){
          assert.equal(clause,'Shapechanger. The mimic can use its action to polymorph into an object or back into its true, amorphous form. Its statistics are the same in each form')
          forms.push(['Object','Medium'])
        }else if(owner.name==='Succubus/Incubus'){
          assert.equal(clause,'Shapechanger. The fiend can use its action to polymorph into a Small or Medium humanoid, or back into its true form. Without wings, the fiend loses its flying speed. Other than its size and speed, its statistics are the same in each form')
          forms.push(['Humanoid','Small'],['Humanoid','Medium'])
        }else{
          const were=/^Shapechanger\. The were(bear|rat|tiger|wolf|boar) can use its action to polymorph into a (Large )?\1-humanoid hybrid or into a (Large |giant )?\1, or back into its true form, which is humanoid\. Its statistics, other than its (size and AC|AC|size), are the same in each form$/.exec(clause)
          assert(were,owner.name)
          const animal=were[1][0].toUpperCase()+were[1].slice(1)
          let size:'Small'|'Medium'|'Large'=were[3]==='Large '?'Large':'Medium'
          if(were[4]==='size'){
            const title=were[3]?'Giant '+animal:animal
            const refs=sorted.filter(p=>p.category==='statblock'&&p.name===title)
            assert.equal(refs.length,1)
            const ref=refs[0]
            const printed=String(ref.data.identity).split(' ')[0]
            assert(printed==='Small'||printed==='Large')
            size=printed
            put(index.dependencies,row.id,ref.id)
            put(index.reverse,ref.id,row.id)
          }
          forms.push(['Hybrid',were[2]?'Large':'Medium'],[animal,size])
        }
      }else if(legacy&&owner.name==='Oni'){
        assert.equal(text,'Change Shape. The oni magically polymorphs into a Small or Medium humanoid, into a Large giant, or back into its true form. Other than its size, its statistics are the same in each form. The only equipment that is transformed is its glaive, which shrinks so that it can be wielded in humanoid form. If the oni dies, it reverts to its true form, and its glaive reverts to its normal size.')
        forms.push(['Humanoid','Small'],['Humanoid','Medium'],['Giant','Large'])
      }else if(!legacy&&text.endsWith(unchanged)){
        const clause=text.slice(0,-unchanged.length)
        const were=/^Shape-Shift\. The were(bear|boar|rat|tiger|wolf) shape-shifts into a (Large|Medium) \1-humanoid hybrid(?: form)? or a (Large|Medium|Small) \1, or it returns to its true humanoid form\. Its game statistics, other than its size, are the same in each form$/.exec(clause)
        if(were){
          const animal=were[1][0].toUpperCase()+were[1].slice(1)
          forms.push(['Hybrid',were[2] as 'Medium'|'Large'],[animal,were[3] as 'Small'|'Medium'|'Large'])
        }else if(['Oni','Doppelganger','Night Hag','Succubus'].includes(owner.name)){
          const label=owner.name==='Night Hag'?'hag':owner.name.toLowerCase()
          const order=['Oni','Night Hag'].includes(owner.name)
          const changes=owner.name==='Succubus'?'Its game statistics are the same in each form, except its Fly Speed is available only in its true form':
            order?'Other than its size, its game statistics are the same in each form':'Its game statistics, other than its size, are the same in each form'
          assert.equal(clause,'Shape-Shift. The '+label+' shape-shifts into a '+(order?'Small or Medium':'Medium or Small')+
            ' Humanoid'+(owner.name==='Oni'?' or a Large Giant':'')+', or it returns to its true form. '+changes)
          forms.push(['Humanoid','Small'],['Humanoid','Medium'])
          if(owner.name==='Oni') forms.push(['Giant','Large'])
        }else if(owner.name==='Mimic'){
          assert.equal(clause,'Shape-Shift. The mimic shape-shifts to resemble a Medium or Small object while retaining its game statistics, or it returns to its true blob form')
          forms.push(['Object','Small'],['Object','Medium'])
        }
      }
      if(forms.length){
        assert(natural==='Medium'||natural==='Large'||natural==='Tiny')
        const cost=legacy||beast||owner.name==='Oni'?'action':'bonus'
        assert.equal(row.data.section,legacy&&row.name==='Shapechanger'?'Traits':cost==='action'?'Actions':'Bonus Actions')
        compiled(row).shape={cost,forms,natural,original:owner.name.startsWith('Were')?'Humanoid':owner.name==='Succubus/Incubus'?'Fiend':owner.name,
          changesGlaive:legacy&&owner.name==='Oni',reverts:legacy,losesFlight:owner.name.startsWith('Succubus'),
          seenOnly:legacy&&owner.name==='Doppelganger',animalProfile:legacy&&owner.name.startsWith('Were')}
      }
    }
    if(edition==='2024'&&row.name==='Deathless Agility'){
      assert(row.data.section==='Bonus Actions'&&/^Deathless Agility\. The (?:vampire|familiar) takes the Dash or Disengage action\.$/.test(lines.slice(...row.span).join(' ').replaceAll('- ','')))
      compiled(row).agility=true
    }
    if(edition==='2024'&&row.name==='Holy Burst'){
      assert(row.data.section==='Actions'&&lines.slice(...row.span).join(' ').replaceAll('- ','')===
        'Holy Burst. Dexterity Saving Throw: DC 20, each enemy in a 20-foot-radius Sphere centered on a point the planetar can see within 120 feet. Failure: 24 (7d6) Radiant damage. Success: Half damage.')
      compiled(row).holyBurst={range:120,radius:20,dc:20}
    }
    if(row.data.section==='Legendary Actions'){
      const cost=Number(/Costs (\d+) Actions/.exec(row.name)?.[1]??1)
      const text=lines.slice(...row.span).join(' ')
      const flash=edition!=='2024'?undefined:
        text.replaceAll('- ','')==='Deathly Teleport. The lich teleports up to 60 feet to an unoccupied space it can see, and each creature within 10 feet of the space it left takes 11 (2d10) Necrotic damage.'?'departure':
        text.replaceAll('- ','')==='Radiant Teleport. The solar teleports up to 60 feet to an unoccupied space it can see. Dexterity Saving Throw: DC 25, each creature in a 10-foot Emanation originating from the solar at its destination space. Failure: 11 (2d10) Radiant damage. Success: Half damage.'?'arrival':undefined
      const beat=edition==='2014'&&/^Wing Attack \(Costs 2 Actions\)\. The dragon beats its wings\. Each creature within (\d+) feet of the dragon must succeed on a DC (\d+) Dexterity saving throw or take (\d+) \(2d6 \+ (\d+)\) bludgeoning damage and be knocked prone\. The dragon can then fly up to half its flying speed\.$/.exec(text)
      const wing=beat?{radius:Number(beat[1]),dc:Number(beat[2]),bonus:Number(beat[4]),prone:conditionIds.get('Prone')!}:undefined
      if(wing&&beat){
        assert(wing.prone&&wing.radius>0&&wing.dc>0&&wing.bonus+7===Number(beat[3]))
        put(index.dependencies,row.id,wing.prone)
        put(index.reverse,wing.prone,row.id)
      }
      const skill=/^Detect\. The [a-z ]+ makes a Wisdom \(Perception\) check\.$/.test(text)?skillIds.get('Perception'):undefined
      if(skill){
        put(index.dependencies,row.id,skill)
        put(index.reverse,skill,row.id)
      }
      const move=text==='Pounce. The dragon moves up to half its Speed, and it makes one Rend attack.'
      const name=move?'Rend':text==='Tail Attack. The dragon makes a tail attack.'?'Tail':null
      const owner=rows.get(String(row.data.parent))!
      const hits=(owner.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(r=>r.name===name&&r.strike)
      const attack=hits.length===1?hits[0].id:undefined
      if(attack){
        put(index.dependencies,row.id,attack)
        put(index.reverse,attack,row.id)
      }
      groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...compiled(row),legendary:{cost,move,attack,skill,...(flash?{flash}:{}),...(wing?{wing}:{})}}
      continue
    }
    if(row.name!=='Multiattack'&&!(edition==='2014'&&row.name==='Multiattack (Humanoid or Hybrid Form Only)')) continue
    const owner=rows.get(String(row.data.parent))
    assert(owner?.category==='statblock')
    const parts=(owner.data.parts as string[]).map(k=>compiled(rows.get(k)!))
    if(edition==='2014'&&lines.slice(...row.span).join(' ')==='Multiattack. The fungus makes 1d4 Rotting Touch attacks.'){
      const strikes=parts.filter(p=>p.name==='Rotting Touch'&&p.strike)
      assert.equal(strikes.length,1)
      const attack=strikes[0].id
      put(index.dependencies,row.id,attack)
      put(index.reverse,attack,row.id)
      groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...row,repeat:{sides:4,attack}}
      continue
    }
    const dragon=edition==='2014'&&lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')===
      'Multiattack. The dragon can use its Frightful Presence. It then makes three attacks: one with its bite and two with its claws.'
    let multi:SourceRow['multi'],openingPresence:string|undefined,alternateSeries:string[]|undefined
    const text=lines.slice(...row.span).join(' ').toLowerCase().replace(/- (?=[a-z])/g,'')
    const bear=edition==='2014'&&text==='multiattack. in bear form, the werebear makes two claw attacks. in humanoid form, it makes two greataxe attacks. in hybrid form, it can attack like a bear or a humanoid.'
    const tiger=edition==='2014'&&text==='multiattack (humanoid or hybrid form only). in humanoid form, the weretiger makes two scimitar attacks or two longbow attacks. in hybrid form, it can attack like a humanoid or make two claw attacks.'
    const capped=edition==='2014'&&(
      text==='multiattack (humanoid or hybrid form only). the wereboar makes two attacks, only one of which can be with its tusks.'||
      text==='multiattack (humanoid or hybrid form only). the wererat makes two attacks, only one of which can be a bite.')
    if(row.name!=='Multiattack'&&!tiger&&!capped) continue
    const split=edition==='2014'&&/^multiattack\. the \w+ makes (two|three) attacks: one with its (\w+) and (one|two) with its (hooves|claws) or (two|three) with its (longbow|tail spikes)\.$/.exec(text)
    const efreeti=edition==='2014'&&text==='multiattack. the efreeti makes two scimitar attacks or uses its hurl flame twice.'
    const scout=edition==='2014'&&text==='multiattack. the scout makes two melee attacks or two ranged attacks.'
    let meleeSequence:SourceRow['meleeSequence']
    const anyMelee=edition==='2014'&&/^multiattack\. the [a-z]+ makes two melee attacks(, each one with a different weapon)?\.$/.exec(text)
    const choice=edition==='2014'&&alternatives.get(text)
    let extraBlade:string|undefined
    const swap=edition==='2024'&&/^multiattack\. the [a-z]+ makes (two|three) ([a-z ]+) attacks\. it can replace one attack with a ([a-z ]+) attack\.$/.exec(text)
    const either=edition==='2024'&&/^multiattack\. the [a-z]+ makes (one|two) ([a-z ]+) attacks? and one ([a-z ]+) attack, or it makes (two|three) ([a-z ]+) attacks\.$/.exec(text)
    const strikeId=(name:string)=>{
      const matches=parts.filter(p=>p.name.toLowerCase()===name&&p.strike&&!p.strike.forms)
      return matches.length===1?matches[0].id:undefined
    }
    let breathSwap:SourceRow['breathSwap']
    const cone=edition==='2024'&&/^multiattack\. the dragon makes three rend attacks\. it can replace (one attack|two attacks) with a use of (sleep|repulsion|slowing|paralyzing) breath\.$/.exec(text)
    const chimera=edition==='2014'?
      text==='multiattack. the chimera makes three attacks: one with its bite, one with its horns, and one with its claws. when its fire breath is available, it can use the breath in place of its bite or horns.':
      text==='multiattack. the chimera makes one ram attack, one bite attack, and one claw attack. it can replace the claw attack with a use of fire breath if available.'
    const differentTargets=edition==='2014'&&text==='multiattack. the tyrannosaurus makes two attacks: one with its bite and one with its tail. it can’t make both attacks against the same target.'
    let followOnHit:string|undefined
    let strikeSwap:SourceRow['strikeSwap']
    if(capped){
      const picks=(owner.name==='Wereboar'?['Maul','Tusks']:['Shortsword','Hand Crossbow','Bite']).map(name=>{
        const found=parts.filter(p=>p.name.startsWith(name+' (')&&p.strike?.forms?.includes('Hybrid'))
        assert.equal(found.length,1)
        return found[0].id
      })
      // Ordinary attacks consume the narrower slot before the optional natural weapon.
      multi=[picks.slice(0,-1),picks]
    }else if(bear||tiger){
      const picks=(bear?['Claw','Greataxe']:['Scimitar','Longbow','Claw']).map(name=>{
        const found=parts.filter(p=>p.name.startsWith(name+' (')&&p.strike?.forms?.includes('Hybrid'))
        assert.equal(found.length,1)
        return found[0].id
      })
      multi=[picks,picks]
    }else if(edition==='2014'&&text==='multiattack. the merrow makes two attacks: one with its bite and one with its claws or harpoon.'){
      const bite=strikeId('bite'),claws=strikeId('claws'),hook=strikeId('harpoon')
      assert(bite&&claws&&hook)
      multi=[bite,[claws,hook]]
    }else if(edition==='2024'&&text==='multiattack. the planetar makes three radiant sword attacks or uses holy burst twice.'){
      const sword=strikeId('radiant sword')
      const burst=parts.filter(p=>p.name==='Holy Burst'&&p.data.section==='Actions')
      assert(sword&&burst.length===1)
      multi=[sword,sword,sword]
      alternateSeries=[burst[0].id,burst[0].id]
    }else if(edition==='2014'&&text==='multiattack. the wyvern makes two attacks: one with its bite and one with its stinger. while flying, it can use its claws in place of one other attack.'){
      const bite=strikeId('bite'),sting=strikeId('stinger'),claws=strikeId('claws')
      assert(bite&&sting&&claws)
      multi=[bite,sting]
      strikeSwap={action:claws,flying:true}
    }else if(edition==='2014'&&text==='multiattack. the drider makes three attacks, either with its longsword or its longbow. it can replace one of those attacks with a bite attack.'){
      const bite=strikeId('bite'),sword=strikeId('longsword'),bow=strikeId('longbow')
      assert(bite&&sword&&bow)
      multi=[sword,sword,sword]
      alternateSeries=[bow,bow,bow]
      strikeSwap={action:bite,flying:false}
    }else if(edition==='2014'&&text==='multiattack. the grick makes one attack with its tentacles. if that attack hits, the grick can make one beak attack against the same target.'){
      const tentacles=strikeId('tentacles')
      followOnHit=strikeId('beak')
      assert(tentacles&&followOnHit)
      multi=[tentacles]
    }else if(differentTargets){
      const bite=strikeId('bite'),tail=strikeId('tail')
      assert(bite&&tail)
      multi=[bite,tail]
    }else if(cone||chimera){
      const label=cone?cone[2]+' breath':'fire breath (recharge 5–6)'
      const breaths=parts.filter(p=>p.name.toLowerCase()===label&&(p.breath||p.controlBreath||p.repulsion||p.slowing))
      assert.equal(breaths.length,1)
      const names=cone?['rend','rend','rend']:edition==='2014'?['bite','horns','claws']:['ram','bite','claw']
      const strikes=names.map(name=>{
        const key=strikeId(name)
        assert(key)
        return key
      })
      multi=strikes
      breathSwap={action:breaths[0].id,eligible:cone?[strikes[0]]:edition==='2014'?strikes.slice(0,2):[strikes[2]],
        cost:cone&&cone[1]==='two attacks'?2:1}
    }else if(swap){
      const base=strikeId(swap[2]),sub=strikeId(swap[3])
      if(!base||!sub) continue
      // Spend the fixed slots first so the substitution remains available.
      multi=[...Array<string>(swap[1]==='two'?1:2).fill(base),[base,sub]]
    }else if(either){
      const a=strikeId(either[2]),b=strikeId(either[3]),alt=strikeId(either[5])
      if(!a||!b||!alt) continue
      multi=either[1]==='two'?[a,a,b]:[a,b]
      alternateSeries=Array<string>(either[4]==='two'?2:3).fill(alt)
    }else if(edition==='2014'&&text==='multiattack. the erinyes makes three attacks.'){
      const bow=strikeId('longbow'),blade=strikeId('longsword')
      assert(bow&&blade)
      multi=Array.from({length:3},()=>[blade,bow])
    }else if(edition==='2014'&&text==='multiattack. the dragon turtle makes three attacks: one with its bite and two with its claws. it can make one tail attack in place of its two claw attacks.'){
      const [bite,claw,tail]=['Bite','Claw','Tail'].map(name=>{
        const found=parts.filter(p=>p.name===name&&p.strike?.reach)
        assert.equal(found.length,1)
        return found[0].id
      })
      multi=[bite,claw,claw]
      alternateSeries=[bite,tail]
    }else if(edition==='2014'&&text==='multiattack. the veteran makes two longsword attacks. if it has a shortsword drawn, it can also make a shortsword attack.'){
      const blades=['Longsword','Shortsword'].map(name=>{
        const found=parts.filter(p=>p.name===name&&p.strike?.reach)
        assert.equal(found.length,1)
        return found[0].id
      })
      multi=[blades[0],blades[0]]
      extraBlade=blades[1]
      put(index.dependencies,row.id,extraBlade)
      put(index.reverse,extraBlade,row.id)
    }else if(edition==='2014'&&text==='multiattack. the gladiator makes three melee attacks or two ranged attacks.'){
      const melee=parts.filter(p=>p.strike?.reach)
      const shots=parts.filter(p=>p.strike?.range)
      assert.deepEqual(melee.map(p=>p.name),['Spear','Shield Bash'])
      assert.deepEqual(shots.map(p=>p.name),['Spear'])
      multi=Array.from({length:3},()=>melee.map(p=>p.id))
      alternateSeries=[shots[0].id,shots[0].id]
      meleeSequence='alternative'
    }else if(choice){
      function pickMode(name:string,ranged:boolean){
        const matched=parts.filter(p=>p.name===name&&(ranged?p.strike?.range:p.strike?.reach))
        assert.equal(matched.length,1)
        return matched[0].id
      }
      multi=choice[0].map(name=>pickMode(name,false))
      alternateSeries=Array<string>(2).fill(pickMode(choice[1],true))
      meleeSequence='alternative'
    }else if(anyMelee){
      const melee=parts.filter(p=>p.data.section==='Actions'&&/\. Melee (?:or Ranged )?(Weapon|Spell) Attack:/.test(lines.slice(...p.span).join(' ')))
      assert(melee.length&&melee.every(p=>p.strike?.reach))
      const options=melee.map(p=>p.id)
      meleeSequence=anyMelee[1]?'distinct':'free'
      assert(meleeSequence!=='distinct'||options.length>=2)
      const slot=options.length===1?options[0]:options
      multi=[slot,slot]
    }else if(edition==='2014'&&text==='multiattack. the sahuagin makes two melee attacks: one with its bite and one with its claws or spear.'){
      const attacks=['Bite','Claws','Spear'].map(name=>{
        const found=parts.filter(p=>p.name===name&&p.strike?.reach)
        assert.equal(found.length,1)
        return found[0].id
      })
      meleeSequence='paired'
      multi=[attacks[0],attacks.slice(1)]
    }else if(split||efreeti||scout){
      const pick=(title:string)=>{
        const matches=parts.filter(p=>p.name.toLowerCase()===title&&p.strike)
        assert(matches.length===1)
        return matches[0].id
      }
      const count=split&&split[1]==='three'?3:2
      if(split) assert(split[1]===split[5]&&(split[3]==='two')===(count===3))
      multi=split?[pick(split[2]),...Array<string>(count-1).fill(pick(split[4]==='claws'?'claw':'hooves'))]:
        Array<string>(2).fill(pick(scout?'shortsword':'scimitar'))
      alternateSeries=Array<string>(count).fill(pick(split?(split[6]==='tail spikes'?'tail spike':split[6]):scout?'longbow':'hurl flame'))
      assert(!multi.includes(alternateSeries[0]))
    }else if(dragon){
      const fear=parts.filter(p=>p.presence)
      const bite=parts.filter(p=>p.name==='Bite'&&p.strike)
      const claw=parts.filter(p=>p.name==='Claw'&&p.strike)
      assert(fear.length===1&&bite.length===1&&claw.length===1)
      openingPresence=fear[0].id
      put(index.dependencies,row.id,openingPresence)
      put(index.reverse,openingPresence,row.id)
      multi=[bite[0].id,claw[0].id,claw[0].id]
    }else multi=compileMulti(row,lines,parts)
    if(!multi) continue
    groups.get(Math.floor((row.location[0]-1)/8))![row.id]={...row,multi,...(capped?{humanoidOrHybrid:true as const}:{}),...(bear||tiger?{repeatForms:bear?['Bear','Hybrid','Humanoid']:['Hybrid','Humanoid']}:{}),...(strikeSwap?{strikeSwap}:{}),...(followOnHit?{followOnHit}:{}),...(differentTargets?{differentTargets:true as const}:{}),...(breathSwap?{breathSwap}:{}),...(extraBlade?{extraBlade}:{}),...(meleeSequence?{meleeSequence}:{}),...(alternateSeries?{alternateSeries}:{}),...(openingPresence?{openingPresence}:{})}
    for(const key of new Set([...multi.flat(),...alternateSeries??[],...(strikeSwap?[strikeSwap.action]:[]),...(followOnHit?[followOnHit]:[]),...(breathSwap?[breathSwap.action]:[])])){
      put(index.dependencies,row.id,key)
      put(index.reverse,key,row.id)
    }
  }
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
    function edge(key:string,target:unknown,kinds:string[]) {
      assert(typeof target==='string'&&rows.has(target),'unknown '+key)
      assert(kinds.includes(rows.get(target)!.category),'wrong '+key+' kind')
      put(index.dependencies,id,target)
      put(index.reverse,target,id)
    }
    function children(key:string,expected:string,count?:number) {
      const values=data[key]
      assert(Array.isArray(values)&&new Set(values).size===values.length)
      if(count!==undefined) assert.equal(values.length,count)
      for(const value of values) {
        assert.equal(rows.get(value)?.category,expected)
        assert.equal(rows.get(value)?.data.parent,id)
      }
    }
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
      put(index.progression,'style:'+name,id)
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
        edge('parent',data.parent,['magicItem'])
        assert(Number.isInteger(data.roll)&&Number(data.roll)>=1&&Number(data.roll)<=10)
        assert.equal((rows.get(String(data.parent))!.data.options as string[])[Number(data.roll)-1],id)
        break
      case 'magicItem': {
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
        break
      }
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
      case 'tableRow': {
        edge('parent',data.parent,['table'])
        const title=rows.get(String(data.parent))!.name
        const cells=data.cells as Record<string,unknown>
        if(cells.product!==undefined||title==='Lifestyle Expenses'){
          const cost=String(cells.price??cells.dailyPrice)
          const unit=cost.endsWith('per mile')?'mile':cost.endsWith('per day')||name.includes('per day')||
            name.includes('per Day')||title==='Lifestyle Expenses'?'day':'each'
          const minimum=cost.endsWith(' minimum')||name==='Hireling / Skilled'||name==='Skilled hireling'
          const price=cost==='—'?{amount:0,currency:'gp' as const}:money(cost.replace(/ (per (mile|day)|minimum)$/,''))
          compiled(row).tariff={kind:'rate',unit,minimum,...price}
        }
        if(title==='Spell Scroll Costs'){
          const rank=Number(String(cells.spellLevel).replace('Cantrip','0'))
          const days=/^(\d+) days?$/.exec(String(cells.time))
          const cost=money(cells.price)
          assert(edition==='2024'&&days&&cost.currency==='gp'&&Number.isInteger(rank)&&rank>=0&&rank<=9)
          compiled(row).scroll={days:quantity(days[1]),gp:cost.amount}
          put(index.progression,'scroll:'+rank,id)
        }
        if(title==='Spellcasting Services'){
          assert(edition==='2024')
          const towns=['Village, town, or city','Town or city only','City only']
          const location=towns.indexOf(String(cells.availability))
          assert(location>=0)
          const settlement=(['village','town','city'] as const)[location]
          compiled(row).tariff={kind:'casting',settlement,...money(cells.price)}
          const [low,high=low]=String(cells.spellLevel).replace('Cantrip','0').split('–').map(Number)
          assert(low>=0&&high>=low&&high<=9)
          for(let rank=low;rank<=high;rank++) put(index.progression,'castingFee:'+rank,id)
        }
        if(title==='Mounts and Other Animals'){
          const speed=edition==='2014'?quantity(String(cells.speed).replace(/ ft\.$/,'')):undefined
          compiled(row).transport={kind:'mount',capacity:pounds(cells.capacity),...money(cells.price),
            ...(speed===undefined?{}:{speed})}
        }
        if(title==='Tack, Harness, and Drawn Vehicles'&&name!=='Barding'){
          const kind=['Carriage','Cart','Chariot','Sled','Wagon'].includes(name)?'vehicle':
            name.startsWith('Stabling')?'service':'gear'
          compiled(row).transport={kind,weight:pounds(cells.weight),...money(cells.price)}
          if(name.endsWith(' Saddle')) put(index.progression,'saddle:'+name.split(' ')[0],id)
        }
        if(title==='Waterborne Vehicles'||title==='Airborne and Waterborne Vehicles'){
          const m=/^(\d+)(½?) mph$/.exec(String(cells.speed))
          assert(m)
          const quarterMph=4*Number(m[1])+(m[2]?2:0)
          const hull=edition==='2024'?{crew:quantity(cells.crew),passengers:quantity(cells.passengers),
            halfTons:cells.cargo==='1/2'?1:quantity(cells.cargo)*2,armor:quantity(cells.ac),
            hp:quantity(cells.hp),threshold:quantity(cells.threshold)}:undefined
          compiled(row).transport={kind:'ship',quarterMph,...money(cells.price),...(hull?{hull}:{})}
          if(name==='Rowboat'||name==='Keelboat') put(index.progression,'river',id)
          if(name==='Rowboat'||name==='Airship') put(index.progression,name.toLowerCase(),id)
        }
        if(title==='Trap Save DCs and Attack Bonuses'){
          assert(edition==='2014'&&['Setback','Dangerous','Deadly'].includes(name))
          const save=/^(\d+)–(\d+)$/.exec(String(cells.save))
          const attack=/^\+(\d+) to \+(\d+)$/.exec(String(cells.attack))
          assert(save&&attack)
          compiled(row).trap={save:[Number(save[1]),Number(save[2])],attack:[Number(attack[1]),Number(attack[2])]}
          put(index.progression,'trap:'+name,id)
        }
        if(title==='Damage Severity by Level'){
          const span=/^(\d+)(?:st|th)–(\d+)th$/.exec(String(cells.range))
          assert(edition==='2014'&&span&&Number(span[1])>=1&&Number(span[2])<=20)
          const dice=(value:unknown)=>{
            const match=/^(\d+)d10$/.exec(String(value))
            assert(match)
            return Number(match[1])
          }
          compiled(row).severity={Setback:dice(cells.setback),Dangerous:dice(cells.dangerous),Deadly:dice(cells.deadly)}
          for(let level=Number(span[1]);level<=Number(span[2]);level++) put(index.progression,'trap:'+level,id)
        }
        if(title==='Trinkets'){
          assert(edition==='2024'&&typeof cells.trinket==='string'&&cells.trinket.trim())
          const face=Number(cells.roll)
          assert(Number.isInteger(face)&&face>=1&&face<=100&&name===String(face%100).padStart(2,'0'))
          put(index.progression,'trinket:'+face,id)
        }
        if(title==='Object Armor Class'){
          assert(Number.isInteger(cells.ac)&&typeof cells.substance==='string')
          for(const material of cells.substance.toLowerCase().split(', ')) put(index.progression,'object:ac:'+material,id)
        }
        if(title==='Object Hit Points'){
          const size=name.split(' ')[0]
          assert(sizes.slice(0,4).some(s=>s===size))
          function hp(value:unknown){
            const m=/^(\d+) \((\d+)d(4|6|8|10)\)$/.exec(String(value))
            assert(m)
            return {average:Number(m[1]),count:Number(m[2]),sides:Number(m[3]) as 4|6|8|10}
          }
          compiled(row).durability={fragile:hp(cells.fragile),resilient:hp(cells.resilient)}
          put(index.progression,'object:hp:'+size,id)
        }
        if(title==='Carrying Capacity'){
          const multiplier=(value:unknown)=>{
            const m=/^Str\. × (\d+(?:\.5)?) lb\.$/.exec(String(value))
            assert(m)
            return Number(m[1])*16
          }
          compiled(row).capacity={carry:multiplier(cells.carry),haul:multiplier(cells.haul)}
          for(const size of name.split('/')) put(index.progression,'capacity:'+size,id)
        }
        if(cells.stage!==undefined){
          assert(['Wind','Temperature','Precipitation'].includes(title)&&Number.isInteger(cells.stage))
          put(index.progression,'weather:'+title+':'+cells.stage,id)
        }
        if(cells.draw!==undefined){
          const blocks=index.names[String(cells.monster).toLowerCase()].filter(k=>rows.get(k)!.category==='statblock')
          assert.equal(blocks.length,1)
          edge('monster',blocks[0],['statblock'])
          put(index.progression,'bag:'+title.split(' ')[0]+':'+cells.draw,id)
        }
        if(cells.spells!==undefined){
          edge('owner',cells.owner,['class'])
          const cls=rows.get(String(cells.owner))!
          assert.equal(cells.threshold,Number(name))
          assert(Number.isInteger(cells.threshold)&&Number(name)>0&&Number(name)<=20)
          const expanded=edition==='2014'&&cls.name==='Warlock'
          assert.equal(cells.mode,expanded?'expanded':'prepared')
          assert.equal(cells.choice,cls.name==='Druid'?title:null)
          assert(Array.isArray(cells.spells)&&cells.spells.length>0&&cells.spells.length<=4)
          assert.equal(new Set(cells.spells).size,cells.spells.length)
          for(const k of cells.spells){
            edge('spells',k,['spell'])
            if(expanded) assert.equal(rows.get(k)!.data.level,cells.threshold)
          }
          put(index.progression,'grant:'+cls.id+':'+(cells.choice??''),id)
          if(cells.choice&&cells.threshold===3) put(index.progression,'land:'+cls.id,String(data.parent))
        }
        if(title==='Typical Difficulty Classes'){
          assert.equal(cells.difficulty,name)
          assert(Number.isInteger(cells.dc)&&Number(cells.dc)>0&&Number(cells.dc)<=30)
          put(index.progression,'dc:'+name,id)
        }
        if(title==='Hit Dice by Size'){
          assert(/^d(4|6|8|10|12|20)$/.test(String(cells.die)))
          assert.equal(cells.average,Number(String(cells.die).slice(1))/2+'½')
          assert.equal(cells.size,name)
          put(index.progression,'die:'+name,id)
        }
        if(title==='XP Budget per Character'){
          assert(edition==='2024'&&cells.level===Number(name))
          for(const k of ['low','moderate','high']) assert(Number.isSafeInteger(cells[k])&&Number(cells[k])>0)
          put(index.progression,'budget:'+name,id)
        }
        if(title==='Experience Points by Challenge Rating'){
          assert.equal(cells.challenge,name)
          assert(name==='0'?cells.xp==='0 or 10':Number.isSafeInteger(cells.xp)&&Number(cells.xp)>0)
          put(index.progression,'xp:'+name,id)
        }
        if(title==='Proficiency Bonus by Challenge Rating'){
          assert.equal(cells.challenge,name)
          assert(Number.isInteger(cells.bonus)&&Number(cells.bonus)>=2&&Number(cells.bonus)<=9)
          if(edition==='2014') put(index.progression,'pb:'+name,id)
          else {
            const [low,high]=name.split('–').map(Number)
            assert(Number.isInteger(low)&&Number.isInteger(high)&&low>=0&&low<=high&&high<=30)
            for(let n=low;n<=high;n++) put(index.progression,'pb:'+n,id)
            if(!low) for(const key of ['1/8','1/4','1/2']) put(index.progression,'pb:'+key,id)
          }
        }
        if(title==='Ability Score Point Costs'){
          assert(edition==='2024'&&/^(8|9|1[0-5])$/.test(String(cells.score)))
          assert(Number.isInteger(cells.cost)&&Number(cells.cost)>=0&&Number(cells.cost)<=9)
          put(index.progression,'cost:'+cells.score,id)
        }
        if(['Level 1 Hit Points by Class','Fixed Hit Points by Class'].includes(title)){
          assert(edition==='2024'&&Array.isArray(cells.classes))
          const first=title.startsWith('Level')
          for(const key of cells.classes){
            edge('classes',key,['class'])
            const die=Number(rows.get(key)!.data.hitDie)
            assert.equal(cells.base,first?die:die/2+1)
            put(index.progression,(first?'first:':'fixed:')+key,id)
          }
        }
        break
      }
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
  const encoded=JSON.stringify(index)
  return {index,digest:save(encoded),indexBytes:Buffer.byteLength(encoded),partitionBytes:size}
}

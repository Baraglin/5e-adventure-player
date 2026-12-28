import {verifyCompilation} from './compileFamilies.ts'
import {recover} from './recovery.ts'
import {verifyGrants} from './grants.ts'
import {verifyEffects} from './effects.ts'
import {verifyCasting} from './casting.ts'
import {verifyFighter} from './fighter.ts'
import {verifyStrikes} from './strikes.ts'
import {verifyTraits} from './traits.ts'
import {verifyCreatures} from './creatures.ts'
import {verifyConditions} from './conditions.ts'
import {verifyCombat} from './combat.ts'
import {verifyItems} from './items.ts'
import {verifyTables} from './challenge.ts'
import {verifyCharacter} from './character.ts'
import {compile as compileRules} from '../../tools/srd/build.ts'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {directory,json,pins,sha} from '../../tools/srd/build.ts'
import {compileSource} from '../../tools/srd/content.ts'
import type {Corpus} from '../../tools/srd/content.ts'
import {resolveSource} from '../../src/domain/srd/registry.ts'
import type {Edition,SourceIndex,Entry} from '../../src/domain/srd/registry.ts'

// Expectations from a second PDF reader. Count structural signatures rather than fonts.
function census(raw:string,edition:Edition) {
  const legacy=edition==='2014'
  const pages=raw.split('\f')
  const body=pages.map((page,i)=>{
    const text=page.replace(/\s+/gu,' ').trim()
    const title='System Reference Document '+pins[edition].revision
    return text.replace(title+' '+(i+1),'').replace((i+1)+' '+title,'')
  })
  const all=body.join(' ').replace(/\s+/gu,' ')
  const items=pages.slice(legacy?206:208,253).join('\n').replace(/[ \t\r\u00a0]+/gu,' ')
  const spells=body.slice(legacy?113:106,legacy?194:175).join(' ')
  const classes=body.slice(legacy?7:27,legacy?55:82)
  const rows=classes.flatMap(page=>{
    let n=1
    for (const m of page.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)? \+([2-6])\b/g)){
      if (Number(m[1])===n && Number(m[2])===2+Math.floor((n-1)/4)) n++
    }
    return n===21?[n-1]:[]
  })
  const stat=legacy?/Armor Class \d+.{0,65}?Hit Points /g:/\bAC \d+ .{0,65}?\bHP /g
  return {
    class:rows.length,classLevel:rows.reduce((n,x)=>n+x,0),
    spell:[...spells.matchAll(/Casting\s+Time\s*:/g)].length,
    statblock:[...all.matchAll(stat)].length,
    magicItem:[...items.matchAll(/^(?:Wondrous [iI]tem,|Weapon \(|Armor \(|(?:Rod|Ring|Potion|Staff|Wand|Scroll),)/gm)].length
  }
}

export function verifyContents(edition:Edition,digest:string,rules:string,primitives:Entry[]) {
  const root=directory(edition)
  const corpus:Corpus=json(root+'semantic.json')
  const records=corpus.records
  const other=edition==='2014'?'2024':'2014'
  const cache=new Map<string,any>()
  function load(key:string) {
    if(!cache.has(key)){
      const data=readFileSync(root+key+'.json')
      assert.equal(sha(data),key)
      cache.set(key,JSON.parse(data.toString()))
    }
    return cache.get(key)
  }
  const index:SourceIndex=load(digest)
  assert.equal(index.rules,rules)
  assert.equal(index.edition,edition)
  assert.equal(index.source,pins[edition].sha256)
  assert.equal(Object.keys(index.primary).length,records.length)
  assert.deepEqual(index.pages.flatMap(key=>load(key).values.lines),corpus.lines)
  assert.deepEqual(load(index.citations!).values,corpus.citations)
  assert.deepEqual(load(index.findings!).values,corpus.findings)
  const counts:Record<string,number>={}
  const parts:Record<string,number>={}
  let baseLinks=0,subclassLinks=0
  let indexed=0
  const independentlyNamed=new Set<string>()
  const bySource=new Map(records.map(row=>[row.id,row]))
  const raw=readFileSync(root+'poppler.txt','utf8')
  const baseline=census(raw,edition)
  const byId=new Map(primitives.map(r=>[r.id,r]))
  const catalog={index,load,rules:compileRules(edition,primitives)}
  verifyCompilation(catalog,corpus,'magicItem')
  verifyCompilation(catalog,corpus,'tableRow')
  const rowsTested=verifyCharacter(catalog,raw)
  verifyFighter(catalog,rowsTested)
  const casts=verifyCasting(catalog,rowsTested)
  for(const suite of [verifyTables(catalog,raw),verifyItems(catalog)])
    for(const [id,result] of suite){
      assert(!rowsTested.has(id))
      rowsTested.set(id,result)
    }
  verifyCombat(catalog,rowsTested)
  verifyConditions(catalog,rowsTested)
  const creatureChecks=verifyCreatures(catalog)
  const traitChecks=verifyTraits(catalog,corpus,rowsTested)
  const {counts:strikeChecks,maxima,witnesses}=verifyStrikes(catalog,corpus)
  const resolved=verifyEffects(catalog,maxima,corpus.lines,rowsTested)
  const grants=verifyGrants(catalog,corpus.lines,rowsTested)
  const defenses=new Set(Object.entries(index.progression).filter(([k])=>k.startsWith('feature:')&&
    !k.endsWith('Arcane Recovery')).map(([,ids])=>ids[0]))
  assert.equal(defenses.size,3)
  const checks=new Set(['Rogue:Reliable Talent','Bard:Jack of All Trades'].map(key=>index.progression['training:'+key][0]))
  const fighterBindings=new Map(Object.entries(index.progression)
    .filter(([k])=>k.startsWith('fighter:')&&k!=='fighter:class')
    .map(([k,v])=>[v[0],k.slice(8)]))
  assert.equal(fighterBindings.size,edition==='2014'?4:9)
  const traitHandlers={absorb:'absorb',waterHarm:'waterExposure',glide:'locomotion',tunnel:'locomotion',waterForm:'locomotion',fireForm:'locomotion',heated:'contactHeat',fireAura:'fireAura',throes:'deathThroes',awareness:'hearStatement',agile:'opportunity',snow:'creatureSkill',underwater:'creatureSkill',evasive:'evasiveAction',rush:'locomotion',rebuild:'rebuildBody',hellish:'timedReturn',undeadReturn:'mummyReturn',naga:'timedReturn',restoration:'planarRestoration',freeze:'hit',bloodied:'bloodiedEdge',burst:'deathBurst',jump:'jumpCost',evasion:'evade',saveEdge:'creatureSave',relentless:'relentless',incorporeal:'incorporeal',regeneration:'regeneration',swarm:'swarmMember',bright:'sunPenalty',sun:'sunPenalty',stone:'creatureSkill',appearance:'appearance',illumination:'illumination',
    parry:'parryBonus',reactive:'reactive',echo:'senses',devil:'senses',webSense:'webContact',ice:'iceWalk',amorphous:'amorphousPassage',
    frenzy:'bloodFrenzy',leap:'standingLeap',web:'webContact',flyby:'flyby',siege:'strikeTraits',enchanted:'strikeTraits',
    magic:'creatureSave',pack:'packAdvantage',keen:'creatureSkill',spider:'spiderClimb',
    amphibious:'breathing',breath:'breathing',water:'breathing',legendary:'legendarySave'}
  const combat=new Map(Object.entries(index.progression).filter(([key])=>key.startsWith('combat:'))
    .map(([key,ids])=>[ids[0],key.slice(7)]))
  assert.equal(combat.size,11)
  const tables=new Map([
    ['Experience Points by Challenge Rating','standardRating'],
    ['Proficiency Bonus by Challenge Rating','standardRating'],
    ['XP Budget per Character','budget'],['Typical Difficulty Classes','difficultyClass'],
    ['Hit Dice by Size','monsterHP']
  ])
  const tested:Record<string,string>={armor:'armor',skill:'skillTest',multiclassSlots:'slots',class:'eligible',classLevel:'derive'}
  const exercised:Record<string,number>={}
  const historicalClaimsByCategory:Record<string,number>={}
  // Frozen regression oracle from 78f9170. Never award verification here.
  const lock=JSON.parse(readFileSync('tests/srd/claims.json','utf8'))[edition]
  assert.equal(sha(records.map(r=>r.id).join(',')),lock.ids)
  const bits=Buffer.from(lock.claims,'base64')
  const coverage=records.map((r,position)=>{
    const row=resolveSource(index,edition,r.id,load)
    const {shot,ranged,melee,recipe,scroll,tariff,transport,passage,trap,severity,copper,capacity,durability,quarters,creation,creature,trait,chargeAttack,strike,repeat,extraBlade,meleeSequence,multi,humanoidOrHybrid,repeatForms,strikeSwap,followOnHit,differentTargets,breathSwap,alternateSeries,openingPresence,presence,repulsion,slowing,controlBreath,breath,legendary,teleport,saveHit,glare,shape,agility,holyBurst,casting,...sourceRow}=row
    assert.deepEqual(sourceRow,r)
    if(edition==='2024'&&r.id==='bc227aab508cc083f656e7b3') {
      assert.deepEqual(r.location,[101,9])
      assert.deepEqual(passage,{hammockSP:5,cabinGP:2,privateDivisor:5})
    }else assert.equal(passage,undefined)
    assert.equal(Boolean(casting),r.category==='spell')
    assert.equal(Boolean(creature),r.category==='statblock')
    indexed++
    assert.deepEqual(corpus.pageOffsets[row.location[0]-1]+row.location[1]-3,row.span[0])
    if(row.category==='contents' && Array.isArray(row.data.statblocks)){
      const members=row.data.statblocks
      assert.equal(members.length,330)
      for(const [offset,id] of members.entries()){
        const original=corpus.lines[row.span[0]+2+offset]
        const target=bySource.get(id)!
        const normalized=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
        assert.equal(normalized(original.slice(0,-3)),normalized(target.name))
        assert.equal(Number(original.slice(-3)),target.location[0])
        independentlyNamed.add(id)
      }
    }
    if(row.category==='creaturePart'){
      const section=String(row.data.section)
      parts[section]=(parts[section]??0)+1
    }
    if(row.category==='classLevel'){
      baseLinks+=(row.data.featureRefs as string[]).length
      subclassLinks+=(row.data.subclassRefs as string[]).length
    }
    if(row.category==='table'){
      const bands=row.data.bands as number[]
      assert(bands.length>0&&bands.every((n,i)=>n>row.span[0]&&n<row.span[1]&&(i===0||n>bands[i-1])))
    }
    assert(index.names[r.name.normalize('NFC').toLowerCase()].includes(r.id))
    assert(index.category[r.category].includes(r.id))
    for (const target of index.dependencies[r.id]??[]) assert(index.reverse[target].includes(r.id))
    counts[r.category]=(counts[r.category]??0)+1
    if(r.category==='classLevel') {
      assert(index.progression[String(r.data.parent)+':'+r.data.level].includes(r.id))
      assert.equal(r.data.proficiency,2+Math.floor((Number(r.data.level)-1)/4))
    }
    const binding=byId.get(r.id)
    const table=r.category==='tableRow'?bySource.get(String(r.data.parent))!.name:''
    const name=r.name.split(' ')[0]
    const action=combat.get(r.id)
    const item=index.items[r.id]
    const feature=fighterBindings.get(r.id)
    const effect=resolved.get(r.id)
    const primaryEffect=!feature&&!casting&&!item&&!strike&&!multi&&!legendary&&effect
    const op=r.id===index.progression.net[0]?'throwNet':ranged?'rangedAttack':melee?'meleeAttack':table==='Trinkets'?'grantTrinket':table==='Donning and Doffing Armor'?'changeArmor':index.progression['rest:Short Rest'].includes(r.id)||index.progression['rest:Long Rest'].includes(r.id)?'finishRest':grants.has(r.id)?'subclassSpells':checks.has(r.id)?'abilityCheck':defenses.has(r.id)?'defense':
      primaryEffect&&r.category!=='condition'?primaryEffect:
      casts.tested.has(r.id)?'planCast':feature?(['Second Wind','Tactical Mind','Tactical Shift'].includes(feature)?'wind':
      feature==='Action Surge'?'surge':feature==='Studied Attacks'?'study':feature==='Indomitable'?'indomitable':'attacks'):
      legendary?.flash?'teleportBurst':teleport?'teleport':legendary?.wing?'wingAttack':legendary?.skill?'detect':legendary?.attack?'legendaryAttack':r.category==='legendaryBudget'?'legendaryCost':breath?'exhale':multi?'beginSeries':strike?'strike':trait?traitHandlers[trait.kind]:r.category==='resistanceOption'?'resistanceOption':
      r.id===index.progression['casting:concentration'][0]?'concentrate':
      r.category==='condition'&&name!=='Exhaustion'?'conditions':
      action?(['Initiative','Surprise'].includes(action)?'initiative':action==='Opportunity Attacks'?'opportunity':'turn'):
      item?({liquidSurface:'traverse',minute:'gearCheck',thievery:'gearCheck',elvenCloak:'travelGear',eagle:'travelGear',aquaticGloves:'travelGear',manta:'travelGear',night:'travelGear',swimming:'travelGear',silent:'travelGear',slippers:'travelGear',feather:'descend',bracers:'wornEffects',potion:'drink',evasion:'evade',resistance:'resist',study:'studyBook',duration:'timedDose',
        giant:'timedDose',floor:'wornEffects',protection:'wornEffects',belt:'wornEffects'}[item.kind]):
      tables.get(table)??(Object.hasOwn(index.healing,r.id)?'heal':
        r.category==='statblock'?'creatureHP':
        r.id===index.progression['travel:extended'][0]?'march':
        r.id===index.progression['travel:altitude']?.[0]?'durationUnits':
        r.id===index.progression['halfling:luck'][0]?'halflingReroll':table==='Ability Score Point Costs'?'pointBuy':
        ['Level 1 Hit Points by Class','Fixed Hit Points by Class'].includes(table)?'fixedHP':tested[r.category])
    if(op) exercised[r.category]=(exercised[r.category]??0)+1
    const historical=Boolean(bits[position>>3]&(1<<(position%8)))
    if(historical) historicalClaimsByCategory[r.category]=(historicalClaimsByCategory[r.category]??0)+1
    const handlers=op?[op]:binding?.capability==='deterministic'?[binding.rule.op]:[]
    if(resolved.has(r.id)&&resolved.get(r.id)!==op) handlers.push(resolved.get(r.id)!)
    if(casting?.cantrip) handlers.push('cantrip')
    if(index.healing[r.id]) handlers.push('heal')
    if((controlBreath||slowing)&&breath) handlers.push('controlCone')
    if(repulsion&&breath) handlers.push('repel')
    if(op==='recoverPools'&&r.name==='Tail Spike Regrowth') handlers.push('creatureAttack')
    if(multi) handlers.push('nextStrike')
    if(creature){
      handlers.push('creatureInitiative','creatureSave','creatureSkill','senses','creatureDamage','conditionImmune','creatureProfile')
      if(r.data.rating&&!(r.data.rating as {review:boolean}).review) handlers.push('challenge')
    }
    if(melee&&shot) handlers.push('rangedAttack')
    if(op==='throwNet') handlers.push('freeNet')
    if(op==='armor') handlers.push('changeArmor')
    if(op==='timedDose') handlers.push('potionEffects')
    if(item?.kind==='evasion') handlers.push('dawn')
    if(item?.kind==='resistance'&&item.form==='Potion') handlers.push('consumeResistance')
    if(action==='Dodge') handlers.push('dodge')
    if(action?.startsWith('Moving')) handlers.push('occupied')
    if(op==='conditions') handlers.push('attack','checkEffects')
    const suite=op==='throwNet'?'net':ranged?'ranged':melee?'melee':op==='finishRest'?'rest':grants.has(r.id)?'grants':casts.tested.has(r.id)?'casting':feature?'fighter':strike||multi?'strikes':trait?'traits':creature?'creatures':item||op==='resistanceOption'?'items':action?'combat':
      op==='conditions'||op==='concentrate'?'conditions':tables.has(table)?'challenge':'character'
    return {id:r.id,category:r.category,location:r.location,inventoried:true,normalized:true,
      indexed:true,mechanicalStatus:historical?'verified':op?'partial':binding?'primitive-tested':'unclassified',
      handlers,
      dependencies:index.dependencies[r.id]??[],tests:['content-roundtrip',...(op?handlers.map(h=>(resolved.get(r.id)===h||h==='repel'||h==='controlCone'?'effects':h==='rangedAttack'?'ranged':suite)+'/'+h):[]),...(binding?.tests??[])],
      conformance:historical,verified:historical,finding:historical?null:'review-meaning-and-exceptions'}
  })
  for(const [key,n] of Object.entries(baseline)) assert.equal(counts[key],n,key)
  assert.equal(counts.multiclassSlots,20)
  assert.equal(counts.skill,18)
  assert.equal(counts.condition,15)
  assert.equal(counts.subclass,counts.class)
  const first=records[0]
  assert.throws(()=>resolveSource(index,other,first.id,load),/EDITION/)
  assert.throws(()=>resolveSource(index,edition,'invalid',load),/UNKNOWN_ID/)
  assert.throws(()=>resolveSource(index,edition,first.id,k=>({...load(k),edition:other})),/BINDING/)
  const compile=(c:Corpus)=>compileSource(c,edition,pins[edition],rules,sha)
  assert.throws(()=>compile({...corpus,records:[first,...records]}),/duplicate source/)
  const link=records.find(r=>r.category==='spellListRow')!
  const corrupt={...link,data:{...link.data,spell:first.id}}
  assert.throws(()=>compile({...corpus,records:records.map(r=>r===link?corrupt:r)}),/wrong spell/)
  assert.equal(independentlyNamed.size,edition==='2014'?0:330)
  const count=(category:string)=>records.filter(r=>r.category===category)
  const get=(category:string,name:string)=>count(category).find(r=>r.name===name)!
  const cells=(table:string)=>count('tableRow')
    .filter(r=>bySource.get(String(r.data.parent))?.name===table)
    .map(r=>r.data.cells as Record<string,string|number>)
  assert.deepEqual(cells('Character Advancement').at(-1),{level:20,xp:355000,bonus:6})
  assert.equal(cells('Travel Pace')[0].day,'30 miles')
  assert.equal(cells('Experience Points by Challenge Rating').find(c=>c.challenge==='30')?.xp,155000)
  assert.equal(cells('Tack, Harness, and Drawn Vehicles').find(c=>c.item==='Military Saddle')?.price.toString().toLowerCase(),'20 gp')
  if(edition==='2024'){
    const trinkets=cells('Trinkets')
    assert.equal(trinkets.length,100)
    assert.equal(trinkets[99].roll,100)
    assert(!trinkets.some(c=>String(c.trinket).includes('1d100 Trinket')))
    assert.equal(cells('Airborne and Waterborne Vehicles').at(-1)?.ship,'Warship')
    assert.equal(cells('Spell Scroll Costs').at(-1)?.price,'50,000 GP')
  }
  // Fixed witness values from the printed class, magic item and creature entries.
  assert.equal(get('class','Wizard').data.hitDie,6)
  assert.equal(get('class','Fighter').data.combination,'any')
  assert.deepEqual(get('class','Ranger').data.classAbilities,['Dexterity','Wisdom'])
  assert.equal(get('classLevel','Barbarian 11').data.features,'Relentless Rage')
  assert.deepEqual(get('multiclassSlots','20').data.slots,[4,3,3,3,3,2,2,1,1])
  assert.equal(get('magicItem','Amulet of Proof against Detection and Location').data.attunementMention,true)
  assert.equal(get('spell','Acid Splash').data.level,0)
  assert.equal(get('spell','Acid Arrow').data.level,2)
  assert.equal(get('statblock','Aboleth').data.armor,edition==='2014'?'17 (natural armor)':'17')
  assert.equal(get('statblock','Giant Fly').data.challenge,edition==='2014'?null:'0')
  assert.equal(get('skill','Performance').data.ability,'Charisma')
  assert.equal(count('spellListRow').length,edition==='2014'?778:875)
  if(edition==='2024'){
    assert.deepEqual(corpus.citations.filter(c=>c.matches.length!==1).map(c=>c.title),[])
    assert.equal(corpus.findings.length,8)
    assert.equal(get('spell','Flaming Sphere').data.school,'conjuration')
    assert.deepEqual(get('spell','Phantasmal Force').data.lists,[])
    assert.equal(corpus.findings.filter(x=>Array.isArray(x)&&x[0]==='list-school').length,3)
  } else assert.equal(corpus.findings.length,0)
  const content=JSON.stringify({edition,source:index.source,records:coverage})
  assert.equal(sha(content),lock.digest,'historical evidence drift')
  writeFileSync(root+'source-coverage.json',content)
  if(!process.argv.includes('--record')) recover(edition,'all',witnesses,rowsTested)
  return {castingChecks:casts.counts,strikeChecks,traitChecks,creatureChecks,exercised,historicalClaimsByCategory,historicalRows:coverage.filter(r=>r.verified).length,registered:coverage.length,indexed,byCategory:counts,creatureSections:parts,
    progressionLinks:{baseLinks,subclassLinks},publisherStatIndex:independentlyNamed.size,
    reconciledSignatures:baseline,orderedPages:index.pages.length,bodyLines:corpus.lines.length,
    directCitations:corpus.citations.length,ambiguousCitations:corpus.citations.filter(c=>c.matches.length!==1),
    sourceFindings:corpus.findings,sourceCoverage:sha(content)}
}

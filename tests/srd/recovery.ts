import {verifyMelee} from './melee.ts'
import {verifyNet} from './net.ts'
import {verifyBard} from './bard.ts'
import {verifyNatural} from './natural.ts'
import {verifyCunning} from './warlock.ts'
import {verifyRest} from './rest.ts'
import {verifyMarket} from './market.ts'
import {verifyCompilation} from './compileFamilies.ts'
import {verifyNeeds} from './needs.ts'
import {verifySorcery} from './sorcery.ts'
import {verifyStyles,armedPlayer} from './styles.ts'
import {verifyMasteries} from './mastery.ts'
import {verifyFighter} from './fighter.ts'
import {WitnessLedger,printedComplete,impactClosure,evidenceIndex} from './evidence.ts'
import {verifyItems} from './items.ts'
import type {Witnesses} from './evidence.ts'
import {verifyCastingEffects} from './verifyCastingEffects.ts'
import {verifyRecoveryEffects} from './verifyRecoveryEffects.ts'
import {verifyBoundary} from './temporal.ts'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {openCatalog,hash} from '../../tools/srd/catalog.ts'
import {character} from '../../src/domain/srd/character.ts'
import {actionSpec,actionKeys,actionEvents,resolveSource} from '../../src/domain/srd/registry.ts'
import {verifyWeather} from './weather.ts'
import {verifyAmp} from './amp.ts'

import {verifyStrikes} from './strikes.ts'
import type {Edition} from '../../src/domain/srd/registry.ts'
import {verifyCrafting,verifyWorkshop} from './crafting.ts'
import {spellFixture} from './spellFixture.ts'
import {verifyActions} from './actionsSuite.ts'
import {verifyAreas} from './areasSuite.ts'
import {verifyLegendary} from './legendarySuite.ts'
import {verifySequences} from './sequencesSuite.ts'
import {verifyTraits} from './traitsSuite.ts'
const suites={actions:verifyActions,areas:verifyAreas,legendary:verifyLegendary,sequences:verifySequences,traits:verifyTraits}
type Combat=ReturnType<typeof verifyStrikes>['witnesses']
export function recover(edition:Edition,family:string,combat?:Combat,rowsTested?:Witnesses){
  assert([...Object.keys(suites),'market','compile-items','compile-tables','resources','weapons','fighter','items','crafting','casting','recovery','all','points','amp','weather','temporal','strikes'].includes(family))

  const c=openCatalog(edition)

  assert.throws(()=>c.load('../'))
  assert.throws(()=>character(c,edition==='2014'?'2024':'2014'),/EDITION/)
  const {index,load}=c
  if(family==='market'||family==='all') verifyMarket(c,family==='market')
  if(family==='market') return
  if(family==='strikes'||Object.hasOwn(suites,family)){
    const lines=index.pages.flatMap(c.lines)
    if(family==='strikes'){verifyStrikes(c,{lines});return}
    const maxima=family==='areas'||family==='traits'?new Map<string,number>():verifyStrikes(c,{lines}).maxima
    const fixture=spellFixture(c)
    suites[family as keyof typeof suites]({c,fixture,lines,maxima,verified:new Map(),cases:new Map()})
    assert.deepEqual(fixture.base,fixture.before)
    return
  }
  if(family==='compile-items'||family==='compile-tables') return verifyCompilation(c,JSON.parse(readFileSync(c.root+'semantic.json','utf8')),family==='compile-items'?'magicItem':'tableRow')
  if(family==='resources'){
    const {base,sight,spell}=spellFixture(c)
    const {player}=armedPlayer(c,base)
    const cases=new WitnessLedger()
    verifyRest(c,player,new WitnessLedger())
    verifyCunning(c,player,new WitnessLedger())
    verifyNatural(c,player,new WitnessLedger())
    verifyBard(c,player,new WitnessLedger())
    verifyNeeds(c,player,cases)
    verifySorcery(c,player,sight,spell('False Life').id,cases)
    assert.equal(cases.size,edition==='2014'?6:7)
    return
  }
  if(family==='weapons'){
    const {base,sight,next}=spellFixture(c)
    const {player}=armedPlayer(c,base)
    const cases=new WitnessLedger()
    verifyMelee(c,player,sight)
    verifyNet(c,player,sight,next)
    verifyStyles(c,player,sight,new Map(),cases)
    verifyMasteries(c,player,sight,next,new Map(),cases)
    assert.equal(cases.size,edition==='2014'?9:22)
    return
  }
  if(family==='fighter'){
    const cases=new WitnessLedger()
    verifyFighter(c,cases)
    assert.equal(cases.size,edition==='2014'?4:9)
    return
  }
  if(family==='items'){
    assert.equal(verifyItems(c).size,55)
    return
  }
  if(family==='crafting'){
    const cases:Witnesses=new Map()
    verifyCrafting(c,new Map(),cases)
    verifyWorkshop(c,new Map(),cases)
    assert.equal(cases.size,edition==='2024'?14:0)
    return
  }
  if(family==='casting'){
    verifyCastingEffects(c)
    return
  }
  if(family==='recovery') return verifyRecoveryEffects(c,undefined,new Map())
  for(const [id,refs] of Object.entries(index.requires)){
    for(const ref of refs) assert(index.consumers[ref].includes(id))
  }
  for(const [target,ids] of Object.entries(index.consumers))
    for(const id of ids) assert(index.requires[id].includes(target))
  for(const [op,ids] of Object.entries(index.operations)){
    assert.equal(new Set(ids).size,ids.length,op)
    for(const id of ids) assert(Object.hasOwn(index.primary,id))
  }
  for(const [id,b] of Object.entries(index.spells)) assert(index.operations[b!.op].includes(id))
  for(const id of Object.keys(index.recharge)) assert(index.events['turn.start'].includes(id))
  for(const owner of Object.keys(index.passive.reactive))
    assert(index.events['turn.end'].includes(index.passive.reactive[owner]!))
  const options=new Map<string,string[]>()
  for(const key of actionKeys){
    const op='action.'+key,event=actionEvents[key]
    const ids=index.operations[op]??[]
    assert.deepEqual(index.events[event]??[],ids)
    for(const id of ids){
      const row=resolveSource(index,edition,id,load)
      const parent=String(row.data.parent)
      assert.equal(resolveSource(index,edition,parent,load).category,'statblock')
      assert(actionSpec(row,parent,key))
      assert.equal(actionSpec(row,id,key),undefined)
      const list=options.get(id)??[]
      list.push(key)
      options.set(id,list)
    }
  }
  const api=character(c,edition)
  if(family==='all'||family==='temporal') verifyBoundary(c)
  if(family==='temporal') return
  const weather=new Map<string,string>()
  if(family==='weather'||family==='all'){
    verifyWeather(c,weather)
    assert.equal(weather.size,16)
    if(family==='weather') return
  }
  if(family!=='points'){
    const classId=index.names.fighter.find(k=>index.category.class.includes(k))!
    verifyAmp(c,{edition,source:index.source,scores:{Strength:13,Dexterity:14,Constitution:16,Intelligence:18,Wisdom:15,Charisma:20},
      choices:[{classId,hp:'fixed'}]})
  }
  if(family==='amp') return
  const scores={Strength:8,Dexterity:8,Constitution:8,Intelligence:8,Wisdom:8,Charisma:8}
  const reviewed=new Map<string,{score:number,cost:number}>()
  if(edition==='2014') assert.throws(()=>api.pointBuy(scores),/EDITION/)
  else {
    // SRD 5.2.1, Ability Score Point Costs, independent printed expectations.
    for(const [offset,cost] of [0,1,2,3,4,5,7,9].entries()){
      const score=offset+8
      const ids=index.progression['cost:'+score]
      assert.equal(ids.length,1)
      const row=resolveSource(index,edition,ids[0],load)
      assert.equal(row.category,'tableRow')
      assert.deepEqual(row.data.cells,{score:String(score),cost})
      assert.deepEqual(api.pointBuy({...scores,Charisma:score}),{cost,remaining:27-cost})
      assert.throws(()=>api.pointBuy({...scores,Charisma:score,Strength:15,Dexterity:15,Constitution:15,Wisdom:15}),/RANGE/)
      reviewed.set(row.id,{score,cost})
    }
    assert.equal(reviewed.size,8)
    for(const n of [7,16,10.5]) assert.throws(()=>api.pointBuy({...scores,Wisdom:n}),/RANGE/)
  }
  if(family!=='all') return
  const lock=JSON.parse(readFileSync('tests/srd/claims.json','utf8'))[edition]
  const bytes=readFileSync(c.root+'source-coverage.json')
  assert.equal(hash(bytes),lock.digest)
  type Claim={id:string,verified:boolean,category:string,location:number[],handlers:string[],tests:string[],dependencies:string[]}
  const claims:Claim[]=JSON.parse(bytes.toString()).records
  assert.equal(new Set(claims.map(x=>x.id)).size,Object.keys(index.primary).length)
  assert(combat)
  assert.equal(claims.length,Object.keys(index.primary).length)
  // The row-level obligation is exactly a printed input/output pair.
  // Never extend these scope decisions to a parent table, spell or feature.
  const second=readFileSync(c.root+'poppler.txt')
  const pin=JSON.parse(readFileSync('tools/srd/sources.json','utf8'))[edition]
  assert.equal(hash(second),pin['poppler.txt'])
  assert(rowsTested,'Run the aggregate gate to reconcile complete evidence')
  const pages=second.toString().split('\f').map(page=>page.replace(/\s+/gu,' '))
  const lines=index.pages.flatMap(c.lines)
  const dispatch=evidenceIndex(index)
  const matrix=claims.map(({id,category,location,verified,handlers,tests,dependencies})=>{
    assert(Object.hasOwn(index.primary,id))
    const row=reviewed.get(id)
    const forecast=weather.has(id)
    const hit=combat.get(id)??rowsTested.get(id)
    const source=resolveSource(index,edition,id,load)
    assert.deepEqual(source.location,location)
    const actions=options.get(id)??[]
    if(category==='creaturePart') assert.deepEqual(actions,actionKeys.filter(k=>source[k]!==undefined))
    const expectation=row?{family:'pointBuy',positive:['cost-and-balance'],negative:['over-budget'],expected:row}:
      forecast?{family:'weather',positive:['stage-at-delay'],negative:['pending-conflict'],expected:source.data.cells}:hit
    const cases=(keys:string[])=>keys.map(key=>edition+'/'+id+'/'+key)
    const evidence=expectation?{family:expectation.family,positive:cases(expectation.positive),
      negative:cases(expectation.negative),expected:expectation.expected}:null
    let review:'pending'|'pair-confirmed'='pending'
    if(row||forecast){
      const cells=source.data.cells as {stage:number,condition:string}
      const pair=row?row.score+' '+row.cost:cells.stage+' '+cells.condition
      assert.equal(category,'tableRow')
      assert.equal(location[0],row?21:edition==='2014'?131:120)
      assert.equal(lines.slice(...source.span).join(' ').trim(),pair)
      assert(pages[location[0]-1].includes(' '+pair+' '))
      review='pair-confirmed'
    }
    if(evidence&&['coinRate','castingFee','capacity','object-hp','object-ac'].includes(evidence.family)){
      const {printed}=evidence.expected as {printed:string}
      const page=evidence.family==='coinRate'?(edition==='2014'?62:89):
        evidence.family==='castingFee'?102:edition==='2014'?203:178
      assert(category==='tableRow'&&location[0]===page)
      assert.equal(lines.slice(...source.span).join(' ').trim(),printed)
      assert(pages[page-1].includes(' '+printed+' '))
      review='pair-confirmed'
    }
    if(evidence?.family==='classHP'){
      const {group,base,first}=evidence.expected as {group:string,base:number,first:boolean}
      const printed=group+' '+base+' + Con. modifier'
      assert(edition==='2024'&&category==='tableRow'&&location[0]===(first?22:23))
      assert.equal(lines.slice(...source.span).join(' ').trim(),printed)
      assert(pages[location[0]-1].includes(' '+printed+' '))
      review='pair-confirmed'
    }
    if(evidence?.family==='scrollCost'){
      const {rank,days,gp}=evidence.expected as {rank:number,days:number,gp:number}
      const printed=[rank||'Cantrip',days,days===1?'day':'days',gp.toLocaleString('en-US'),'GP'].join(' ')
      assert(edition==='2024'&&category==='tableRow'&&location[0]===103)
      assert.equal(index.progression['scroll:'+rank][0],id)
      assert.equal(lines.slice(...source.span).join(' ').trim(),printed)
      assert(pages[102].includes(' '+printed+' '))
      review='pair-confirmed'
    }
    if(evidence?.family==='trinket'){
      assert(edition==='2024'&&category==='tableRow')
      const {face,description}=evidence.expected as {face:number,description:string}
      assert.equal(index.progression['trinket:'+face][0],id)
      assert.equal((source.data.cells as {trinket:string}).trinket,description)
      review='pair-confirmed'
    }
    const complete=printedComplete(review,evidence)
    const findings=complete?[]:evidence?['review-remaining-clauses-and-dependencies']:
      verified?['missing-positive-negative-case-map']:['classify-source-obligations']
    if(index.reviewSpells[id]||category==='spellListRow'&&index.reviewSpells[String(source.data.spell)])
      findings.push('publisher-list-conflict')
    if(source.creature){
      if(Object.values(source.creature.saves).includes(null)) findings.push('publisher-unsigned-save')
      if((source.data.rating as {review?:boolean}|undefined)?.review) findings.push('publisher-xp-conflict')
    }
    if(edition==='2014'&&id==='b7b2ffea41d731323715df98'){
      assert.deepEqual(location,[329,27])
      assert(!source.multi)
      findings.push('publisher-werewolf-bite-form')
    }
    const link=dispatch(id)
    // Case identifiers and expectations live once under evidence.
    const obligation=evidence?{
      id:edition+'/'+id+'/'+evidence.family,
      scope:complete?'printed-row':'tested-behavior-only',
      status:'exercised'
    }:null
    return {id,category,location,findings,link,obligation,span:source.span,historical:{verified,handlers,tests,dependencies},
      registration:true,indexed:true,evidence,actions,required:index.requires[id]??[],bindings:index.spells[id]??index.items[id]??source.trait??source.strike??source.multi??null,
      complete,decision:complete?'printed-pair-reconciled-and-tested':evidence?'behavior-tested-awaiting-scope-review':
        verified?'historical-suite-lacks-reviewed-obligation-map':'unreviewed',
      review}
  })
  // Propagate publisher findings to consumers, without confusing a contextual
  // citation with a prerequisite or changing the frozen historical decisions.
  const conflicts=matrix.filter(x=>x.findings.some(f=>f.startsWith('publisher-'))).map(x=>x.id)
  assert.equal(conflicts.length,edition==='2014'?1:10)
  const blocked=impactClosure(index,conflicts)
  for(const record of matrix){
    if(!blocked.has(record.id)) continue
    if(!conflicts.includes(record.id)) record.findings.push('publisher-conflict-in-required-dependency')
    assert(!record.complete,'blocked record counted as complete: '+record.id)
  }
  const tested=matrix.filter(x=>x.evidence)
  assert.equal(tested.length,combat.size+weather.size+reviewed.size+rowsTested.size)
  assert(tested.every(x=>x.evidence!.positive.length&&x.evidence!.negative.length))
  const historical=claims.filter(x=>x.verified).length
  assert.equal(historical,edition==='2014'?1539:1477)
  const summary={historical,registered:matrix.length,indexed:matrix.length,
    directConflicts:conflicts.length,dependentConflicts:blocked.size-conflicts.length,
    operationIndexed:matrix.filter(x=>x.link.operations.length).length,
    semanticRows:matrix.filter(x=>x.review==='pair-confirmed').length,
    witnessed:tested.length,claimsWithCases:tested.filter(x=>x.historical.verified).length,
    verifiedRows:matrix.filter(x=>x.complete).length}
  assert.equal(summary.claimsWithCases,historical,'Historical case mapping lost')
  for(const entry of tested){
    const proof=entry.evidence!
    const ids=[...proof.positive,...proof.negative]
    assert.equal(new Set(ids).size,ids.length,entry.id)
    assert.notEqual(proof.expected,undefined,entry.id)
  }
  const completed=matrix.filter(x=>x.complete)
  const shared={weather:16,coinRate:5,'object-hp':4,'object-ac':7}
  const families=edition==='2014'?shared:{...shared,capacity:5,castingFee:7,pointBuy:8,trinket:100,scrollCost:10,classHP:8}
  for(const [family,count] of Object.entries(families))
    assert.equal(completed.filter(x=>x.evidence?.family===family).length,count,family)
  assert.equal(summary.verifiedRows,edition==='2014'?32:170)
  const report=JSON.stringify({summary,identity:c.identity,source:index.source,legacy:lock.digest,matrix})
  writeFileSync(c.root+'reconciliation.json',report)
  console.log({edition,...summary,report:hash(report)})
}
if(import.meta.main){
  const family=process.argv[2]??'temporal'
  assert(family!=='all','Use npm run qualify for aggregate evidence')
  for(const edition of ['2014','2024'] as const) recover(edition,family)
  console.log(family,'passed for both editions')
}

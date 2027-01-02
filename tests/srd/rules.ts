import {verifyContents} from './content.ts'
import assert from 'node:assert/strict'
import {compile,normalize,pins,sha,directory,json,build} from '../../tools/srd/build.ts'
import {lookup,affected,editions} from '../../src/domain/srd/registry.ts'
import type {Edition,Operation} from '../../src/domain/srd/registry.ts'
import {execute,updateAbility} from '../../src/domain/srd/rules.ts'
import type {Test,Input} from '../../src/domain/srd/rules.ts'
import {readFileSync,writeFileSync} from 'node:fs'

const editionsReport:Record<string,unknown>={}
for (const edition of Object.keys(editions) as Edition[]) {
  const other=edition==='2014'?'2024':'2014'
  const pin=pins[edition]
  const root=directory(edition)
  const {records,...stats}=build(edition)
  const data=compile(edition,records)
  const suite=new Set<string>()
  const check=(op:Operation,fn:()=>void)=>{
    fn()
    suite.add(edition+'/'+op)
  }
  const run=(input:Input,faces?:number[])=>execute(data,edition,input,faces?{edition,id:'turn',faces}:undefined)
  // Character Advancement, physical pp. 56 / 23. Independent threshold transcription.
  check('advancement',()=>{
    const expected=[0,300,900,2700,6500,14000,23000,34000,48000,64000,85000,100000,120000,
      140000,165000,195000,225000,265000,305000,355000]
    for (const [j,xp] of expected.entries()) {
      const row={level:j+1,xp,bonus:2+Math.floor(j/4)}
      assert.deepEqual(run({op:'advancement',xp}),row)
      assert.deepEqual(run({op:'advancement',xp:(expected[j+1]??2147483648)-1}),row)
      assert.equal(data.progression[j+1].length,1)
    }
    assert.throws(()=>run({op:'advancement',xp:-1}))
  })
  check('ability',()=>{
    // Ability modifiers, pp. 76 / 6.
    const expected=[-5,-4,-4,-3,-3,-2,-2,-1,-1,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10]
    expected.forEach((value,i)=>assert.equal(run({op:'ability',score:i+1}),value))
    for (const score of [0,31,1.5,NaN]) assert.throws(()=>run({op:'ability',score}))
    const result=updateAbility(data,edition,[10,10,10,10,10,10],2,18)
    assert.equal(result.modifier,4)
    assert.deepEqual(result.invalidated,[...data.operations.ability,...data.operations.d20])
    assert.deepEqual(affected(data,edition,'no.change'),[])
  })
  check('exhaustion',()=>{
    // 2014 p.358 and 2024 p.181.
    const at=(level:number)=>run({op:'exhaustion',level,speed:30,maximum:40})
    assert.deepEqual(at(4),edition==='2014'?{dead:false,speed:15,maximum:20}:{dead:false,speed:10,maximum:40})
    assert.deepEqual(at(6),{dead:true})
    assert.throws(()=>at(7))
  })
  check('d20',()=>{
    // 2014 pp.76–77,83,94 and 2024 pp.6–8.
    const check:Test={id:'turn',op:'d20',purpose:'ability',target:12,modifier:2,
      advantage:false,disadvantage:false,exhaustion:0}
    assert.deepEqual(run(check,[10]),{total:12,success:true,face:10,critical:false})
    assert.deepEqual(run({...check,advantage:true},[1,10]),run(check,[10]))
    assert.deepEqual(run({...check,advantage:true,disadvantage:true},[9]),run(check,[9]))
    assert.deepEqual(run({...check,disadvantage:true},[9,15]),run(check,[9]))
    const attack={...check,purpose:'attack' as const,target:40}
    assert.deepEqual(run(attack,[20]),{total:22,success:true,face:20,critical:true})
    assert.deepEqual(run({...attack,target:1},[1]),{total:3,success:false,face:1,critical:false})
    assert.deepEqual(run({...check,purpose:'save',target:40},[20]),{total:22,success:false,face:20,critical:false})
    const tired={...check,exhaustion:1}
    assert.deepEqual(edition==='2014'?run(tired,[10,16]):run(tired,[12]),{face:edition==='2014'?10:12,total:12,success:true,critical:false})
    for (const faces of [[],[21],[0],[1,2]]) assert.throws(()=>run(check,faces))
    assert.throws(()=>execute(data,edition,check,{edition:other,id:'turn',faces:[10]}))
    assert.throws(()=>execute(data,edition,check,{edition,id:'stale',faces:[10]}))
    assert.deepEqual(run(check),{edition,id:'turn',purpose:'ability',sides:20,quantity:1,select:'single'})
  })
  check('defenses',()=>{
    // Apply to a single already modified damage component. pp.97 / 17.
    const hit={op:'defenses' as const,damage:9,resistant:true,vulnerable:true,immune:false}
    assert.equal(run(hit),8)
    assert.equal(run({...hit,immune:true}),0)
    assert.equal(run({...hit,resistant:false}),18)
    assert.equal(run({...hit,vulnerable:false}),4)
  })
  check('damageDice',()=>{
    const damage={op:'damageDice' as const,id:'turn',critical:true,modifier:3,pool:[{count:1,sides:6 as const}]}
    assert.deepEqual(run(damage),{edition,id:'turn',purpose:'damage',sides:[6,6]})
    assert.equal(run(damage,[3,5]),11)
    assert.throws(()=>run(damage,[7,1]))
    assert.throws(()=>run({...damage,pool:[{count:257,sides:4}]}))
  })
  check('vitality',()=>{
    // Instant death and temporary HP examples pp.98 / 17–18.
    const state={status:'alive' as const,maximum:12,hp:6,temporary:0,failures:0,successes:0}
    const hit={kind:'hit' as const,critical:false,amount:18}
    assert.deepEqual(run({op:'vitality',state,event:hit}),{...state,hp:0,status:'dead'})
    assert.deepEqual(run({op:'vitality',state:{...state,temporary:5},event:{...hit,amount:7}}),{...state,hp:4})
    const dying={...state,status:'dying' as const,hp:0}
    assert.deepEqual(run({op:'vitality',state:dying,event:{...hit,amount:1,critical:true}}),{...dying,failures:2})
    assert.deepEqual(run({op:'vitality',state:dying,event:{kind:'stabilize'}}),{...dying,status:'stable'})
    assert.deepEqual(run({op:'vitality',state:dying,event:{kind:'heal',amount:20}}),{...state,hp:12})
    assert.throws(()=>run({op:'vitality',state:{...state,hp:-1},event:hit}))
  })
  check('deathSave',()=>{
    // Base death saving throw, pp.98 / 17–18.
    const save={op:'deathSave' as const,id:'turn',successes:0,failures:0,modifier:0}
    assert.deepEqual(run(save,[1]),{status:'dying',successes:0,failures:2})
    assert.deepEqual(run({...save,failures:2},[9]),{status:'dead'})
    assert.deepEqual(run({...save,successes:2},[10]),{status:'stable',successes:0,failures:0})
    assert.deepEqual(run(save,[20]),{status:'revived',hp:1,successes:0,failures:0})
  })
  check('restoreDice',()=>{
    // Completed long rest, pp.87 / 185.
    assert.equal(run({op:'restoreDice',level:5,spent:5}),edition==='2014'?2:5)
    assert.equal(run({op:'restoreDice',level:1,spent:1}),1)
    assert.throws(()=>run({op:'restoreDice',level:4,spent:5}))
  })
  for (const r of records) {
    assert.equal(lookup(data,edition,r.id),r)
    assert(data.category[r.category].includes(r.id))
    assert(data.names[r.name.toLowerCase()].includes(r.id))
    assert(r.tests.every(t=>suite.has(t)))
    assert.throws(()=>lookup(data,other,r.id))
    for (const dep of r.dependencies) assert(data.reverse[dep].includes(r.id))
  }
  const inputs=normalize(edition)
  assert.throws(()=>compile(other,inputs))
  assert.throws(()=>compile(edition,[inputs[1],...inputs.slice(1)]))
  assert.throws(()=>compile(edition,[{...inputs[0],dependencies:['missing']},...inputs.slice(1)]))
  assert.throws(()=>execute(data,other,{op:'ability',score:10}))
  const audit=json(root+'audit.json')
  assert.equal(audit.length,pin.pages)
  const deviations=audit.filter((p:any)=>p.layoutOnly||p.popplerOnly)
  assert.deepEqual(deviations.map((p:any)=>p.page),edition==='2014'?[35,39,90,232,358,361,362]:[])
  const candidates=json(root+'inventory.json').records
  const counts:Record<string,{candidates:number,compiled:number,verified:number}>={}
  const schema=json('contracts/amp/1.0.0/schema.json')
  const binding=schema.properties.compatibility.oneOf.find((v:any)=>v.properties.edition.const===edition)
  assert.equal(binding.properties.hash.const,pin.sha256)
  assert.equal(binding.properties.srd.const,pin.revision)
  const byId=new Map(records.map(r=>[r.id,r]))
  for(const row of candidates) {
    const record=byId.get(row.id)
    const group=counts[row.category]??={candidates:0,compiled:0,verified:0}
    group.candidates++
    if (record) group.compiled++
    if (row.verified) group.verified++
    if (row.category==='spell') assert.deepEqual(Object.keys(row.fields),['Casting Time','Range','Components','Duration'])
    if (record?.capability==='deterministic') Object.assign(row,{
      normalized:true,indexed:true,handlers:[record.rule.op],dependencies:record.dependencies,
      tests:record.tests,mechanics:'primitive-tested',finding:'verify-full-rule-and-exceptions'})
  }
  const coverage={edition,source:pin.sha256,records:candidates}
  writeFileSync(root+'coverage.json',JSON.stringify(coverage))
  const content=verifyContents(edition,stats.content.digest,stats.digest,records)
  editionsReport[edition]={source:pin.sha256,sourceBytes:readFileSync(root+'source.pdf').length,
    content,
    pages:audit.length,differingPages:deviations.map((x:any)=>x.page),inventory:counts,
    candidates:candidates.length,compiledPrimitives:records.length,testedPrimitives:suite.size,
    historicalClaims:content.historicalRows,artifact:stats,coverageDigest:sha(JSON.stringify(coverage))}
  console.log(edition,suite.size,'primitive suites passed')
}
const manifest={status:'PARTIAL',completed:['source-pins','layout-audit','candidate-index','primitive-build','primitive-tests',
    'ordered-pages','spell-and-class-links','class-progression','statblock-and-items','source-partitions','source-roundtrip','core-table-rows','class-base-statistics','skill-rolls','slot-capacity-and-use','2024-point-buy','2024-hp-rows',
    'four-citation-targets','armor-base','halfling-reroll','amp-slice-proposals','travel-duration','fixed-challenge-audit','single-target-healing-effects',
    'rating-dc-and-budget-tables','monster-hp-and-initiative','creature-save-audit','attunement-and-item-effects',
    'resistance-options','combat-turn-costs','condition-projection','concentration-saves',
    'creature-skills-senses-defenses','creature-ac-and-movement','eight-trait-families',
    'plain-melee-effects','fully-linked-multiattack-sequences','fighter-resources-and-rerolls',
    'timed-potions-and-study','class-spell-casting-checks','six-cantrip-effect-proposals','atomic-healing-restoration-protection-speed',
    'area-healing-and-cantrip-impacts','form-restricted-melee-and-series-commit',
    'second-wind-and-tactical-shift','inventory-dose-and-study-commit',
    'legendary-boundaries-and-use-pools','tail-pounce-detect','ranged-and-dual-mode-attacks',
    'knockdown-crawl-and-standing','recharging-breath-areas','four-damage-area-spells','amp-slice-ledger',
    'unarmored-and-draconic-defense','arcane-recovery','defense-bracers','falling-slow-fall-feather-spell-ring',
    'danger-sense-and-evasion','reliable-talent-and-jack-of-all-trades','power-word-thresholds-and-turn-saves',
    'extra-attacks-and-action-surge','edition-grapple-shove-and-escape','monster-grip-and-linked-restraint',
    'subclass-spell-grant-rows','class-spell-training-and-base-selection',
    'death-save-turns','stabilization-and-recovery','spare-the-dying-and-revivify',
    'rest-windows-and-hit-dice-settlement','aid-overlap-and-expiration','false-life-and-retreat','vision-spells','blur-and-protection-from-energy',
    'climbing-swimming-and-spider-climb','travel-gear-and-stealth',
    'creature-locomotion-and-special-senses','siege-magic-and-frenzy','parry-and-reactive',
    'illumination-appearance-stone-camouflage-and-sunlight','swarm-occupancy-and-health',
    'regeneration-boundaries-and-instant-death-ruling','incorporeal-movement',
    'font-of-magic-and-sorcerous-restoration','lay-on-hands-divine-health-and-restoring-touch',
    'champion-survivor-rogue-saves-elusive','monk-discipline-and-class-movement',
    'uncanny-dodge','monk-condition-removal-and-purity','nutrition-and-exhaustion-locks',
    'independent-ray-attacks-and-next-roll-effects','magic-missile-grouping-and-shield',
    'object-durability-and-materials','load-limits','weather-and-bag-table-links','weather-stage-timing','bag-draws-commands-and-expiration','coin-tables-and-settlement','armor-don-and-doff','2024-trinket-grants','2014-trap-ranges-and-half-save-damage','transport-cargo-vessels-and-repairs','food-service-and-spellcasting-rates','scroll-scribing-and-potion-brewing','fixed-price-workshop-shifts','ordinary-melee-weapon-attacks','ranged-and-thrown-attacks','net-restraint-and-release','modern-weapon-mastery-properties','fighter-styles-and-tactical-master','champion-critical-and-additional-style','modern-interruption-rest-credit','longevity-invulnerability-and-vitality','shatter-and-cone-of-cold','thunderwave-cube-and-displacement','prone-only-attacks-and-printed-range-variants',
    'legacy-creature-grapples-and-drag-costs','wounded-target-bite-advantage',
    'opening-slam-and-bugbear-ankheg-holds','mimic-bite-and-adhesive-escape','swarm-hp-damage','legacy-poison-save-half','legacy-versatile-strikes','monster-spell-attacks-and-ignition','flexible-multiattack-sequences','timed-hit-effects','legacy-wing-attack','legacy-frightful-presence','dragon-presence-opening','steam-and-recharge-six-breaths','repulsion-breath','sleep-and-paralyzing-cones','slowing-breath-action-limits','straight-run-strikes','gore-recharge-and-claws-follow-up','legacy-charge-traits','pounce-and-trampling-charge','exclusive-multiattack-sequences','legacy-tail-spike-regrowth','legacy-relentless','legacy-threat-specific-save-advantages','duergar-resilience','creature-running-and-bonus-leaps','assassin-evasion','self-teleport-and-recharge','legacy-blink-bite','balor-willing-demon-teleport','death-bursts-and-dust-recovery','holy-and-teleport-bursts','deathless-agility','death-glare','ankheg-acid-spray','trample-pummel-and-lightning-strike','conditional-damage-and-rock-recharge','timed-attack-and-poison-riders','limb-grips-restraint-and-exclusions','water-elemental-freeze','bloodied-fury-and-frenzy','legacy-scout-bugbear-and-djinni-attacks','spider-and-quasit-venom','saving-throw-poison-riders','acid-splash-and-inflict-wounds','misty-step-and-ray-of-sickness','blindness-deafness-and-color-spray','goodberry-and-daily-food','barkskin-and-greater-invisibility','manta-and-swimming-gloves','cloak-and-eagle-perception','minute-seeing-and-thievery','legacy-liquid-surface','instant-planar-restoration','timed-naga-return','delayed-new-bodies','hellish-and-undead-restoration','cloaker-light-sensitivity','aggressive-charge-bubble-dash','bonus-hide-disengage-dash','legacy-contested-hiding','terrain-camouflage-agile-divine-awareness','balor-death-throes','fire-aura-burning','heated-body-start-aura','elemental-fire-form','water-form-earth-glide-tunneling','water-susceptibility','elemental-absorption','elemental-burn-multiattack','straight-creature-push-pull','elemental-magmin-touch','pirate-rapier-underwater-bite','rolled-fungus-series','legacy-melee-multiattack-options','alternative-melee-ranged-series','gladiator-shield-spear','veteran-drawn-shortsword',
    'shared-attack-replacements','breath-slot-exchanges','distinct-tyrannosaurus-targets','grick-conditional-beak',
    'drider-and-airborne-wyvern-substitutions','planetar-double-burst','merrow-harpoon-contest','legacy-weapon-form-damage',
    'shape-actions-and-death-reversion','shape-speed-armor-and-weapon-restrictions',
    'legacy-lycanthropy-saves','form-restricted-and-capped-attack-series',
    'coin-load-character-and-team','2024-passenger-boarding-and-payment',
    '2024-timed-sleep-and-rest-evidence',
    'unconscious-held-drops-and-persistent-prone','2024-damage-and-credited-interruption-wake',
    '2024-uncredited-interruptions-and-exertion-boundary',
    '2024-magical-cunning-and-eldritch-master',
    '2014-eldritch-master',
    'natural-recovery-and-modern-circle-casting',
    'bardic-inspiration-d20-and-pool-events',
    'death-save-inspiration-and-initiative-recovery',
    'inspired-weapon-creature-net-area-fear-and-ability-rolls',
    'inspired-rays-cantrips-and-mockery'],
  sourceInventory:'page-complete, five signature families reconciled, semantic denominator open',registration:'open',mechanics:'open',
  indexes:'source partitions and primitive bindings',conformance:'partial, historicalClaims are frozen at 78f9170. See reconciliation.json for current evidence',editions:editionsReport,
  findings:['2024 publisher conflicts: Flaming Sphere school, Mind Spike and Phantasmal Force lists, Young White Dragon unsigned save. Archmage printed XP differs from CR table',
    'preserve apostrophe mappings and reconcile all semantic boundaries, tables and references',
    'normalize and index remaining entries with edition-specific rules and adjudication evidence',
    '2014 Werewolf Multiattack permits humanoid form but requires Bite restricted to Wolf or Hybrid. No humanoid override assumed',
    'complete character, dice, combat, spells, equipment and all other mechanics',
    'integrate inspiration with secondary saves, reroll ordering and remaining checks, complete exceptional stacking, remaining interrupts beyond Shield and Parry, action riders, object recovery and class features',
    'rest: world event scheduling and gear inventory integration, restoration of reduced abilities and maximum HP, exceptional rest features',
    'complete AMP integration, interaction tests and full-catalogue performance qualification']}
const file='tools/srd/progress.json'
const serialized=JSON.stringify(manifest,null,2)+'\n'
if (process.argv.includes('--record')) writeFileSync(file,serialized)
else assert.equal(readFileSync(file,'utf8'),serialized,'coverage drift')

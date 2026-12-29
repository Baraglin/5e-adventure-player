import assert from 'node:assert/strict'
import {pactRite} from '../../src/domain/srd/warlock.ts'
import {recoverPools,type Catalog,type Frame} from '../../src/domain/srd/effects.ts'
import type {Witnesses} from './evidence.ts'

export function verifyCunning(c:Catalog,player:Frame,cases:Witnesses){
  const frame=structuredClone(player)
  frame.time=60
  const modern=c.index.edition==='2024'
  const operation=modern?'magicalCunning':'eldritchMaster'
  const invoke=(f:Frame)=>pactRite(c,f,f.revision,'a',f.time-60,operation)
  assert.throws(()=>invoke(frame),/RITE_FEATURE/)
  // SRD 5.1 p48 and 5.2.1 p72, with independent Warlock table capacities.
  const owner=modern?'a814b1113496c65e096cb611':'94b062c7437b6d3c1e50bd7b'
  const master=modern?'f92b79f437d2135805e278ae':'64f407f43d4d52e81d2043b6'
  const base=modern?'f9dd559880b4d622dd65839e':master
  assert.deepEqual(c.index.events['pact.rite'],modern?[base,master]:[master])
  const h=frame.units.a.hero!,r=frame.units.a.resources
  for(let n=1;n<=20;n++){
    h.training.choices=Array(n).fill({classId:owner,hp:'fixed'})
    const count=n===1?1:n<11?2:n<17?3:4
    r.capacity.pact={count,level:Math.min(5,Math.ceil(n/2))}
    for(let spent=0;spent<=count;spent++){
      r.spent.pact=spent
      if(n<(modern?2:20)){assert.throws(()=>invoke(frame),/RITE_FEATURE/);continue}
      if(!spent){assert.throws(()=>invoke(frame),/NO_SPENT_PACT/);continue}
      const result=invoke(frame)
      const expected=Math.min(spent,n===20?4:n>=11?2:1)
      assert.equal(result.restored,expected)
      assert.equal(result.source,base)
      assert.equal(result.upgrade,modern&&n===20?master:undefined)
      assert.equal(result.frame.units.a.resources.spent.pact,spent-expected)
      assert.deepEqual(result.frame.units.a.resources.spent.spell,r.spent.spell)
      assert.equal(r.spent.pact,spent)
      assert.throws(()=>invoke(result.frame),/RITE_UNAVAILABLE/)
    }
  }
  assert.throws(()=>pactRite(c,frame,0,'a',1,operation),/RITE_TIME/)
  const spent=invoke(frame).frame
  const short=recoverPools(c,spent,1,'a','short')
  short.units.a.resources.spent.pact=1
  assert.throws(()=>invoke(short),/RITE_UNAVAILABLE/)
  const long=recoverPools(c,short,2,'a','long')
  long.units.a.resources.spent.pact=1
  long.time+=60
  assert.equal(invoke(long).restored,1)
  assert.throws(()=>pactRite(c,spent,0,'a',0,operation),/STALE/)
  const mixed=structuredClone(frame)
  const training=mixed.units.a.hero!.training
  training.scores.Charisma=16
  training.choices[19]={classId:c.index.progression['fighter:class'][0],hp:'fixed'}
  if(modern) assert.equal(invoke(mixed).restored,2)
  else assert.throws(()=>invoke(mixed),/RITE_FEATURE/)
  r.capacity.pact.count=3
  assert.throws(()=>invoke(frame),/PACT_CAPACITY/)
  assert.throws(()=>pactRite(c,frame,0,'a',0,modern?'eldritchMaster':'magicalCunning'),/EDITION/)
  if(modern) cases.set(base,{family:'magicalCunning',positive:['levels-2-19','round-up','long-reset'],
    negative:['level-one','short-rite','short-reset','empty','capacity'],expected:[1,2,2]})
  cases.set(master,{family:'eldritchMaster',positive:['all-four','partial-pool'],
    negative:[modern?'level-19-cap':'level-19-ineligible','repeat-rite','foreign-operation','multiclass-no-capstone','stale'],expected:4})
}

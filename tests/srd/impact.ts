import {WitnessLedger,impactClosure} from './evidence.ts'
import assert from 'node:assert/strict'
import {impact} from '../../tools/srd/impact.ts'
const a={'tests/srd/temporal.ts':'old',node:'24', 'src/domain/srd/registry.ts':'old'}
assert.deepEqual(impact(a,{...a}),[])
assert.deepEqual(impact(a,{...a,'tests/srd/temporal.ts':'new'}),['temporal'])
for(const key of ['node','src/domain/srd/registry.ts','unknown','tools/srd/sources.json','tsconfig.json'])
  assert.deepEqual(impact(a,{...a,[key]:'new'}),['aggregate'])
assert.deepEqual(impact(a,{}),['aggregate'])

const ledger=new WitnessLedger()
const check={family:'sample',positive:['eligible'],negative:['ineligible'],expected:true}
ledger.set('one',check)
assert.throws(()=>ledger.set('one',{...check,expected:false}),/DUPLICATE_WITNESS/)
assert.equal(ledger.get('one'),check)
for(const negative of [[],['eligible'],[' ']])
  assert.throws(()=>ledger.set('two',{...check,negative}),/INVALID_WITNESS/)
assert.equal(ledger.size,1)

const graph={primary:{a:'x',b:'x',c:'y',d:'z'},consumers:{a:['b'],b:['c'],c:['a']}}
assert.deepEqual([...impactClosure(graph,['a','a'])],['a','b','c'])
assert.deepEqual([...impactClosure(graph,['d'])],['d'])
assert.throws(()=>impactClosure(graph,['constructor']),/UNKNOWN_DEPENDENCY/)
assert.throws(()=>impactClosure({...graph,consumers:{a:['missing']}},['a']),/UNKNOWN_DEPENDENCY/)

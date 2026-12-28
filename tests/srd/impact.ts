import assert from 'node:assert/strict'
import {impact} from '../../tools/srd/impact.ts'
const a={'tests/srd/temporal.ts':'old',node:'24', 'src/domain/srd/registry.ts':'old'}
assert.deepEqual(impact(a,{...a}),[])
assert.deepEqual(impact(a,{...a,'tests/srd/temporal.ts':'new'}),['temporal'])
for(const key of ['node','src/domain/srd/registry.ts','unknown','tools/srd/sources.json','tsconfig.json'])
  assert.deepEqual(impact(a,{...a,[key]:'new'}),['aggregate'])
assert.deepEqual(impact(a,{}),['aggregate'])

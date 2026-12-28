import assert from 'node:assert/strict'
import { qualify } from '../../tools/qualification.ts'

type Package = Record<string,any>
export function qualificationTests(base:Package, limits:Package, finalize:(p:Package)=>Package) {
  let checks=0
  function fixture(edit:(x:Package)=>void) {
    const x=structuredClone(base)
    edit(x)
    return finalize(x)
  }
  function expect(code:string,edit:(x:Package)=>void,overrides:Package={}) {
    const p=fixture(edit)
    const result=qualify(p,{...limits,...overrides})
    assert(result.diagnostics.some(d=>d.code===code),code)
    assert(!result.publicationAuthorized)
    checks++
  }
  const clean=qualify(base,limits)
  assert(clean.semantic && !clean.privateDraft && !clean.releaseReview)
  assert.deepEqual(clean,qualify(structuredClone(base),limits))
  assert(!clean.diagnostics.some(d=>d.layer==='graph')) // player-selected retry
  expect('CATALOGUE_PIN',p=>p.compatibility.catalogue='unlisted')
  assert.throws(()=>fixture(p=>p.compatibility.hash='0'.repeat(64)),/compatibility.*hash/)
  expect('MODE_COVERAGE',p=>p.compatibility.modes.push('multi'))
  expect('ENTRY_RANGE',p=>p.entries[0].min=2)
  expect('OPERAND_TYPE',p=>p.choices[0].eligible={op:'number',ref:'variable:ready',test:'gte',value:1})
  expect('OPERAND_TYPE',p=>p.choices[0].transition.effects=[{op:'add',ref:'variable:ready',value:1}])
  expect('INITIAL_VALUE',p=>p.variables[0].domain={kind:'integer',initial:2,min:0,max:1})
  expect('ADD_OVERFLOW',p=>{
    p.variables[0].domain={kind:'integer',initial:2147483647,min:2147483647,max:2147483647}
    p.choices[0].transition.effects=[{op:'add',ref:'variable:ready',value:1}]
  })
  expect('ORIGIN_MISSING',p=>p.origins[0].target='/metadata')
  expect('UNKNOWN_POINTER',p=>p.origins[0].target='/unknown')
  expect('ILLEGAL_STAGE',p=>{
    p.quests=[{id:'quest:task',initial:'a',edges:[{from:'a',to:'b'}],final:['b']}]
    p.choices[0].transition.effects=[{op:'advance',quest:'quest:task',to:'c'}]
  })
  expect('UNBOUND_SAVE_FAILURES',p=>{
    const t=p.choices[1].transition
    p.requests[0].operation={op:'damage.slashing',actor:'saveFailures',dice:'1d6',outcomes:{applied:t,incapacitated:t}}
  })
  expect('PRIVATE_PARTY_LABEL',p=>p.presentations.find((r:Package)=>r.id===p.choices[0].label).audience='actor')
  expect('ACTOR_GUARD',p=>{
    p.variables[0].scope='actor'
    p.presentations[0].guard=p.choices[0].eligible
  })
  expect('ACTIVE_CONTENT',p=>p.presentations[0].text='<script>alert(1)</script>')
  expect('ACTIVE_CONTENT',p=>p.presentations[0].text='Fetch https://example.invalid/x')
  expect('ATTRIBUTION',p=>p.sources[0].basis='CC_BY_4_0')
  expect('RECORD_LIMIT',()=>{},{records:1})
  expect('EDGE_LIMIT',()=>{},{edges:1})
  expect('CONDITION_DEPTH',p=>{
    for(let i=0;i<8;i++) p.choices[0].eligible={op:'not',arg:p.choices[0].eligible}
  })
  expect('STEP_LIMIT',()=>{},{automaticSteps:1})
  expect('PENDING_LIMIT',()=>{},{pendingRequests:0})
  expect('CONFLICTING_EFFECTS',p=>{
    const change={op:'setFlag',ref:'variable:ready',value:true}
    p.choices[0].transition.effects=[change,change]
  })
  expect('ITEM_TEMPLATE',p=>{
    p.items=[{id:'item:test',name:'Test',kind:'custom',template:'missing',source:'source:primary'}]
  })
  expect('ASSET_HASH',p=>{
    p.assets=[{id:'asset:test',source:'source:primary',sha256:'7'.repeat(64),alt:'Test',required:true,bytes:64,mime:'image/png'}]
  })
  expect('NO_ENDING',p=>{
    p.requests[0].operation.outcomes.success=p.requests[0].operation.outcomes.failure
    p.choices[1].transition.next={kind:'scene',ref:'scene:start'}
  })
  const retry=fixture(p=>{
    p.choices[0].transition.next={kind:'scene',ref:'scene:start'}
    p.requests=[]
  })
  assert(qualify(retry,limits).semantic)
  const save=fixture(p=>{
    const done=p.choices[1].transition
    p.requests[0].operation={op:'save.dexterity',actor:'eachHero',dc:13,outcomes:{
      success:done,unavailable:done,failure:{effects:[],next:{kind:'request',ref:'request:hurt'}}}}
    p.requests.push({id:'request:hurt',operation:{op:'damage.slashing',actor:'saveFailures',
      dice:'1d6',outcomes:{applied:done,incapacitated:done}}})
  })
  assert(qualify(save,limits).semantic)
  const cleared=fixture(p=>p.sources[0].distribution='cleared')
  const ids=[cleared.sources[0].id]
  const evidence={digest:cleared.sha256,privateSources:ids,redistribution:ids,
    playabilityReviewed:true,disclosuresReviewed:true,approvedDigest:cleared.sha256}
  assert(!qualify(cleared,limits).privateDraft)
  assert(qualify(cleared,limits,evidence).publicationAuthorized)
  const wrong=qualify(cleared,limits,{...evidence,approvedDigest:base.sha256})
  assert(wrong.releaseReview && !wrong.publicationAuthorized)
  assert(!qualify(base,limits,evidence).privateDraft)
  const draft=qualify(base,limits,{...evidence,digest:base.sha256,approvedDigest:base.sha256})
  assert(draft.privateDraft&&!draft.releaseReview&&!draft.publicationAuthorized)
  const blocked=fixture(p=>{
    p.sources[0].distribution='cleared'
    p.reviews.push({id:'review:block',target:'/choices',status:'blocking',finding:'Unresolved decision'})
  })
  const gated=qualify(blocked,limits,{...evidence,digest:blocked.sha256,approvedDigest:blocked.sha256})
  assert(gated.privateDraft&&!gated.releaseReview&&!gated.publicationAuthorized)
  return checks
}

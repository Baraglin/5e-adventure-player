import assert from 'node:assert/strict'
import {adjudicate} from '../../src/domain/srd/amp.ts'
import type {Hero} from '../../src/domain/srd/amp.ts'
import type {Progression} from '../../src/domain/srd/character.ts'

export function verifyAmp(catalog:Parameters<typeof adjudicate>[0],progression:Progression){
  const {index,load}=catalog
  const {edition}=index
  const hero:Hero={id:'a',version:1,progression,conditions:[],entitled:true,training:'proficient',
    health:{status:'alive',hp:5,maximum:13,temporary:0,successes:0,failures:0},
    exhaustion:0,advantage:false,disadvantage:false,resistant:false,immune:false,vulnerable:false}
  const other={...hero,id:'b'}
  const base={id:'test',revision:2,active:'a',heroes:[hero,other],
    compatibility:{edition,srd:index.revision,catalogue:'slice-1'}}
  const input={treasure:new Set(['item:coin'])}
  const check={...base,operation:{op:'check.performance',actor:'active',dc:12} as const}
  const save={...base,operation:{op:'save.dexterity',actor:'eachHero',dc:13} as const}
  const hit={...base,id:'hit',revision:3,operation:{op:'damage.slashing',actor:'saveFailures',dice:'1d6'} as const}
  const roll=(i:number,face:number)=>({edition,id:'test/2/'+i,faces:[face]})
  assert.equal(adjudicate(catalog,check,input).tag,'pending')
  assert.equal(adjudicate(catalog,check,{...input,evidence:[roll(0,5)]}).tag,'success')
  assert.equal(adjudicate(catalog,check,{...input,evidence:[roll(0,4)]}).tag,'failure')
  assert.throws(()=>adjudicate(catalog,check,{...input,evidence:[roll(1,5)]}),/ROLL_BINDING/)
  assert.throws(()=>adjudicate(catalog,{...check,compatibility:{...base.compatibility,srd:'wrong'}},input),/PIN/)
  assert.equal(adjudicate(catalog,{...save,heroes:[]},input).tag,'unavailable')
  const outcome=adjudicate(catalog,save,{...input,evidence:[roll(0,10),roll(1,11)]})
  assert.equal(outcome.tag,'failure')
  assert.deepEqual(outcome.failedSave?.failures,['a'])
  const damage={...input,prior:outcome.failedSave,evidence:[{edition,id:'hit/3/0',faces:[5]}]}
  assert.throws(()=>adjudicate(catalog,hit,input),/PREDECESSOR/)
  assert.throws(()=>adjudicate(catalog,{...hit,heroes:[other,hero]},damage),/PREDECESSOR/)
  assert.equal(adjudicate(catalog,hit,damage).tag,'incapacitated')
  assert.equal(hero.health.hp,5)
  const resisted=adjudicate(catalog,{...hit,heroes:[{...hero,resistant:true},other]},damage)
  assert.equal(resisted.results[0].health?.hp,3)
  for(const name of ['Stunned','Paralyzed','Unconscious','Petrified']){
    const condition=index.category.condition.find(k=>load(index.primary[k]).values[k].name.split(' ')[0]===name)!
    const heroes=[{...hero,conditions:[condition]}]
    assert.equal(adjudicate(catalog,{...save,heroes},input).tag,'failure')
    assert.equal(adjudicate(catalog,{...check,heroes},input).tag,'unavailable')
    assert.equal(adjudicate(catalog,{...base,heroes,operation:{op:'party.availability',actor:'eachHero'}},input).tag,'none')
  }
  const grant={...base,operation:{op:'inventory.grant',actor:'partyRecipient',item:'item:coin',quantity:2} as const}
  assert.deepEqual(adjudicate(catalog,grant,input).grant,{target:'a',item:'item:coin',quantity:2})
  assert.equal(adjudicate(catalog,{...grant,heroes:[{...hero,entitled:false}]},input).tag,'blocked')
  assert.throws(()=>adjudicate(catalog,grant,{treasure:new Set()}),/ITEM/)
}

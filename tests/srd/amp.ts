import assert from 'node:assert/strict'
import {adjudicate,settle} from '../../src/domain/srd/amp.ts'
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
    compatibility:{edition,hash:index.source,srd:index.revision,catalogue:'slice-1'}}
  const input={treasure:new Set(['item:coin'])}
  const check={...base,operation:{op:'check.performance',actor:'active',dc:12} as const}
  const save={...base,operation:{op:'save.dexterity',actor:'eachHero',dc:13} as const}
  const hit={...base,id:'hit',revision:3,operation:{op:'damage.slashing',actor:'saveFailures',dice:'1d6'} as const}
  const roll=(i:number,face:number)=>({edition,id:'test/2/'+i,faces:[face]})
  assert.throws(()=>adjudicate(catalog,{...check,operation:{...check.operation,
    op:'unknown' as 'check.performance'}},input),/OPERATION/)
  assert.throws(()=>adjudicate(catalog,{...check,compatibility:{...base.compatibility,catalogue:'untrusted'}},input),/PIN/)
  assert.equal(adjudicate(catalog,check,input).tag,'pending')
  assert.equal(adjudicate(catalog,check,{...input,evidence:[roll(0,5)]}).tag,'success')
  assert.equal(adjudicate(catalog,check,{...input,evidence:[roll(0,4)]}).tag,'failure')
  assert.throws(()=>adjudicate(catalog,check,{...input,evidence:[roll(1,5)]}),/ROLL_BINDING/)
  assert.throws(()=>adjudicate(catalog,{...check,compatibility:{...base.compatibility,srd:'wrong'}},input),/PIN/)
  assert.throws(()=>adjudicate(catalog,{...check,compatibility:{...base.compatibility,hash:'0'.repeat(64)}},input),/PIN/)
  assert.equal(adjudicate(catalog,{...save,heroes:[]},input).tag,'unavailable')
  const asClass=(name:string,levels:number)=>{
    const classId=index.category.class.find(k=>load(index.primary[k]).values[k].name===name)!
    return {...hero,progression:{...progression,choices:Array(levels).fill({classId,hp:'fixed' as const})}}
  }
  const alert={...asClass('Barbarian',2),effectVisible:true}
  const danger=adjudicate(catalog,{...save,heroes:[alert]},input)
  assert.equal((danger.rolls[0] as {roll:{quantity:number}}).roll.quantity,2)
  const expert={...asClass('Rogue',11),checkOptions:{jack:false,reliable:true}}
  const automatic=adjudicate(catalog,{...check,heroes:[expert]},{...input,evidence:[roll(0,1)]})
  assert.equal((automatic.results[0].roll as {face:number}).face,10)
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
  const state={revision:2,heroes:[hero,other],inventory:new Map(),receipts:new Map()}
  assert.equal(settle(catalog,state,save,input).state,state)
  const saved=settle(catalog,state,save,{...input,evidence:[roll(0,10),roll(1,11)]})
  saved.outcome.failedSave!.failures.length=0
  assert.deepEqual(saved.state.prior!.failures,['a'])
  const applied=settle(catalog,saved.state,hit,damage)
  assert.equal(applied.state.revision,4)
  assert.equal(applied.state.prior,undefined)
  assert.deepEqual(applied.state.heroes.map(h=>[h.health.hp,h.version]),[[0,2],[5,1]])
  assert.throws(()=>settle(catalog,applied.state,hit,damage),/STALE/)
  assert.throws(()=>settle(catalog,applied.state,{...hit,revision:4},damage),/PREDECESSOR/)
  const reward={...grant,reward:'reward:first'}
  const awarded=settle(catalog,state,reward,input)
  assert.equal(awarded.state.inventory.get('a')!.get('item:coin'),2)
  assert.equal(state.inventory.size,0)
  assert.equal(awarded.state.heroes[0].version,2)
  assert.throws(()=>settle(catalog,awarded.state,{...reward,revision:3},input),/RECEIPT/)
  const none={...state,heroes:[{...hero,entitled:false}]}
  assert.equal(settle(catalog,none,reward,input).state,none)
  const full={...state,inventory:new Map([['a',new Map([['item:coin',2147483647]])]])}
  assert.throws(()=>settle(catalog,full,reward,input),/RANGE/)
  assert.equal(full.receipts.size,0)
}

import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {Transition,type Catalog,type Frame,type Sight} from '../../src/domain/srd/effects.ts'
import {scheduleDawn,draw,companionEvent,type Bag} from '../../src/domain/srd/bags.ts'
import {resolveSource} from '../../src/domain/srd/registry.ts'

export function verifyBags(c:Catalog,base:Frame,sight:Sight,next:(f:Frame)=>Frame,verified:Map<string,string>,cases:Witnesses){
  const {edition,progression}=c.index
  const expected={
    Gray:'weasel|giant rat|badger|boar|panther|giant badger|dire wolf|giant elk',
    Rust:'rat|owl|mastiff|goat|giant goat|giant boar|lion|brown bear',
    Tan:'jackal|ape|baboon|axe beak|black bear|giant weasel|giant hyena|tiger'}
  function start(color:Bag['color']):Frame{
    return {...base,bags:{kit:{item:progression['bag:item'][0],holder:'a',color,dawn:100,draws:0,companions:[]}}}
  }
  function pull(f:Frame,face:number){
    const roll=draw(c,f,f.revision,'kit','a',[20,0,0],sight)
    assert(roll.kind==='roll')
    assert.deepEqual(roll.sides,[8])
    const result=draw(c,f,f.revision,'kit','a',[20,0,0],sight,{edition,id:roll.id,faces:[face]})
    assert(result.kind==='resolved')
    assert.equal(result.frame.battle.action,false)
    return result
  }
  for(const color of ['Gray','Rust','Tan'] as const){
    const original=start(color)
    for(const [i,name] of expected[color].split('|').entries()){
      const {frame,row}=pull(original,i+1)
      const pet=frame.bags!.kit.companions[0]
      assert.equal(resolveSource(c.index,edition,pet.statblock,c.load).name.toLowerCase(),name)
      assert(pet.hp>0)
      assert.equal(pet.timing,edition==='2014'?'onTurn':'immediatelyAfter')
      assert.equal(original.bags!.kit.draws,0)
      verified.set(row,'draw')
      assert.throws(()=>pull(original,9))
      cases.set(row,{family:'bag',positive:['draw-statblock','turn-order'],negative:['face-above-eight'],
        expected:{color,face:i+1,name}})
    }
  }
  const f=start('Gray')
  assert.throws(()=>pull(f,9))
  assert.throws(()=>draw(c,f,0,'kit','a',[21,0,0],sight))
  assert.throws(()=>draw(c,f,0,'kit','b',[0,0,0],sight))
  const first=pull(f,1).frame
  const {id,timing}=first.bags!.kit.companions[0]
  const command={kind:'command',actor:'a',order:{kind:'next',action:'Dodge'}} as const
  const turn={kind:'turn',actor:'a',timing} as const
  const event=(state:Frame,e:Parameters<typeof companionEvent>[5])=>companionEvent(c,state,state.revision,'kit',id,e)
  const ordered=event(first,command).frame
  assert(!ordered.battle.bonus)
  assert.throws(()=>event(ordered,command))
  assert.throws(()=>event(first,{...command,actor:'b'}))
  const acted=event(ordered,turn)
  assert.deepEqual(acted.order,command.order)
  assert.throws(()=>event(acted.frame,turn),/TIMING/)
  assert.equal(event(next(acted.frame),turn).order?.kind,'nature')
  const general={...command,order:{kind:'standing',directive:'Guard'}} as const
  if(edition==='2024') assert.throws(()=>event(first,general))
  else assert.deepEqual(event(event(first,general).frame,turn).order,general.order)
  const gone=event(first,{kind:'zeroHP'}).frame
  assert.equal(gone.bags!.kit.companions.length,0)
  const third=pull(next(pull(next(gone),2).frame),3).frame
  assert.throws(()=>pull(next(third),4))
  const t=new Transition(c,third,third.revision)
  t.advance(100,false)
  assert.equal(t.frame.bags!.kit.draws,0)
  assert.equal(t.frame.bags!.kit.companions.length,0)
  assert.throws(()=>scheduleDawn(c,third,third.revision,'kit',200))
  const reset=scheduleDawn(c,t.frame,t.frame.revision,'kit',201)
  assert.equal(pull(next(reset),8).frame.bags!.kit.draws,1)
}

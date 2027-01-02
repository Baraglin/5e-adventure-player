import {inspired} from './inspiration.ts'
import type {Witness} from './evidence.ts'
import {controlCone,wakeFromBreath,repel,exhale} from '../../src/domain/srd/area.ts'
import assert from 'node:assert/strict'
import {locomotion,frightfulPresence,recoverPools,Transition,project} from '../../src/domain/srd/effects.ts'
import type {Frame} from '../../src/domain/srd/effects.ts'
import {type CombatSuite} from './combatSuite.ts'

export function verifyAreas({c,lines,verified,cases,fixture}:CombatSuite){
  const {index,edition,modern,get,cond,ready,base,before,sight,b,a,advance,next,permanent}=fixture
  let presences=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(!row.presence) continue
    const text=lines.slice(...row.span).join(' ')
    const [range,dc]=text.match(/\d+/g)!.map(Number)
    const start=structuredClone(base)
    start.units.a.statblock=String(row.data.parent)
    start.units.b.position=[range,0,0]
    const test={advantage:false,disadvantage:false,modifier:dc-10}
    const use=(f:Frame,n?:number,aware=true)=>frightfulPresence(c,f,f.revision,'a',id,
      new Map([['b',{...test,aware,save:n?{edition,id:'event/'+f.revision+'/fear/0',faces:[n]}:undefined}]]))
    assert.throws(()=>use(start,9,false),/PRESENCE_TARGET/)
    assert.equal(use(start).kind,'saves')
    const gift=inspired(c,start,'b','fear/0')
    const resisted=frightfulPresence(c,gift.f,0,'a',id,new Map([['b',{...test,aware:true,
      inspiration:gift.choice,save:{edition,id:'event/0/fear/0',faces:[9]}}]]))
    assert(resisted.kind==='resolved'&&!project(c,resisted.frame,'b').status.has('Frightened'))
    assert(resisted.frame.units.b.effects.some(e=>e.kind==='fearImmunity'))
    const hit=use(start,9),safe=use(start,10)
    assert.equal(hit.kind,'resolved')
    assert.equal(safe.kind,'resolved')
    assert.equal(hit.frame.battle.action,false)
    assert.ok(project(c,hit.frame,'b').status.has('Frightened'))
    assert.equal(use(next(safe.frame)).kind,'resolved')
    const turn=advance(hit.frame,0,true)
    assert.throws(()=>locomotion(c,turn,turn.revision,'b',{kind:'segment',feet:5,
      destination:[range-5,0,0],difficult:false}),/FEAR_MOVEMENT/)
    const repeat=(visible:boolean,faces:number[])=>{
      const tx=new Transition(c,turn,turn.revision)
      tx.advance(6,true,undefined,[],undefined,{fear:new Map([['a',{...test,visible,
        save:{edition,id:tx.id+'/fear-end/0',faces}}]])})
      return tx.frame
    }
    const penalty=text.includes('with disadvantage')
    assert.ok(project(c,repeat(true,penalty?[20,9]:[9]),'b').status.has('Frightened'))
    const saved=repeat(false,[10])
    assert.equal(project(c,saved,'b').status.has('Frightened'),false)
    assert.equal(use(advance(saved,86405)).kind,'resolved')
    assert.equal(use(advance(saved,86406)).kind,'saves')
    assert.equal(project(c,advance(hit.frame,59),'b').status.has('Frightened'),true)
    const expired=advance(next(hit.frame),60)
    assert.equal(project(c,expired,'b').status.has('Frightened'),false)
    assert.equal(use(expired).kind,'resolved')
    assert.equal(use(advance(expired,86460)).kind,'saves')
    start.units.b.position=[range+1,0,0]
    assert.throws(()=>use(start,10),/PRESENCE_TARGET/)
    verified.set(id,'frightfulPresence')
    cases.set(id,{family:'frightfulPresence',positive:['fear-save'],negative:['invalid-target'],expected:'frightfulPresence'})
    presences++
  }
  assert.equal(presences,modern?0:21)
  let breaths=0,repulsions=0,controls=0,slows=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    const modes:Witness[]=[]
    if(row.slowing){
      const text=lines.slice(...row.span).join(' ').split('Slowing Breath. ')[1]
      const [x,y]=text.match(/\d+/g)!.map(Number)
      const dc=modern?x:y,length=modern?y:x
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[length,0,0]
      start.units.b.constitutionSave=dc-10
      const use=(face:number)=>controlCone(c,start,0,'a',id,[1,0,0],sight.clear,
        new Map([['b',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false},
          save:{id:'event/0/save/0',edition,faces:[face]}}]]))
      const hit=use(9),safe=use(10)
      assert.equal(hit.kind,'resolved')
      assert.equal(safe.kind,'resolved')
      assert.equal(project(c,safe.frame,'b').speed,30)
      assert.equal(project(c,hit.frame,'b').speed,15)
      assert.equal(hit.frame.units.a.discharged,modern?undefined:id)
      const own=advance(hit.frame,0,true)
      const tx=()=>new Transition(c,own,own.revision)
      assert.throws(()=>tx().action('b','reaction'),/REACTION/)
      for(const cost of ['action','bonus'] as const){
        const test=tx()
        test.action('b',cost)
        assert.throws(()=>test.action('b',cost==='action'?'bonus':'action'),/SLOWED_ACTION/)
      }
      const attacks=tx()
      attacks.countAttacks('b')
      if(modern){
        attacks.countAttacks('b')
        const end=advance(own,6,true)
        assert.equal(project(c,end,'b').speed,30)
        assert.equal(project(c,end,'b').noReaction,false)
      }else{
        assert.throws(()=>attacks.countAttacks('b'),/SLOWED_ATTACK/)
        assert.throws(()=>tx().countAttacks('b',2),/SLOWED_ATTACK/)
        for(const face of [9,10]){
          const test=tx()
          test.advance(6,true,{edition,id:test.id+'/recharge',faces:[6]},[],undefined,
            {breathSaves:new Map([[0,{edition,id:test.id+'/breath/0',faces:[face]}]])})
          assert.equal(test.view('b').speed,face===9?15:30)
        }
        assert.equal(project(c,advance(own,60),'b').speed,30)
      }
      verified.set(id,'controlCone')
      modes.push({family:'controlCone',positive:['slow',modern?'turn-expiration':'end-save'],negative:['reaction'],expected:{speed:15}})
      slows++
    }
    if(row.controlBreath){
      const text=lines.slice(...row.span).join(' ').split(/(?:Sleep|Paralyzing) Breath\. /).at(-1)!
      const [x,y]=text.match(/\d+/g)!.map(Number)
      const dc=modern?x:y,length=modern?y:x
      const sleep=/unconscious/i.test(text)
      const duration=sleep?Number(/for (\d+) minute/.exec(text)![1])*60:60
      const name=sleep?'Unconscious':'Paralyzed'
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[length,0,0]
      start.units.b.constitutionSave=dc-10
      const use=(face?:number)=>controlCone(c,start,0,'a',id,[1,0,0],sight.clear,
        new Map([['b',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false},
          save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined}]]))
      assert.equal(use().kind,'saves')
      const hit=use(9),safe=use(10)
      assert.equal(hit.kind,'resolved')
      assert.equal(safe.kind,'resolved')
      assert.ok(!project(c,safe.frame,'b').status.incapacitated)
      assert.equal(hit.frame.units.a.discharged,modern?undefined:id)
      assert.equal(hit.frame.battle.action,false)
      assert.equal(project(c,hit.frame,'b').status.has(name),!modern)
      assert.ok(project(c,hit.frame,'b').status.incapacitated)
      const ending=(frame:Frame,face?:number)=>{
        const turn=advance(frame,frame.time,true)
        const tx=new Transition(c,turn,turn.revision)
        const recharge=modern?undefined:{edition,id:tx.id+'/recharge',faces:[6]}
        const breathSaves=face?new Map([[0,{edition,id:tx.id+'/breath/0',faces:[face]}]]):undefined
        tx.advance(frame.time+6,true,recharge,[],undefined,{breathSaves})
        return tx.frame
      }
      if(modern){
        assert.throws(()=>ending(hit.frame),/BREATH_SAVE/)
        assert.ok(!project(c,ending(hit.frame,10),'b').status.incapacitated)
      }
      const affected=modern?ending(hit.frame,9):hit.frame
      assert.ok(project(c,affected,'b').status.has(name))
      const expires=affected.time+duration
      assert.ok(project(c,advance(affected,expires-1),'b').status.has(name))
      assert.ok(!project(c,advance(affected,expires),'b').status.has(name))
      if(sleep){
        const tx=new Transition(c,affected,affected.revision)
        tx.hit('b',0,false)
        assert.ok(tx.view('b').status.has(name))
        tx.hit('b',1,false)
        assert.ok(!tx.view('b').status.has(name))
        assert.ok(tx.view('b').status.has('Prone'))
        const ready=modern?affected:ending(affected)
        const wake=()=>wakeFromBreath(c,ready,ready.revision,'a','b',true)
        if(modern) assert.throws(wake,/WAKE_TARGET/)
        ready.units.b.position=[5,0,0]
        const awake=wake()
        assert.equal(awake.battle.action,false)
        assert.ok(!project(c,awake,'b').status.has(name))
        assert.ok(project(c,awake,'b').status.has('Prone'))
      }else{
        assert.ok(project(c,ending(affected,9),'b').status.has(name))
        assert.ok(!project(c,ending(affected,10),'b').status.has(name))
        if(!modern) assert.ok(project(c,ending(affected),'b').status.has(name))
      }
      start.units.b.position=[length+1,0,0]
      assert.throws(()=>use(9),/RESPONSES/)
      verified.set(id,'controlCone')
      modes.push({family:'controlCone',positive:['incapacitate'],negative:['successful-save', 'missing-response'],expected:name})
      controls++
    }
    if(row.repulsion){
      const text=lines.slice(...row.span).join(' ').split('Repulsion Breath. ')[1]
      const [a,b,feet]=text.match(/\d+/g)!.map(Number)
      const dc=modern?a:b,length=modern?b:a
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[length,0,0]
      const use=(face?:number,amount=feet,block=false)=>repel(c,start,0,'a',id,[1,0,0],{
        clear:sight.clear,push:()=>({feet:amount,path:block?
          {kind:'ruling',reference:'wall',destination:[length+1,0,0]}:{kind:'clear'}})},
        new Map([['b',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false},
          save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined}]]))
      assert.equal(use().kind,'saves')
      assert.throws(()=>use(9,feet+1))
      const pushed=use(9),saved=use(10),blocked=use(9,feet,true)
      assert.equal(pushed.kind,'resolved')
      assert.equal(saved.kind,'resolved')
      assert.equal(blocked.kind,'resolved')
      assert.equal(blocked.rulings[0].reference,'wall')
      assert.equal(blocked.frame.units.b.position[0],length+1)
      assert.equal(pushed.frame.units.b.position[0],length+feet)
      assert.equal(saved.frame.units.b.position[0],length)
      assert.equal(project(c,pushed.frame,'b').status.has('Prone'),modern)
      assert.equal(project(c,saved.frame,'b').status.has('Prone'),false)
      assert.equal(pushed.frame.battle.action,false)
      assert.equal(pushed.frame.units.a.discharged,modern?undefined:id)
      if(modern){
        const stationary=use(9,0)
        assert.equal(stationary.kind,'resolved')
        assert.equal(stationary.frame.units.b.position[0],length)
        assert.ok(project(c,stationary.frame,'b').status.has('Prone'))
      }else{
        assert.throws(()=>use(9,0))
        assert.throws(()=>exhale(c,pushed.frame,1,'a',id,[1,0,0],sight.clear,new Map()),/BREATH/)
      }
      start.units.b.position=[length+1,0,0]
      assert.throws(()=>use(9),/RESPONSES/)
      verified.set(id,'repel')
      modes.push({family:'repel',positive:['clear-push', 'blocked-push'],negative:['excess-distance', 'missing-response'],expected:{feet,prone:modern}})
      repulsions++
    }
    if(!row.breath){
      if(modes.length){
        assert.equal(modes.length,1)
        cases.set(id,modes[0])
      }
      continue
    }
    const text=lines.slice(...row.span).join(' ')
    const numbers=text.split('). ').slice(1).join(' ').match(/\d+/g)!.map(Number)
    const dc=Number(text.split('DC ')[1].match(/^\d+/)![0])
    const [count,sides]=text.match(/(\d+)d(\d+)/)!.slice(1).map(Number)
    const length=numbers[modern?1:0]
    const line=/\bline\b/i.test(text)
    const width=line?numbers[modern?2:1]:null
    assert.deepEqual([row.breath.dc,row.breath.length,row.breath.width,row.breath.count,row.breath.sides],
      [dc,length,width,count,sides])
    assert.equal(row.breath.ability,text.includes('Dexterity')?'Dex':'Con')
    assert.ok(text.toLowerCase().replaceAll('- ','').includes(row.breath.damage.toLowerCase()+' damage'))
    const start=structuredClone(base)
    start.units.a.statblock=String(row.data.parent)
    start.units.b.position=[length,(width??length)/2,0]
    start.units.b.health.hp=800
    const response={modifier:dc-10,cover:0 as const,advantage:false,disadvantage:false,
      defenses:{resistant:false,immune:false,vulnerable:false}}
    const use=(face?:number,roll=false,submerged=false)=>exhale(c,start,0,'a',id,[1,0,0],sight.clear,
      new Map([['b',{...response,submerged,save:face?{edition,id:'event/0/save/0',faces:[face]}:undefined}]]),
      roll?{edition,id:'event/0/damage',faces:Array(count).fill(sides)}:undefined)
    const granted=inspired(c,start,'b','save/0')
    const aided=exhale(c,granted.f,0,'a',id,[1,0,0],sight.clear,
      new Map([['b',{...response,submerged:false,inspiration:granted.choice,
        save:{edition,id:'event/0/save/0',faces:[9]}}]]),
      {edition,id:'event/0/damage',faces:Array(count).fill(sides)})
    assert(aided.kind==='resolved')
    assert.equal(aided.frame.units.b.health.hp,800-Math.floor(count*sides/2))
    assert(!aided.frame.units.b.effects.some(e=>e.kind==='inspiration'))
    assert.equal(use().kind,'saves')
    assert.equal(use(9).kind,'damage')
    for(const n of [9,10]){
      const done=use(n,true)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,800-Math.floor(count*sides/(n===9?1:2)))
      assert.equal(done.frame.battle.action,false)
      if(row.breath.damage==='Fire'){
        const wet=use(n,true,true)
        assert.equal(wet.kind,'resolved')
        const amount=800-done.frame.units.b.health.hp
        assert.equal(wet.frame.units.b.health.hp,800-(text.includes('underwater')?amount:Math.floor(amount/2)))
      }
      const slowed=n===9&&text.includes('Speed decreases')
      assert.equal(project(c,done.frame,'b').speed,slowed?20:30)
      for(const rest of ['short','long'] as const){
        assert.equal(recoverPools(c,done.frame,1,'a',rest).units.a.discharged,undefined)
        assert.equal(done.frame.units.a.discharged,id)
      }
      const other=advance(done.frame,0,true)
      const threshold=text.includes('(Recharge 6)')?6:5
      for(const face of [4,5,6]){
        const tx=new Transition(c,other,2)
        tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
        assert.equal(tx.get('a').discharged,face<threshold?id:undefined)
        if(slowed){
          assert.equal(project(c,tx.frame,'b').speed,20)
          assert.equal(project(c,advance(tx.frame,6,true),'b').speed,30)
        }
        const retry=()=>exhale(c,tx.frame,3,'a',id,[-1,0,0],sight.clear,new Map())
        if(face<threshold) assert.throws(retry,/BREATH/)
        else assert.equal(retry().kind,'resolved')
      }
    }
    start.units.b.position=[length,(width??length)/2+1,0]
    assert.throws(()=>use(),/RESPONSES/)
    if(row.name.startsWith('Acid Spray')){
      start.units.b.position=[5,0,0]
      start.units.b.effects.push({kind:'condition',owner:'a',source:id,id:cond('Grappled'),until:{kind:'permanent'},
        hold:{key:'jaw',reach:5,dc:13}})
      if(modern) assert.equal(use().kind,'saves')
      else assert.throws(()=>use(),/GRAPPLING/)
    }
    verified.set(id,'exhale')
    modes.push({family:'breath',positive:['failed-save','half-on-save','rest-and-recharge'],
      negative:['missing-response','before-recharge'],expected:{count,sides,threshold:text.includes('(Recharge 6)')?6:5}})
    if(modes.length===1) cases.set(id,modes[0])
    else{
      assert(!modern&&modes.length===2)
      cases.set(id,{family:'breath-options',
        positive:modes.flatMap(m=>m.positive.map(k=>m.family+'/'+k)),
        negative:modes.flatMap(m=>m.negative.map(k=>m.family+'/'+k)),
        expected:Object.fromEntries(modes.map(m=>[m.family,m.expected]))})
    }
    breaths++
  }
  assert.equal(repulsions,4)
  assert.equal(slows,4)
  assert.equal(controls,8)
  assert.equal(breaths,modern?50:47)
}

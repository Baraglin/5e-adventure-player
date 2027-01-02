import {inspired} from './inspiration.ts'
import {holyBurst,controlCone,repel,exhale} from '../../src/domain/srd/area.ts'
import assert from 'node:assert/strict'
import {burnObject,checkDestination,nextAttack,endHold,locomotion,frightfulPresence,recoverPools,teleport,consume,creatureAttack,Transition,project} from '../../src/domain/srd/effects.ts'
import type {Frame} from '../../src/domain/srd/effects.ts'
import {type CombatSuite,attackFixture} from './combatSuite.ts'

export function verifySequences({c,lines,maxima,verified,cases,fixture}:CombatSuite){
  const {shield,index,edition,modern,get,spell,names,base,sight,cmd,b,a,run,advance,next,permanent}=fixture
  const {defenses,source,move}=attackFixture()
  let interrupted=false
  function* attackPaths(){
    for(const id of index.category.creaturePart){
      const row=get(id)
      if(!row.multi&&!row.strike) continue
      const slots=row.multi??[id]
      // Exercise every ordering, including repetition of the same selected strike.
      const paths=slots.reduce<string[][]>((paths,slot)=>paths.flatMap(path=>
        (typeof slot==='string'?[slot]:slot).map(action=>[...path,action])),[[]])
      if(row.humanoidOrHybrid){
        for(const sequence of paths) if(get(sequence[1]).strike?.lycanthropy) yield {id,row,sequence:[...sequence].reverse()}
      }
      if(row.repeatForms){
        for(const sequence of paths) if(new Set(sequence).size===1) yield {id,row,sequence}
        continue
      }
      if(row.meleeSequence==='distinct'){
        for(const sequence of paths) if(new Set(sequence).size===sequence.length) yield {id,row,sequence}
        continue
      }
      if(row.followOnHit){
        assert.equal(get(row.followOnHit).name,'Beak')
        assert.equal(get(paths[0][0]).name,'Tentacles')
        assert(index.dependencies[id].includes(row.followOnHit)&&index.reverse[row.followOnHit].includes(id))
        paths[0].push(row.followOnHit)
      }
      if(row.extraBlade) paths.push([...paths[0],row.extraBlade])
      if(row.alternateSeries){
        const action=row.alternateSeries[0]
        if(get(action).holyBurst){
          assert.deepEqual(row.alternateSeries,[action,action])
          const initial=structuredClone(base)
          initial.units.a.statblock=String(row.data.parent)
          initial.units.b.health.hp=800
          initial.units.b.position=[5,0,0]
          const burst=(f:Frame,start?:string,face?:number)=>holyBurst(c,f,f.revision,'a',action,[5,0,0],
            {...sight,enemy:()=>true},new Map([['b',{modifier:0,advantage:false,disadvantage:false,cover:0,
              defenses:{resistant:false,immune:false,vulnerable:false},
              save:face?{edition,id:'event/'+f.revision+'/save/0',faces:[face]}:undefined}]]),
            {edition,id:'event/'+f.revision+'/damage',faces:[6,6,6,6,6,6,6]},start)
          assert.equal(burst(initial,id).kind,'saves')
          assert(initial.battle.action&&!initial.series)
          const first=burst(initial,id,19)
          assert.equal(first.kind,'resolved')
          assert.equal(first.frame.units.b.health.hp,758)
          assert.deepEqual(first.frame.series?.remaining,[action])
          assert.throws(()=>creatureAttack(c,first.frame,1,sight,{...move,action:paths[0][0]}),/BINDING/)
          assert.throws(()=>burst(first.frame,id,20),/SERIES/)
          const last=burst(first.frame,undefined,20)
          assert.equal(last.kind,'resolved')
          assert.equal(last.frame.units.b.health.hp,737)
          assert(!last.frame.series&&!last.frame.battle.action)
          assert.throws(()=>burst(last.frame,undefined,20),/ACTION/)
        }else paths.push(row.alternateSeries)
      }
      for(const sequence of paths) yield {id,row,sequence}
    }
  }
  let hiddenAttacks=0
  let swaps=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(!row.breathSwap) continue
    swaps++
    const {action,eligible,cost}=row.breathSwap
    const breath=get(action)
    const printed=lines.slice(...row.span).join(' ').replaceAll('- ','')
    const fire=printed.toLowerCase().includes('fire breath')
    assert(printed.toLowerCase().includes(breath.name.split(' (')[0].toLowerCase()))
    assert.equal(cost,printed.includes('replace two attacks')?2:1)
    assert.deepEqual(eligible.map(k=>get(k).name),fire?modern?['Claw']:['Bite','Horns']:['Rend'])
    assert(index.dependencies[id].includes(action)&&index.reverse[action].includes(id))
    for(const replace of eligible){
      const initial=structuredClone(base)
      initial.units.a.statblock=String(row.data.parent)
      initial.units.b.position=[2,0,0]
      initial.units.b.health.hp=800
      function use(f:Frame,first:boolean,roll=true,key=replace){
        const choice={start:first?id:undefined,replace:key}
        const save=roll?{edition,id:'event/'+f.revision+'/save/0',faces:[1]}:undefined
        const responses=new Map([['b',{modifier:0,advantage:false,disadvantage:false,cover:0 as const,
          defenses:{immune:false,vulnerable:false,resistant:false},save}]])
        if(breath.breath) return exhale(c,f,f.revision,'a',action,[1,0,0],sight.clear,responses,
          roll?{edition,id:'event/'+f.revision+'/damage',faces:Array(breath.breath.count).fill(1)}:undefined,choice)
        if(breath.repulsion) return repel(c,f,f.revision,'a',action,[1,0,0],{clear:sight.clear,
          push:()=>({feet:1,path:{kind:'clear'}})},responses,choice)
        return controlCone(c,f,f.revision,'a',action,[1,0,0],sight.clear,responses,choice)
      }
      assert.equal(use(initial,true,false).kind,'saves')
      assert(initial.battle.action&&!initial.series)
      assert.throws(()=>use(initial,true,true,action),/BREATH_SWAP/)
      const done=use(initial,true)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.series?.remaining.length,3-cost)
      assert(!done.frame.battle.action)
      assert.throws(()=>use(done.frame,false),/BREATH/)
      if(fire) assert.equal(done.frame.units.a.discharged,action)
      const attacks=(row.multi as string[]).slice()
      for(let j=0;j<cost;j++) attacks.splice(attacks.indexOf(replace),1)
      assert.deepEqual(done.frame.series?.remaining,attacks)
      let frame=initial
      for(const [step,key] of attacks.entries()){
        const miss=creatureAttack(c,frame,frame.revision,sight,{...move,start:step?undefined:id,action:key},
          {attack:{edition,id:'event/0/'+step+'/attack',faces:[1]}})
        assert.equal(miss.kind,'miss')
        frame=miss.frame
      }
      const last=use(frame,false)
      assert.equal(last.kind,'resolved')
      assert(!last.frame.series&&!last.frame.battle.action)
    }
  }
  assert.equal(swaps,modern?5:1)
  for(const {id,row,sequence} of attackPaths()){
    let state=structuredClone(base)
    state.units.a.statblock=String(row.data.parent)
    if(get(String(row.data.parent)).creature!.traits.bloodied) state.units.a.health.hp=401
    state.units.a.form=row.humanoidOrHybrid||row.repeatForms?'Hybrid':row.strike?.forms?.[0]
    state.units.b.size='Medium'
    state.units.a.size='Large'
    state.units.b.armor=1
    state.units.b.health.hp=800
    state.units.b.position=[0,0,0]
    if(row.strikeSwap){
      const action=row.strikeSwap.action
      const flying=lines.slice(...row.span).join(' ').includes('While flying')
      assert.equal(get(action).name,flying?'Claws':'Bite')
      assert(index.dependencies[id].includes(action)&&index.reverse[action].includes(id))
      for(const replace of new Set(sequence)){
        const substitute={replace}
        const world={...sight,flying:()=>flying}
        const cmd={...move,action,start:id,substitute}
        if(flying) assert.throws(()=>creatureAttack(c,state,0,sight,cmd),/STRIKE_SWAP/)
        assert.throws(()=>creatureAttack(c,state,0,world,{...cmd,substitute:{replace:id}}),/BINDING/)
        const attack={edition,id:'event/0/0/attack',faces:[15]}
        const damage=(flying?[[8,8]]:[[4],[8,8]]).map((faces,j)=>({edition,id:'event/0/0/damage/'+j,faces}))
        const hit=creatureAttack(c,state,0,world,cmd,{attack,damage})
        assert.equal(hit.kind,'hit')
        assert.equal(hit.frame.units.b.health.hp,780)
        const rest=sequence.slice()
        rest.splice(rest.indexOf(replace),1)
        assert.deepEqual(hit.frame.series?.remaining,rest)
        assert.throws(()=>creatureAttack(c,hit.frame,1,sight,{...cmd,start:undefined}),/STRIKE_SWAP/)
        const miss=creatureAttack(c,state,0,world,cmd,{attack:{...attack,faces:[1]}})
        assert.equal(miss.kind,'miss')
        assert.deepEqual(miss.frame.series?.remaining,rest)
        assert(!miss.frame.series?.strikeSwap)
        const grant=inspired(c,state,'a','0/attack')
        const armor=get(action).strike!.modifier+15
        grant.f.units.b.armor=armor
        const boosted=creatureAttack(c,grant.f,0,world,{...cmd,inspiration:grant.choice},
          {attack:{...attack,faces:[14]},damage})
        assert.equal(boosted.kind,'hit')
        assert.deepEqual(boosted.frame.series?.remaining,rest)
        assert(!boosted.frame.units.a.effects.some(e=>e.kind==='inspiration'))
        assert(state.battle.action&&!state.series)
      }
    }
    if(row.multi&&(row.differentTargets||get(sequence[0]).strike?.grapple?.exclusion==='tail'||sequence.some(key=>get(key).strike?.excludesOwnGrapple))){
      state.units.c=structuredClone(state.units.b)
      state.battle.actors.push({...state.battle.actors[1],id:'c'})
    }
    if(row.openingPresence){
      const fear=row.openingPresence
      assert.deepEqual(sequence.map(key=>get(key).name),['Bite','Claw','Claw'])
      assert.ok(index.dependencies[id].includes(fear))
      assert.throws(()=>frightfulPresence(c,state,0,'a',fear,new Map(),sequence[0]),/PRESENCE_SERIES/)
      const opened=frightfulPresence(c,state,0,'a',fear,new Map([['b',{aware:true,modifier:0,
        advantage:false,disadvantage:false,save:{edition,id:'event/0/fear/0',faces:[1]}}]]),id)
      assert.equal(opened.kind,'resolved')
      assert.equal(opened.frame.battle.action,false)
      assert.ok(project(c,opened.frame,'b').status.has('Frightened'))
      let active=opened.frame
      for(const [step,action] of sequence.entries()){
        const strike=get(action).strike!
        const result=creatureAttack(c,active,active.revision,sight,{...move,action},{
          attack:{edition,id:'event/0/'+step+'/attack',faces:[15]},
          damage:strike.components.filter(v=>v.dice).map((v,i)=>({edition,id:'event/0/'+step+'/damage/'+i,
            faces:Array(v.dice!.count).fill(v.dice!.sides)}))})
        assert.equal(result.kind,'hit')
        assert.equal(result.frame.units.b.health.hp,active.units.b.health.hp-maxima.get(action)!)
        active=result.frame
      }
      assert.equal(active.series,undefined)
    }
    for(const [i,action] of sequence.entries()){
      const spec=get(action).strike!
      if(row.followOnHit){
        if(!i){
          const miss=creatureAttack(c,state,i,sight,{...move,start:id,action},{attack:{edition,id:'event/0/0/attack',faces:[1]}})
          assert.equal(miss.kind,'miss')
          assert(!miss.frame.series)
          assert.throws(()=>creatureAttack(c,state,i,sight,{...move,start:id,action:row.followOnHit!}),/BINDING/)
        }else assert.throws(()=>creatureAttack(c,state,i,sight,{...move,action,target:'a'}),/FOLLOW_TARGET/)
      }
      if(i===1&&state.units.c&&get(action).name==='Tail'){
        assert.throws(()=>creatureAttack(c,state,i,sight,{...move,action}),row.differentTargets?/SAME_TARGET/:/HELD_TARGET/)
        const attack={edition,id:'event/0/1/attack',faces:[15]}
        const damage=spec.components.filter(x=>x.dice).map((x,j)=>({edition,id:'event/0/1/damage/'+j,
          faces:Array(x.dice!.count).fill(x.dice!.sides)}))
        if(!modern) state.units.c.strengthSave=0
        const separate=creatureAttack(c,state,i,sight,{...move,action,target:'c'},{attack,damage,
          save:modern||row.differentTargets?undefined:{edition,id:'event/1/strength',faces:[15]}})
        assert.equal(separate.kind,'hit')
        if(!modern) assert.equal(project(c,separate.frame,'c').status.has('Prone'),!row.differentTargets)
        assert.equal(separate.frame.units.c.health.hp,800-maxima.get(action)!)
        assert.equal(separate.frame.units.b.health.hp,state.units.b.health.hp)
        assert.equal(separate.frame.series,undefined)
        state=separate.frame
        continue
      }
      if(spec.diminished) state.units.a.health.hp=401
      if(spec.requiresProne) state.units.b.effects.push({kind:'condition',owner:'a',source:action,
        id:spec.requiresProne,until:{kind:'permanent'}})
      const start=i===0?id:undefined
      const prone=project(c,state,'b').status.has('Prone')||project(c,state,'b').status.has('Restrained')
      const status=project(c,state,'b').status
      const critical=status.has('Paralyzed')
      const frenzy=get(String(row.data.parent)).creature!.traits.frenzy
      const woundedTarget=state.units.b.health.hp<800
      const priorRapier=modern&&i>0&&get(sequence[i-1]).name==='Rapier'&&get(String(row.data.parent)).name.startsWith('Pirate')
      const attack={edition,id:'event/0/'+i+'/attack',faces:priorRapier||prone||critical||status.has('Blinded')||spec.openingRound||spec.advantageAgainstWounded&&woundedTarget||frenzy&&woundedTarget&&(modern||spec.reach)?[15,2]:[15]}
      const ordinary=spec.components.filter(x=>x.dice).map((x,j)=>({edition,id:'event/0/'+i+'/damage/'+j,
        faces:Array(x.dice!.count).fill(x.dice!.sides)}))
      const damage=critical?ordinary.map(d=>({...d,faces:d.faces.concat(d.faces)})):ordinary.slice()
      const baseDamage=maxima.get(action)!
      const enhancedBite=modern&&prone&&get(action).name==='Bite'&&get(String(row.data.parent)).name==='Chimera'
      if(enhancedBite) damage[0]={...damage[0],faces:[6,6,6,6]}
      const expected=baseDamage+(enhancedBite?12:0)+(critical?ordinary.flatMap(d=>d.faces).reduce((a,b)=>a+b,0):0)
      assert.ok(Number.isInteger(expected))
      const rangedSeries=row.meleeSequence==='alternative'&&sequence===row.alternateSeries
      const dualBlade=!!row.extraBlade&&sequence.length===3
      const checks=(n:number,step=i)=>({
        active:{advantage:false,disadvantage:false,evidence:{edition,id:'event/'+step+'/initiator',faces:[n]}},
        passive:{advantage:false,disadvantage:false,modifier:0,evidence:{edition,id:'event/'+step+'/opponent',faces:[14]}}})
      const swing={...move,pull:spec.displacement?.strengthContest?checks(10):undefined,...(dualBlade&&i===0?{blade:{drawn:true,use:true}}:{}),...(spec.displacement?{displacement:{to:state.units.b.position,blocked:true}}:{}),energy:spec.energyChoice?'Lightning' as const:undefined,action,start,ranged:!rangedSeries&&(spec.reach||!spec.range)?undefined:{threatened:false}}
      if(!modern&&!row.multi&&get(String(row.data.parent)).name==='Goblin'&&spec.reach){
        const staged=structuredClone(state)
        staged.units.a.concealed={total:19,observers:['b']}
        const request=creatureAttack(c,staged,0,sight,swing)
        assert(request.kind==='attack'&&'select' in request.roll&&request.roll.select==='higher')
        const miss=creatureAttack(c,staged,0,sight,swing,{attack:{...attack,faces:[1,1]}})
        assert(miss.kind==='miss'&&!miss.frame.units.a.concealed)
        assert(staged.units.a.concealed)
        const hot=structuredClone(state)
        hot.units.b.statblock=index.names.azer.find(k=>!!get(k).creature)!
        const strike=creatureAttack(c,hot,0,sight,swing,{attack,damage})
        assert(strike.kind==='hit')
        assert.deepEqual(strike.frame.contact,{source:'b',target:'a'})
        assert.throws(()=>advance(strike.frame,0),/CONTACT_PENDING/)
        hiddenAttacks++
      }
      if(row.meleeSequence==='distinct'&&i===1)
        assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,action:sequence[0]}),/ACTION_BINDING/)
      if(spec.range&&spec.reach&&row.meleeSequence){
        if(i||row.meleeSequence!=='alternative')
          assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,ranged:rangedSeries?undefined:{threatened:false}}),/ACTION_BINDING/)
      }else if(spec.range&&spec.reach){
        const thrown=spec.rangedDamage?[{...damage[0],faces:[6]}]:damage
        const shot=creatureAttack(c,state,i,sight,{...swing,ranged:{threatened:false}},{attack,damage:thrown})
        assert.equal(shot.kind,'hit')
        assert.equal(shot.frame.units.b.health.hp,state.units.b.health.hp-(spec.rangedDamage?8:expected))
      }
      if(i===1&&row.alternateSeries){
        const forbidden=sequence===row.alternateSeries?row.multi!.flat()[0]:row.alternateSeries[0]
        assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,action:forbidden,displacement:undefined,ranged:row.meleeSequence==='alternative'?(rangedSeries?undefined:{threatened:false}):swing.ranged}),/BINDING/)
      }
      const hp=state.units.b.health.hp
      assert.equal(creatureAttack(c,state,i,sight,swing).kind,'attack')
      const venom=spec.venom
      const poison=spec.poisonRider?{poisonSave:{edition,id:attack.id.replace('/attack','/poison-save'),faces:[1]}}:venom?{poisonSave:{edition,id:attack.id.replace('/attack','/poison-save'),faces:[venom.dc-1]},
        poisonDamage:{edition,id:attack.id.replace('/attack','/poison-damage'),faces:Array(venom.count).fill(venom.sides)}}:{}
      const proof={attack,damage,...poison}
      if(get(String(row.data.parent)).creature!.traits.bloodied&&!row.multi){
        const hurt=structuredClone(state)
        hurt.units.a.health.hp=400
        const boosted=creatureAttack(c,hurt,i,sight,swing,{...proof,attack:{...attack,faces:[1,15]}})
        assert.equal(boosted.kind,'hit')
        assert.equal(boosted.frame.units.b.health.hp,hp-expected)
      }
      if(spec.alternateDamage&&!row.multi){
        const text=lines.slice(...row.span).join(' ')
        const bird=text.includes('Bloodied')
        const plus=text.includes(', plus ')
        for(const criticalHit of [false,true]){
          const repeat=criticalHit?2:1
          const trial=structuredClone(state)
          if(bird) trial.units.b.health.hp=400
          const boosted=bird?[[8]]:plus?[ordinary[0].faces,[4]]:[[6,6,6,6]]
          const dice=boosted.map((faces,j)=>({edition,id:'event/0/0/damage/'+j,faces:criticalHit?[...faces,...faces]:faces}))
          const face=criticalHit?20:15
          const out=creatureAttack(c,trial,0,sight,{...swing,advantage:!bird},{
            attack:{...attack,faces:bird?[face]:[1,face]},damage:dice})
          assert.equal(out.kind,'hit')
          const amount=bird?8*repeat+2:plus?(ordinary[0].faces[0]+4)*repeat+2:24*repeat+4
          assert.equal(out.frame.units.b.health.hp,trial.units.b.health.hp-amount)
        }
        const plain=creatureAttack(c,state,i,sight,{...swing,advantage:true,disadvantage:true},proof)
        assert.equal(plain.kind,'hit')
        assert.equal(plain.frame.units.b.health.hp,hp-expected)
      }
      if(spec.recharge===6){
        const shot=creatureAttack(c,state,i,sight,swing,proof)
        assert.equal(shot.kind,'hit')
        assert.equal(shot.frame.units.a.discharged,action)
        const other=advance(shot.frame,0,true)
        for(const face of [5,6]){
          const tx=new Transition(c,other,2)
          tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
          assert.equal(tx.get('a').discharged,face===5?action:undefined)
        }
      }
      if(spec.twoHanded&&(rangedSeries||dualBlade)) assert.throws(()=>creatureAttack(c,state,i,sight,{...swing,twoHanded:true},proof),/GRIP/)
      if(spec.twoHanded&&!rangedSeries&&!dualBlade){
        const alternate=spec.twoHanded.dice!
        const both=creatureAttack(c,state,i,sight,{...swing,twoHanded:true},{attack,
          damage:[{...damage[0],faces:Array(alternate.count).fill(alternate.sides)},...damage.slice(1)]})
        assert.equal(both.kind,'hit')
        assert.equal(both.frame.units.b.health.hp,hp-expected-2*alternate.count)
        assert.equal(both.frame.battle.action,false)
        assert.throws(()=>creatureAttack(c,state,i,sight,swing,{attack,
          damage:[{...damage[0],faces:[alternate.sides]},...damage.slice(1)]}))
      }
      if(venom){
        assert.equal(creatureAttack(c,state,i,sight,swing,{attack,damage}).kind,'damage')
        const saved=creatureAttack(c,state,i,sight,swing,{...proof,
          poisonDamage:venom.negate?undefined:poison.poisonDamage,poisonSave:{...poison.poisonSave!,faces:[venom.dc]}})
        assert.equal(saved.kind,'hit')
        assert.equal(saved.frame.units.b.health.hp,hp-expected+venom.count*venom.sides/(venom.negate?1:2))
      }
      if(get(action).name==='Tail Spike'&&!row.multi){
        const shot=structuredClone(state)
        shot.units.a.spikesSpent=23
        const missed=creatureAttack(c,shot,0,sight,swing,{attack:{...attack,faces:[1]}})
        assert.equal(missed.kind,'miss')
        assert.equal(shot.units.a.spikesSpent,23)
        if(modern){
          assert.equal(missed.frame.units.a.spikesSpent,23)
          assert.equal(spec.spikes,undefined)
        }else{
          assert.equal(missed.frame.units.a.spikesSpent,24)
          const empty=next(missed.frame)
          const short=recoverPools(c,empty,empty.revision,'a','short')
          assert.throws(()=>creatureAttack(c,short,short.revision,sight,swing),/NO_SPIKES/)
          const full=recoverPools(c,empty,empty.revision,'a','long')
          assert.equal(creatureAttack(c,full,full.revision,sight,swing).kind,'attack')
          assert.equal(full.units.a.spikesSpent,undefined)
          cases.set(spec.spikes!.source,{family:'regrow',positive:['long-rest'],negative:['short-rest'],expected:24})
          verified.set(spec.spikes!.source,'recoverPools')
        }
      }
      if(spec.charge&&!spec.charge.legacy&&!row.multi){
        const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
        const feet=parseInt(text.split(' moved ')[1])
        const extra=/extra (\d+) \((\d+)d(\d+)\)/.exec(text)
        const replacement=/, or \d+ \((\d+)d(\d+)(?: \+ (\d+))?\)/.exec(text)
        const added=extra?Array(Number(extra[2])).fill(Number(extra[3])):[]
        const special=replacement?Array(Number(replacement[1])).fill(Number(replacement[2])):[...(damage[0]?.faces??[]),...added]
        const amount=replacement?special.length*Number(replacement[2])+Number(replacement[3]??0):
          expected+added.reduce((a,b)=>a+b,0)
        const run=(length:number,eligible:boolean,side=false,large=false)=>{
          const f=structuredClone(state)
          f.units.a.position=[-length-1,0,0]
          f.units.b.size=large?'Gargantuan':'Medium'
          const step=(frame:Frame,x:number,n:number)=>locomotion(c,frame,frame.revision,'a',
            {kind:'segment',feet:n,destination:[x,0,0],difficult:false})
          const mid=step(f,-length+4,5)
          const end=step(mid,-1,length-5)
          if(side) end.units.b.position=[-1,1,0]
          const followBite=eligible&&text.includes('one Bite attack')
          const result=creatureAttack(c,end,2,sight,{...swing,followBite},{attack:{...attack,id:'event/2/0/attack'},
            damage:(eligible?[{faces:special},...damage.slice(1)]:damage).map((d,j)=>({edition,id:'event/2/0/damage/'+j,faces:d.faces}))})
          assert.equal(result.kind,'hit')
          assert.equal(result.frame.units.b.health.hp,hp-(eligible?amount:expected))
          assert.equal(project(c,result.frame,'b').status.has('Prone'),eligible&&!!spec.prone)
          assert.equal(result.frame.run,undefined)
          if(followBite){
            const bite=spec.followBite!
            assert.equal(get(bite).name,'Bite')
            assert.deepEqual(result.frame.series?.remaining,[bite])
            assert.throws(()=>creatureAttack(c,result.frame,3,sight,{...move,action:bite,target:'a'}),/FOLLOW_TARGET/)
            const finish=creatureAttack(c,result.frame,3,sight,{...move,action:bite},{
              attack:{edition,id:'event/2/1/attack',faces:[1,15]},
              damage:[{edition,id:'event/2/1/damage/0',faces:[10,10]}]})
            assert.equal(finish.kind,'hit')
            assert.equal(finish.frame.units.b.health.hp,hp-amount-24)
            assert.equal(finish.frame.series,undefined)
          }
          if(text.includes('Recharge')){
            assert.equal(result.frame.units.a.discharged,id)
            const other=advance(result.frame,0,true)
            for(const face of [4,5,6]){
              const tx=new Transition(c,other,4)
              tx.advance(6,true,{edition,id:'event/4/recharge',faces:[face]})
              if(face===4) assert.throws(()=>creatureAttack(c,tx.frame,5,sight,swing),/RECHARGE/)
              else assert.equal(creatureAttack(c,tx.frame,5,sight,swing).kind,'attack')
            }
          }
        }
        run(feet,true)
        run(feet-1,false)
        run(feet,false,true)
        if(spec.prone) run(feet,false,false,true)
      }
      if(spec.formDamage){
        const smaller=get(action).name==='Glaive'
        const die=smaller?10:get(action).name==='Javelin'?6:8
        const shifted=structuredClone(state)
        shifted.units.a.size='Medium'
        const alt=creatureAttack(c,shifted,i,{...sight,enlarged:()=>true},swing,{attack,
          damage:[{...damage[0],faces:smaller?[die]:[die,die]}]})
        assert.equal(alt.kind,'hit')
        assert.equal(alt.frame.units.b.health.hp,hp-(smaller?14:2*die+2))
        assert.equal(shifted.units.b.health.hp,hp)
      }
      if(spec.displacement?.onFailedSave&&!row.multi){
        const away=structuredClone(state)
        away.units.b.position=[1,0,0]
        away.units.b.strengthSave=0
        const go=(x:number,face:number)=>creatureAttack(c,away,0,sight,
          {...swing,displacement:{to:[x,0,0],blocked:false}},
          {...proof,save:{edition,id:'event/0/strength',faces:[face]}})
        for(const [x,face,end] of [[11,19,11],[11,20,1],[1,19,1]]){
          const hit=go(x,face)
          assert.equal(hit.kind,'hit')
          assert.deepEqual(hit.frame.units.b.position,[end,0,0])
          assert.equal(project(c,hit.frame,'b').status.has('Prone'),face<20)
        }
        assert.throws(()=>go(12,19),/DISPLACEMENT/)
        assert.throws(()=>go(0,19),/DISPLACEMENT/)
        assert.deepEqual(away.units.b.position,[1,0,0])
      }else if(spec.displacement?.strengthContest&&!row.multi){
        const away=structuredClone(state)
        away.units.b.position=[20,0,0]
        const hook={...swing,ranged:{threatened:false},displacement:{to:[0,0,0] as const,blocked:false}}
        const tug=(n:number)=>creatureAttack(c,away,0,sight,{...hook,pull:checks(n)},proof)
        for(const n of [9,10,11]){
          const done=tug(n)
          assert.equal(done.kind,'hit')
          assert.equal(done.frame.units.b.health.hp,784)
          assert.deepEqual(done.frame.units.b.position,[n>10?0:20,0,0])
        }
        const pending=checks(11)
        assert.equal(creatureAttack(c,away,0,sight,{...hook,pull:{...pending,
          active:{...pending.active,evidence:undefined}}},proof).kind,'roll')
        assert.deepEqual(away.units.b.position,[20,0,0])
        away.units.b.size='Gargantuan'
        const giant=creatureAttack(c,away,0,sight,{...hook,pull:undefined},proof)
        assert.equal(giant.kind,'hit')
        assert.deepEqual(giant.frame.units.b.position,[20,0,0])
      }else if(spec.displacement&&!row.multi){
        const pull=['Charged Tendril','Harpoon','Flame Whip'].includes(get(action).name)
        const away=structuredClone(state)
        const start=pull?5:1
        away.units.b.position=[start,0,0]
        const go=(x:number,y=0)=>creatureAttack(c,away,0,sight,{...swing,displacement:{to:[x,y,0],blocked:false}},proof)
        const x=pull?0:11
        const shifted=go(x)
        assert.equal(shifted.kind,'hit')
        assert.deepEqual(shifted.frame.units.b.position,[x,0,0])
        assert.deepEqual(away.units.b.position,[start,0,0])
        assert.throws(()=>go(1,1),/DISPLACEMENT/)
        assert.throws(()=>go(pull?6:0),/DISPLACEMENT/)
        assert.throws(()=>go(40),/DISPLACEMENT/)
        if(get(action).name==='Charged Tendril') assert.throws(()=>go(2),/DISPLACEMENT/)
        away.units.b.size='Gargantuan'
        const large=go(x)
        assert.equal(large.kind,'hit')
        assert.deepEqual(large.frame.units.b.position,[get(action).name==='Hammer Throw'?x:start,0,0])
      }
      if(spec.prone&&!spec.charge&&!prone){
        state.units.b.size='Tiny'
        state.units.b.strengthSave=0
        if(spec.prone.kind==='save'){
          if(spec.prone.max){
            const larger=structuredClone(state)
            larger.units.b.size='Large'
            const safe=creatureAttack(c,larger,i,sight,swing,proof)
            assert.equal(safe.kind,'hit')
            assert(!project(c,safe.frame,'b').status.has('Prone'))
          }
          assert.equal(creatureAttack(c,state,i,sight,swing,proof).kind,'save')
          const saved=creatureAttack(c,state,i,sight,swing,{...proof,
            save:{edition,id:'event/'+i+'/strength',faces:[spec.prone.dc]}})
          assert.equal(saved.kind,'hit')
          assert.equal(project(c,saved.frame,'b').status.has('Prone'),false)
        }else{
          const large=structuredClone(state)
          large.units.b.size='Gargantuan'
          const tall=creatureAttack(c,large,i,sight,swing,proof)
          assert.equal(tall.kind,'hit')
          assert.equal(project(c,tall.frame,'b').status.has('Prone'),false)
        }
      }
      if(spec.diminished){
        const half=structuredClone(state)
        half.units.a.health.hp=400
        const weak=spec.diminished.dice!
        const reduced=creatureAttack(c,half,i,sight,swing,{attack,...poison,damage:[
          {...damage[0],faces:Array(weak.count).fill(weak.sides)},...damage.slice(1)]})
        assert.equal(reduced.kind,'hit')
        assert.equal(reduced.frame.units.b.health.hp,hp-(venom?venom.count*venom.sides:0)-weak.count*weak.sides-weak.modifier-(damage.length===2?18:0))
      }
      if(spec.advantageOnHold||spec.openingRound){
        const trial=structuredClone(state)
        if(spec.advantageOnHold){
          trial.units.b.effects.push({kind:'condition',owner:'a',source:action,id:spec.advantageOnHold,
            hold:{key:'held',dc:12,reach:10},until:{kind:'permanent'}})
        }else trial.battle.round=2
        const extraDie=spec.components[0].heldCount!==undefined
        const alternate=creatureAttack(c,trial,i,sight,swing,{damage:extraDie?
          [{...damage[0],faces:[8,8]},damage[1]]:damage,
          attack:{...attack,faces:spec.openingRound?[15]:[1,15]}})
        assert.equal(alternate.kind,'hit')
        assert.equal(alternate.frame.units.b.health.hp,hp-expected-(extraDie?8:0))
      }
      if(spec.lycanthropy){
        const animal=get(String(row.data.parent)).name.toLowerCase().slice(4)
        const dc=new Map([['bear',14],['boar',12],['rat',11],['tiger',13],['wolf',12]]).get(animal)!
        assert.deepEqual(spec.lycanthropy,{animal,dc})
        const world={...sight,humanoid:()=>true}
        assert.throws(()=>creatureAttack(c,state,i,sight,swing,proof),/CREATURE_TYPE/)
        assert.equal(creatureAttack(c,state,i,world,swing,proof).kind,'save')
        for(const face of [dc-1,dc]){
          const resolved=creatureAttack(c,state,i,world,swing,{...proof,save:{edition,id:'event/'+i+'/lycanthropy',faces:[face]}})
          assert.equal(resolved.kind,'hit')
          const curses=resolved.frame.units.b.effects.filter(e=>e.kind==='lycanthropy')
          assert.deepEqual(curses,face===dc?[]:[{kind:'lycanthropy',animal,source:action,owner:'a',until:{kind:'permanent'}}])
          assert.equal(resolved.frame.units.b.health.hp,hp-expected)
        }
        assert.equal(state.units.b.health.hp,hp)
      }
      const landed=creatureAttack(c,state,i,{...sight,humanoid:()=>false},swing,{...proof,
        save:spec.prone?.kind==='save'?{edition,id:'event/'+i+'/strength',faces:[spec.prone.dc-1]}:undefined})
      assert.equal(landed.kind,'hit')
      if(spec.momentum){
        const {a,b}=structuredClone(landed.frame.units)
        assert(nextAttack(a,b,'b').advantage)
        assert(!nextAttack(a,b,'b').advantage)
        assert(!advance(landed.frame,0,true).units.a.effects.some(e=>e.kind==='momentum'))
      }
      if(!row.multi&&(spec.underwaterFire||get(action).name==='Burn')){
        const wet=creatureAttack(c,state,i,sight,{...swing,submerged:true},proof)
        assert.equal(wet.kind,'hit')
        const fire=spec.underwaterFire?12:15
        assert.equal(wet.frame.units.b.health.hp,hp-expected+(spec.underwaterFire?0:Math.ceil(fire/2)))
        const resistant=creatureAttack(c,state,i,sight,{...swing,submerged:true,
          defenses:{...defenses,Fire:{resistant:true,vulnerable:false,immune:false}}},proof)
        assert.equal(resistant.kind,'hit')
        assert.equal(resistant.frame.units.b.health.hp,hp-expected+Math.ceil(fire/2))
      }
      if(get(action).name==='Touch'&&spec.ignition){
        if(modern) assert(landed.frame.units.b.burning)
        else{
          const elemental=get(String(row.data.parent)).name==='Fire Elemental'
          const f=elemental?landed.frame:advance(landed.frame,0,true)
          const tr=new Transition(c,f,f.revision)
          const tick={submerged:false,defenses:{immune:false,vulnerable:false,resistant:false},
            proof:{edition,id:tr.id+(elemental?'/ongoing/b':'/magmin/b'),faces:[6]}}
          tr.advance(0,true,undefined,[],undefined,elemental?{elementalFire:tick}:{magminFire:tick})
          assert.equal(tr.get('b').health.hp,f.units.b.health.hp-6)
        }
      }
      if(get(action).name==='Burn'&&modern) assert(landed.frame.units.b.burning)
      if(spec.poisonRider&&!row.multi){
        const dc=Number(lines.slice(...row.span).join(' ').split('DC ')[1].split(' ')[0])
        const safe=creatureAttack(c,state,i,sight,swing,{...proof,poisonSave:{...poison.poisonSave!,faces:[dc]}})
        assert.equal(safe.kind,'hit')
        assert.equal(safe.frame.units.b.health.hp,hp-expected)
        assert(!project(c,safe.frame,'b').status.has('Poisoned'))
        assert(project(c,landed.frame,'b').status.has('Poisoned'))
        const permanent=get(action).name==='Longbow'
        assert.equal(project(c,advance(landed.frame,60),'b').status.has('Poisoned'),permanent)
        if(!permanent){
          const turn=advance(landed.frame,0,true)
          const tx=new Transition(c,turn,2)
          tx.advance(6,true,undefined,[{edition,id:'event/2/end/0',faces:[dc]}])
          assert(!tx.view('b').status.has('Poisoned'))
        }
      }
      if(spec.venom?.condition){
        assert(project(c,landed.frame,'b').status.has('Poisoned'))
        const turn=advance(landed.frame,0,true)
        for(const n of [null,9,10]){
          const tx=new Transition(c,turn,2)
          tx.advance(6,true,undefined,[n===null?null:{edition,id:'event/2/end/0',faces:[n]}])
          assert.equal(tx.view('b').status.has('Poisoned'),n!==10)
        }
        assert(!project(c,advance(turn,60),'b').status.has('Poisoned'))
      }
      if(spec.timed&&!row.multi){
        const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
        const view=project(c,landed.frame,'b')
        const names=text.match(/Poisoned|Frightened|Charmed|Paralyzed|Incapacitated|Blinded|Deafened/g)??[]
        for(const name of names) assert.ok(view.status.has(name))
        if(text.includes('Reactions')) assert.ok(view.noReaction)
        if(text.includes('Speed')) assert.equal(view.speed,text.includes('10 feet until')?20:0)
        const owner=text.includes('of its next turn')?'b':'a'
        const phase=text.includes('the start')?'start':'end'
        if(text.includes('can’t regain')){
          const trial=new Transition(c,landed.frame,landed.frame.revision)
          const hp=trial.get('b').health.hp
          trial.heal('b',1)
          assert.equal(trial.get('b').health.hp,hp)
          trial.get('b').effects=trial.get('b').effects.filter(e=>e.source!==action)
          trial.heal('b',1)
          assert.equal(trial.get('b').health.hp,hp+1)
        }
        if(text.includes('next attack roll')){
          const {a,b}=structuredClone(landed.frame.units)
          const marked=text.includes('made against')
          const consume=()=>marked?nextAttack(a,b,'b'):nextAttack(b,a,'a')
          assert.deepEqual(consume(),{advantage:marked,disadvantage:!marked})
          assert.deepEqual(consume(),{advantage:false,disadvantage:false})
        }
        const active=(f:Frame)=>f.units.b.effects.some(e=>e.source===action)
        // Isolate timed attack riders behind total cover at turn boundaries.
        const endRider=(state:Frame)=>{
          const tr=new Transition(c,state,state.revision)
          const block=state.units.a.statblock!
          tr.advance(0,true,undefined,[],undefined,get(block).creature?.traits.fireAura?
            {aura:{clear:()=>false,targets:new Map()}}:{})
          return tr.frame
        }
        const targetTurn=endRider(landed.frame)
        assert.ok(active(targetTurn))
        const again=advance(targetTurn,0,true)
        assert.equal(active(again),owner==='a'&&phase==='end')
        assert.equal(active(endRider(again)),false)
      }
      if(spec.prone&&!spec.charge) assert.ok(project(c,landed.frame,'b').status.has('Prone'))
      if(spec.grapple&&!row.multi){
        const {dc,reach}={dc:spec.grapple.dc,reach:spec.reach}
        const held=landed.frame
        assert.equal(project(c,held,'b').speed,0)
        assert.equal(project(c,held,'b').status.has('Restrained'),!!spec.grapple.restrained)
        const description=lines.slice(...get(action).span).join(' ').replaceAll('- ','')
        if(description.includes('can’t teleport')){
          assert.throws(()=>checkDestination(new Transition(c,held,1),'b','b',[10,0,0],30,
            {...sight,vacant:()=>true}),/HELD_TARGET/)
        }
        if(description.includes('can’t be targeted')){
          const parent=get(String(row.data.parent))
          const tail=(parent.data.parts as string[]).find(k=>get(k).name==='Tail')!
          const again=next(held)
          assert.throws(()=>creatureAttack(c,again,again.revision,sight,{...move,start:tail,action:tail}),/HELD_TARGET/)
        }
        const released=endHold(c,held,1,'a','b','event/0')
        assert.equal(released.kind,'released')
        assert.equal(project(c,released.frame,'b').speed,30)
        assert.equal(project(c,released.frame,'b').status.has('Restrained'),false)
        assert.throws(()=>endHold(c,held,1,'b','b','event/0'),/HOLD/)
        const turn=advance(held,0,true)
        for(const n of [9,10]){
          const attempt=endHold(c,turn,2,'b','b','event/0',{skill:'Athletics',modifier:dc-10,
            advantage:false,disadvantage:false,evidence:{edition,id:'event/2/escape',faces:spec.grapple.escapeDisadvantage?[20,n]:[n]}})
          assert.ok(attempt.frame)
          assert.equal(attempt.frame.battle.action,false)
          assert.equal(project(c,attempt.frame,'b').speed,n===9?0:30)
        }
        const grant=inspired(c,turn,'b','escape')
        const rescue=endHold(c,grant.f,2,'b','b','event/0',{skill:'Athletics',modifier:dc-10,
          inspiration:grant.choice,advantage:false,disadvantage:false,
          evidence:{edition,id:'event/2/escape',faces:spec.grapple.escapeDisadvantage?[20,9]:[9]}})
        assert(rescue.frame&&project(c,rescue.frame,'b').speed===30)
        assert(!rescue.frame.units.b.effects.some(e=>e.kind==='inspiration'))
        const full=structuredClone(state)
        for(let slot=0;slot<spec.grapple.parts;slot++){
          const key='held'+slot
          full.units[key]=structuredClone(held.units.b)
          full.battle.actors.push({...full.battle.actors[1],id:key})
        }
        assert.throws(()=>creatureAttack(c,full,0,sight,swing),/OCCUPIED_GRIP/)
        full.units.held0.effects=[]
        assert.equal(creatureAttack(c,full,0,sight,swing).kind,'attack')
        const dragged=locomotion(c,held,1,'a',{kind:'segment',feet:5,destination:[5,0,0],difficult:false,drag:'b'})
        assert.equal(dragged.battle.spent,modern?10:5)
        const limit=held.units.a.speed/2
        const haul=(feet:number)=>locomotion(c,held,1,'a',{kind:'segment',feet,destination:[feet,0,0],difficult:false,drag:'b'})
        assert.equal(haul(limit).units.b.position[0],limit)
        assert.throws(()=>haul(limit+1),/MOVEMENT/)
        assert.equal(dragged.units.b.position[0],5)
        assert.equal(project(c,dragged,'b').speed,0)
        const departing=structuredClone(held)
        departing.units.a.speed=Math.max(reach+1,departing.units.a.speed)
        const away=locomotion(c,departing,1,'a',{kind:'segment',feet:reach+1,destination:[reach+1,0,0],difficult:false})
        assert.equal(project(c,away,'b').speed,30)
        const collapse=new Transition(c,held,1)
        collapse.hit('a',30,false)
        assert.equal(collapse.view('b').speed,30)
        const big=structuredClone(state)
        big.units.b.size='Gargantuan'
        const unaffected=creatureAttack(c,big,i,sight,swing,proof)
        assert.equal(unaffected.kind,'hit')
        assert.equal(project(c,unaffected.frame,'b').speed,spec.grapple.max==='Gargantuan'?0:30)
      }
      assert.equal(landed.frame.battle.action,false)
      assert.equal(landed.frame.units.b.health.hp,hp-expected)
      const sharedBite=i===0&&row.alternateSeries?.[0]===action&&row.multi?.[0]===action
      if(sharedBite) assert.deepEqual(landed.frame.series?.alternative,row.alternateSeries!.slice(1))
      assert.equal(landed.frame.series?.remaining.length??0,sharedBite?2:sequence.length-i-1)
      assert.equal(state.units.b.health.hp,hp)
      if(!spec.creatureOnly&&!(i&&row.followOnHit)){
        const scenery={...state,objects:{wall:{flammable:false,burning:false,carriedOrWorn:false,hp:800,threshold:0,armor:1,position:[0,0,0] as const}}}
        if(spec.grapple?.parts===1&&state.units.b.effects.some(e=>e.source===action&&e.kind==='condition'&&e.hold)){
          assert.throws(()=>creatureAttack(c,scenery,i,sight,{...swing,target:'wall'}),/OCCUPIED_GRIP/)
          state=landed.frame
          continue
        }
        const objectHit=creatureAttack(c,scenery,i,sight,{...swing,target:'wall'},{attack:{...attack,faces:priorRapier||spec.openingRound?[15,2]:[15]},damage:ordinary})
        assert.equal(objectHit.kind,'hit')
        const siege=get(String(row.data.parent)).creature!.traits.siege
        assert.equal(objectHit.frame.objects!.wall.hp,800-(baseDamage-(venom?venom.count*venom.sides:0))*(siege?2:1))
        assert.equal(scenery.objects.wall.hp,800)
        assert.equal(objectHit.frame.objects!.wall.burning,false)
        if(get(action).name==='Hammer Throw'&&modern){
          const shifted=creatureAttack(c,scenery,i,sight,{...swing,target:'wall',displacement:{to:[15,0,0],blocked:false}},{attack,damage})
          assert.equal(shifted.kind,'hit')
          assert.deepEqual(shifted.frame.objects!.wall.position,[15,0,0])
          assert.deepEqual(scenery.objects.wall.position,[0,0,0])
        }
        if(spec.ignite){
          scenery.objects.wall.flammable=true
          for(const carriedOrWorn of [true,false]){
            scenery.objects.wall.carriedOrWorn=carriedOrWorn
            const lit=creatureAttack(c,scenery,i,sight,{...swing,target:'wall'},{attack,damage})
            assert.equal(lit.kind,'hit')
            if(!modern&&get(action).name==='Touch'){
              const elemental=get(String(row.data.parent)).name==='Fire Elemental'
              const phase=elemental?'start':'end'
              const frame=lit.frame
              const rev=frame.revision
              const proof={edition,id:'event/'+rev+'/burning/wall/'+phase,faces:[6]}
              const scorched=burnObject(c,frame,rev,'wall',proof,phase)
              assert.equal(scorched.objects!.wall.hp,frame.objects!.wall.hp-6)
              assert.throws(()=>burnObject(c,frame,rev,'wall',proof,elemental?'end':'start'),/BURNING_OBJECT/)
            }else assert.equal(lit.frame.objects!.wall.burning,get(action).name==='Burn'||!carriedOrWorn)
            assert.equal(scenery.objects.wall.burning,false)
          }
          const miss=creatureAttack(c,scenery,i,sight,{...swing,target:'wall'},{attack:{...attack,faces:[1]}})
          assert.equal(miss.kind,'miss')
          assert.equal(miss.frame.objects!.wall.burning,false)
        }
      }
      if(!interrupted&&i===0&&row.multi&&!row.followOnHit){
        const trial=structuredClone(state)
        trial.units.b.armor=15+spec.modifier
        const denied=creatureAttack(c,trial,i,sight,swing,{attack},shield)
        assert.equal(denied.kind,'miss')
        assert.equal(denied.frame.units.b.health.hp,hp)
        assert.equal(denied.frame.series!.remaining.length,sequence.length-1)
        assert.equal(denied.frame.battle.actors[1].reactionUsed,true)
        assert.equal(denied.frame.units.b.resources.spent.spell[0],1)
        assert.throws(()=>creatureAttack(c,denied.frame,1,sight,swing),/SERIES/)
        assert.equal(advance(denied.frame,0,true).series,undefined)
        interrupted=true
      }
      state=landed.frame
    }
    assert.throws(()=>creatureAttack(c,state,state.revision,sight,{...move,action:sequence[0]}),/SERIES/)
    verified.set(id,'creatureAttack')
  }
  assert.ok(interrupted)
  if(!modern) assert(hiddenAttacks>0)
}

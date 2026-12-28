import {saveHit,deathGlare,teleportBurst,holyBurst} from '../../src/domain/srd/area.ts'
import assert from 'node:assert/strict'
import {changeShape,rollSeries,deathlessAgility,locomotion,pounce,blinkBite,teleport,creatureAttack,Transition,project} from '../../src/domain/srd/effects.ts'
import {type CombatSuite,attackFixture} from './combatSuite.ts'

export function verifyActions({c,lines,maxima,verified,cases,fixture}:CombatSuite){
  const {dying,index,edition,modern,get,cond,ready,base,before,sight,cmd,b,a,run,advance,next,permanent}=fixture
  const {defenses,source,move}=attackFixture()
  let charges=0
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(row.chargeAttack&&row.name!=='Charge'){
      const text=lines.slice(...row.span).join(' ')
      const feet=parseInt(text.split('at least ')[1])
      const dc=parseInt(text.split('DC ')[1])
      const action=row.chargeAttack
      const bonus=get(action).strike!.charge!.legacy!.bonus!
      assert.ok(text.split('can make ')[1].includes(get(bonus).name.toLowerCase()))
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.strengthSave=dc-10
      start.units.b.armor=1
      start.units.b.health.hp=800
      start.units.b.position=[feet+1,0,0]
      const running=locomotion(c,start,0,'a',{kind:'segment',feet,destination:[feet,0,0],difficult:false})
      const damage=(key:string,prefix:string)=>get(key).strike!.components.filter(v=>v.dice)
        .map((v,i)=>({edition,id:prefix+'/damage/'+i,faces:Array(v.dice!.count).fill(v.dice!.sides)}))
      const use=(n:number)=>creatureAttack(c,running,1,sight,{...move,start:action,action},{
        attack:{edition,id:'event/1/0/attack',faces:[15]},damage:damage(action,'event/1/0'),
        save:{edition,id:'event/1/strength',faces:[n]}})
      const success=use(10),fail=use(9)
      assert.equal(success.kind,'hit')
      assert.equal(fail.kind,'hit')
      const cmd={...move,action:bonus}
      assert.throws(()=>pounce(c,success.frame,2,sight,cmd),/POUNCE/)
      assert.throws(()=>pounce(c,fail.frame,2,sight,{...cmd,target:'a'}),/POUNCE/)
      assert.equal(advance(fail.frame,0,true).pounce,undefined)
      const done=pounce(c,fail.frame,2,sight,cmd,{attack:{edition,id:'event/2/attack',faces:[1,15]},
        damage:damage(bonus,'event/2')})
      assert.equal(done.kind,'hit')
      assert.equal(done.frame.units.b.health.hp,800-maxima.get(action)!-maxima.get(bonus)!)
      assert.equal(done.frame.battle.bonus,false)
      assert.throws(()=>pounce(c,done.frame,3,sight,cmd),/POUNCE/)
      verified.set(id,'pounce')
      cases.set(id,{family:'pounce',positive:['failed-save', 'bonus-hit'],negative:['saved', 'wrong-target', 'spent'],expected:{bonus:false}})
      charges++
    }else if(row.chargeAttack){
      const text=lines.slice(...row.span).join(' ')
      const feet=parseInt(text.split('at least ')[1])
      const [count,sides]=text.split('(')[1].match(/\d+/g)!.map(Number)
      const dc=parseInt(text.split('DC ')[1])
      const push=text.includes('pushed up to')
      const action=row.chargeAttack
      const attack=get(action)
      assert.ok(text.includes(attack.name.toLowerCase()+' attack'))
      assert.equal(attack.strike!.charge!.legacy!.source,id)
      const die=attack.strike!.components[0].dice!
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.strengthSave=dc?dc-10:0
      start.units.b.position=[feet+1,0,0]
      start.units.b.health.hp=800
      start.units.b.armor=1
      const use=(length:number,face:number,offset?:number)=>{
        const run=locomotion(c,start,0,'a',{kind:'segment',destination:[length,0,0],feet:length,difficult:false})
        const hit=length>=feet
        const faces=Array(die.count).fill(die.sides)
        if(hit) faces.push(...Array(count).fill(sides))
        return creatureAttack(c,run,1,sight,{...move,start:action,action,
          pushTo:offset===undefined?undefined:[feet+1+offset,0,0]},{
          attack:{edition,id:'event/1/0/attack',faces:[15]},
          damage:[{edition,id:'event/1/0/damage/0',faces}],
          save:hit&&dc?{edition,id:'event/1/strength',faces:[face]}:undefined})
      }
      const ordinary=use(feet-1,9)
      assert.equal(ordinary.kind,'hit')
      assert.equal(ordinary.frame.units.b.health.hp,800-maxima.get(action)!)
      for(const face of [9,10]){
        const hit=use(feet,face,push?10:undefined)
        assert.equal(hit.kind,'hit')
        assert.equal(hit.frame.units.b.health.hp,800-maxima.get(action)!-count*sides)
        assert.equal(project(c,hit.frame,'b').status.has('Prone'),!!dc&&face===9)
        assert.equal(hit.frame.units.b.position[0],feet+1+(push&&face===9?10:0))
        assert.equal(advance(hit.frame,0,true).chargeTargets,undefined)
      }
      if(push){
        assert.throws(()=>use(feet,9),/CHARGE_PUSH_CHOICE/)
        assert.throws(()=>use(feet,9,11),/CHARGE_PUSH/)
        assert.throws(()=>use(feet,9,-1),/CHARGE_PUSH/)
        assert.equal(use(feet,9,0).kind,'hit')
      }
      verified.set(id,'creatureAttack')
      cases.set(id,{family:'charge',positive:['threshold-damage'],negative:['short-charge'],expected:{feet,count,sides}})
      charges++
    }
    if(['Deathly Teleport','Radiant Teleport'].includes(row.name)) assert(row.legendary?.flash)
    if(row.saveHit){
      const start=structuredClone(base)
      const block=String(row.data.parent)
      start.units.a.statblock=block
      const victim=start.units.b
      victim.health.hp=100
      const trample=row.name==='Trample'
      const lightning=row.name==='Lightning Strike'
      const text=lines.slice(...row.span).join(' ')
      const [dc,,count,sides,bonus=0]=text.match(/\d+/g)!.map(Number).filter((_,i)=>!(i===1&&(trample||lightning)))
      const use=(face:number)=>saveHit(c,start,0,'a',id,'b',sight,{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
        defenses:{resistant:false,immune:false,vulnerable:false},save:{edition,id:'event/0/save/0',faces:[face]}},
        {edition,id:'event/0/damage',faces:Array(count).fill(sides)})
      if(!lightning){
        assert.throws(()=>use(9),/SAVE_TARGET/)
        victim.effects.push({kind:'condition',owner:'a',source:id,id:cond(trample?'Prone':'Grappled'),until:{kind:'permanent'},
          ...(!trample?{hold:{key:'claw',reach:10,dc:17}}:{})})
      }
      const limit=lightning?120:trample?5:10
      victim.position=[limit+1,0,0]
      assert.throws(()=>use(9),/SAVE_TARGET/)
      victim.position=[limit,0,0]
      for(const face of [9,10]){
        const done=use(face)
        assert.equal(done.kind,'resolved')
        assert.equal(done.frame.units.b.health.hp,100-Math.floor((count*sides+bonus)/(face===9?1:2)))
        assert.equal(done.frame.battle.action,trample)
        assert.equal(done.frame.battle.bonus,!trample)
      }
      verified.set(id,'saveHit')
      cases.set(id,{family:'saveHit',positive:['failed-save', 'saved'],negative:['invalid-target'],expected:{count,sides,bonus}})
    }
    if(row.glare){
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      const victim=start.units.b
      const response={modifier:0,cover:0 as const,advantage:false,disadvantage:false,
        defenses:{resistant:false,immune:false,vulnerable:false}}
      const use=(face?:number,roll=false,mutual=true)=>deathGlare(c,start,0,'a',id,'b',
        {...sight,visible:actor=>actor==='a'||mutual},
        {...response,save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined},
        roll?{id:'event/0/damage',edition,faces:[2,4,7]}:undefined)
      assert.throws(()=>use(),/GLARE_TARGET/)
      victim.effects.push({kind:'condition',owner:'a',id:cond('Frightened'),source:id,until:{kind:'permanent'}})
      victim.position=[31,0,0]
      assert.throws(()=>use(),/GLARE_TARGET/)
      victim.position=[30,0,0]
      assert.equal(use(undefined,false,false).kind,modern?'saves':'resolved')
      assert.equal(use().kind,'saves')
      const pass=use(11)
      assert.equal(pass.kind,'resolved')
      assert.equal(pass.frame.units.b.health.hp,30)
      assert(!pass.frame.battle.action)
      if(modern){
        const other=advance(pass.frame,0,true)
        for(const face of [4,5]){
          const tx=new Transition(c,other,2)
          tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
          assert.equal(tx.get('a').discharged,face===4?id:undefined)
        }
      }
      for(const hp of [20,21]){
        victim.health.hp=hp
        victim.health.temporary=3
        const hurt=modern&&hp>20
        if(hurt) assert.equal(use(10).kind,'damage')
        const fail=use(10,hurt)
        assert.equal(fail.kind,'resolved')
        const h=fail.frame.units.b.health
        assert.equal(h.hp,hurt?11:0)
        assert.equal(h.temporary,hurt?0:3)
        assert.equal(h.status,hurt?'alive':'dying')
        assert.equal(victim.health.hp,hp)
      }
      verified.set(id,'deathGlare')
      cases.set(id,{family:'deathGlare',positive:['hp-20', 'hp-21'],negative:['out-of-range', 'saved'],expected:{hp21:modern?11:0}})
    }
    if(row.shape){
      const start=structuredClone(base)
      const block=String(row.data.parent)
      const name=get(block).name
      const natural=name==='Oni'?'Large':['Imp','Quasit'].includes(name)?'Tiny':'Medium'
      const original=name.startsWith('Were')?'Humanoid':name==='Succubus/Incubus'?'Fiend':name
      const expected:Record<string,string[]>={
        Imp:['Rat Tiny','Raven Tiny','Spider Tiny'],Quasit:['Bat Tiny','Centipede Tiny','Toad Tiny'],
        Oni:['Humanoid Small','Humanoid Medium','Giant Large'],
        Mimic:['Object Small','Object Medium'],Werebear:['Hybrid Large','Bear Large'],
        Wereboar:['Hybrid Medium','Boar Small'],Wererat:['Hybrid Medium','Rat Small'],
        Weretiger:['Hybrid Large','Tiger Large'],Werewolf:['Hybrid Large','Wolf Medium']}
      if(!modern){
        expected.Mimic=['Object Medium']
        expected.Werewolf=['Hybrid Medium','Wolf Medium']
        expected.Wereboar=['Hybrid Medium','Boar Medium']
        expected.Weretiger=['Hybrid Medium','Tiger Large']
      }
      const forms=expected[name]??['Humanoid Small','Humanoid Medium']
      assert.deepEqual(row.shape.forms.map(parts=>parts.slice(0,2).join(' ')),forms)
      assert.throws(()=>changeShape(c,start,0,'a',id,{kind:'return'}),/SHAPE_BINDING/)
      start.units.a.statblock=block
      start.units.a.size=natural
      assert.throws(()=>changeShape(c,start,0,'a',id,{kind:'assume',form:'Dragon',size:'Large'}),/SHAPE_FORM/)
      for(const [form,size] of row.shape.forms){
        if(!modern&&name==='Doppelganger')
          assert.throws(()=>changeShape(c,start,0,'a',id,{kind:'assume',form,size}),/UNSEEN_FORM/)
        const next=changeShape(c,start,0,'a',id,{kind:'assume',form,size,likeness:'known'},(_,key)=>key==='known')
        if(!modern&&name.startsWith('Were')){
          const changed=project(c,next,'a')
          assert.equal(changed.armor,start.units.a.armor+(['Werebear','Wereboar','Werewolf'].includes(name)?1:0))
          assert.equal(changed.speed,name==='Wererat'||form==='Hybrid'&&name!=='Werebear'?30:40)
          assert.equal(project(c,next,'a','climb').speed,name==='Werebear'?30:0)
        }
        const u=next.units.a
        assert.equal(u.form,form)
        assert.equal(u.size,size)
        assert.equal(next.battle.action,modern&&natural==='Medium')
        assert.equal(next.battle.bonus,!modern||natural!=='Medium')
        assert.deepEqual(u.health,start.units.a.health)
        assert.equal(u.transformed?.glaive,modern||name!=='Oni'?undefined:form==='Humanoid'?'reduced':'normal')
        if(natural==='Tiny'){
          const speeds:Record<string,number[]>={Rat:[20,0,0,0],Raven:[20,60,0,0],Spider:[20,0,20,0],
            Bat:[10,40,0,0],Centipede:[40,0,40,0],Toad:[40,0,0,40]}
          assert.deepEqual((['walk','fly','climb','swim'] as const).map(mode=>project(c,next,'a',mode).speed),speeds[form])
        }
        if(name.startsWith('Succubus')){
          assert(project(c,start,'a','fly').speed>0)
          assert.equal(project(c,next,'a','fly').speed,0)
        }
        assert.throws(()=>changeShape(c,next,1,'a',id,{kind:'return'}),/ACTION/)
        if(name==='Werebear'){
          const parts=(get(block).data.parts as string[]).map(get)
          const weapon=parts.find(p=>p.name.startsWith(modern?'Handaxe':'Greataxe'))!
          const ready={...next,battle:base.battle}
          ready.units.b.position=[2,0,0]
          const attack=()=>creatureAttack(c,ready,1,sight,{...move,start:weapon.id,action:weapon.id})
          if(form==='Hybrid') assert.equal(attack().kind,'attack')
          else assert.throws(attack,/FORM/)
        }
        const restored=changeShape(c,{...next,battle:base.battle},1,'a',id,{kind:'return'})
        assert.equal(restored.units.a.size,natural)
        assert.equal(restored.units.a.form,original)
        assert(!restored.units.a.transformed)
        assert.equal(start.units.a.size,natural)
        if(!modern){
          const fatal=new Transition(c,next,1)
          fatal.hit('a',10000,false,undefined,undefined,{types:['Radiant']})
          const dead=fatal.get('a')
          assert.equal(dead.health.status,'dead')
          assert.equal(dead.form,original)
          assert.equal(dead.size,natural)
          assert(!dead.transformed)
        }
      }
      verified.set(id,'changeShape')
      cases.set(id,{family:'changeShape',positive:['assume', 'return'],negative:['invalid-form', 'spent-action'],expected:forms})
    }
    if(row.agility){
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      const dash=deathlessAgility(c,start,0,'a',id,'Dash')
      assert.deepEqual(dash.battle.dashes,[30])
      assert(!dash.battle.bonus&&dash.battle.action)
      assert.throws(()=>deathlessAgility(c,dash,1,'a',id,'Disengage'),/ACTION/)
      assert(deathlessAgility(c,start,0,'a',id,'Disengage').battle.disengaged)
      verified.set(id,'deathlessAgility')
      cases.set(id,{family:'deathlessAgility',positive:['dash', 'disengage'],negative:['spent-bonus'],expected:{dash:30}})
    }
    if(row.holyBurst||row.legendary?.flash){
      const start=structuredClone(base)
      const holy=row.name==='Holy Burst'
      const deathly=row.name==='Deathly Teleport'
      const actor=holy?'a':'b'
      const target=holy?'b':'a'
      const range=holy?120:60
      start.units[actor].statblock=String(row.data.parent)
      start.units[actor].position=[0,0,0]
      start.units[target].position=[deathly?10:holy?140:70,0,0]
      const world={...sight,vacant:()=>true,enemy:()=>true}
      const roll={edition,id:'event/0/damage',faces:holy?[1,2,3,4,5,6,6]:[3,8]}
      const use=(face?:number,distance=range)=>{
        const targets=new Map([[target,{modifier:5,advantage:false,disadvantage:false,cover:0 as const,
          defenses:{immune:false,resistant:false,vulnerable:false},save:face?{edition,id:'event/0/save/0',faces:[face]}:undefined}]])
        return holy?holyBurst(c,start,0,actor,id,[distance,0,0],world,targets,roll):
          teleportBurst(c,start,0,actor,id,false,[distance,0,0],world,targets,roll)
      }
      assert.throws(()=>use(undefined,range+1),/TELEPORT|HOLY_BURST/)
      if(deathly) assert.throws(()=>use(10),/RESPONSES/)
      else assert.equal(use().kind,'saves')
      for(const saved of deathly?[false]:[false,true]){
        const done=use(deathly?undefined:(holy?15:20)-Number(!saved))
        assert.equal(done.kind,'resolved')
        assert.equal(done.frame.units[target].health.hp,30-(holy?saved?13:27:saved?5:11))
        if(holy) assert(!done.frame.battle.action)
        else{
          assert.equal(done.frame.units.b.legendary!.spent,1)
          assert.deepEqual(done.frame.units.b.position,[60,0,0])
        }
      }
      world.enemy=()=>false
      world.vacant=()=>false
      assert.throws(()=>use(),/RESPONSES|TELEPORT/)
      verified.set(id,holy?'holyBurst':'teleportBurst')
      cases.set(id,{family:'burst',positive:['fail', 'pass'],negative:['invalid-targets'],expected:holy?[27,13]:[11,5]})
    }
    if(row.teleport){
      const text=lines.slice(...row.span).join(' ')
      const range=text.includes('40 feet')?40:text.includes('60 feet')?60:120
      const legendary=row.data.section==='Legendary Actions'
      const actor=legendary?'b':'a'
      const start=structuredClone(base)
      start.units[actor].statblock=String(row.data.parent)
      start.units[actor].position=[0,0,0]
      start.units[legendary?'a':'b'].position=[5,0,0]
      const space={...sight,vacant:()=>true}
      const use=(feet:number,visible=true,vacant=true)=>teleport(c,start,0,actor,row.id,[feet,0,0],
        {...space,visible:()=>visible,vacant:()=>vacant})
      assert.throws(()=>use(range+1),/TELEPORT/)
      assert.throws(()=>use(5),/TELEPORT/)
      assert.throws(()=>use(range,false),/TELEPORT/)
      assert.throws(()=>use(range,true,false),/TELEPORT/)
      const done=use(range)
      assert.deepEqual(done.units[actor].position,[range,0,0])
      assert.deepEqual(start.units[actor].position,[0,0,0])
      assert.equal(done.battle.spent,0)
      if(legendary) assert.equal(done.units.b.legendary!.spent,text.includes('Costs 2')?2:1)
      else assert.equal(done.battle[row.data.section==='Actions'?'action':'bonus'],false)
      assert.throws(()=>teleport(c,done,1,actor,row.id,[1,0,0],space),/ACTION|WINDOW/)
      if(text.includes('Recharge')){
        const threshold=text.includes('4–6')?4:5
        const other=advance(done,0,true)
        for(const face of [threshold-1,threshold]){
          const tx=new Transition(c,other,2)
          tx.advance(6,true,{edition,id:'event/2/recharge',faces:[face]})
          const repeat=()=>teleport(c,tx.frame,3,actor,row.id,[1,0,0],space)
          if(face<threshold) assert.throws(repeat,/RECHARGE/)
          else assert.equal(repeat().units.a.position[0],1)
        }
      }
      if(text.includes('willing demon')){
        const friend=start.units.b
        const send=(willing=true)=>teleport(c,start,0,'a',row.id,[70,0,0],space,{target:'b',willing})
        friend.position=[10,0,0]
        friend.statblock=index.category.statblock.find(id=>get(id).name==='Assassin')!
        assert.throws(send,/TELEPORT_ALLY/)
        friend.statblock=index.category.statblock.find(id=>get(id).name==='Marilith')!
        assert.throws(()=>send(false),/TELEPORT_ALLY/)
        const sent=send()
        assert.deepEqual(sent.units.a.position,[0,0,0])
        assert.deepEqual(sent.units.b.position,[70,0,0])
        assert(!sent.battle.bonus)
        friend.position=[11,0,0]
        assert.throws(send,/TELEPORT_ALLY/)
        friend.position=[9,0,0]
        assert.throws(send,/TELEPORT/)
      }
      if(!modern&&text.includes('dog')){
        const action=row.teleport.bite!
        assert.equal(get(action).name,'Bite')
        const proof={attack:{edition,id:'event/0/attack',faces:[15]},
          damage:[{edition,id:'event/0/damage/0',faces:[6]}]}
        for(const timing of ['before','after'] as const){
          const state=structuredClone(start)
          state.units.b.position=[timing==='before'?5:35,0,0]
          const bite=(when:'before'|'after')=>blinkBite(c,state,0,space,row.id,[40,0,0],when,{...move,action},proof)
          assert.throws(()=>bite(timing==='before'?'after':'before'))
          const hit=bite(timing)
          assert.equal(hit.kind,'hit')
          assert.equal(hit.frame.units.b.health.hp,23)
          assert.equal(hit.frame.units.a.position[0],40)
          assert.equal(hit.frame.battle.action,false)
          assert.equal(hit.frame.units.a.discharged,row.id)
          assert.equal(state.units.b.health.hp,30)
        }
      }
      verified.set(row.id,'teleport')
      cases.set(row.id,{family:'teleport',positive:['maximum-range'],negative:['beyond-range', 'unseen', 'occupied'],expected:range})
    }
    if(row.repeat){
      assert(!modern)
      assert.equal(get(row.repeat.attack).name,'Rotting Touch')
      assert(index.dependencies[id].includes(row.repeat.attack))
      const start=structuredClone(base)
      start.units.a.statblock=String(row.data.parent)
      start.units.b.position=[5,0,0]
      start.units.b.armor=10
      const request=rollSeries(c,start,0,'a',id)
      assert.deepEqual(request,{kind:'count',request:{edition,id:'event/0/count',quantity:1,sides:4}})
      const begin=(n:number)=>rollSeries(c,start,0,'a',id,{edition,id:'event/0/count',faces:[n]})
      assert.throws(()=>begin(0))
      assert.throws(()=>begin(5))
      for(const count of [1,2,3,4]){
        const opening=begin(count)
        assert(opening.kind==='resolved')
        let frame=opening.frame
        assert(!frame.battle.action)
        assert.throws(()=>rollSeries(c,frame,1,'a',id),/REPEAT_BINDING/)
        const swing={...move,action:row.repeat.attack}
        for(let i=0;i<count;i++){
          assert.equal(frame.series?.remaining.length,count-i)
          const proof={attack:{edition,id:'event/0/'+i+'/attack',faces:[i===0?1:12]},
            damage:i===0?undefined:[{edition,id:'event/0/'+i+'/damage/0',faces:[4]}]}
          const out=creatureAttack(c,frame,frame.revision,sight,swing,proof)
          assert(out.kind==='hit'||out.kind==='miss')
          frame=out.frame
        }
        assert.equal(frame.units.b.health.hp,30-(count-1)*4)
        assert(!frame.series)
        assert.throws(()=>creatureAttack(c,frame,frame.revision,sight,swing),/SERIES/)
      }
      verified.set(id,'rollSeries')
      cases.set(id,{family:'rollSeries',positive:['counts-1-to-4'],negative:['out-of-range', 'spent-series'],expected:{sides:4}})
    }
  }
  assert.equal(charges,modern?0:21)
  assert.equal([...verified.values()].filter(op=>op==='changeShape').length,modern?12:11)
}

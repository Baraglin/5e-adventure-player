import assert from 'node:assert/strict'
import {damageTypes} from '../../src/domain/srd/registry.ts'
import {secondWind,benefits,consume,finishStudy,melee,castCantrip,groupHealing,Transition,resolveSpell,incoming,project} from '../../src/domain/srd/effects.ts'
import type {Frame,Unit,Catalog,Sight} from '../../src/domain/srd/effects.ts'
import {initiative} from '../../src/domain/srd/combat.ts'

export function verifyEffects(c:Catalog,maxima:Map<string,number>){
  const {index,load}=c
  const {edition}=index
  const modern=edition==='2024'
  const get=(id:string)=>load(index.primary[id]).values[id]
  const spell=(name:string)=>get(index.names[name.toLowerCase()].find(k=>get(k).category==='spell')!)
  const cond=(name:string)=>index.category.condition.find(k=>get(k).name.split(' ')[0]===name)!
  const names=['Shield','Longstrider','Shield of Faith','Cure Wounds','Healing Word','Heal','Mass Heal','Lesser Restoration']
  const offensive=['Fire Bolt','Ray of Frost','Shocking Grasp','Sacred Flame','Poison Spray','Chill Touch']
  names.push('Mass Healing Word','Mass Cure Wounds',...offensive)
  const ready=names.map(name=>{
    const row=spell(name)
    return {spell:row.id,classId:row.casting!.classes[0],modifier:3}
  })
  const init=initiative(c,'init',['a','b'].map(id=>({members:[id],controller:'players',
    modifier:0,advantage:false,disadvantage:false,exhaustion:0,surprised:false})),
    [14,7].map((n,i)=>({edition,id:'init/'+i,faces:[n]})))
  assert.equal(init.kind,'ready')
  const make=():Unit=>({
    health:{hp:30,maximum:800,successes:0,failures:0,temporary:0,status:'alive'},
    position:[0,0,0],type:'other',speed:30,armor:12,focus:null,effects:[],ready,
    exhaustion:0,constitutionSave:0,saveAdvantage:false,saveDisadvantage:false,
    resources:{canSpeak:true,canGesture:true,materialHand:true,blocked:false,material:'pouch',
      capacity:{spellSlots:[4,3,3,3,3,2,2,1,1],pact:{count:0,level:0}},spent:{spell:Array(9).fill(0),pact:0},
      available:{action:true,bonus:true,reaction:true},turn:{bonusSpell:false,otherThanActionCantrip:false,slotCast:false}}})
  const base:Frame={revision:0,time:0,battle:init.state,units:{a:make(),b:make()}}
  base.units.b.position=[3,4,0]
  const before=structuredClone(base)
  const sight:Sight={clear:()=>true,visible:()=>true,touch:()=>true}
  const cmd=(name:string,rank=Number(spell(name).data.level))=>({...ready[names.indexOf(name)],actor:'a',slot:{pool:'spell' as const,rank}})
  const b={target:'b'},a={target:'a'}
  const run=(f:Frame,name:string,targets:Parameters<typeof resolveSpell>[5]=[b],rank?:number,faces?:number[])=>{
    const out=resolveSpell(c,f,f.revision,sight,cmd(name,rank),targets,faces?{edition,id:'event/'+f.revision,faces}:undefined)
    assert.equal(out.kind,'resolved')
    assert.equal(out.frame.units.a.resources.spent.spell[cmd(name,rank).slot.rank-1],
      f.units.a.resources.spent.spell[cmd(name,rank).slot.rank-1]+1)
    return out.frame
  }
  function advance(f:Frame,time:number,end=false){
    const t=new Transition(c,f,f.revision)
    t.advance(time,end)
    return t.frame
  }
  const next=(f:Frame)=>advance(advance(f,f.time,true),f.time,true)
  const fast=run(base,'Longstrider',[a,b],2)
  assert.equal(fast.battle.action,false)
  assert.equal(project(c,fast,'a').speed,40)
  assert.equal(project(c,fast,'b').speed,40)
  assert.throws(()=>run(fast,'Longstrider'),/ACTION|SLOT/)
  assert.throws(()=>run(base,'Longstrider',[a,b]))
  assert.throws(()=>run(base,'Longstrider',[b,b],2),/DUPLICATE/)
  assert.throws(()=>resolveSpell(c,fast,0,sight,cmd('Longstrider'),[b]),/STALE/)
  const again=run(advance(next(fast),1),'Longstrider')
  assert.equal(project(c,again,'b').speed,40)
  assert.equal(project(c,advance(again,3600),'b').speed,40)
  assert.equal(project(c,advance(again,3601),'b').speed,30)
  const faith=run(base,'Shield of Faith')
  assert.equal(faith.battle.bonus,false)
  assert.equal(project(c,faith,'b').armor,14)
  assert.equal(project(c,advance(faith,600),'b').armor,12)
  const replaced=run(next(faith),'Shield of Faith',[a])
  assert.equal(project(c,replaced,'b').armor,12)
  assert.equal(project(c,replaced,'a').armor,14)
  const hit={kind:'hit' as const,total:15,critical:false}
  const shield=cmd('Shield')
  const defend=incoming(c,faith,1,'b',hit,9,shield)
  assert.ok(defend.blocked)
  assert.equal(defend.frame.units.b.health.hp,30)
  assert.equal(defend.frame.units.b.resources.spent.spell[0],1)
  assert.equal(project(c,defend.frame,'b').armor,19)
  assert.ok(incoming(c,defend.frame,2,'b',{kind:'magicMissile'},5).blocked)
  assert.equal(project(c,advance(defend.frame,0,true),'b').armor,14)
  assert.throws(()=>incoming(c,defend.frame,2,'b',{...hit,total:22},5,shield))
  assert.ok(incoming(c,base,0,'b',{kind:'magicMissile'},7,shield).blocked)
  assert.equal(incoming(c,base,0,'b',{...hit,critical:true},8,shield).frame.units.b.health.hp,22)
  assert.throws(()=>incoming(c,faith,1,'a',hit,10),/FOCUS_EVIDENCE/)
  for(const n of [9,10]){
    const f=incoming(c,faith,1,'a',hit,10,undefined,{edition,id:'event/1/focus',faces:[n]}).frame
    assert.equal(project(c,f,'b').armor,n===10?14:12)
  }
  const afflict=new Transition(c,faith,1)
  const permanent={source:'test',owner:'b',until:{kind:'permanent'}} as const
  afflict.add('a',{...permanent,kind:'condition',id:cond('Paralyzed')})
  assert.equal(afflict.view('b').armor,12)
  for(const id of ['Blinded','Deafened','Poisoned','Paralyzed'])
    afflict.add('b',{...permanent,kind:'condition',id:cond(id)})
  afflict.add('b',{...permanent,kind:'disease',id:'sick'})
  const sick=structuredClone(base)
  sick.units.b.effects=afflict.get('b').effects
  const restored=run(sick,'Lesser Restoration',[{...b,remove:cond('Paralyzed')}])
  assert.equal(project(c,restored,'b').status.incapacitated,false)
  assert.equal(restored.battle.bonus,!modern)
  assert.equal(restored.units.b.effects.length,4)
  const cure=()=>run(sick,'Lesser Restoration',[{...b,remove:'sick'}])
  if(modern) assert.throws(cure,/RESTORATION/)
  else assert.equal(cure().units.b.effects.length,4)
  const healed=run(sick,'Heal',[b],8)
  assert.equal(healed.units.b.health.hp,120)
  const mass=run(sick,'Mass Heal',[{...a,amount:400},{...b,amount:300}])
  assert.equal(mass.units.a.health.hp,430)
  assert.equal(mass.units.b.health.hp,330)
  for(const f of [healed,mass]){
    assert.deepEqual(f.units.b.effects.map(e=>'id'in e?e.id:''),modern?[cond('Paralyzed'),'sick']:[cond('Poisoned'),cond('Paralyzed')])
  }
  assert.throws(()=>run(base,'Mass Heal',[{...a,amount:400},{...b,amount:301}]))
  const far=structuredClone(base)
  far.units.b.position=[61,0,0]
  assert.throws(()=>run(far,'Heal'),/TARGET/)
  for(const name of ['Cure Wounds','Healing Word']){
    const roll=resolveSpell(c,base,0,sight,cmd(name,2),[b])
    assert.equal(roll.kind,'roll')
    assert.equal(roll.quantity,modern?4:2)
    assert.equal(roll.sides,name==='Cure Wounds'?8:4)
    const faces=Array(roll.quantity).fill(3)
    const f=run(base,name,[b],2,faces)
    assert.equal(f.units.b.health.hp,modern?45:39)
    assert.equal(f.battle.action,name==='Healing Word')
    assert.deepEqual(run(base,name,[b],2,faces),f)
    assert.throws(()=>run(base,name,[b],2,[0]))
    const undead=structuredClone(base)
    undead.units.b.type='undead'
    assert.equal(run(undead,name,[b],2,modern?faces:undefined).units.b.health.hp,modern?45:30)
  }
  for(const name of ['Mass Healing Word','Mass Cure Wounds']){
    const sphere=name==='Mass Cure Wounds'
    const f=structuredClone(base)
    f.units.b.position=[60,0,0]
    const cast=(proof:Parameters<typeof groupHealing>[7]=[])=>groupHealing(c,f,0,sight,
      cmd(name,sphere?6:4),['a','b'],sphere?[30,0,0]:null,proof)
    const request=cast()
    assert.equal(request.kind,'rolls')
    const count=sphere?modern?6:4:modern?3:2
    assert.deepEqual(request.rolls.map(x=>[x.quantity,x.sides]),Array(2).fill([count,sphere?8:4]))
    const proof=[1,3].map((n,i)=>({edition,id:'event/0/heal/'+i,faces:Array(count).fill(n)}))
    assert.throws(()=>cast([proof[0],proof[0]]),/ROLL_BINDING/)
    const result=cast(proof)
    assert.equal(result.kind,'resolved')
    assert.equal(result.frame.units.b.health.hp,33+3*count)
    assert.equal(result.frame.units.a.health.hp,33+count)
    assert.equal(result.frame.battle.bonus,sphere)
    f.units.b.position=[61,0,0]
    assert.throws(()=>cast(),/TARGET/)
  }
  for(const name of offensive){
    const save=name==='Sacred Flame'||!modern&&name==='Poison Spray'
    const input={level:5,attackModifier:5,dc:15,reach:5,againstGrappler:false,againstCharmer:false,
      fearVisible:false,canSeeInvisible:true,threatened:false,coverAC:0,metalArmor:false,
      advantage:false,disadvantage:false,save:{base:3,cover:5,advantage:false,disadvantage:false,exhaustion:0},
      defenses:{resistant:false,vulnerable:false,immune:false}}
    const cast=(n:number,faces?:number[])=>castCantrip(c,base,0,sight,{...cmd(name),target:'b'},input,
      {test:{edition,id:'event/0/test',faces:[n]},damage:faces?{edition,id:'event/0/damage',faces}:undefined})
    const miss=cast(save?12:6)
    assert.equal(miss.kind,'avoided')
    assert.equal(miss.frame.battle.action,false)
    assert.equal(miss.frame.units.b.health.hp,30)
    const result=cast(save?11:7,[2,3])
    assert.equal(result.kind,'hit')
    const f=result.frame
    assert.equal(f.units.b.health.hp,25)
    assert.equal(f.battle.action,false)
    const v=project(c,f,'b')
    if(!save){
      const denied=castCantrip(c,base,0,sight,{...cmd(name),target:'b'},input,
        {test:{edition,id:'event/0/test',faces:[7]}},shield)
      assert.equal(denied.kind,'avoided')
      assert.equal(denied.frame.units.b.health.hp,30)
      assert.equal(denied.frame.units.b.resources.spent.spell[0],1)
    }
    if(name==='Fire Bolt'||name==='Chill Touch'&&modern){
      const wall={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
      const object=castCantrip(c,{...base,objects:{wall}},0,sight,{...cmd(name),target:'wall'},input,
        {test:{edition,id:'event/0/test',faces:[7]},damage:{edition,id:'event/0/damage',faces:[2,3]}})
      assert.equal(object.kind,'hit')
      assert.equal(object.frame.objects!.wall.hp,15)
      assert.equal(object.frame.objects!.wall.burning,name==='Fire Bolt')
    }
    if(name==='Ray of Frost'){
      assert.equal(v.speed,20)
      assert.equal(project(c,next(f),'b').speed,30)
    }
    if(name==='Shocking Grasp'){
      assert.equal(v.noOpportunity,true)
      assert.equal(v.noReaction,!modern)
      assert.equal(project(c,advance(f,0,true),'b').noOpportunity,false)
      const reaction=()=>incoming(c,f,1,'b',hit,3,shield)
      if(modern) assert.ok(reaction().blocked)
      else assert.throws(reaction,/REACTION/)
    }
    if(name==='Chill Touch'){
      const tx=new Transition(c,f,1)
      tx.heal('b',10)
      assert.equal(tx.get('b').health.hp,25)
      assert.equal(project(c,next(f),'b').noHealing,modern)
      assert.equal(project(c,advance(next(f),0,true),'b').noHealing,false)
    }
  }
  // Execute each printed attack through the state owner. Independent dice
  // maxima and modifiers come from the source witnesses in verifyStrikes.
  const verified=new Map<string,string>()
  const defenses=Object.fromEntries(damageTypes.map(k=>[k,{resistant:false,immune:false,vulnerable:false}]))
  const source={magic:false,attack:true,weapon:true,silvered:false,adamantine:false,
    good:false,blessed:false,spell:false}
  const move={actor:'a',target:'b',defenses,source,allies:[],advantage:false,disadvantage:false,
    againstGrappler:false,againstCharmer:false,fearVisible:false,canSeeInvisible:true,coverAC:0}
  let interrupted=false
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(!row.multi&&!row.strike) continue
    const sequence=row.multi??[id]
    let state=structuredClone(base)
    state.units.a.statblock=String(row.data.parent)
    state.units.a.form=row.strike?.forms?.[0]
    state.units.b.armor=1
    state.units.b.health.hp=800
    state.units.b.position=[0,0,0]
    for(const [i,action] of sequence.entries()){
      const spec=get(action).strike!
      const start=i===0?id:undefined
      const attack={edition,id:'event/0/'+i+'/attack',faces:[15]}
      const damage=spec.components.filter(x=>x.dice).map((x,j)=>({edition,id:'event/0/'+i+'/damage/'+j,
        faces:Array(x.dice!.count).fill(x.dice!.sides)}))
      const expected=maxima.get(action)!
      assert.ok(Number.isInteger(expected))
      const swing={...move,action,start}
      const hp=state.units.b.health.hp
      assert.equal(melee(c,state,i,sight,swing).kind,'attack')
      const landed=melee(c,state,i,sight,swing,{attack,damage})
      assert.equal(landed.kind,'hit')
      assert.equal(landed.frame.battle.action,false)
      assert.equal(landed.frame.units.b.health.hp,hp-expected)
      assert.equal(landed.frame.series?.remaining.length??0,sequence.length-i-1)
      assert.equal(state.units.b.health.hp,hp)
      if(!spec.creatureOnly){
        const scenery={...state,objects:{wall:{flammable:false,burning:false,carriedOrWorn:false,hp:800,threshold:0,armor:1,position:[0,0,0] as const}}}
        const objectHit=melee(c,scenery,i,sight,{...swing,target:'wall'},{attack,damage})
        assert.equal(objectHit.kind,'hit')
        assert.equal(objectHit.frame.objects!.wall.hp,800-expected)
        assert.equal(scenery.objects.wall.hp,800)
      }
      if(!interrupted&&i===0&&row.multi){
        const trial=structuredClone(state)
        trial.units.b.armor=15+spec.modifier
        const denied=melee(c,trial,i,sight,swing,{attack},shield)
        assert.equal(denied.kind,'miss')
        assert.equal(denied.frame.units.b.health.hp,hp)
        assert.equal(denied.frame.series!.remaining.length,sequence.length-1)
        assert.equal(denied.frame.battle.actors[1].reactionUsed,true)
        assert.equal(denied.frame.units.b.resources.spent.spell[0],1)
        assert.throws(()=>melee(c,denied.frame,1,sight,swing),/SERIES/)
        assert.equal(advance(denied.frame,0,true).series,undefined)
        interrupted=true
      }
      state=landed.frame
    }
    assert.throws(()=>melee(c,state,state.revision,sight,{...move,action:sequence[0]}),/SERIES/)
    verified.set(id,'melee')
  }
  assert.ok(interrupted)
  const player=structuredClone(base)
  const scores={Strength:16,Dexterity:10,Constitution:14,Intelligence:10,Wisdom:10,Charisma:10}
  const choice={classId:index.progression['fighter:class'][0],hp:'fixed' as const}
  player.units.a.hero={training:{edition,source:index.source,scores,choices:Array(5).fill(choice)},
    maximum:{Strength:20,Dexterity:20,Constitution:20,Intelligence:20,Wisdom:20,Charisma:20},
    spent:{wind:0,surge:0,indomitable:0,lastSurgeTurn:null},doses:[],books:{},bottles:{}}
  const evidence={edition,id:'event/0',faces:[7]}
  const shift={destination:[15,0,0] as const,cost:()=>15}
  assert.throws(()=>secondWind(c,player,0,'a',evidence,{...shift,cost:()=>16}))
  if(!modern) assert.throws(()=>secondWind(c,player,0,'a',evidence,shift))
  const wind=secondWind(c,player,0,'a',evidence,modern?shift:undefined)
  assert.equal(wind.kind,'resolved')
  assert.equal(wind.frame.units.a.health.hp,42)
  assert.equal(wind.frame.units.a.hero!.spent.wind,1)
  assert.equal(wind.frame.units.a.position[0],modern?15:0)
  assert.equal(wind.frame.battle.spent,0)
  assert.equal(wind.frame.battle.bonus,false)
  assert.throws(()=>secondWind(c,wind.frame,1,'a'),/ACTION/)
  verified.set(index.progression['fighter:Second Wind'][0],'secondWind')
  if(modern) verified.set(index.progression['fighter:Tactical Shift'][0],'secondWind')
  for(const [item,rule] of Object.entries(index.items)){
    const start=structuredClone(player)
    const h=start.units.a.hero!
    if(rule.kind==='study'){
      start.time=7680*60
      h.books.copy={item,availableAt:0}
      const periods:[number,number][]=Array.from({length:6},(_,n)=>[1440*n,1440*n+480])
      const century=(m:number)=>m+36500*1440
      const end=finishStudy(c,start,0,'a','copy',periods,century)
      const after=end.units.a.hero!
      assert.equal(after.training.scores[rule.ability],scores[rule.ability]+2)
      assert.equal(after.maximum[rule.ability],modern?20:22)
      assert.equal(after.books.copy.availableAt,century(7680))
      assert.throws(()=>finishStudy(c,end,1,'a','copy',periods,century))
      verified.set(item,'finishStudy')
    }
    if(rule.kind!=='duration'&&rule.kind!=='giant'&&rule.kind!=='potion') continue
    h.bottles.vial=rule.kind==='potion'?{item,kind:'healing',potency:'common',quantity:1}:
      {item,kind:'timed',quantity:1,giant:rule.kind==='giant'?'hill':undefined}
    const result=consume(c,start,0,'a','vial',rule.kind==='potion'?{...evidence,faces:[2,4]}:undefined)
    assert.equal(result.kind,'resolved')
    assert.equal(result.frame.battle.bonus,!modern)
    assert.throws(()=>consume(c,result.frame,1,'a','vial'),/INVENTORY/)
    assert.equal(h.bottles.vial.quantity,1)
    if(rule.kind==='potion') assert.equal(result.frame.units.a.health.hp,38)
    else {
      const current=benefits(c,result.frame,'a')
      if(rule.kind==='giant') assert.equal(current.strength,21)
      else if(rule.effect==='water') assert.equal(current.waterBreathing,true)
      else assert.equal(current.climbSpeed,30)
      const expired=advance(result.frame,rule.kind==='giant'?3600:rule.seconds)
      assert.deepEqual(benefits(c,expired,'a'),benefits(c,start,'a'))
      assert.equal(expired.units.a.hero!.doses.length,0)
    }
    verified.set(item,'consume')
  }

  assert.deepEqual(base,before)
  for(const n of names.filter(n=>n!=='Chill Touch')) verified.set(spell(n).id,
    offensive.includes(n)?'castCantrip':n==='Shield'?'incoming':
      ['Mass Healing Word','Mass Cure Wounds'].includes(n)?'groupHealing':'resolveSpell')
  return verified
}

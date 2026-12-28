import type {Witnesses} from './evidence.ts'
import {studyWeapons} from '../../src/domain/srd/mastery.ts'
import {finishRest} from '../../src/domain/srd/rest.ts'
import assert from 'node:assert/strict'
import {resolveSource,type Mastery} from '../../src/domain/srd/registry.ts'
import {meleeAttack} from '../../src/domain/srd/unarmed.ts'
import {project,Transition,type Catalog,type Frame,type Sight} from '../../src/domain/srd/effects.ts'

export function verifyMasteries(c:Catalog,player:Frame,sight:Sight,next:(f:Frame)=>Frame,verified:Map<string,string>,cases:Witnesses){
  const {edition}=c.index
  const get=(k:string)=>resolveSource(c.index,edition,k,c.load)
  const weapons=c.index.category.weapon.map(get)
  const find=(name:string)=>weapons.find(w=>w.name===name)!.id
  type Cmd=Parameters<typeof meleeAttack>[4]
  const setup=(name:string)=>{
    const f=structuredClone(player)
    if(edition==='2024'){
      const h=f.units.a.hero!
      const feature=c.index.progression['mastery:feature'].find(k=>get(k).data.parent===c.index.progression['fighter:class'][0])!
      h.masteries=studyWeapons(c,h,{feature,weapons:[find(name),find('Rapier'),find('Spear'),find('Sickle')],proficient:new Set()})
    }
    f.units.b.size='Large'
    f.units.b.position=[5,0,0]
    return f
  }
  function use(f:Frame,name:string,change:Partial<Cmd>={}){
    const id='event/'+f.revision+'/weapon'
    const cmd:Cmd={actor:'a',target:'b',kind:'weapon',ability:'Strength',start:f.battle.action,
      weapon:find(name),hands:2,proficient:true,mounted:false,instance:name,cover:0,
      advantage:false,disadvantage:false,fearVisible:false,againstCharmer:false,canSeeInvisible:false,
      defenses:{immune:false,vulnerable:false,resistant:false},
      proof:{edition,id,faces:[10]},damageProof:{edition,id:id+'/damage',faces:[2]},...change}
    return meleeAttack(c,f,f.revision,sight,cmd)
  }
  const run=(f:Frame,name:string,mastery:Mastery|undefined,change:Partial<Cmd>={})=>{
    const result=use(f,name,{mastery,...change})
    assert(result.kind==='resolved')
    return result.frame
  }
  const club=setup('Club')
  if(edition==='2014'){
    assert.throws(()=>run(club,'Club','Slow'))
    return
  }
  for(const feature of c.index.progression['mastery:feature']){
    const cls=get(String(get(feature).data.parent))
    const h=structuredClone(player.units.a.hero!)
    h.training.choices=[{classId:cls.id,hp:'fixed'}]
    const fighter=cls.name==='Fighter',barbarian=cls.name==='Barbarian'
    const advancing=structuredClone(h)
    const pool=['Club','Handaxe','Rapier','Dagger','Spear','Mace'].map(find)
    for(let n=1;n<=20;n++){
      advancing.training.choices=Array(n).fill({classId:cls.id,hp:'fixed'})
      const count=fighter?3+Number(n>=4)+Number(n>=10)+Number(n>=16):
        barbarian?2+Number(n>=4)+Number(n>=10):2
      const plan={feature,weapons:pool.slice(0,count),proficient:new Set(pool)}
      advancing.masteries=studyWeapons(c,advancing,plan)
      assert.equal(advancing.masteries[feature].length,count)
      assert.throws(()=>studyWeapons(c,advancing,{...plan,weapons:pool.slice(0,count-1)}))
    }
    const choices=[find('Club'),find('Handaxe'),...(fighter?[find('Rapier')]:[])]
    const study={feature,weapons:choices,proficient:new Set(choices)}
    h.masteries=studyWeapons(c,h,study)
    assert.throws(()=>studyWeapons(c,h,{...study,weapons:[]}))
    if(barbarian) assert.throws(()=>studyWeapons(c,h,{...study,weapons:[find('Longbow'),choices[1]]},true))
    if(!fighter&&!barbarian) assert.throws(()=>studyWeapons(c,h,{...study,proficient:new Set()},true))
    const revised=choices.map((_,i)=>find(['Spear','Mace','Dagger'][i]))
    const different={feature,weapons:revised,proficient:new Set(revised)}
    assert.throws(()=>studyWeapons(c,h,different))
    if(fighter||barbarian) assert.throws(()=>studyWeapons(c,h,different,true))
    else assert.deepEqual(studyWeapons(c,h,different,true)[feature],revised)
    const single=[find('Mace'),...choices.slice(1)]
    assert.deepEqual(studyWeapons(c,h,{feature,weapons:single,proficient:new Set(single)},true)[feature],single)
    cases.set(feature,{family:'studyWeapons',positive:['initial','single-replacement'],negative:['empty','without-rest'],expected:choices.length})
    verified.set(feature,'studyWeapons')
  }
  const resting=structuredClone(club)
  resting.time=28800
  const feature=Object.keys(resting.units.a.hero!.masteries!)[0]
  const study={feature,weapons:['Mace','Rapier','Spear','Sickle'].map(find),proficient:new Set<string>()}
  const log={kind:'long',start:0,startingHP:30,segments:[{kind:'sleep',seconds:28800}]} as const
  const rested=finishRest(c,resting,0,'a',log,{mastery:[study]})
  assert(rested.kind==='resolved')
  assert.deepEqual(rested.frame.units.a.hero!.masteries![feature],study.weapons)
  assert.throws(()=>finishRest(c,resting,0,'a',log,{mastery:[study,study]}))
  const claim=(name:string,mastery:Mastery)=>{
    const spec=get(find(name)).melee!.mastery!
    assert.equal(spec.name,mastery)
    assert.equal(get(spec.id).name,mastery)
    assert.throws(()=>run(setup(name),name,mastery==='Sap'?'Slow':'Sap'),/TACTICAL_MASTER/)
    cases.set(spec.id,{family:'weaponMastery',positive:[mastery],negative:['incompatible-mastery'],expected:name})
    verified.set(spec.id,'weaponAction')
  }
  assert.throws(()=>run(club,'Club','Sap'))
  assert.throws(()=>run(club,'Mace','Sap'))
  const veteran=structuredClone(club)
  veteran.units.a.hero!.training.choices=Array(9).fill(veteran.units.a.hero!.training.choices[0])
  for(const mastery of ['Push','Sap','Slow'] as const){
    const applied=run(veteran,'Rapier',mastery,mastery==='Push'?{push:{destination:[10,0,0],legal:true}}:{})
    if(mastery==='Push') assert.equal(applied.units.b.position[0],10)
    if(mastery==='Sap') assert(applied.units.b.effects.some(e=>e.kind==='sapped'))
    if(mastery==='Slow') assert.equal(project(c,applied,'b').speed,20)
  }
  assert.throws(()=>run(veteran,'Rapier','Topple'))
  assert.throws(()=>run(veteran,'Handaxe','Slow'))
  verified.set(c.index.progression['mastery:tactical'][0],'weaponAction')
  cases.set(c.index.progression['mastery:tactical'][0],{family:'tactical',positive:['Push','Sap','Slow'],negative:['Topple','unstudied'],expected:9})
  const slow=run(club,'Club','Slow')
  const twice=run(slow,'Club','Slow')
  assert.equal(project(c,twice,'b').speed,20)
  assert.equal(project(c,next(twice),'b').speed,30)
  const immune=run(club,'Club','Slow',{defenses:{immune:true,resistant:false,vulnerable:false}})
  assert.equal(project(c,immune,'b').speed,30)
  claim('Club','Slow')
  const grazed=run(setup('Glaive'),'Glaive','Graze',{proof:{edition,id:'event/0/weapon',faces:[1]},damageProof:undefined})
  assert.equal(grazed.units.b.health.hp,27)
  claim('Glaive','Graze')
  const pushed=run(setup('Pike'),'Pike','Push',{push:{destination:[15,0,0],legal:true}})
  assert.equal(pushed.units.b.position[0],15)
  assert.throws(()=>run(setup('Pike'),'Pike','Push',{push:{destination:[5,5,0],legal:true}}))
  const huge=setup('Pike')
  huge.units.b.size='Huge'
  assert.throws(()=>run(huge,'Pike','Push',{push:{destination:[10,0,0],legal:true}}))
  claim('Pike','Push')
  const staff=setup('Quarterstaff')
  assert.equal(use(staff,'Quarterstaff',{mastery:'Topple'}).kind,'save')
  for(const n of [13,14]){
    const tripped=run(staff,'Quarterstaff','Topple',{topple:{edition,id:'event/0/topple',faces:[n]}})
    assert.equal(project(c,tripped,'b').status.has('Prone'),n===13)
  }
  claim('Quarterstaff','Topple')
  const start=setup('Mace')
  start.units.b.hero=structuredClone(start.units.a.hero)
  const sap=run(start,'Mace','Sap')
  const tx=new Transition(c,sap,1)
  tx.advance(0,true)
  const query=use(tx.frame,'Mace',{actor:'b',target:'a',proof:undefined,damageProof:undefined})
  assert(query.kind==='roll'&&'select' in query.request&&query.request.select==='lower')
  const used=use(tx.frame,'Mace',{actor:'b',target:'a',proof:{edition,id:'event/2/weapon',faces:[10,8]}})
  assert(used.kind==='resolved'&&!used.frame.units.b.effects.some(e=>e.kind==='sapped'))
  assert(!next(sap).units.b.effects.some(e=>e.kind==='sapped'))
  claim('Mace','Sap')
  const vex=run(setup('Handaxe'),'Handaxe','Vex')
  const follow=use(vex,'Handaxe',{proof:undefined,damageProof:undefined})
  assert(follow.kind==='roll'&&'select' in follow.request&&follow.request.select==='higher')
  const again=use(vex,'Handaxe',{proof:{edition,id:'event/1/weapon',faces:[10,8]}})
  assert(again.kind==='resolved'&&!again.frame.units.a.effects.some(e=>e.kind==='vex'))
  assert(next(vex).units.a.effects.some(e=>e.kind==='vex'))
  assert(!next(next(vex)).units.a.effects.some(e=>e.kind==='vex'))
  claim('Handaxe','Vex')
  const blade=setup('Dagger')
  const leading=run(blade,'Club',undefined)
  const nick=run(leading,'Dagger','Nick',{extra:'nick'})
  assert.equal(nick.units.b.health.hp,23)
  assert.equal(nick.attacksLeft,1)
  assert(nick.battle.bonus)
  assert.throws(()=>run(nick,'Dagger','Nick',{extra:'nick'}))
  assert.throws(()=>run(leading,'Dagger','Nick',{extra:'nick',instance:'Club'}))
  const light=use(leading,'Dagger',{extra:'light'})
  assert(light.kind==='resolved'&&!light.frame.battle.bonus)
  claim('Dagger','Nick')
  const axe=setup('Greataxe')
  axe.units.c=structuredClone(axe.units.b)
  axe.units.c.position=[3,4,0]
  axe.battle.actors.push({...axe.battle.actors[1],id:'c'})
  const cut=run(axe,'Greataxe','Cleave')
  assert.throws(()=>use(cut,'Greataxe',{extra:'cleave'}))
  const sweep=use(cut,'Greataxe',{target:'c',extra:'cleave'})
  assert(sweep.kind==='resolved')
  assert.equal(sweep.frame.units.c.health.hp,28)
  assert.equal(sweep.frame.attacksLeft,1)
  assert.throws(()=>use(sweep.frame,'Greataxe',{target:'c',extra:'cleave'}))
  claim('Greataxe','Cleave')
}

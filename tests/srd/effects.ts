import {verifyBard} from './bard.ts'
import {verifyNatural} from './natural.ts'
import {verifyCunning} from './warlock.ts'
import type {Witnesses} from './evidence.ts'
import {verifyWave} from './wave.ts'
import {verifyPotions} from './potions.ts'
import {verifyStyles,armedPlayer} from './styles.ts'
import {verifyMasteries} from './mastery.ts'
import {verifyNet} from './net.ts'
import {verifyRanged} from './ranged.ts'
import {verifyMelee} from './melee.ts'
import {verifyCrafting,verifyWorkshop} from './crafting.ts'
import {verifyTransport} from './transport.ts'
import {verifyTraps} from './traps.ts'
import {verifyServices,verifyCoins} from './coins.ts'
import {verifyBags} from './bags.ts'
import {verifyWeather} from './weather.ts'
import {verifyObjects} from './objects.ts'
import {verifyBerries,verifyNeeds} from './needs.ts'
import {halveAttack} from '../../src/domain/srd/strikes.ts'
import {layHands} from '../../src/domain/srd/paladin.ts'
import {verifySorcery} from './sorcery.ts'
import {gearCheck,perceive,travelBenefits,cloakHood,traverse,stealth} from '../../src/domain/srd/traverse.ts'
import {verifyRest} from './rest.ts'
import {unarmed} from '../../src/domain/srd/unarmed.ts'
import {stillness,augment,setRepertoire,actionSurge} from '../../src/domain/srd/effects.ts'
import {beginFall,descend} from '../../src/domain/srd/falling.ts'
import {areaSpell,thaw} from '../../src/domain/srd/area.ts'
import assert from 'node:assert/strict'
import {stabilize,revivify,endHold,powerWord,locomotion,recoverPools,secondWind,benefits,consume,finishStudy,castCantrip,groupHealing,Transition,resolveSpell,incoming,project} from '../../src/domain/srd/effects.ts'
import type {Frame,Catalog} from '../../src/domain/srd/effects.ts'
import {spellFixture} from './spellFixture.ts'
import {verifyCastingEffects} from './verifyCastingEffects.ts'
import {verifyRecoveryEffects} from './verifyRecoveryEffects.ts'
import {verifyAreas} from './areasSuite.ts'
import {verifyLegendary} from './legendarySuite.ts'
import {verifyActions} from './actionsSuite.ts'
import {verifyTraits} from './traitsSuite.ts'
import {verifySequences} from './sequencesSuite.ts'

export function verifyEffects(c:Catalog,maxima:Map<string,number>,lines:string[],cases:Witnesses){
  const fixture=spellFixture(c)
  const {boost,vitality,proofLife,faith,shield,dying,word,kill,index,edition,modern,get,spell,cond,names,boosts,offensive,areas,beams,ready,base,before,sight,cmd,b,a,run,advance,next,permanent}=fixture
  verifyCastingEffects(c,fixture)
  // Execute each printed attack through the state owner. Independent dice
  // maxima and modifiers come from the source witnesses in verifyStrikes.
  const verified=new Map<string,string>()
  verifyObjects(c,verified,cases)
  verifyWeather(c,verified)
  verifyWave(c,base,cmd("Thunderwave",2),verified)
  verifyCrafting(c,verified,cases)
  verifyWorkshop(c,verified,cases)
  verifyTransport(c,verified,cases)
  verifyTraps(c,base,verified,cases)
  verifyCoins(c,verified,cases)
  verifyServices(c,verified,cases)
  verifyBags(c,base,sight,next,verified,cases)
  verifyRecoveryEffects(c,fixture,verified)
  cases.set(index.progression['life:death'][0],{family:'death',positive:['natural-20','third-success'],negative:['natural-one','third-failure'],expected:10})
  cases.set(index.progression['life:stable'][0],{family:'medicine',positive:['stable'],negative:['still-dying'],expected:10})
  const fallen=new Transition(c,base,0)
  fallen.add('a',{...permanent,kind:'condition',id:cond('Prone')})
  const crawl={kind:'segment',feet:5,destination:[0,5,0],difficult:true} as const
  const moved=locomotion(c,fallen.frame,1,'a',crawl)
  assert.equal(moved.battle.spent,15)
  assert.equal(locomotion(c,fallen.frame,1,'a',{...crawl,difficult:false}).battle.spent,10)
  assert.equal(locomotion(c,base,0,'a',{...crawl,difficult:false}).battle.spent,5)
  assert.deepEqual(moved.units.a.position,[0,5,0])
  if(modern) verified.set(index.progression['travel:Crawling'][0],'locomotion')
  const upright=locomotion(c,moved,2,'a',{kind:'stand'})
  assert.equal(upright.battle.spent,30)
  assert.equal(project(c,upright,'a').status.has('Prone'),false)
  assert.throws(()=>locomotion(c,upright,3,'a',{...crawl,destination:[0,10,0]}),/MOVEMENT/)
  fallen.add('a',{...permanent,kind:'condition',id:cond('Restrained')})
  assert.throws(()=>locomotion(c,fallen.frame,1,'a',{kind:'stand'}),/MOVEMENT/)
  verified.set(cond('Prone'),'locomotion')
  cases.set(cond('Prone'),{family:'locomotion',positive:['crawl','stand'],negative:['restrained-stand'],expected:30})
  if(modern) cases.set(index.progression['travel:Crawling'][0],{family:'crawl',positive:['difficult','ordinary'],negative:['upright-control'],expected:[15,10,5]})
  const suite={c,lines,maxima,verified,cases,fixture}
  verifyAreas(suite)
  verifyLegendary(suite)
  verifyActions(suite)
  verifyTraits(suite)
  verifySequences(suite)
  for(const name of areas){
    const fireball=name==='Fireball',death=name==='Circle of Death'
    const sphere=fireball||death
    const rank=death?7:name==='Burning Hands'?2:4
    const count=death?10:name==='Burning Hands'?4:9
    const sides=death&&modern?8:6
    const start=structuredClone(base)
    start.units.a.resources.material='specific'
    start.units.b.position=[sphere?130:10,0,0]
    const wall={position:start.units.b.position,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
    start.objects={wall,worn:{...wall,carriedOrWorn:true}}
    const intent={...cmd(name,rank),dc:15,aim:[sphere?120:1,0,0] as const}
    const geometry={...sight,aroundCorners:()=>true}
    const response={modifier:4,cover:0 as const,advantage:false,disadvantage:false,
      defenses:{resistant:false,immune:false,vulnerable:false}}
    const use=(face?:number,dice=false)=>areaSpell(c,start,0,intent,geometry,
      new Map([['b',{...response,save:face?{edition,id:'event/0/save/0',faces:[face]}:undefined}]]),
      dice?{edition,id:'event/0/damage',faces:Array(count).fill(1)}:undefined)
    assert.equal(use().kind,'saves')
    assert.equal(use(11).kind,'damage')
    for(const n of [10,11]){
      const done=use(n,true)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,30-(n===10?count:Math.floor(count/2)))
      assert.equal(done.frame.units.a.resources.spent.spell[rank-1],1)
      assert.equal(done.frame.objects!.wall.burning,!death&&(name!=='Lightning Bolt'||!modern))
      assert.equal(done.frame.objects!.worn.burning,false)
    }
    if(name==='Lightning Bolt'){
      start.units.b.statblock=index.names['shambling mound'].find(id=>!!get(id).creature)!
      for(const face of [1,20]){
        const outcome=use(face,true)
        assert.equal(outcome.kind,'resolved')
        assert.equal(outcome.frame.units.b.health.hp,face===1?39:34)
      }
      delete start.units.b.statblock
    }
    if(fireball){
      const assassin=index.category.statblock.find(id=>get(id).name==='Assassin')!
      start.units.b.statblock=assassin
      for(const face of [1,20]){
        const result=use(face,true)
        assert.equal(result.kind,'resolved')
        assert.equal(result.frame.units.b.health.hp,face===1?30-Math.floor(count/2):30)
      }
      delete start.units.b.statblock
    }
    const group=structuredClone(start)
    group.units.a.health.hp=800
    group.units.b.health.hp=800
    group.units.b.position=[3,0,0]
    const both=areaSpell(c,group,0,{...intent,aim:[1,0,0],includeOrigin:sphere?undefined:true},geometry,
      new Map(['a','b'].map((id,i)=>[id,{...response,save:{edition,id:'event/0/save/'+i,faces:[10+i]}}])),
      {edition,id:'event/0/damage',faces:Array(count).fill(sides)})
    assert.equal(both.kind,'resolved')
    assert.equal(both.frame.units.a.health.hp,800-count*sides)
    assert.equal(both.frame.units.b.health.hp,800-count*sides/2)
    assert.equal(start.objects.wall.burning,false)
    assert.equal(start.units.a.resources.spent.spell[rank-1],0)
    if(sphere) assert.throws(()=>areaSpell(c,start,0,{...intent,aim:[151,0,0]},geometry,new Map()),/CENTER/)
    if(fireball&&!modern) assert.throws(()=>areaSpell(c,start,0,intent,sight,new Map()),/SPREAD/)
  }
  for(const name of ['Shatter','Cone of Cold']){
    const shatter=name==='Shatter',rank=shatter?3:6,count=shatter?4:9
    const intent={...cmd(name,rank),dc:15,aim:[shatter?60:1,0,0] as const}
    const start=structuredClone(base)
    start.units.b.position=[shatter?70:60,0,0]
    start.units.b.type='construct'
    const wall={position:start.units.b.position,armor:10,hp:40,threshold:0,flammable:false,
      carriedOrWorn:false,burning:false,magical:false}
    start.objects={wall,worn:{...wall,carriedOrWorn:true},magic:{...wall,magical:true},tough:{...wall,threshold:33}}
    const roll={edition,id:'event/0/damage',faces:Array(count).fill(8)}
    const cast=(faces:number[],inorganic?:boolean)=>areaSpell(c,start,0,intent,sight,
      new Map([['b',{modifier:0,cover:0,advantage:false,disadvantage:false,inorganic,
        defenses:{resistant:false,immune:false,vulnerable:false},save:{edition,id:'event/0/save/0',faces}}]]),roll)
    const result=cast(shatter?[15,14]:[14],true)
    assert(result.kind==='resolved')
    assert.equal(result.frame.units.b.health.hp,0)
    assert.equal(result.frame.objects!.wall.hp,shatter?8:40)
    for(const id of ['worn','magic','tough']) assert.equal(result.frame.objects![id].hp,40)
    assert.equal(start.objects.wall.hp,40)
    assert.equal(result.frame.units.a.resources.spent.spell[rank-1],1)
    if(shatter){
      if(!modern) assert.throws(()=>cast([14]),/MATERIAL_RULING/)
      const saved=cast(modern?[15,16]:[15],false)
      assert(saved.kind==='resolved')
      assert.equal(saved.frame.units.b.health.hp,14)
      start.units.b.position=[71,0,0]
      const only=areaSpell(c,start,0,intent,sight,new Map(),roll)
      assert(only.kind==='resolved'&&only.frame.objects!.wall.hp===8)
      assert.throws(()=>areaSpell(c,start,0,{...intent,aim:[61,0,0]},sight,new Map()),/CENTER/)
    }else{
      assert(!result.frame.units.b.frozenStatue)
      start.units.b.health.maximum=30
      const killed=cast([14])
      assert(killed.kind==='resolved'&&killed.frame.units.b.frozenStatue)
      assert.throws(()=>thaw(c,killed.frame,1,'b',spell('Shatter').id))
      const melted=thaw(c,killed.frame,1,'b',intent.spell)
      assert(!melted.units.b.frozenStatue&&melted.units.b.health.status==='dead')
      const dying=cast([15])
      assert(dying.kind==='resolved'&&!dying.frame.units.b.frozenStatue)
    }
    verified.set(intent.spell,'areaSpell')
  }
  const {player,scores}=armedPlayer(c,base)
  const evidence={edition,id:'event/0',faces:[7]}
  const book=structuredClone(player)
  verifyRest(c,player,cases)
  verifyCunning(c,player,cases)
  verifyNatural(c,player,cases)
  verifyBard(c,player,cases)
  verifyMelee(c,player,sight)
  verifyPotions(c,player,sight,verified,cases)
  verifyStyles(c,player,sight,verified,cases)
  verifyMasteries(c,player,sight,next,verified,cases)
  verifyNet(c,player,sight,next)
  verifyRanged(c,player,sight)
  verifyBerries(c,base,player,cmd('Goodberry'))
  verifyNeeds(c,player,cases)
  for(const key of ['food','water',...modern?['foodTable','waterTable']:['food and water']]){
    const ids=index.progression['needs:'+key]
    assert.equal(ids.length,1)
    verified.set(ids[0],key.endsWith('Table')?'dailyNeeds':'provision')
  }
  verifySorcery(c,player,sight,spell('False Life').id,cases)
  for(const name of ['creation','Font of Magic','Sorcerous Restoration']){
    const ids=index.progression['sorcery:'+name]
    assert.equal(ids.length,1)
    verified.set(ids[0],name==='Sorcerous Restoration'?'restoreSorcery':'flexibleCasting')
  }
  const path={mode:'Climbing' as const,destination:[0,0,10] as const,feet:10,difficult:false,
    specialSpeed:null,requiresAdhesion:false,check:null}
  const wallPath={...path,requiresAdhesion:true}
  assert.throws(()=>traverse(c,player,0,'a',wallPath),/SURFACE/)
  const gearItem=(name:string)=>({owner:'a',instance:name,item:index.names[name].find(id=>!!index.items[id])!})
  for(const movingSilently of [true,false]){
    const worn=[gearItem('boots of elvenkind')]
    const {silentFootsteps,result}=stealth(c,player,'a',{worn,bonds:[],slippery:false},
      {id:'hide',training:'none',movingSilently,advantage:false,disadvantage:false,fearVisible:false,
        target:15,jack:false,reliable:false},{id:'hide',edition,faces:modern||movingSilently?[3,15]:[3]})
    assert.ok(silentFootsteps)
    assert.ok(typeof result==='object'&&'success' in result)
    assert.equal(result.success,modern||movingSilently)
  }
  const manta=gearItem('cloak of the manta ray')
  const cloak={worn:[manta],bonds:modern?[manta]:[],slippery:false}
  const hood=(frame:Frame,up:boolean)=>cloakHood(c,frame,frame.revision,'a',cloak,manta.instance,up)
  if(modern) assert.throws(()=>hood(player,true),/HOOD/)
  assert(!travelBenefits(c,player,'a',{...cloak,bonds:[]}).underwater)
  const equipped=modern?player:hood(player,true)
  assert(travelBenefits(c,equipped,'a',cloak).underwater)
  assert(!travelBenefits(c,equipped,'a',{...cloak,worn:[]}).underwater)
  const mantaSwim=traverse(c,equipped,equipped.revision,'a',{...path,mode:'Swimming',gear:cloak,feet:60,destination:[0,60,0]})
  assert.equal(mantaSwim.frame!.battle.spent,60)
  if(!modern){
    assert(!equipped.battle.action)
    assert.throws(()=>hood(equipped,false),/ACTION/)
    assert(!travelBenefits(c,hood(next(equipped),false),'a',cloak).underwater)
  }
  const cape=gearItem('cloak of elvenkind')
  const disguise={worn:[cape],bonds:[cape],slippery:false}
  const raised=modern?player:cloakHood(c,player,0,'a',disguise,cape.instance,true)
  const lenses={...gearItem('eyes of the eagle'),owner:'b'}
  const eyes={worn:[lenses],bonds:modern?[]:[lenses],slippery:false}
  const bare={worn:[],bonds:[],slippery:false}
  const skill={id:'look',training:'none' as const,fearVisible:false,target:10,advantage:false,
    disadvantage:false,jack:false,reliable:false}
  const crossing={...path,mode:'LiquidSurface' as const,destination:[0,10,0] as const}
  assert.throws(()=>traverse(c,player,0,'a',crossing),/LIQUID/)
  if(!modern){
    const gear={...bare,worn:[gearItem('ring of water walking')]}
    assert(travelBenefits(c,player,'a',gear).liquidSurface)
    for(const difficult of [true,false]){
      const moved=traverse(c,player,0,'a',{...crossing,gear,difficult})
      assert.equal(moved.frame!.battle.spent,difficult?20:10)
      assert.deepEqual(moved.frame!.units.a.position,crossing.destination)
    }
    assert.throws(()=>traverse(c,player,0,'a',{...crossing,gear,specialSpeed:60}),/LIQUID/)
  }else assert(!Object.values(index.items).some(spec=>spec.kind==='liquidSurface'))
  const minute={...bare,worn:[gearItem('eyes of minute seeing')]}
  const near=travelBenefits(c,player,'a',minute)
  assert.equal(near.near,1)
  assert.equal(near.darkvision,Math.max(Number(modern),travelBenefits(c,player,'a',bare).darkvision))
  assert.throws(()=>travelBenefits(c,player,'a',{...minute,worn:[...minute.worn,gearItem('goggles of night')]}),/EYEWEAR/)
  for(const subject of ['area','object','other','none'] as const) for(const sight of [true,false]) for(const feet of [1,1.01]){
    const result=gearCheck(c,player,'a',minute,{skill:'Investigation',feet,sight,subject},skill)
    assert(typeof result==='object'&&'select' in result)
    const advantage=feet===1&&(modern?subject!=='none':sight&&['area','object'].includes(subject))
    assert.equal(result.select,advantage?'higher':'single')
  }
  if(modern){
    const gloves={...bare,worn:[gearItem('gloves of thievery')]}
    assert.equal(travelBenefits(c,player,'a',gloves).concealedGloves,gloves.worn[0].instance)
    assert.throws(()=>travelBenefits(c,player,'a',{...gloves,worn:[...gloves.worn,gearItem('gloves of swimming and climbing')]}),/HANDWEAR/)
    const attempt=(gear:typeof gloves)=>gearCheck(c,player,'a',gear,{skill:'Sleight of Hand',sight:false},skill,
      {edition,id:'look',faces:[10]})
    const base=attempt(bare),boost=attempt(gloves)
    assert(typeof base==='object'&&typeof boost==='object'&&'total' in base&&'total' in boost)
    assert(base.total!==undefined)
    assert.equal(boost.total,base.total+5)
  }else assert(!index.names['gloves of thievery'])
  for(const hiding of [true,false]){
    const hide=stealth(c,raised,'a',disguise,{...skill,movingSilently:false,hiding})
    assert(typeof hide.result==='object'&&'select' in hide.result)
    assert.equal(hide.result.select,modern||hiding?'higher':'single')
  }
  assert.equal(travelBenefits(c,player,'a',disguise).camouflage,modern)
  assert(!travelBenefits(c,raised,'a',{...disguise,bonds:[]}).camouflage)
  const observed=structuredClone(raised)
  observed.units.b.hero=structuredClone(player.units.a.hero)
  const look=(sight:boolean,lens:boolean,hidden:boolean,clear=true,size=2)=>perceive(c,observed,'b',lens?eyes:bare,
    {actor:'a',gear:hidden?disguise:bare},{...skill,sense:sight?'sight':'hearing',clear,size})
  for(const sight of [true,false]) for(const lens of [true,false]) for(const hidden of [true,false]){
    const res=look(sight,lens,hidden)
    const high=sight&&lens,low=hidden&&(sight||modern)
    assert(typeof res.roll==='object'&&'select' in res.roll)
    assert.equal(res.roll.select,high===low?'single':high?'higher':'lower')
    assert.equal(res.distantDetail,high)
  }
  assert(!look(true,true,false,false).distantDetail)
  assert(!look(true,true,false,true,1).distantDetail)
  const shoes=gearItem('slippers of spider climbing')
  const gear={worn:[shoes],bonds:[shoes],slippery:false}
  assert.equal(traverse(c,player,0,'a',{...wallPath,gear}).handsFree,true)
  assert.throws(()=>traverse(c,player,0,'a',{...wallPath,gear:{...gear,slippery:true}}),/SURFACE/)
  const swim=traverse(c,player,0,'a',{...path,mode:'Swimming',feet:40,destination:[0,40,0],
    gear:{...gear,worn:[gearItem('ring of swimming')]}})
  assert.equal(swim.frame!.battle.spent,40)
  const spider={kind:'spider' as const,targets:[{target:'a',willing:true}]}
  const sticky=boost('Spider Climb',spider)
  const climbed=traverse(c,sticky,1,'a',wallPath)
  assert.equal(climbed.kind,'moved')
  assert.equal(climbed.handsFree,true)
  assert.equal(climbed.frame.battle.spent,10)
  assert.throws(()=>traverse(c,advance(sticky,3600),2,'a',wallPath),/SURFACE/)
  const doubleClimb=()=>boost('Spider Climb',{...spider,targets:[...spider.targets,{target:'b',willing:true}]},base,3)
  if(modern) assert.ok(project(c,doubleClimb(),'b').spider)
  else assert.throws(doubleClimb)
  for(const mode of ['Climbing','Swimming'] as const){
    const route={...path,mode}
    assert.equal(traverse(c,player,0,'a',route).frame!.battle.spent,20)
    assert.equal(traverse(c,player,0,'a',{...route,difficult:true}).frame!.battle.spent,30)
    assert.equal(traverse(c,player,0,'a',{...route,specialSpeed:20}).frame!.battle.spent,10)
    const check={dc:modern?15:12,training:'proficient' as const,jack:false,reliable:false,
      advantage:false,disadvantage:false,fearVisible:false}
    const gloves=gearItem('gloves of swimming and climbing')
    const gear={worn:[gloves],bonds:[gloves],slippery:false}
    assert.equal(travelBenefits(c,player,'a',gear).grantSpeed,modern)
    const gloved=(n:number,active=true)=>traverse(c,player,0,'a',{...route,gear:active?gear:{...gear,bonds:[]},check:{...check,dc:15}},
      {edition,id:'event/0/athletics',faces:[n]})
    assert.equal(gloved(3).kind,'failed')
    assert.equal(gloved(4,false).kind,'failed')
    assert.equal(gloved(4).frame!.battle.spent,10)
    const attempt=(n:number)=>traverse(c,player,0,'a',{...route,check},{edition,id:'event/0/athletics',faces:[n]})
    assert.equal(attempt(check.dc-6).kind,'moved')
    const miss=attempt(check.dc-7)
    assert.equal(miss.kind,'failed')
    assert.deepEqual(miss.frame.units.a.position,[0,0,0])
    const npc=structuredClone(base)
    npc.units.a.statblock=index.category.statblock[0]
    assert.equal(traverse(c,npc,0,'a',{...route,check:{...check,training:null}}).kind,'roll')
    assert.throws(()=>traverse(c,npc,0,'a',{...route,check}),/ATHLETICS/)
    verified.set(index.progression['travel:'+mode][0],'traverse')
    if(modern||mode==='Swimming'){
      const modes=modern?[mode]:['Climbing','Swimming']
      cases.set(index.progression['travel:'+mode][0],{family:'traverse',positive:modes.map(m=>m+'/ordinary'),
        negative:modes.map(m=>m+'/failed-check'),expected:[20,30,10]})
    }
    if(modern) assert.throws(()=>traverse(c,player,0,'a',{...route,check:{...check,dc:14}}),/DC/)
  }
  cases.set(manta.item,{family:'manta',positive:['underwater'],negative:['not-worn','unbound'],expected:60})
  cases.set(minute.worn[0].item,{family:'nearVision',positive:['near'],negative:['duplicate-eyewear'],expected:1})
  cases.set(lenses.item,{family:'distanceVision',positive:['detail'],negative:['without-lens'],expected:true})
  cases.set(cape.item,{family:'camouflage',positive:['hiding'],negative:['unbound'],expected:modern})
  if(modern) cases.set(gearItem('gloves of thievery').item,{family:'gloves',positive:['bonus'],negative:['duplicate-gloves'],expected:5})
  else cases.set(gearItem('ring of water walking').item,{family:'liquid',positive:['cross'],negative:['no-ring'],expected:10})
  cases.set(gearItem('gloves of swimming and climbing').item,{family:'gloves',positive:['check'],negative:['failed-check'],expected:10})
  const ground={liquid:false,defenses:{immune:false,vulnerable:false,resistant:false}}
  const assault={actor:'a',target:'b',kind:'damage' as const,advantage:false,disadvantage:false,
    fearVisible:false,againstCharmer:false,canSeeInvisible:true,cover:0 as const,defenses:ground.defenses}
  const hitBare=(f:Frame,start:boolean)=>unarmed(c,f,f.revision,sight,{...assault,start,
    proof:{edition,id:'event/'+f.revision+'/unarmed',faces:[12]}})
  for(const key of index.category.creaturePart){
    const row=get(key)
    if(row.name!=='Parry') continue
    const defender=structuredClone(player)
    const block=String(row.data.parent)
    defender.units.b.statblock=block
    const deflect=(face:number,frame=defender)=>unarmed(c,frame,frame.revision,sight,
      {...assault,start:frame.revision===0,reaction:{parry:'melee'},
        proof:{edition,id:'event/'+frame.revision+'/unarmed',faces:[face]}})
    assert.throws(()=>deflect(5),/TRIGGER/)
    const defended=deflect(6)
    assert.equal(defended.kind,'resolved')
    assert.equal(defended.success,false)
    assert.equal(defended.frame.units.b.health.hp,30)
    assert.equal(defended.frame.battle.actors[1].reactionUsed,true)
    assert.equal(project(c,defended.frame,'b').armor,12)
    assert.throws(()=>deflect(6,defended.frame),/REACTION/)
    assert.equal(deflect(20).success,true)
    const again=new Transition(c,defender,0)
    again.action('a','reaction')
    again.frame.units.a.statblock=block
    again.advance(0,true)
    assert.equal(again.frame.battle.actors[0].reactionUsed,get(block).name!=='Marilith')
  }
  const trained=(name:string,levels:number)=>{
    const data=structuredClone(player)
    data.units.a.size='Medium'
    data.units.b.size='Large'
    data.units.b.health.hp=800
    const classId=index.category.class.find(k=>get(k).name===name)!
    data.units.a.hero!.training.choices=Array(levels).fill({classId,hp:'fixed'})
    return data
  }
  for(const n of [17,18,20]){
    const champion=trained('Fighter',n)
    champion.units.a.health.hp=400
    assert.equal(next(champion).units.a.health.hp,n>=18?407:400)
    champion.units.a.health.hp=401
    assert.equal(next(champion).units.a.health.hp,401)
    const dying=structuredClone(champion)
    dying.units.a.health.hp=0
    dying.units.a.health.status='dying'
    for(const face of [17,18,19,20]){
      const t=new Transition(c,dying,0)
      t.advance(0,true)
      const empowered=modern&&n>=18
      t.advance(0,true,undefined,[],{die:{edition,id:'event/0/death',faces:empowered?[1,face]:[face]}})
      assert.equal(t.get('a').health.hp,face>=(empowered?18:20)?1:0)
    }
    const foe=trained('Rogue',n)
    const start=trained('Fighter',5)
    start.units.b.hero=foe.units.a.hero
    const test=()=>unarmed(c,start,0,sight,{...assault,start:true,advantage:true})
    const roll=test()
    assert.equal(roll.kind,'roll')
    assert.ok('quantity' in roll.request)
    assert.equal(roll.request.quantity,n>=18?1:2)
    start.units.b.effects.push({...permanent,kind:'condition',id:cond('Incapacitated')})
    const down=test()
    assert.equal(down.kind,'roll')
    assert.ok('quantity' in down.request)
    assert.equal(down.request.quantity,2)
  }
  for(const [name,handler] of [['Survivor','advance'],['Elusive','elusive'],['Slippery Mind','derive'],
    ['Fast Movement','defense'],['Unarmored Movement','defense']]){
    const ids=index.progression['passive:'+name]
    assert.equal(ids.length,1)
    verified.set(ids[0],handler)
  }
  if(modern) verified.set(index.progression['passive:Acrobatic Movement'][0],'defense')
  cases.set(index.progression['passive:Survivor'][0],{family:'survivor',positive:['start-below-half'],negative:['above-half','before-18'],expected:407})
  cases.set(index.progression['passive:Elusive'][0],{family:'elusive',positive:['cancel-advantage'],negative:['incapacitated','before-18'],expected:1})
  cases.set(index.progression[modern?'passive:Acrobatic Movement':'passive:Unarmored Movement'][0],
    {family:'surface',positive:['vertical','liquid'],negative:['armored','before-nine'],expected:10})
  for(const kind of ['vertical','liquid'] as const){
    const equipment={suit:null,shield:null,speed:30,training:[],ignoreStrengthPenalty:false}
    const step={kind:'segment' as const,destination:[0,0,10] as const,feet:10,difficult:false,surface:{kind,equipment}}
    assert.throws(()=>locomotion(c,trained('Monk',8),0,'a',step),/ACROBATIC/)
    assert.equal(locomotion(c,trained('Monk',9),0,'a',step).battle.spent,10)
    assert.throws(()=>locomotion(c,trained('Monk',9),0,'a',{...step,surface:{kind,
      equipment:{...equipment,suit:index.category.armor[0]}}}),/ACROBATIC/)
  }
  for(const n of [13,14,20]){
    const target=structuredClone(base)
    target.units.b.hero=trained('Monk',n).units.a.hero
    const hero=target.units.b.hero!
    const retry=(first:number,face?:number)=>areaSpell(c,target,0,{...cmd('Burning Hands'),dc:15,aim:[3,4,0]},sight,
      new Map([['b',{modifier:0,cover:0,advantage:false,disadvantage:false,
        defenses:ground.defenses,save:{edition,id:'event/0/save/0',faces:[first]},
        discipline:{replacement:face?{edition,id:'event/0/save/0/discipline',faces:[face]}:undefined}}]]),
      face?{edition,id:'event/0/damage',faces:[3,3,3]}:undefined)
    if(n===13){
      assert.throws(()=>retry(14,15),/DISCIPLINE/)
      continue
    }
    assert.throws(()=>retry(15,14),/FAILED_SAVE/)
    assert.equal(retry(14).kind,'saves')
    assert.equal(hero.disciplineSpent,undefined)
    for(const face of [1,15]){
      const done=retry(14,face)
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,face===15?30:26)
      assert.equal(done.frame.units.b.hero!.disciplineSpent,1)
      for(const rest of ['short','long'] as const){
        const recover=(seconds:number):Frame=>recoverPools(c,done.frame,1,'b',rest,undefined,undefined,seconds)
        assert.equal(recover(1799).units.b.hero!.disciplineSpent,modern?undefined:1)
        assert.equal(recover(1800).units.b.hero!.disciplineSpent,undefined)
      }
    }
    hero.disciplineSpent=n
    assert.throws(()=>retry(14,15))
  }
  verified.set(index.progression[modern?'passive:Disciplined Survivor':'passive:Diamond Soul'][0],'disciplineSave')
  cases.set(index.progression[modern?'passive:Disciplined Survivor':'passive:Diamond Soul'][0],
    {family:'disciplineSave',positive:['reroll','rest'],negative:['exhausted-pool'],expected:1})
  assert.deepEqual(halveAttack([3,5,4],[1]),[1,3,2])
  assert.deepEqual(halveAttack([3,5,4],[0]),[2,2,2])
  assert.throws(()=>halveAttack([3,5,4],[]),/ROUNDING/)
  assert.throws(()=>halveAttack([3,5,4],[2]),/ROUNDING/)
  const uncanny={uncanny:true} as const
  for(const n of [4,5]){
    const dodge=trained('Fighter',5)
    dodge.units.b.hero=trained('Rogue',n).units.a.hero
    const dodgeAttack=(visible:boolean,face=12)=>unarmed(c,dodge,0,
      {...sight,visible:actor=>actor==='a'||visible},{...assault,start:true,reaction:uncanny,
        proof:{edition,id:'event/0/unarmed',faces:visible?[face]:[face,face]}})
    assert.throws(()=>dodgeAttack(false),/UNCANNY/)
    assert.throws(()=>dodgeAttack(true,1),/TRIGGER/)
    if(n===4){
      assert.throws(()=>dodgeAttack(true),/UNCANNY/)
      continue
    }
    const blocked=dodgeAttack(true)
    assert.equal(blocked.kind,'resolved')
    assert.equal(blocked.frame.units.b.health.hp,798)
    assert.equal(blocked.frame.battle.actors[1].reactionUsed,true)
    assert.equal(dodge.units.b.health.hp,800)
    const bolt=structuredClone(base)
    bolt.units.b.hero=dodge.units.b.hero
    const spellHit=castCantrip(c,bolt,0,sight,{...cmd('Fire Bolt'),target:'b'},
      {level:5,attackModifier:5,dc:15,reach:5,againstGrappler:false,againstCharmer:false,
        fearVisible:false,canSeeInvisible:true,threatened:false,coverAC:0,metalArmor:false,
        advantage:false,disadvantage:false,save:{base:0,cover:0,advantage:false,disadvantage:false,exhaustion:0},
        defenses:{resistant:false,vulnerable:true,immune:false}},
      {test:{edition,id:'event/0/test',faces:[10]},damage:{edition,id:'event/0/damage',faces:[2,3]}},uncanny)
    assert.equal(spellHit.kind,'hit')
    assert.equal(spellHit.frame.units.b.health.hp,26)
    assert.equal(spellHit.frame.battle.actors[1].reactionUsed,true)
  }
  verified.set(index.progression['passive:Uncanny Dodge'][0],'uncanny')
  cases.set(index.progression['passive:Uncanny Dodge'][0],{family:'uncanny',positive:['weapon','spell'],negative:['unseen','wrong-trigger'],expected:{hp:798}})
  for(const n of [6,7,9,10]){
    const f=trained('Monk',n)
    const tx=new Transition(c,f,0)
    for(const name of ['Charmed','Charmed','Frightened','Poisoned'])
      tx.add('a',{...permanent,kind:'condition',id:cond(name)})
    tx.add('a',{...permanent,kind:'disease',id:'sick'})
    if(modern){
      const remove=(name:string)=>tx.advance(1,true,undefined,[],undefined,{selfRestoration:cond(name)})
      if(n<10) assert.throws(()=>remove('Charmed'),/SELF_RESTORATION/)
      else{
        assert.throws(()=>remove('Prone'),/SELF_RESTORATION/)
        remove('Charmed')
        assert.equal(tx.get('a').effects.length,3)
        assert(!tx.view('a').status.has('Charmed'))
        assert(tx.view('a').status.has('Frightened'))
      }
    }else{
      assert.equal(tx.get('a').effects.length,n<10?5:3)
      if(n<7) assert.throws(()=>stillness(c,tx.frame,1,'a',1),/STILLNESS/)
      else{
        const calm=stillness(c,tx.frame,1,'a',1)
        assert.equal(calm.battle.action,false)
        assert.equal(calm.units.a.effects.length,tx.get('a').effects.length-1)
        assert(project(c,calm,'a').status.has('Charmed'))
      }
    }
  }
  if(modern) cases.set(index.progression['passive:Self-Restoration'][0],{family:'restore',positive:['remove-charm'],negative:['prone','early'],expected:10})
  else{
    cases.set(index.progression['passive:Stillness of Mind'][0],{family:'stillness',positive:['remove-one'],negative:['early'],expected:7})
    cases.set(index.progression['passive:Purity of Body'][0],{family:'purity',positive:['immunity'],negative:['early'],expected:10})
  }
  if(modern) verified.set(index.progression['passive:Self-Restoration'][0],'advance')
  else{
    verified.set(index.progression['passive:Stillness of Mind'][0],'stillness')
    verified.set(index.progression['passive:Purity of Body'][0],'pure')
    const immune=structuredClone(base)
    immune.units.b.hero=trained('Monk',10).units.a.hero
    const poisonHit=castCantrip(c,immune,0,sight,{...cmd('Poison Spray'),target:'b'},
      {level:1,attackModifier:5,dc:15,reach:5,againstGrappler:false,againstCharmer:false,
        fearVisible:false,canSeeInvisible:true,threatened:false,coverAC:0,metalArmor:false,
        advantage:false,disadvantage:false,save:{base:0,cover:0,advantage:false,disadvantage:false,exhaustion:0},
        defenses:ground.defenses},
      {test:{edition,id:'event/0/test',faces:[3]},damage:{edition,id:'event/0/damage',faces:[10]}})
    assert.equal(poisonHit.kind,'hit')
    assert.equal(poisonHit.frame.units.b.health.hp,30)
  }
  const touch=(f:Frame,points:number,target='b')=>layHands(c,f,f.revision,sight,'a',target,
    modern?{kind:'modern',points,conditions:[]}:{kind:'legacy',points,afflictions:[]})
  for(let n=1;n<=20;n++){
    const paladin=trained('Paladin',n)
    paladin.units.b.health.hp=30
    const used=touch(paladin,n*5)
    assert.equal(used.available,0)
    assert.equal(used.frame.units.b.health.hp,30+n*5)
    assert.equal(used.frame.battle.bonus,!modern)
    assert.equal(used.frame.battle.action,modern)
    assert.throws(()=>touch(paladin,n*5+1))
    const short=recoverPools(c,next(used.frame),3,'a','short')
    assert.throws(()=>touch(short,1))
    const long=recoverPools(c,short,4,'a','long')
    assert.equal(touch(long,1,'a').available,n*5-1)
  }
  assert.throws(()=>touch(player,1),/LAY_HANDS/)
  for(const type of ['undead','construct'] as const){
    const paladin=trained('Paladin',1)
    paladin.units.b.health.hp=30
    paladin.units.b.type=type
    assert.equal(touch(paladin,5).frame.units.b.health.hp,modern?35:30)
  }
  const infirm=trained('Paladin',14)
  const patient=infirm.units.b
  patient.health.hp=20
  const poison=cond('Poisoned')
  patient.effects=[{...permanent,kind:'condition',id:poison,poison:'dose1'},
    {...permanent,kind:'speed',amount:-10,poison:'dose1'},{...permanent,kind:'disease',id:'patient'}]
  if(modern){
    const batch=['Blinded','Deafened','Paralyzed','Stunned','Frightened','Charmed'].map(cond)
    for(const id of batch) patient.effects.push({...permanent,kind:'condition',id})
    const cleanse=(conditions:string[])=>layHands(c,infirm,0,sight,'a','b',{kind:'modern',points:2,conditions})
    const cleaned=cleanse([...batch,poison])
    assert.equal(cleaned.available,33)
    assert.equal(cleaned.frame.units.b.health.hp,22)
    assert.equal(cleaned.frame.units.b.effects.length,2)
    assert.throws(()=>cleanse([poison,poison]),/DUPLICATE/)
    assert.throws(()=>cleanse([cond('Prone')]),/TOUCH_CONDITION/)
    infirm.units.a.hero!.training.choices.pop()
    assert.throws(()=>cleanse(batch),/TOUCH_CONDITION/)
    assert.equal(cleanse([poison]).available,58)
  }else{
    const cleanse=(afflictions:number[],points=0)=>layHands(c,infirm,0,sight,'a','b',{kind:'legacy',points,afflictions})
    const cleaned=cleanse([0,2])
    assert.equal(cleaned.available,60)
    assert.equal(cleaned.frame.units.b.effects.length,0)
    assert.throws(()=>cleanse([0,1]),/AFFLICTION/)
    assert.throws(()=>cleanse([2],1),/ALTERNATIVE/)
    for(const n of [2,3]){
      const target=new Transition(c,trained('Paladin',n),0)
      target.add('a',{...permanent,kind:'disease',id:'sick'})
      assert.equal(target.get('a').effects.length,n===2?1:0)
    }
  }
  cases.set(index.progression['paladin:lay on hands'][0],{family:'healing',positive:['healing','cleanse'],negative:['non-paladin'],expected:modern?35:30})
  cases.set(index.progression[modern?'paladin:restoring touch':'paladin:divine health'][0],modern?
    {family:'restoringTouch',positive:['batch'],negative:['duplicate','early'],expected:33}:
    {family:'divineHealth',positive:['immune'],negative:['early'],expected:3})
  verified.set(index.progression['paladin:lay on hands'][0],'layHands')
  verified.set(index.progression[modern?'paladin:restoring touch':'paladin:divine health'][0],modern?'layHands':'add')
  for(const name of ['Barbarian','Fighter','Monk','Paladin','Ranger']){
    for(const level of [4,5,10,11,19,20]){
      const total=level<5?1:name!=='Fighter'||level<11?2:level<20?3:4
      let f=trained(name,level)
      for(let j=0;j<total;j++){
        const attack=hitBare(f,!j)
        assert.ok(attack.frame)
        f=attack.frame
        assert.equal(f.units.b.health.hp,800-(j+1)*4)
        assert.equal(f.attacksLeft,total-1-j)
      }
      assert.throws(()=>hitBare(f,false),/ATTACK_ACTION/)
      assert.throws(()=>hitBare(f,true),/ACTION/)
    }
  }
  const combined=trained('Fighter',5)
  const beginner=trained('Wizard',1)
  beginner.units.a.ready=[]
  const classId=beginner.units.a.hero!.training.choices[0].classId
  const cantrips=['Fire Bolt','Ray of Frost','Shocking Grasp'].map(n=>spell(n).id)
  const spells=['Shield','Burning Hands','Magic Missile','Feather Fall'].slice(0,modern?4:1).map(n=>spell(n).id)
  const plan={cantrips,spells,book:new Set(spells)}
  const prepared=setRepertoire(c,beginner,0,'a',classId,plan,'initial')
  assert.equal(prepared.units.a.ready.length,modern?7:4)
  assert.equal(beginner.units.a.ready.length,0)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,book:new Set()},'initial'),/SPELLBOOK/)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,spells:[]},'initial'),/SELECTION/)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,spells:[spell('Fireball').id,...spells.slice(1)]},'initial'),/SPELL_LEVEL/)
  assert.throws(()=>setRepertoire(c,beginner,0,'a',classId,{...plan,cantrips:Array(3).fill(cantrips[0])},'initial'),/DUPLICATE/)
  const cleric=trained('Cleric',3)
  cleric.units.a.ready=[]
  cleric.units.b.health.hp=30
  const priest=cleric.units.a.hero!.training.choices[0].classId
  const domainCure=resolveSpell(c,cleric,0,sight,{...cmd('Cure Wounds'),classId:priest},[b],
    {edition,id:'event/0',faces:modern?[4,4]:[4]})
  assert.equal(domainCure.kind,'resolved')
  assert.equal(domainCure.frame.units.b.health.hp,modern?38:34)
  const warlock=trained('Warlock',5)
  const pactClass=warlock.units.a.hero!.training.choices[0].classId
  warlock.units.a.ready=[]
  warlock.units.a.resources.capacity={spellSlots:Array(9).fill(0),pact:{count:2,level:3}}
  const blast=()=>areaSpell(c,warlock,0,{...cmd('Fireball'),classId:pactClass,slot:{pool:'pact',rank:3},aim:[20,0,0],dc:13},
    {...sight,aroundCorners:()=>true},new Map(['a','b'].map(id=>[id,{modifier:1,cover:0,
      advantage:false,disadvantage:false,defenses:ground.defenses}])))
  if(!modern){
    assert.throws(blast,/REPERTOIRE/)
    warlock.units.a.ready.push({spell:spell('Fireball').id,classId:pactClass,modifier:0})
  }
  assert.equal(blast().kind,'saves')
  if(modern){
    const druid=trained('Druid',5)
    druid.units.a.ready=[]
    const land=(n:string)=>index.names[n].find(i=>get(i).category==='table')!
    druid.units.a.hero!.land=land('arid land')
    const desert=()=>areaSpell(c,druid,0,{...cmd('Fireball'),classId:druid.units.a.hero!.training.choices[0].classId,
      aim:[100,0,0],dc:13},sight,new Map())
    assert.equal(desert().kind,'resolved')
    druid.units.a.hero!.land=land('polar land')
    assert.throws(desert,/REPERTOIRE/)
  }
  combined.units.a.hero!.training.scores.Dexterity=14
  combined.units.a.hero!.training.scores.Wisdom=14
  combined.units.a.hero!.training.choices.push(...trained('Ranger',5).units.a.hero!.training.choices)
  const combinedHit=hitBare(combined,true)
  assert.equal(combinedHit.frame!.attacksLeft,1)
  for(const key of index.progression['attack:extra']){
    if(key===index.progression['fighter:Extra Attack'][0]) continue
    const owner=get(String(get(key).data[modern?'parent':'owner'])).name
    assert(['Barbarian','Monk','Paladin','Ranger'].includes(owner))
    cases.set(key,{family:'extraAttack',positive:['two-attacks'],negative:['third-attack'],expected:owner})
  }
  for(const k of index.progression['attack:extra']) verified.set(k,'takeAttack')
  for(const key of ['Two Extra Attacks','Three Extra Attacks'])
    if(modern) verified.set(index.progression['fighter:'+key][0],'takeAttack')
  const spent=hitBare(player,true).frame!
  const surged=actionSurge(c,spent,1,'a')
  assert.equal(surged.units.a.hero!.spent.surge,1)
  assert.throws(()=>actionSurge(c,surged,2,'a'),/SURGE/)
  const renewed=hitBare(surged,true).frame!
  assert.equal(renewed.attacksLeft,1)
  assert.throws(()=>hitBare(renewed,true),/ACTION/)
  assert.equal(next(surged).battle.surge,undefined)
  const magicSurge=()=>run(surged,'Longstrider')
  if(modern) assert.throws(magicSurge,/ACTION/)
  else assert.equal(project(c,magicSurge(),'b').speed,40)
  verified.set(index.progression['fighter:Action Surge'][0],'actionSurge')
  const maneuvers=trained('Fighter',5)
  const command={actor:'a',target:'b',start:true,advantage:false,disadvantage:false,againstCharmer:false,
    save:'Str' as const,modifier:0,proof:{edition,id:'event/0/unarmed',faces:[13]}}
  const hold={...command,kind:'grapple' as const,hand:'left',free:true}
  if(modern){
    assert.throws(()=>unarmed(c,maneuvers,0,sight,{...hold,free:false}),/HAND/)
    const grappled=unarmed(c,maneuvers,0,sight,hold).frame!
    assert.equal(project(c,grappled,'b').speed,0)
    assert.throws(()=>unarmed(c,grappled,1,sight,{...hold,start:false}),/HAND/)
    const resisted=unarmed(c,maneuvers,0,sight,{...hold,save:'Dex',proof:{...command.proof,faces:[14]}})
    assert.equal(resisted.success,false)
    const prone=unarmed(c,maneuvers,0,sight,{...command,kind:'prone'}).frame!
    assert.ok(project(c,prone,'b').status.has('Prone'))
    const pushed=unarmed(c,grappled,1,sight,{...command,start:false,proof:{edition,id:'event/1/unarmed',faces:[1]},
      kind:'push',destination:[6,8,0],legal:true}).frame!
    assert.equal(project(c,pushed,'b').speed,30)
    assert.deepEqual(pushed.units.b.position,[6,8,0])
    cases.set(index.progression['attack:unarmed'][0],{family:'unarmed',positive:['grapple','push','prone'],negative:['resisted','occupied-hand'],expected:[6,8,0]})
    verified.set(index.progression['attack:unarmed'][0],'unarmed')
  }else assert.throws(()=>unarmed(c,maneuvers,0,sight,hold),/MANEUVER/)
  if(!modern){
    const opposed={modifier:2,advantage:false,disadvantage:false,evidence:{edition,id:'event/0/opponent',faces:[10]}}
    const legacy={actor:'a',target:'b',start:true,againstCharmer:false,athletics:3,skill:'Acrobatics' as const,
      advantage:false,disadvantage:false,opposed,proof:{edition,id:'event/0/initiator',faces:[10]}}
    const grab={...legacy,kind:'grapple' as const,hand:'left',free:true}
    const tied=unarmed(c,maneuvers,0,sight,{...grab,athletics:2})
    assert.equal(tied.success,false)
    const grabbed=unarmed(c,maneuvers,0,sight,grab).frame!
    assert.equal(project(c,grabbed,'b').speed,0)
    const dragged=locomotion(c,grabbed,1,'a',{kind:'segment',feet:15,destination:[15,0,0],drag:'b',difficult:false})
    assert.equal(dragged.battle.spent,15)
    assert.throws(()=>locomotion(c,grabbed,1,'a',{kind:'segment',feet:16,destination:[16,0,0],drag:'b',difficult:false}),/MOVEMENT/)
    const turn=advance(grabbed,0,true)
    for(const n of [10,11]){
      const escaped=endHold(c,turn,2,'b','b','event/0',{skill:'Acrobatics',modifier:2,advantage:false,
        disadvantage:false,evidence:{edition,id:'event/2/initiator',faces:[n]},
        opposed:{...opposed,evidence:{edition,id:'event/2/opponent',faces:[10]}}})
      assert.equal(escaped.kind,n===10?'held':'released')
    }
    const push=unarmed(c,maneuvers,0,sight,{...legacy,kind:'push',destination:[6,8,0],legal:true})
    assert.deepEqual(push.frame!.units.b.position,[6,8,0])
    const prone=unarmed(c,maneuvers,0,sight,{...legacy,kind:'prone'})
    assert.ok(project(c,prone.frame!,'b').status.has('Prone'))
    const tie=unarmed(c,maneuvers,0,sight,{...legacy,kind:'prone',athletics:2})
    assert.equal(tie.success,false)
    cases.set(index.progression['contest:Grappling'][0],{family:'grapple',positive:['hold','escape'],negative:['tie','drag-too-far'],expected:0})
    cases.set(index.progression['contest:Shoving a Creature'][0],{family:'shove',positive:['push','prone'],negative:['tie'],expected:[6,8,0]})
    for(const n of ['Grappling','Shoving a Creature']) verified.set(index.progression['contest:'+n][0],'unarmed')
  }
  for(const cls of ['Rogue','Monk','Barbarian']){
    const classId=index.category.class.find(id=>get(id).name===cls)!
    for(const level of [6,7]){
      const group=structuredClone(player)
      group.units.b.hero=group.units.a.hero
      delete group.units.a.hero
      group.units.b.hero!.training.choices=Array(level).fill({classId,hp:'fixed'})
      const evasion=cls!=='Barbarian'&&level===7
      for(const saved of [false,true]){
        const face=saved?15:14
        const ability=areaSpell(c,group,0,{...cmd('Burning Hands'),dc:15,aim:[3,4,0]},sight,
          new Map([['b',{visible:true,modifier:0,cover:0,advantage:false,disadvantage:false,
            defenses:ground.defenses,save:{edition,id:'event/0/save/0',faces:cls==='Barbarian'?[1,face]:[face]}}]]),
          {edition,id:'event/0/damage',faces:[3,3,3]})
        assert.equal(ability.kind,'resolved')
        assert.equal(ability.frame.units.b.health.hp,30-(saved&&evasion?0:saved||evasion?4:9))
      }
      if(evasion){
        group.units.b.effects.push({...permanent,kind:'condition',id:cond('Paralyzed')})
        const automatic=areaSpell(c,group,0,{...cmd('Burning Hands'),dc:15,aim:[3,4,0]},sight,
          new Map([['b',{modifier:0,cover:0,advantage:false,disadvantage:false,defenses:ground.defenses}]]),
          {edition,id:'event/0/damage',faces:[3,3,3]})
        assert.equal(automatic.kind,'resolved')
        assert.equal(automatic.frame.units.b.health.hp,modern?21:26)
      }
    }
    const key='training:'+cls+':'+(cls==='Barbarian'?'Danger Sense':'Evasion')
    verified.set(index.progression[key][0],'dexterityTraits')
    cases.set(index.progression[key][0],{family:'dexterityTraits',positive:['successful-save'],negative:['failed-save'],expected:cls==='Barbarian'?[26,21]:[30,26]})
  }
  const begin=(feet:number)=>beginFall(c,base,0,[{actor:'a',feet}],sight)
  const dice=(faces:number[])=>({edition,id:'event/1/damage',faces})
  for(const [feet,count] of [[9,0],[10,1],[19,1],[200,20],[500,20]]){
    const falling=begin(feet)
    const result=descend(c,falling,1,'a',ground,{damage:count?dice(Array(count).fill(1)):undefined})
    assert.equal(result.kind,'landed')
    if(!('frame' in result)) throw Error('LANDING')
    assert.equal(result.frame.units.a.health.hp,30-count)
    assert.equal(project(c,result.frame,'a').status.has('Prone'),!!count)
    assert.equal(result.frame.units.a.position[2],-feet)
    assert.equal(result.frame.units.a.falling,undefined)
  }
  const dive={...ground,liquid:true,dive:{skill:'Athletics' as const,modifier:3,advantage:false,disadvantage:false}}
  const splash=(n:number)=>descend(c,begin(20),1,'a',dive,
    {damage:dice([3,4]),dive:{edition,id:'event/1/dive',faces:[n]}})
  if(modern){
    for(const n of [11,12]){
      const done=splash(n)
      assert.ok(done.frame)
      assert.equal(done.frame.units.a.health.hp,n===12?27:23)
      assert.equal(done.frame.battle.actors[0].reactionUsed,true)
    }
  }else assert.throws(()=>splash(12),/DIVE/)
  verified.set(index.progression['hazard:falling'][0],'descend')
  cases.set(index.progression['hazard:falling'][0],{family:'fall',positive:['ten-feet','cap'],negative:['nine-feet'],expected:[1,20,0]})
  const monk=structuredClone(player)
  const training=monk.units.a.hero!.training
  training.choices=Array(3).fill({classId:index.progression['class:Monk'][0],hp:'fixed'})
  const slow=()=>beginFall(c,monk,0,[{actor:'a',feet:50,slow:true}],sight)
  assert.throws(slow,/SLOW_FALL/)
  training.choices.push(training.choices[0])
  const softened=descend(c,slow(),1,'a',ground,{damage:dice([5,5,5,5,5])})
  assert.ok(softened.frame)
  assert.equal(softened.frame.units.a.health.hp,25)
  assert.equal(softened.frame.battle.actors[0].reactionUsed,true)
  verified.set(index.progression['monk:slowFall'][0],'descend')
  cases.set(index.progression['monk:slowFall'][0],{family:'slowFall',positive:['level-four'],negative:['level-three'],expected:25})
  const ring=Object.keys(index.items).find(k=>index.items[k].kind==='feather')!
  const worn={...ground,ring:{instance:'ring',bonds:[{item:ring,instance:'ring',owner:'a'}]}}
  assert.throws(()=>descend(c,begin(40),1,'a',{...ground,ring:{instance:'ring',bonds:[]}}),/RING/)
  const rescue={cast:cmd('Feather Fall'),targets:['a','b'],trigger:'b'}
  const save=(visible:boolean)=>beginFall(c,base,0,[{actor:'a',feet:70},{actor:'b',feet:15}],
    {...sight,visible:()=>visible},rescue)
  if(modern) assert.throws(()=>save(false),/TRIGGER/)
  else assert.equal(save(false).units.b.falling!.expires,60)
  const magic=save(true)
  assert.equal(magic.units.a.resources.spent.spell[0],1)
  assert.equal(magic.battle.actors[0].reactionUsed,true)
  const proneFall=structuredClone(magic)
  proneFall.units.b.effects.push({...permanent,kind:'condition',id:cond('Prone')})
  const feet=()=>descend(c,proneFall,1,'b',{...ground,landOnFeet:true})
  if(modern) assert.throws(feet,/LANDING/)
  else{
    const standing=feet()
    assert.ok(standing.frame)
    assert.equal(project(c,standing.frame,'b').status.has('Prone'),false)
  }
  const first=descend(c,magic,1,'b',ground)
  assert.ok(first.frame)
  assert.equal(first.frame.units.b.falling,undefined)
  assert.equal(first.frame.units.a.falling!.expires,60)
  for(const [state,input] of [[begin(70),worn],[magic,ground]] as const){
    const step=descend(c,state,1,'a',input)
    assert.ok(step.frame)
    assert.equal(step.frame.units.a.position[2],-60)
    assert.throws(()=>descend(c,step.frame,2,'a',input),/FALL/)
    const final=descend(c,next(step.frame),4,'a',input)
    assert.ok(final.frame)
    assert.equal(final.frame.units.a.position[2],-70)
    assert.equal(final.frame.units.a.health.hp,30)
    assert.equal(final.frame.units.a.falling,undefined)
  }
  assert.equal(descend(c,advance(magic,60),2,'a',ground).kind,'damage')
  verified.set(ring,'descend')
  cases.set(ring,{family:'feather',positive:['bound-descent'],negative:['missing-bond'],expected:30})
  const wizard=index.progression['class:Wizard'][0]
  book.units.a.hero!.training.choices=Array(9).fill({classId:wizard,hp:'fixed'})
  book.units.a.resources.spent.spell=[3,2,2,1,1,0,0,0,0]
  book.units.a.resources.capacity.spellSlots=[4,3,3,3,1,0,0,0,0]
  const recover=(state:Frame,ranks:number[],day=1,studied=true)=>
    recoverPools(c,state,state.revision,'a','short',{ranks,day,studied})
  const recovered=recover(book,[1,1,3])
  assert.deepEqual(recovered.units.a.resources.spent.spell,[1,2,1,1,1,0,0,0,0])
  assert.throws(()=>recover(recovered,[2]),/ARCANE/)
  assert.throws(()=>recover(book,[3,3]),/RANGE/)
  assert.throws(()=>recover(book,[1,1,1,1]),/UNSPENT/)
  assert.throws(()=>recover(book,[2],1,false),/ARCANE/)
  assert.throws(()=>recover(player,[1]),/ARCANE/)
  assert.equal(recover(book,[5]).units.a.resources.spent.spell[4],0)
  const rested=recoverPools(c,recovered,1,'a','long')
  rested.units.a.resources.spent.spell[0]=1
  if(modern){
    assert.throws(()=>recover(recovered,[1],2),/ARCANE/)
    assert.equal(recover(rested,[1]).units.a.resources.spent.spell[0],0)
  }else{
    assert.throws(()=>recover(rested,[1]),/ARCANE/)
    assert.equal(recover(recovered,[1],2).units.a.resources.spent.spell[0],0)
  }
  book.units.a.hero!.training.choices=Array(20).fill({classId:wizard,hp:'fixed'})
  book.units.a.resources.capacity.spellSlots=[4,3,3,3,3,2,2,1,1]
  book.units.a.resources.spent.spell[5]=1
  assert.throws(()=>recover(book,[6]),/RANGE/)
  cases.set(index.progression['feature:Wizard:Arcane Recovery'][0],{family:'recover',positive:['fifth-slot'],negative:['sixth-slot','untrained'],expected:5})
  verified.set(index.progression['feature:Wizard:Arcane Recovery'][0],'recoverPools')
  const shift={destination:[15,0,0] as const,cost:()=>15}
  assert.throws(()=>secondWind(c,player,0,'a',evidence,{...shift,cost:()=>16}))
  if(!modern) assert.throws(()=>secondWind(c,player,0,'a',evidence,shift))
  const wind=secondWind(c,player,0,'a',evidence,modern?shift:undefined)
  assert.equal(wind.kind,'resolved')
  assert.equal(wind.frame.units.a.health.hp,42)
  assert.equal(wind.frame.units.a.hero!.spent.wind,1)
  assert.equal(wind.frame.units.a.position[0],modern?15:0)
  assert.equal(wind.frame.battle.spent,0)
  assert.equal(recoverPools(c,wind.frame,1,'a','short').units.a.hero!.spent.wind,0)
  assert.equal(recoverPools(c,faith,1,'a','long').units.a.resources.spent.spell[0],0)
  assert.equal(recoverPools(c,faith,1,'a','short').units.a.resources.spent.spell[0],1)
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
    n==='Goodberry'?'goodberry':n==='Color Spray'?'colorSpray':n==='Blindness/Deafness'?'sensoryLoss':n==='Misty Step'?'mistyStep':n==='Ray of Sickness'?'rays':n==='Acid Splash'?'acidSplash':n==='Inflict Wounds'?modern?'inflictWounds':'rays':n==='Magic Missile'?'missiles':beams.includes(n)?'rays':n==='Vicious Mockery'?'mockery':boosts.includes(n)?'augment':n==='Revivify'?'revivify':n==='Spare the Dying'?'stabilize':n.startsWith('Power Word')?'powerWord':n==='Feather Fall'?'descend':areas.includes(n)?'areaSpell':offensive.includes(n)?'castCantrip':n==='Shield'?'incoming':
      ['Mass Healing Word','Mass Cure Wounds'].includes(n)?'groupHealing':'resolveSpell')
  return verified
}

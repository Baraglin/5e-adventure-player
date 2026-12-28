import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {brew,scribe,craft} from '../../src/domain/srd/crafting.ts'
import {spellTraining} from '../../src/domain/srd/character.ts'
import {resolveSource} from '../../src/domain/srd/registry.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'

export function verifyCrafting(c:Catalog,verified:Map<string,string>,cases:Witnesses){
  const {edition,source,progression,category}=c.index
  const get=(id:string)=>resolveSource(c.index,edition,id,c.load)
  const batch={hours:8,day:1,proficient:true,herbalismKit:true,rawMaterialsGP:25}
  if(edition==='2014'){
    assert.throws(()=>brew(c,batch),/CRAFT_RULE/)
    return
  }
  assert.equal(get(brew(c,batch).item).name,'Potion of Healing')
  assert.equal(brew(c,batch).rawMaterialsGP,0)
  for(const patch of [{hours:7},{proficient:false},{herbalismKit:false},{rawMaterialsGP:24}])
    assert.throws(()=>brew(c,{...batch,...patch}))
  verified.set(progression['craft:Brewing Potions of Healing'][0],'brew')
  cases.set(progression['craft:Brewing Potions of Healing'][0],{family:'brew',positive:['brew-and-spend'],negative:['short-day','missing-kit','untrained','insufficient-materials'],expected:batch})
  const classId=progression['class:Wizard'][0]
  const hero={source,edition,scores:{Strength:10,Dexterity:12,Constitution:14,Intelligence:18,Wisdom:10,Charisma:10},
    choices:Array(17).fill({classId,hp:'fixed'})}
  const training=spellTraining(c,hero,classId)
  const pool=category.spell.map(get).filter(r=>r.casting?.classes.includes(classId)&&
    !['Flaming Sphere','Phantasmal Force','Mind Spike'].includes(r.name))
  const names=['Fire Bolt','Magic Missile','Invisibility','Glyph of Warding','Dimension Door','Wall of Force',
    'Disintegrate','Teleport','Mind Blank','Wish']
  for(const [rank,name] of names.entries()){
    const spell=pool.find(r=>r.name===name)!.id
    const list=(cantrip:boolean,count:number)=>pool.filter(r=>(r.casting!.level===0)===cantrip&&r.id!==spell)
      .slice(0,count).map(r=>r.id)
    const cantrips=list(true,training.cantrips),spells=list(false,training.count)
    const absent={cantrips,spells,book:new Set(spells)}
    const prepared={cantrips:rank?cantrips:[spell,...cantrips.slice(1)],
      spells:rank?[spell,...spells.slice(1)]:spells,book:new Set([spell,...spells])}
    const days=[1,1,3,5,10,25,40,50,60,120][rank]
    const gp=[15,25,100,150,1000,1500,10000,12500,15000,50000][rank]
    const input={day:1,hours:8,arcana:true,calligraphy:false,classId,spell,prepared}
    const start={owner:'scribe',inscriptionGP:gp,components:{[spell]:1}}
    assert.throws(()=>scribe(c,hero,start,{...input,prepared:absent}),/PREPARED/)
    assert.throws(()=>scribe(c,hero,start,{...input,arcana:false}),/PROFICIENCY/)
    assert.throws(()=>scribe(c,hero,{...start,inscriptionGP:gp-1},input))
    if([2,3,5,6].includes(rank)) assert.throws(()=>scribe(c,hero,{...start,components:{}},input),/MATERIAL/)
    let result=scribe(c,hero,start,input)
    for(let i=1;i<days;i++){
      assert(result.kind==='working')
      const work=result.supplies
      assert.equal(work.components[spell],1)
      if(i===1){
        assert.throws(()=>scribe(c,hero,work,input),/PROJECT/)
        assert.throws(()=>scribe(c,hero,work,{...input,day:2,prepared:absent}),/PREPARED/)
      }
      result=scribe(c,hero,work,{...input,day:i*2+1,arcana:false,calligraphy:true})
    }
    assert(result.kind==='complete')
    assert.deepEqual(result.scroll,{source,spell,attack:10,dc:18,...(rank?{}:{cantripLevel:17})})
    assert.equal(result.supplies.components[spell],rank===3?0:1)
    assert.equal(start.components[spell],1)
    assert.equal(result.supplies.inscriptionGP,0)
    cases.set(progression['scroll:'+rank][0],{family:'scrollCost',positive:['complete-on-required-day','spend-price'],negative:['one-gp-short','unprepared','untrained'],expected:{rank,days,gp}})
    verified.set(progression['scroll:'+rank][0],'scribe')
  }
}

export function verifyWorkshop(c:Catalog,verified:Map<string,string>,cases:Witnesses){
  const {edition,progression,category}=c.index
  const find=(kind:string,name:string)=>category[kind].find(id=>resolveSource(c.index,edition,id,c.load).name===name)!
  const smith=find('tool','Smith’s Tools'),item=find('armor','Plate Armor')
  const solo={id:'a',proficient:true}
  const job={day:1,item,tool:smith,toolPresent:true,minutes:480,materialsCopper:75000,workers:[solo]}
  if(edition==='2014'){
    assert.throws(()=>craft(c,job),/CRAFT_RULE/)
    return
  }
  assert.throws(()=>craft(c,{...job,toolPresent:false}),/TOOL/)
  assert.throws(()=>craft(c,{...job,workers:[solo,solo]}),/WORKER/)
  assert.throws(()=>craft(c,{...job,workers:[solo,{id:'b',proficient:false}]}),/WORKER/)
  assert.throws(()=>craft(c,{...job,materialsCopper:74999}))
  assert.throws(()=>craft(c,{...job,minutes:479}))
  const plate=craft(c,job)
  assert(plate.kind==='working')
  assert.equal(plate.materialsCopper,0)
  assert.equal(plate.project.remainingMinutes,149*480)
  assert.throws(()=>craft(c,job,plate.project),/PROJECT/)
  const bow={...job,item:find('weapon','Heavy Crossbow'),tool:find('tool','Woodcarver’s Tools'),
    materialsCopper:2500,workers:[solo,{id:'b',proficient:true}]}
  const first=craft(c,bow)
  assert(first.kind==='working')
  const second=craft(c,{...bow,day:4,materialsCopper:0},first.project)
  assert(second.kind==='working')
  assert.deepEqual(craft(c,{...bow,day:9,materialsCopper:0,minutes:240},second.project),
    {kind:'complete',item:bow.item,materialsCopper:0,workerMinutes:480,workers:2})
  for(const [kind,name] of [['weapon','Club'],['weapon','Whip'],['armor','Hide Armor'],['weapon','Pistol']])
    assert.throws(()=>craft(c,{...job,item:find(kind,name)}),/TOOL/)
  const club={...bow,item:find('weapon','Club'),materialsCopper:5}
  assert.equal(craft(c,club).materialsCopper,0)
  assert.equal(craft(c,{...club,tool:find('tool','Carpenter’s Tools')}).kind,'complete')
  const party={...club,workers:[...club.workers,{id:'c',proficient:true}]}
  assert.throws(()=>craft(c,party),/ASSISTANCE_RULING/)
  const assisted=craft(c,{...party,assistance:{authority:'scenario',item:club.item,tool:club.tool,reference:'forge',maximum:3}})
  assert(assisted.kind==='complete'&&assisted.workerMinutes===480&&assisted.workers===3)
  const shield={...job,item:find('armor','Shield')}
  assert.throws(()=>craft(c,shield),/TOOL_RULING/)
  assert.equal(craft(c,{...shield,assignment:{authority:'authorized',item:shield.item,tool:smith,reference:'smith'}}).kind,'complete')
  for(const [key,positive,negative,expected] of [
    ['Tools','smith-plate','missing-tool',smith],['Raw Materials','plate-cost','one-copper-short',75000],
    ['Time','plate-after-one-day','short-day',149*480]
  ] as const){
    const id=progression['work:'+key][0]
    verified.set(id,'craft')
    cases.set(id,{family:'craft',positive:[positive],negative:[negative],expected})
  }
}

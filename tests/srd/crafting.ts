import assert from 'node:assert/strict'
import {brew,scribe} from '../../src/domain/srd/crafting.ts'
import {spellTraining} from '../../src/domain/srd/character.ts'
import {resolveSource} from '../../src/domain/srd/registry.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'

export function verifyCrafting(c:Catalog,verified:Map<string,string>){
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
    verified.set(progression['scroll:'+rank][0],'scribe')
  }
}

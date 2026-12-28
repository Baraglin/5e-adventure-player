import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {hurtObject,type Catalog} from '../../src/domain/srd/effects.ts'
import {sizes} from '../../src/domain/srd/registry.ts'
import {loadLimit,objectProfile} from '../../src/domain/srd/objects.ts'

export function verifyObjects(c:Catalog,verified:Map<string,string>,cases:Witnesses){
  const {edition,progression}=c.index
  const mark=(key:string,op:string)=>{
    assert.equal(progression[key].length,1)
    verified.set(progression[key][0],op)
  }
  // 2014 pp. 79, 203 and 2024 p. 178. Ounces for Strength 1.
  for(const [i,size] of sizes.entries()){
    for(const strength of [1,11,30]){
      const carry=[120,240,240,480,960,1920][i]*strength
      for(const mode of ['carry','lift','drag','push'] as const){
        const maximum=mode==='carry'?carry:2*carry
        const load=(oz:number,speed=30)=>loadLimit(c,size,strength,mode,oz,speed)
        assert.deepEqual(load(carry),{carry,maximum,allowed:true,speed:30})
        assert.equal(load(maximum+1).allowed,false)
        assert.equal(load(maximum).speed,mode==='carry'||mode==='lift'&&edition==='2014'?30:5)
        assert.equal(load(maximum,0).speed,0)
      }
    }
    if(edition==='2024') mark('capacity:'+size,'loadLimit')
  }
  mark('capacity:rule','loadLimit')
  cases.set(progression['capacity:rule'][0],{family:'loadLimit',positive:['carry','lift','drag','push'],
    negative:['beyond-maximum','invalid-strength'],expected:{strength:[1,11,30]}})
  if(edition==='2024'){
    assert.deepEqual(progression['capacity:Small'],progression['capacity:Medium'])
    for(const [size,weight] of [['Tiny',7.5],['Small/Medium',15],['Large',30],['Huge',60],['Gargantuan',120]] as const){
      const labels=size.split('/')
      cases.set(progression['capacity:'+labels[0]][0],{family:'capacity',positive:labels.map(n=>n+'/maximum'),
        negative:labels.map(n=>n+'/excess'),expected:{printed:size+' Str. × '+weight+' lb. Str. × '+(weight*2)+' lb.'}})
    }
  }
  assert.throws(()=>loadLimit(c,'Tiny',31,'carry',10,30))
  assert.throws(()=>loadLimit(c,'Tiny',1,'carry',-1,30))
  const base={position:[0,0,0] as const,threshold:3,carriedOrWorn:false,flammable:false,
    material:'stone',kind:'fragile' as const,size:'Medium' as const}
  const substances=['cloth paper rope','crystal glass ice',edition==='2014'?'wood bone':'wood','stone','iron steel','mithral','adamantine']
  for(const [i,group] of substances.entries()){
    const materials=group.split(' ')
    const row=progression['object:ac:'+materials[0]][0]
    for(const material of materials){
      assert.deepEqual(progression['object:ac:'+material],[row])
      const obj=objectProfile(c,{...base,material})
      assert('armor' in obj)
      assert.equal(obj.armor,11+i*2)
      hurtObject(obj,2)
      assert.equal(obj.hp,4)
      hurtObject(obj,6)
      assert.equal(obj.hp,0)
      mark('object:ac:'+material,'objectProfile')
    }
    const label=group[0].toUpperCase()+group.slice(1).replaceAll(' ',', ')
    const ac=11+i*2
    cases.set(row,{family:'object-ac',positive:materials.flatMap(m=>[m+'/armor',m+'/threshold-hit']),
      negative:materials.map(m=>m+'/subthreshold-hit'),expected:{printed:edition==='2014'?label+' '+ac:ac+' '+label}})
  }
  if(edition==='2024') assert.throws(()=>objectProfile(c,{...base,material:'bone'}))
  for(const [i,size] of sizes.slice(0,4).entries()){
    for(const kind of ['fragile','resilient'] as const){
      const spec={...base,size,kind},id='section'
      const obj=objectProfile(c,spec)
      assert('hp' in obj)
      assert.equal(obj.hp,(kind==='fragile'?[2,3,4,5]:[5,10,18,27])[i])
      const faces=Array(kind==='fragile'?1:i+2).fill([4,6,8,10][i])
      assert.deepEqual(objectProfile(c,spec,{id}),{id,edition,purpose:'objectHP',sides:faces})
      const rolled=objectProfile(c,spec,{id,proof:{id,edition,faces}})
      assert('hp' in rolled)
      assert.equal(rolled.hp,faces.length*faces[0])
      assert.throws(()=>objectProfile(c,spec,{id,proof:{id,edition,faces:[]}}))
    }
    mark('object:hp:'+size,'objectProfile')
    const example=['bottle, lock','chest, lute','barrel, chandelier',edition==='2014'?
      'cart, 10-\u00ad‐ft.-\u00ad‐by-\u00ad‐10-\u00ad‐ft. window':'cart, dining table'][i]
    const sides=[4,6,8,10][i]
    const printed=size+' ('+example+') '+[2,3,4,5][i]+' (1d'+sides+') '+[5,10,18,27][i]+' ('+(i+2)+'d'+sides+')'
    cases.set(progression['object:hp:'+size][0],{family:'object-hp',positive:['fragile','resilient'],
      negative:['empty-faces'],expected:{printed}})
  }
  assert.throws(()=>objectProfile(c,{...base,size:'Huge'}))
}

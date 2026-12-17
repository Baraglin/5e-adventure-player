import assert from 'node:assert/strict'
import {thunderwave} from '../../src/domain/srd/area.ts'
import type {Catalog,Frame} from '../../src/domain/srd/effects.ts'

export function verifyWave(c:Catalog,base:Frame,cast:Omit<Parameters<typeof thunderwave>[3],'dc'|'shape'>,verified:Map<string,string>){
  const {edition}=c.index
  const f=structuredClone(base)
  const box={position:[15,0,0] as const,hp:3,threshold:0,armor:10,carriedOrWorn:false,flammable:false,burning:false}
  f.objects={box,fixed:{...box},edge:{...box}}
  const shape={normal:[1,0,0] as const,right:[0,1,0] as const,includeOrigin:false,offset:[7.5,7.5] as [number,number]}
  const cmd={...cast,dc:13,shape}
  const world={clear:()=>true,exposure:(key:string)=>({secured:key==='fixed',entirelyInside:key!=='edge'}),
    push:()=>({kind:'clear' as const})}
  const roll={id:'event/0/damage',edition,faces:[1,2,6]}
  const save=(n:number)=>new Map([['b',{modifier:0,cover:0 as const,advantage:false,disadvantage:false,
    defenses:{immune:false,vulnerable:false,resistant:false},save:{id:'event/0/save/0',edition,faces:[n]}}]])
  for(const n of [12,13]){
    const result=thunderwave(c,f,0,cmd,world,save(n),roll)
    assert(result.kind==='resolved')
    assert.deepEqual(result.boom,{origin:[0,0,0],radius:300})
    assert.equal(result.frame.units.b.health.hp,n===12?21:26)
    assert.deepEqual(result.frame.units.b.position,n===12?[9,12,0]:[3,4,0])
    assert.deepEqual(result.frame.objects!.box.position,[25,0,0])
    assert.deepEqual(result.frame.objects!.fixed.position,[15,0,0])
    assert.deepEqual(result.frame.objects!.edge.position,[15,0,0])
    assert.equal(result.frame.units.a.resources.spent.spell[1],1)
  }
  const stopped=thunderwave(c,f,0,cmd,{...world,push:(_k,_id,from)=>({kind:'ruling',reference:'wall',destination:from})},save(12),roll)
  assert(stopped.kind==='resolved'&&stopped.rulings.length===2)
  assert.deepEqual(stopped.frame.units.b.position,[3,4,0])
  assert.throws(()=>thunderwave(c,f,0,{...cmd,shape:{...shape,right:shape.normal}},world,save(13),roll))
  f.units.b.position=[15,7.51,0]
  const empty=thunderwave(c,f,0,cmd,world,new Map())
  assert(empty.kind==='resolved')
  assert.deepEqual(empty.frame.objects!.box.position,[25,0,0])
  assert.deepEqual(f.objects.box.position,[15,0,0])
  verified.set(cmd.spell,'thunderwave')
}

import {Transition} from './effects.ts'
import type {Frame,Catalog,Sight} from './effects.ts'
import {character} from './character.ts'
import {bounded} from './registry.ts'

type Touch={points:number}&(
  | {kind:'legacy',afflictions:number[]}
  | {kind:'modern',conditions:string[]})

// Legacy poison and disease choices are individual effect indices within
// the checked revision. Modern choices remove a condition by catalogue ID.
export function layHands(c:Catalog,f:Frame,revision:number,sight:Sight,actor:string,target:string,choice:Touch){
  const t=new Transition(c,f,revision)
  const caster=t.get(actor),u=t.get(target)
  const hero=caster.hero
  if(!hero||u.health.status==='dead'||!sight.touch(actor,target)||!sight.clear(caster.position,u.position))
    throw Error('TOUCH')
  const {index}=c
  const sheet=character(c,index.edition).derive(hero.training)
  const level=sheet.levels[index.progression['class:Paladin'][0]]
  const feature=index.progression['paladin:lay on hands'][0]
  if(!level||!sheet.features.includes(feature)) throw Error('LAY_HANDS')
  const maximum=level*5
  const available=maximum-bounded(hero.handsSpent??0,0,maximum)
  const points=bounded(choice.points,0,available)
  const remove=new Set<number>()
  const cures=index.dependencies[feature]
  let cost=points
  if(choice.kind==='legacy'&&index.edition==='2014'){
    const selected=choice.afflictions
    bounded(selected.length,0,20)
    if(points&&selected.length) throw Error('ALTERNATIVE')
    for(const i of selected){
      const e=u.effects[bounded(i,0,u.effects.length-1)]
      if(remove.has(i)||!e.poison&&e.kind!=='disease'&&!(e.kind==='condition'&&cures.includes(e.id))) throw Error('AFFLICTION')
      if(e.poison) u.effects.forEach((effect,n)=>{if(effect.poison===e.poison) remove.add(n)})
      else remove.add(i)
      cost+=5
    }
  }else if(choice.kind==='modern'&&index.edition==='2024'){
    const selected=choice.conditions
    bounded(selected.length,0,7)
    if(new Set(selected).size!==selected.length) throw Error('DUPLICATE')
    const extra=index.progression['paladin:restoring touch'][0]
    for(const condition of selected){
      if(!cures.includes(condition)&&!(sheet.features.includes(extra)&&index.dependencies[extra].includes(condition)))
        throw Error('TOUCH_CONDITION')
      const before=remove.size
      u.effects.forEach((e,i)=>{if(e.kind==='condition'&&e.id===condition) remove.add(i)})
      if(before===remove.size) throw Error('ABSENT')
      cost+=5
    }
  }else throw Error('EDITION')
  bounded(cost,1,available)
  t.action(actor,index.edition==='2014'?'action':'bonus')
  hero.handsSpent=maximum-available+cost
  if(index.edition==='2024'||u.type==='other'){
    u.effects=u.effects.filter((_,i)=>!remove.has(i))
    if(points) t.heal(target,points)
    t.refresh(target)
  }
  return {frame:t.frame,available:available-cost}
}

import {duel} from './duel.ts'
import assert from 'node:assert/strict'
import {augment,Transition,resolveSpell} from '../../src/domain/srd/effects.ts'
import type {Frame,Catalog,Sight} from '../../src/domain/srd/effects.ts'

export function spellFixture(c:Catalog){
  const {index,load}=c
  const {edition}=index
  const modern=edition==='2024'
  const get=(id:string)=>load(index.primary[id]).values[id]
  const spell=(name:string)=>get(index.names[name.toLowerCase()].find(k=>get(k).category==='spell')!)
  const cond=(name:string)=>index.category.condition.find(k=>get(k).name.split(' ')[0]===name)!
  const names=['Spare the Dying','Revivify','Feather Fall','Shield','Longstrider','Shield of Faith','Cure Wounds','Healing Word','Heal','Mass Heal','Lesser Restoration']
  names.push('Power Word Stun','Power Word Kill')
  if(modern) names.push('Power Word Heal')
  const boosts=['Barkskin','Greater Invisibility','Spider Climb','Blur','Protection from Energy','False Life','See Invisibility','Darkvision','Expeditious Retreat']
  names.push(...boosts,'Aid')
  const offensive=['Fire Bolt','Ray of Frost','Shocking Grasp','Sacred Flame','Poison Spray','Chill Touch']
  const areas=['Burning Hands','Lightning Bolt','Fireball','Circle of Death']
  const beams=['Eldritch Blast','Scorching Ray','Guiding Bolt']
  names.push('Thunderwave','Shatter','Cone of Cold',...areas,...beams,'Vicious Mockery','Magic Missile')
  if(modern) names.push('Ray of Sickness')
  names.push('Goodberry','Color Spray','Blindness/Deafness','Misty Step','Acid Splash','Inflict Wounds')
  names.push('Mass Healing Word','Mass Cure Wounds',...offensive)
  const ready=names.map(name=>{
    const row=spell(name)
    return {spell:row.id,classId:row.casting!.classes[0],modifier:3}
  })
  const base=duel(c,ready)
  const before=structuredClone(base)
  const sight:Sight={enlarged:()=>false,bright:()=>false,sunlit:()=>false,clear:()=>true,visible:()=>true,touch:()=>true}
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
  const permanent={source:'test',owner:'b',until:{kind:'permanent'}} as const
  const boost=(name:string,choice:Parameters<typeof augment>[5],start=base,rank?:number)=>{
    const result=augment(c,start,start.revision,sight,cmd(name,rank),choice)
    assert.equal(result.kind,'resolved')
    return result.frame
  }
  const vitality={kind:'vitality' as const,accept:true}
  const proofLife={edition,id:'event/0/falseLife/3',faces:modern?[4,3]:[4]}
  const faith=run(base,'Shield of Faith')
  const shield=cmd('Shield')
  const dying=structuredClone(base)
  dying.units.b.health={...dying.units.b.health,status:'dying',hp:0}
  const word=(hp:number)=>{
    const start=structuredClone(base)
    start.units.b.health.hp=hp
    return start
  }
  const kill={kind:'kill',defenses:{immune:false,vulnerable:false,resistant:false}} as const
  return {boost,vitality,proofLife,faith,shield,dying,word,kill,index,load,edition,modern,get,spell,cond,names,boosts,offensive,areas,beams,ready,base,before,sight,cmd,b,a,run,advance,next,permanent}
}

import {bounded,editions,resolveSource} from './registry.ts'
import type {Edition} from './registry.ts'
import {character} from './character.ts'
import type {Progression} from './character.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'
import {validateHealth} from './vitality.ts'
import type {Health} from './vitality.ts'

type Operation=
  | {op:'check.performance',actor:'active',dc:number}
  | {op:'save.dexterity',actor:'eachHero',dc:number}
  | {op:'party.availability',actor:'eachHero'}
  | {op:'inventory.grant',actor:'partyRecipient',item:string,quantity:number}
  | {op:'damage.slashing',actor:'saveFailures',dice:'1d6'}
export type Hero={
  id:string,version:number,progression:Progression,health:Health,conditions:string[],
  entitled:boolean,training:'none'|'proficient'|'expertise',exhaustion:number,
  advantage:boolean,disadvantage:boolean,resistant:boolean,immune:boolean,vulnerable:boolean
}
type Request={
  id:string,revision:number,heroes:Hero[],active:string|null,operation:Operation,
  compatibility:{edition:Edition,srd:string,catalogue:string}
}
type Catalog=Parameters<typeof character>[0]
type SaveFailure={id:string,revision:number,edition:Edition,versions:[string,number][],failures:string[]}
type Input={treasure:ReadonlySet<string>,evidence?:Evidence[],prior?:SaveFailure}

// Pure proposal for an already qualified operation and an authoritative roster.
// Pending requests, authorization, predecessor consumption and receipts belong to the session.
export function adjudicate(catalog:Catalog,request:Request,input:Input){
  const {id,revision,operation:op,compatibility,heroes}=request
  const {edition}=compatibility
  const {rules,index,load}=catalog
  if(!Object.hasOwn(editions,edition)||compatibility.srd!==editions[edition].edition||
    compatibility.catalogue!==editions[edition].revision) throw Error('PIN')
  const api=character(catalog,edition)
  if(!id||id.length>96||heroes.length>256) throw Error('REQUEST')
  bounded(revision,0,Number.MAX_SAFE_INTEGER)
  const roster=new Map<string,Hero>()
  const conditions=new Map<string,Set<string>>()
  for(const hero of heroes){
    if(!hero.id||roster.has(hero.id)||hero.conditions.length>15) throw Error('ROSTER')
    bounded(hero.version,0,Number.MAX_SAFE_INTEGER)
    bounded(hero.exhaustion,0,5)
    validateHealth(hero.health)
    if(hero.progression.source!==index.source||hero.progression.edition!==edition) throw Error('EDITION')
    if(typeof hero.entitled!=='boolean') throw Error('ENTITLEMENT')
    const names=new Set<string>()
    for(const key of hero.conditions){
      const row=resolveSource(index,edition,key,load)
      if(row.category!=='condition') throw Error('CONDITION')
      names.add(row.name.split(' ')[0])
    }
    if(hero.health.hp===0) names.add('Unconscious')
    conditions.set(hero.id,names)
    roster.set(hero.id,hero)
  }
  const has=(h:Hero,name:string)=>conditions.get(h.id)!.has(name)
  const auto=(h:Hero)=>['Paralyzed','Petrified','Stunned','Unconscious'].some(n=>has(h,n))
  const available=(h:Hero)=>!auto(h)&&!has(h,'Incapacitated')
  const versions=heroes.map((h):[string,number]=>[h.id,h.version])
  const binding={id,revision,edition,versions,operation:op,active:request.active,prior:input.prior?.id}
  const rolls:unknown[]=[]
  const results:{target:string,success?:boolean,roll?:unknown,health?:Health}[]=[]
  let used=0
  function done(tag:string,grant?:{target:string,item:string,quantity:number}){
    if(input.evidence&&input.evidence.length!==used) throw Error('EVIDENCE')
    const failedSave:SaveFailure|undefined=op.op==='save.dexterity'&&tag==='failure'?
      {id,revision,edition,versions,failures:results.filter(r=>!r.success).map(r=>r.target)}:undefined
    return {binding,tag,results,grant,rolls,failedSave}
  }
  function evidence(){
    if(!input.evidence) return
    const e=input.evidence[used++]
    if(!e) throw Error('EVIDENCE')
    return e
  }
  switch(op.op){
    case 'party.availability':
      if(op.actor!=='eachHero') throw Error('ACTOR')
      return done(heroes.some(available)?'available':'none')
    case 'inventory.grant':{
      if(op.actor!=='partyRecipient'||!input.treasure.has(op.item)) throw Error('ITEM')
      bounded(op.quantity,1,100)
      const recipient=heroes.find(h=>h.entitled)
      return recipient?done('granted',{target:recipient.id,item:op.item,quantity:op.quantity}):done('blocked')
    }
    case 'save.dexterity':
    case 'check.performance':{
      const save=op.op==='save.dexterity'
      if(op.actor!==(save?'eachHero':'active')) throw Error('ACTOR')
      const target=bounded(op.dc,1,99)
      for(const [i,h] of heroes.entries()){
        if(h.health.status==='dead'||!save&&(h.id!==request.active||!available(h))) continue
        if(save&&auto(h)){results.push({target:h.id,success:false});continue}
        const test={id:id+'/'+revision+'/'+i,target,advantage:h.advantage,exhaustion:h.exhaustion,
          disadvantage:h.disadvantage||has(h,save?'Restrained':'Poisoned')}
        const e=evidence()
        const roll=save?execute(rules,edition,{...test,op:'d20',purpose:'save',
          modifier:api.derive(h.progression).saves.Dexterity},e):
          api.skillTest(h.progression,index.names.performance.find(k=>index.category.skill.includes(k))!,
            h.training,test,e)
        if(!e) rolls.push({target:h.id,roll})
        else results.push({target:h.id,roll,success:(roll as {success:boolean}).success})
      }
      return done(rolls.length?'pending':results.some(r=>!r.success)?'failure':results.length?'success':'unavailable')
    }
    case 'damage.slashing':{
      const prior=input.prior
      if(op.actor!=='saveFailures'||op.dice!=='1d6'||!prior?.id||prior.revision!==revision-1||
        prior.edition!==edition||prior.versions.length!==heroes.length||
        heroes.some((h,i)=>h.id!==prior.versions[i][0]||h.version!==prior.versions[i][1])||
        !prior.failures.length||prior.failures.length>heroes.length) throw Error('PREDECESSOR')
      const failed=new Set(prior.failures)
      const targets=heroes.filter(h=>failed.has(h.id)&&h.health.status!=='dead')
      if(targets.length!==prior.failures.length||targets.some((h,i)=>h.id!==prior.failures[i])) throw Error('TARGETS')
      for(const [i,h] of targets.entries()){
        const e=evidence()
        const roll=execute(rules,edition,{op:'damageDice',id:id+'/'+revision+'/'+i,
          critical:false,modifier:0,pool:[{count:1,sides:6}]},e)
        if(!e){rolls.push({target:h.id,roll});continue}
        const amount=execute(rules,edition,{op:'defenses',damage:roll as number,
          resistant:h.resistant||has(h,'Petrified'),immune:h.immune,vulnerable:h.vulnerable}) as number
        const health=execute(rules,edition,{op:'vitality',state:h.health,event:{kind:'hit',amount,critical:false}}) as Health
        results.push({target:h.id,roll,health})
      }
      return done(rolls.length?'pending':results.some(r=>r.health?.hp===0&&available(roster.get(r.target)!))?'incapacitated':'applied')
    }
    default:throw Error('OPERATION')
  }
}

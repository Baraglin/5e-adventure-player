import {changeHealth} from './vitality.ts'
import type {Health,HealthChange} from './vitality.ts'
import { bounded,lookup,affected } from './registry.ts'
import type { Artifact,Edition,Declaration } from './registry.ts'

export type TestKind='attack'|'ability'|'save'
export type Roll = {
  edition:Edition, id:string, purpose:TestKind|'deathSave', sides:20,
  quantity:1|2, select:'single'|'higher'|'lower'
}
export type Evidence={edition:Edition,id:string,faces:number[]}
export type Test = {
  op:'d20', id:string, purpose:TestKind, target:number, modifier:number,
  advantage:boolean, disadvantage:boolean, exhaustion:number
}
export type Input = Test | {op:'ability',score:number} | {op:'advancement',xp:number}
  | {op:'exhaustion',level:number,speed:number,maximum:number}
  | {op:'defenses',damage:number,resistant:boolean,vulnerable:boolean,immune:boolean}
  | {op:'deathSave',id:string,defyDeath?:boolean,successes:number,failures:number,modifier:number,advantage?:boolean,disadvantage?:boolean,exhaustion?:number}
  | {op:'vitality',state:Health,event:HealthChange}
  | {op:'damageDice',id:string,critical:boolean,modifier:number,pool:{count:number,sides:4|6|8|10|12|20|100}[]}
  | {op:'restoreDice',level:number,spent:number}

function flags(...args:boolean[]) {
  if (!args.every(x=>typeof x==='boolean')) throw Error('BOOLEAN')
}
function request(edition:Edition,input:Test|Extract<Input,{op:'deathSave'}>):Roll {
  if (typeof input.id!=='string'||!input.id||input.id.length>128) throw Error('REQUEST')
  let select:Roll['select']='single'
  if(input.op==='deathSave'){
    if(input.defyDeath!==undefined&&(typeof input.defyDeath!=='boolean'||input.defyDeath&&edition!=='2024')) throw Error('DEFY_DEATH')
    const advantage=input.defyDeath||(input.advantage??false),disadvantage=input.disadvantage??false
    flags(advantage,disadvantage)
    const exhausted=bounded(input.exhaustion??0,0,5)>=3
    const dis=disadvantage||edition==='2014'&&exhausted
    if(advantage!==dis) select=dis?'lower':'higher'
  }
  if (input.op==='d20') {
    if (!['attack','ability','save'].includes(input.purpose)) throw Error('PURPOSE')
    flags(input.advantage,input.disadvantage)
    const level=bounded(input.exhaustion,0,5)
    const dis=input.disadvantage||edition==='2014'&&level>=(input.purpose==='ability'?1:3)
    if (input.advantage!==dis) select=dis?'lower':'higher'
  }
  return {edition,id:input.id,purpose:input.op==='deathSave'?'deathSave':input.purpose,
    sides:20,quantity:select==='single'?1:2,select}
}

function evaluate(edition:Edition,input:Input,rule:Declaration,evidence?:Evidence) {
  if (input.op!==rule.op) throw Error('DISPATCH')
  switch(input.op) {
    case 'ability':
      if (rule.op!=='ability') throw Error('TABLE')
      return rule.modifiers[bounded(input.score,1,30)-1]
    case 'advancement': {
      if (rule.op!=='advancement') throw Error('TABLE')
      const xp=bounded(input.xp,0,2147483647)
      let low=0, high=rule.levels.length
      while (low+1<high) {
        const mid=Math.floor((high+low)/2)
        if (rule.levels[mid].xp<=xp) low=mid
        else high=mid
      }
      return {...rule.levels[low]}
    }
    case 'defenses': {
      flags(input.immune,input.resistant,input.vulnerable)
      let n=bounded(input.damage,0,2147483647)
      if (input.immune) return 0
      if (input.resistant) n=Math.floor(n/2)
      return bounded(input.vulnerable?n*2:n,0,2147483647)
    }
    case 'vitality':return changeHealth(input.state,input.event)
    case 'damageDice': {
      flags(input.critical)
      if (!input.id||typeof input.id!=='string'||input.id.length>128||
          !Array.isArray(input.pool)||!input.pool.length||input.pool.length>32) throw Error('DICE_REQUEST')
      let total=bounded(input.modifier,-2147483648,2147483647)
      const sides:number[]=[]
      for (const group of input.pool) {
        if (![4,6,8,10,12,20,100].includes(group.sides)) throw Error('DIE')
        const count=bounded(group.count,1,256)*(input.critical?2:1)
        if (sides.length+count>512) throw Error('DICE_LIMIT')
        for (let n=0;n<count;n++) sides.push(group.sides)
      }
      if (!evidence) return {edition,id:input.id,purpose:'damage',sides}
      if (evidence.edition!==edition||evidence.id!==input.id||!Array.isArray(evidence.faces)||
          evidence.faces.length!==sides.length) throw Error('ROLL_BINDING')
      for (const [i,max] of sides.entries()) total+=bounded(evidence.faces[i],1,max)
      return bounded(Math.max(0,total),0,2147483647)
    }
    case 'restoreDice': {
      const n=bounded(input.level,1,20)
      return Math.min(bounded(input.spent,0,n),edition==='2014'?Math.max(1,Math.floor(n/2)):n)
    }
    case 'exhaustion': {
      const level=bounded(input.level,0,6)
      const speed=bounded(input.speed,0,2147483647)
      const maximum=bounded(input.maximum,1,2147483647)
      if (level===6) return {dead:true}
      return edition==='2014'
        ? {dead:false,speed:level>=5?0:level>=2?Math.floor(speed/2):speed,maximum:level>=4?Math.floor(maximum/2):maximum}
        : {dead:false,speed:Math.max(0,speed-5*level),maximum}
    }
    case 'd20':
    case 'deathSave': {
      const roll=request(edition,input)
      bounded(input.modifier,-2147483648,2147483647)
      if (input.op==='deathSave') {
        bounded(input.successes,0,2)
        bounded(input.failures,0,2)
      } else bounded(input.target,-2147483648,2147483647)
      if (!evidence) return roll
      if (evidence.edition!==edition||evidence.id!==roll.id||!Array.isArray(evidence.faces)||
          evidence.faces.length!==roll.quantity) throw Error('ROLL_BINDING')
      const faces=Array.from(evidence.faces,n=>bounded(n,1,20))
      const face=roll.select==='higher'?Math.max(...faces):Math.min(...faces)
      const penalty=edition==='2024'?2*(input.exhaustion??0):0
      const total=bounded(face+input.modifier-penalty,-2147483648,2147483647)
      if (input.op==='deathSave') {
        if (face===20||input.defyDeath&&face>=18) return {status:'revived',hp:1,successes:0,failures:0}
        const pass=face!==1&&total>=10
        const successes=input.successes+Number(pass)
        const failures=input.failures+(pass?0:face===1?2:1)
        if (failures>=3) return {status:'dead'}
        if (successes>=3) return {status:'stable',successes:0,failures:0}
        return {status:'dying',successes,failures}
      }
      const attack=input.purpose==='attack'
      const critical=attack&&face===20
      return {face,total,critical,success:critical||(!(attack&&face===1)&&total>=input.target)}
    }
    default: throw Error('UNKNOWN_OPERATION')
  }
}

export function execute(data:Artifact,edition:Edition,input:Input,evidence?:Evidence) {
  const ops=data.operations
  if (!Object.hasOwn(ops,input.op)||ops[input.op].length!==1) throw Error('UNKNOWN_OPERATION')
  const entry=lookup(data,edition,ops[input.op][0])
  if (entry.capability!=='deterministic') throw Error('CAPABILITY')
  return evaluate(edition,input,entry.rule,evidence)
}

// Recompute only the changed score and invalidate consumers of the affected event.
export function updateAbility(data:Artifact,edition:Edition,scores:readonly number[],index:number,value:number) {
  if (scores.length!==6) throw Error('ABILITIES')
  scores.forEach(n=>bounded(n,1,30))
  const next=scores.slice()
  next[bounded(index,0,5)]=bounded(value,1,30)
  return {scores:next,modifier:execute(data,edition,{op:'ability',score:value}),
    invalidated:affected(data,edition,'score.changed')}
}

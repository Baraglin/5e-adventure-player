import type {DodgeChoice,CheckInput} from './effects.ts'
import {nextAttack,uncanny,elusive,parry,blurred,contest,Transition,distance,grappler,releaseBeyondReach,takeAttack} from './effects.ts'
import type {Frame,Catalog,Sight} from './effects.ts'
import {attack} from './conditions.ts'
import {conditionImmune,creatureDamage,creatureSave} from './creatures.ts'
import {bounded,resolveSource,sizes} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'

type Intent={actor:string,target:string,start:boolean,advantage:boolean,disadvantage:boolean,
  proof?:Evidence,againstCharmer:boolean}&(
  {kind:'damage',reaction?:DodgeChoice|Parameters<typeof parry>[2],fearVisible:boolean,canSeeInvisible:boolean,cover:0|2|5,
    defenses:Parameters<typeof creatureDamage>[5],focus?:Evidence}|
  (({save:'Str'|'Dex',modifier:number}|{opposed:CheckInput,skill:'Athletics'|'Acrobatics',athletics:number})&(
    {kind:'grapple',hand:string,free:boolean}|{kind:'prone'}|
    {kind:'push',destination:Frame['units'][string]['position'],legal:boolean})))
// Standard Strength-based action only. Equipment, special reach, occupied
// destinations and the target's save selection are adjudicated by the caller.
export function unarmed(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Intent){
  const t=new Transition(c,f,revision)
  const {actor,target,proof}=cmd
  const attacker=t.get(actor),victim=t.get(target)
  const a=t.view(actor),b=t.view(target)
  const from=attacker.position,to=victim.position
  const feet=distance(from,to)
  const ids=c.index.progression['attack:unarmed']
  if(ids?.length!==1||actor===target||victim.health.status==='dead'||feet>5||!sight.clear(from,to)||
    a.status.has('Charmed')&&cmd.againstCharmer) throw Error('TARGET')
  let source=ids[0]
  const {sheet,training}=takeAttack(t,actor,cmd.start)
  const strength=Math.floor((training.scores.Strength-10)/2)
  const modifier=strength+sheet.bonus
  const id=t.id+'/unarmed'
  const {edition}=c.index
  if(cmd.kind==='damage'){
    if(![0,2,5].includes(cmd.cover)) throw Error('COVER')
    const extra=nextAttack(attacker,victim)
    const resolve=(bonus:number)=>attack(c,a.status,b.status,{elusive:elusive(c,victim),distance:Math.ceil(feet),attackerVisibleToTarget:sight.visible(target,from,actor),
      attackerCanSeeTarget:sight.visible(actor,to,target),defenderDodging:f.battle.actors.find(x=>x.id===target)!.dodging,
      againstGrappler:grappler(attacker,target,false),againstCharmer:cmd.againstCharmer,
      fearVisible:cmd.fearVisible,canSeeInvisible:a.seeInvisible||cmd.canSeeInvisible},
      {id,target:b.armor+cmd.cover+bonus,modifier,advantage:cmd.advantage||extra.advantage,disadvantage:cmd.disadvantage||extra.disadvantage||blurred(c,sight,actor,target,victim),
        exhaustion:attacker.exhaustion},proof)
    let result=resolve(0)
    if(cmd.reaction){
      if(typeof result!=='object'||!('success' in result)||!result.success) throw Error('TRIGGER')
      if('uncanny' in cmd.reaction){
        if(cmd.reaction.roundUp?.length) throw Error('ROUNDING')
        uncanny(t,target,sight.visible(target,from,actor),cmd.reaction)
      }else result=resolve(parry(t,target,cmd.reaction,false,sight.visible(target,from,actor)))
    }
    if(typeof result!=='object') throw Error('ATTACK')
    if(!('success' in result)) return {kind:'roll',request:result} as const
    if(result.success){
      const flags={...cmd.defenses,resistant:b.status.resistant||cmd.defenses.resistant}
      const amount=Math.max(0,1+strength)
      const raw=cmd.reaction&&'uncanny' in cmd.reaction?Math.floor(amount/2):amount
      const damage=victim.statblock?creatureDamage(c,victim.statblock,'Bludgeoning',raw,
        {magic:false,attack:true,weapon:false,spell:false,silvered:false,adamantine:false,good:false,blessed:false},flags):
        execute(c.rules,edition,{...flags,op:'defenses',damage:raw}) as number
      t.hit(target,damage,!!result.critical,cmd.focus,undefined,{types:['Bludgeoning']})
    }else if(cmd.focus) throw Error('UNREQUESTED')
    return {kind:'resolved',frame:t.frame,success:result.success} as const
  }
  if(!attacker.size||!victim.size||
    sizes.indexOf(victim.size)>sizes.indexOf(attacker.size)+1||!['grapple','push','prone'].includes(cmd.kind)) throw Error('MANEUVER')
  if(cmd.kind==='grapple'&&(!cmd.hand||cmd.hand.length>64||!cmd.free||Object.values(f.units).some(u=>
    u.effects.some(e=>e.kind==='condition'&&e.owner===actor&&e.hold?.hand===cmd.hand)))) throw Error('HAND')
  const dc=modifier+8
  if('opposed' in cmd){
    if(edition!=='2014'||!['Athletics','Acrobatics'].includes(cmd.skill)) throw Error('MANEUVER')
    source=c.index.progression[cmd.kind==='grapple'?'contest:Grappling':'contest:Shoving a Creature'][0]
    const outcome=contest(t,actor,target,{modifier:cmd.athletics,advantage:cmd.advantage,
      disadvantage:cmd.disadvantage,evidence:cmd.proof},cmd.opposed)
    if(outcome.kind==='roll') return {...outcome,frame:undefined}
    if(!outcome.success) return {kind:'resolved',frame:t.frame,success:false} as const
  }else if(edition!=='2024'||!['Dex','Str'].includes(cmd.save)) throw Error('MANEUVER')
  else if(!b.status.automatic){
    const test={id,target:dc,advantage:cmd.advantage,disadvantage:cmd.disadvantage||
      cmd.save==='Dex'&&b.status.dexDisadvantage,exhaustion:victim.exhaustion}
    const result=victim.statblock?creatureSave(c,victim.statblock,cmd.save,{...test,magical:false},proof):
      execute(c.rules,edition,{...test,op:'d20',purpose:'save',modifier:bounded(cmd.modifier,-100,100)},proof)
    if(typeof result!=='object') throw Error('SAVE')
    if(!('success' in result)) return {kind:'roll',request:result} as const
    if(result.success) return {kind:'resolved',frame:t.frame,success:false} as const
  }else if(proof) throw Error('UNREQUESTED')
  if(cmd.kind==='push'){
    if(!cmd.legal||Math.abs(distance(to,cmd.destination)-5)>1e-8||
      Math.abs(distance(from,cmd.destination)-feet-5)>1e-8) throw Error('PUSH')
    victim.position=[...cmd.destination]
    releaseBeyondReach(t,target)
  }else{
    const name=cmd.kind==='grapple'?'Grappled':'Prone'
    const condition=c.index.dependencies[source].find(k=>resolveSource(c.index,edition,k,c.load).name.startsWith(name))
    if(!condition) throw Error('CONDITION')
    if(victim.statblock&&conditionImmune(c,victim.statblock,condition,{}))
      return {kind:'resolved',frame:t.frame,success:false} as const
    t.add(target,{owner:actor,source,kind:'condition',id:condition,until:{kind:'permanent'},
      hold:cmd.kind==='grapple'?{key:t.id,reach:5,dc:edition==='2014'?null:dc,hand:cmd.hand}:undefined})
  }
  return {kind:'resolved',frame:t.frame,success:true} as const
}

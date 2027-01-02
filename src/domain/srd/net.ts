import {withInspiration,type InspirationChoice} from './bard.ts'
import {bounded,damageTypes,resolveSource,sizes,type Damage} from './registry.ts'
import {execute,type Evidence} from './rules.ts'
import {conditionImmune,creatureSave} from './creatures.ts'
import {attack,checkEffects} from './conditions.ts'
import {character} from './character.ts'
import {Transition,blurred,distance,elusive,grappler,unnoticed,nextAttack,takeAttack,
  type Catalog,type Frame,type Sight,type CheckInput} from './effects.ts'

type Throw={inspiration?:InspirationChoice,missLanding:Frame['units'][string]['position'],actor:string,target:string,cover:0|2|5,advantage:boolean,disadvantage:boolean,againstCharmer:boolean,proof?:Evidence}&(
  {edition:'2014',proficient:boolean,threatened:boolean,formless:boolean,fearVisible:boolean}|
  {edition:'2024',start:boolean,modifier:number})
export function throwNet(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Throw){
  const t=new Transition(c,f,revision)
  const {actor,target,edition,proof}=cmd
  const ids=c.index.progression.net
  if(edition!==c.index.edition||ids?.length!==1) throw Error('NET')
  const source=ids[0]
  const u=t.get(actor),v=t.get(target),a=t.view(actor),b=t.view(target)
  const feet=distance(u.position,v.position)
  const visible=!unnoticed(v,actor)&&sight.visible(actor,v.position,target)
  if(actor===target||v.health.status==='dead'||feet>15||!sight.clear(u.position,v.position)||
    !v.size||!sizes.includes(v.size)||![0,2,5].includes(cmd.cover)||!u.throwables||
    a.status.has('Charmed')&&cmd.againstCharmer) throw Error('NET_TARGET')
  u.throwables[source]=bounded(u.throwables[source],1,2147483647)-1
  const {training,sheet}=takeAttack(t,actor,edition==='2014'||cmd.start)
  const dex=Math.floor((training.scores.Dexterity-10)/2)
  const large=v.size==='Huge'||v.size==='Gargantuan'
  const dodge=f.battle.actors.find(x=>x.id===target)!.dodging
  const id=t.id+'/net'
  let caught=false
  if(edition==='2014'){
    if([cmd.formless,cmd.proficient,cmd.threatened,cmd.fearVisible].some(x=>typeof x!=='boolean')) throw Error('NET_CONTEXT')
    t.frame.attacksLeft=0
    const concealed=unnoticed(u,target)
    const extra=nextAttack(u,v,target)
    const {result}=withInspiration(t,actor,id,cmd.inspiration,bonus=>attack(c,a.status,b.status,{critical:sheet.critical,elusive:elusive(c,v),distance:Math.ceil(feet),
      attackerVisibleToTarget:!concealed&&sight.visible(target,u.position,actor),attackerCanSeeTarget:visible,defenderDodging:dodge,
      againstGrappler:grappler(u,target,false),againstCharmer:cmd.againstCharmer,fearVisible:cmd.fearVisible,
      canSeeInvisible:a.seeInvisible},{id,target:b.armor+cmd.cover,modifier:bonus+dex+(cmd.proficient?sheet.bonus:0),
      advantage:extra.advantage||cmd.advantage,disadvantage:extra.disadvantage||cmd.disadvantage||
        cmd.threatened||feet>5||blurred(c,sight,actor,target,v),exhaustion:u.exhaustion},proof))
    if(typeof result!=='object') throw Error('ATTACK')
    if(!('success' in result)||typeof result.success!=='boolean') return {kind:'roll',request:result} as const
    caught=result.success&&!cmd.formless&&!large
  }else{
    if(!visible||!a.status.canSee) throw Error('SIGHT')
    if(large||b.status.automatic){
      if(proof||cmd.inspiration) throw Error('UNREQUESTED')
      if(large&&b.status.automatic) throw Error('SAVE_CONFLICT')
      caught=!large
    }else{
      const traits=v.hero?character(c,edition).dexterityTraits(v.hero.training,b.status,sight.visible(target,u.position,actor)):undefined
      const test={id,target:8+dex+sheet.bonus-cmd.cover,exhaustion:v.exhaustion,
        advantage:cmd.advantage||dodge||!!traits?.advantage,disadvantage:cmd.disadvantage||b.status.dexDisadvantage}
      const {result}=withInspiration(t,target,id,cmd.inspiration,bonus=>v.statblock?creatureSave(c,v.statblock,'Dex',{...test,health:v.health,magical:false},proof,bonus):
        execute(c.rules,edition,{...test,op:'d20',purpose:'save',modifier:bounded(cmd.modifier,-100,100)+bonus},proof))
      if(typeof result!=='object') throw Error('SAVE')
      if(!('success' in result)||typeof result.success!=='boolean') return {kind:'roll',request:result} as const
      caught=!result.success
    }
  }
  const condition=c.index.dependencies[source].find(k=>resolveSource(c.index,edition,k,c.load).category==='condition')
  if(!condition) throw Error('RESTRAINT')
  if(caught&&v.statblock&&conditionImmune(c,v.statblock,condition,{})) caught=false
  if(caught) t.add(target,{kind:'condition',source,owner:actor,id:condition,until:{kind:'permanent'},net:{hp:5,armor:10,key:id}})
  else t.drop(actor,source,cmd.missLanding,5)
  return {kind:'resolved',caught,frame:t.frame} as const
}

type Release={kind:'escape',actor:string,reach:number,fearVisible:boolean,check:CheckInput,skill:'Athletics'|'Strength'}|
  {kind:'hit',damage:Damage,amount:number}
export function freeNet(c:Catalog,f:Frame,revision:number,target:string,key:string,event:Release){
  const t=new Transition(c,f,revision),v=t.get(target)
  const e=v.effects.find(x=>x.kind==='condition'&&x.net?.key===key)
  if(e?.kind!=='condition'||!e.net||e.source!==c.index.progression.net[0]) throw Error('NET')
  const modern=c.index.edition==='2024'
  let freed=false
  if(event.kind==='hit'){
    if(!damageTypes.includes(event.damage)) throw Error('DAMAGE')
    const damage=bounded(event.amount,0,2147483647)
    if(modern?!['Bludgeoning','Poison','Psychic'].includes(event.damage):event.damage==='Slashing'){
      e.net.hp=Math.max(0,e.net.hp-damage)
      freed=e.net.hp===0
    }
  }else if(event.kind==='escape'){
    const {actor,check}=event
    if(event.skill!==(modern?'Athletics':'Strength')||
      distance(t.get(actor).position,v.position)>(modern?5:bounded(event.reach,0,2147483647))) throw Error('ESCAPE')
    t.action(actor,'action')
    const status=checkEffects(t.view(actor).status,{needsSight:false,needsHearing:false,
      socialWithCharmedTarget:false,fearVisible:event.fearVisible})
    const {result}=withInspiration(t,actor,t.id+'/escape',check.inspiration,bonus=>execute(c.rules,c.index.edition,{id:t.id+'/escape',op:'d20',purpose:'ability',target:10,
      modifier:check.modifier+bonus,advantage:check.advantage,disadvantage:check.disadvantage||status.disadvantage,
      exhaustion:t.get(actor).exhaustion},check.evidence))
    if(typeof result!=='object') throw Error('CHECK')
    if(!('success' in result)||typeof result.success!=='boolean') return {kind:'roll',request:result} as const
    freed=result.success
  }else throw Error('EVENT')
  if(freed){
    if(event.kind==='escape') t.drop(e.owner,e.source,v.position,e.net.hp)
    v.effects=v.effects.filter(x=>x!==e)
  }
  return {kind:'resolved',frame:t.frame,freed} as const
}

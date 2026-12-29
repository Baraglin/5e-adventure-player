import {refreshInspiration} from './bard.ts'
import type {Transition} from './effects.ts'
import {elementalOverlap,agile,incorporeal,swarmMember,flyby} from './creatures.ts'
import {bounded,resolveSource} from './registry.ts'
import type {character} from './character.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'

type Catalog=Parameters<typeof character>[0]
type Group={members:string[],controller:'gm'|'players',modifier:number,advantage:boolean,
  disadvantage:boolean,exhaustion:number,surprised:boolean}
type Tie={total:number,authority:'gm'|'players',order:string[]}
type Actor={id:string,slowed?:true,surprised:boolean,reactionUsed:boolean,dodging:boolean}
type Battle={source:string,round:number,current:number,actors:Actor[],action:boolean,bonus:boolean,
  surge?:boolean,disengaged:boolean,spent:number,dashes:number[]}

function requireRule(catalog:Catalog,key:string){
  const {index,rules,load}=catalog
  const ids=index.progression['combat:'+key]
  if(index.source!==rules.source||ids?.length!==1) throw Error('RULE')
  resolveSource(index,rules.edition,ids[0],load)
}

// A group represents authorized identical GM creatures with the same roll context.
// Tie choices must come from the specified authority. No lexical tie breaker.
export function initiative(catalog:Catalog,id:string,groups:readonly Group[],proof?:Evidence[],ties:Tie[]=[]){
  requireRule(catalog,'Initiative')
  requireRule(catalog,'Surprise')
  bounded(groups.length,1,256)
  if(!id||id.length>120||proof&&proof.length!==groups.length||ties.length>groups.length) throw Error('INITIATIVE')
  const edition=catalog.index.edition
  const members=new Map<string,Group>()
  const totals=new Map<number,string[]>()
  const rolls:unknown[]=[]
  for(const [i,g] of groups.entries()){
    if(!['gm','players'].includes(g.controller)||g.controller==='players'&&g.members.length!==1||
      !g.members.length||members.size+g.members.length>256||typeof g.surprised!=='boolean') throw Error('GROUP')
    for(const key of g.members){
      if(!key||members.has(key)) throw Error('ACTOR')
      members.set(key,g)
    }
    if(proof&&!proof[i]) throw Error('EVIDENCE')
    const result=execute(catalog.rules,edition,{op:'d20',purpose:'ability',id:id+'/'+i,target:0,
      modifier:g.modifier,advantage:g.advantage,disadvantage:g.disadvantage||edition==='2024'&&g.surprised,
      exhaustion:g.exhaustion},proof?.[i])
    if(!proof){rolls.push(result);continue}
    const {total}=result as {total:number}
    totals.set(total,[...totals.get(total)??[],...g.members])
  }
  if(!proof) return {kind:'rolls',rolls} as const
  const order:string[]=[]
  const pending:Omit<Tie,'order'>[]=[]
  const used=new Set<number>()
  for(const [total,keys] of [...totals].sort(([a],[b])=>b-a)){
    if(keys.length===1){order.push(...keys);continue}
    const authority=keys.some(k=>members.get(k)!.controller==='gm')?'gm':'players'
    const decision=ties.find(t=>t.total===total)
    if(!decision){pending.push({total,authority});continue}
    if(decision.authority!==authority||decision.order.length!==keys.length||
      new Set(decision.order).size!==keys.length||decision.order.some(k=>!keys.includes(k))) throw Error('TIE')
    used.add(total)
    order.push(...decision.order)
  }
  if(used.size!==ties.length) throw Error('TIE')
  if(pending.length) return {kind:'decision',pending} as const
  const actors=order.map(key=>({id:key,surprised:edition==='2014'&&members.get(key)!.surprised,
    reactionUsed:false,dodging:false}))
  const state:Battle={actors,source:catalog.index.source,current:0,round:1,action:true,bonus:true,
    disengaged:false,spent:0,dashes:[]}
  return {kind:'ready',state} as const
}

// The encounter owner supplies the exact participating roster. Pending
// rolls and tie decisions must not refresh resources or replace initiative.
export function rollEncounterInitiative(t:Transition,groups:readonly Group[],proof?:Evidence[],ties:Tie[]=[]){
  const result=initiative(t.catalog,t.id+'/initiative',groups,proof,ties)
  if(result.kind!=='ready') return result
  const actors=result.state.actors
  if(actors.length!==t.frame.battle.actors.length||actors.some(a=>!Object.hasOwn(t.frame.units,a.id)))
    throw Error('ROSTER')
  t.frame.battle=result.state
  for(const {id} of actors) refreshInspiration(t,id,'initiative')
  return result
}

type Space={moverBlock?:string,occupantBlock?:string,size:number,occupantSize:number,relation:'ally'|'neutral'|'hostile',incapacitated:boolean}

// Size ordinals run from Tiny (0) to Gargantuan (5). Resolve one occupied space
// at a time. Involuntary overlap at turn end is separate from voluntary travel.
export function occupied(catalog:Catalog,space:Space){
  const legacy=catalog.index.edition==='2014'
  requireRule(catalog,legacy?'Moving Around Other Creatures':'Moving around Other Creatures')
  const {size,occupantSize,relation,incapacitated}=space
  const gap=Math.abs(bounded(size,0,5)-bounded(occupantSize,0,5))
  if(!['ally','neutral','hostile'].includes(relation)||typeof incapacitated!=='boolean') throw Error('SPACE')
  const ally=relation==='ally'
  const share=!!space.moverBlock&&elementalOverlap(catalog,space.moverBlock,relation)||[space.moverBlock,space.occupantBlock].some(id=>id!==undefined&&!!swarmMember(catalog,id))
  const phase=space.moverBlock!==undefined&&incorporeal(catalog,space.moverBlock)
  return {share,pass:phase||share||gap>=2||(legacy?relation!=='hostile':ally||incapacitated||occupantSize===0),
    difficult:phase||legacy||!ally&&occupantSize!==0,proneOnOverlap:!share&&!legacy&&size>0&&size<=occupantSize}
}

type Event=
  | {kind:'end'}
  | {kind:'attack'}
  | {kind:'spend',cost:'action'|'bonus',magic?:boolean}
  | {kind:'react',trigger:string}
  | {kind:'stand'}
  | {kind:'move',feet:number,difficult:boolean,crawl?:boolean,unspecialized?:boolean,drag?:boolean,space?:Space,stopInside?:boolean}
  | {kind:'condition'}
  | {kind:'act',cost:'action'|'bonus',effect:'Dash'|'Dodge'|'Disengage',bonusGranted:boolean}
type Context={actor:string,speed:number,incapacitated:boolean}

// Speed is the resolved movement mode for this event. Call on condition changes
// even outside the actor's turn so lost Dodge benefits cannot later reappear.
export function turn(catalog:Catalog,state:Battle,context:Context,event:Event):Battle{
  requireRule(catalog,'Your Turn')
  if(state.source!==catalog.index.source) throw Error('EDITION')
  const speed=bounded(context.speed,0,2147483647)
  const {incapacitated}=context
  if(typeof incapacitated!=='boolean') throw Error('CONTEXT')
  const actors=state.actors.map(a=>({...a}))
  const next={...state,actors}
  const actor=actors.find(a=>a.id===context.actor)
  if(!actor) throw Error('ACTOR')
  if(incapacitated||!speed) actor.dodging=false
  if(event.kind==='condition') return next
  if(event.kind==='react'){
    requireRule(catalog,'Reactions')
    if(actor.slowed||!event.trigger||actor.reactionUsed||actor.surprised||incapacitated) throw Error('REACTION')
    actor.reactionUsed=true
    return next
  }
  if(actor!==actors[state.current]) throw Error('TURN')
  if(event.kind==='end'){
    actor.surprised=false
    delete next.surge
    const current=(state.current+1)%actors.length
    actors[current].reactionUsed=false
    actors[current].dodging=false
    return {...next,current,round:bounded(state.round+Number(!current),1,2147483647),
      action:true,bonus:true,spent:0,dashes:[],disengaged:false}
  }
  if(actor.surprised) throw Error('SURPRISE')
  if(event.kind==='move'||event.kind==='stand'){
    const extra=state.dashes.reduce((n,v)=>n+(catalog.index.edition==='2014'?speed:v),0)
    function spend(feet:number){
      if(!speed||state.spent+feet>speed+extra) throw Error('MOVEMENT')
      next.spent+=feet
      return next
    }
    if(event.kind==='stand') return spend(Math.floor(speed/2))
    if(typeof event.difficult!=='boolean') throw Error('TERRAIN')
    const occupancy=event.space&&occupied(catalog,event.space)
    if(occupancy&&(!occupancy.pass||event.stopInside&&!occupancy.share)) throw Error('OCCUPIED')
    const difficult=event.difficult||occupancy?.difficult
    if(difficult) requireRule(catalog,'Difficult Terrain')
    return spend(bounded(event.feet,1,2147483647)*(1+Number(!!difficult)+Number(event.crawl===true)+Number(event.unspecialized===true)+Number(event.drag===true)))
  }
  if(actor.slowed){
    const cost=event.kind==='attack'?'action':event.cost
    if(cost==='bonus'&&!state.action||cost==='action'&&!state.bonus) throw Error('SLOWED_ACTION')
  }
  if(event.kind==='attack'||event.kind==='spend'){
    const cost=event.kind==='attack'?'action':event.cost
    if(!actor.slowed&&cost==='action'&&state.surge&&!incapacitated&&
      !(catalog.index.edition==='2024'&&event.kind==='spend'&&event.magic)){
      delete next.surge
      return next
    }
    if(incapacitated||!['action','bonus'].includes(cost)||!state[cost]) throw Error('ACTION')
    if(cost==='bonus') requireRule(catalog,'Bonus Actions')
    next[cost]=false
    return next
  }
  if(event.kind!=='act'||incapacitated||!['action','bonus'].includes(event.cost)||
    (!state[event.cost]&&!(event.cost==='action'&&state.surge&&!actor.slowed))||!['Dash','Dodge','Disengage'].includes(event.effect)) throw Error('ACTION')
  if(event.cost==='bonus'){
    requireRule(catalog,'Bonus Actions')
    if(event.bonusGranted!==true) throw Error('BONUS')
  }
  requireRule(catalog,event.effect)
  if(event.cost==='action'&&state.surge&&!actor.slowed) delete next.surge
  else next[event.cost]=false
  if(event.effect==='Dash') next.dashes=[...state.dashes,speed]
  if(event.effect==='Disengage') next.disengaged=true
  if(event.effect==='Dodge') actor.dodging=speed>0
  return next
}

export function dodge(state:Battle,target:string,seesAttacker:boolean){
  const actor=state.actors.find(a=>a.id===target)
  if(!actor||typeof seesAttacker!=='boolean') throw Error('CONTEXT')
  return {dexteritySaveAdvantage:actor.dodging,attackDisadvantage:actor.dodging&&seesAttacker}
}

// Evaluate before committing the movement. A declined trigger spends nothing.
export function opportunity(catalog:Catalog,state:Battle,observer:Context,
  crossing:{mover:string,statblock?:string,bubbleDashStatblock?:string,flyingStatblock?:string,leavesReach:boolean,visible:boolean,hostile:boolean,
    cause:'movement'|'action'|'bonus'|'reaction'|'teleport'|'forced'}){
  requireRule(catalog,'Opportunity Attacks')
  const actor=state.actors.find(a=>a.id===observer.actor)
  if(state.source!==catalog.index.source||!actor||actor.id===crossing.mover||
     !state.actors.some(a=>a.id===crossing.mover)) throw Error('ACTOR')
  if(![crossing.leavesReach,crossing.visible,crossing.hostile,observer.incapacitated].every(x=>typeof x==='boolean')||
    !['movement','action','bonus','reaction','teleport','forced'].includes(crossing.cause)) throw Error('CROSSING')
  if(crossing.statblock!==undefined&&crossing.hostile&&agile(catalog,crossing.statblock)) return false
  if(crossing.bubbleDashStatblock!==undefined){
    const block=resolveSource(catalog.index,catalog.index.edition,crossing.bubbleDashStatblock,catalog.load)
    const key=block.creature?.traits.rush
    const rush=key&&resolveSource(catalog.index,catalog.index.edition,key,catalog.load).trait
    if(!rush||rush.kind!=='rush'||rush.mode!=='swim'||rush.cost!==crossing.cause) throw Error('BUBBLE_DASH')
    return false
  }
  if(crossing.flyingStatblock!==undefined&&crossing.hostile&&flyby(catalog,crossing.flyingStatblock)) return false
  return crossing.leavesReach&&crossing.visible&&(!state.disengaged||state.actors[state.current].id!==crossing.mover)&&
    (catalog.index.edition==='2024'||crossing.hostile)&&crossing.cause!=='teleport'&&crossing.cause!=='forced'&&
    !actor.surprised&&!actor.reactionUsed&&!observer.incapacitated
}

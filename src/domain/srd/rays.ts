import {withInspiration,type InspirationChoice} from './bard.ts'
import {attack,conditions} from './conditions.ts'
import {character} from './character.ts'
import {conditionImmune,bloodFrenzy,creatureDamage,creatureSave,sunPenalty} from './creatures.ts'
import {planCast} from './casting.ts'
import {protectedFrom} from './projection.ts'
import {Transition,blurred,cover,distance,elusive,grappler,hurtObject,interrupt,unnoticed,nextAttack,
  objectHealth,pay,repertoire,uncanny} from './effects.ts'
import type {Catalog,Frame,Sight,DodgeChoice} from './effects.ts'
import {bounded,resolveSource} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'

type Cast=Parameters<typeof pay>[1]
type Cantrip=Omit<Cast,'slot'>&{level:number}
type Flags=Parameters<typeof creatureDamage>[5]
type Ray={
  inspiration?:InspirationChoice,
  target:string,cover:number,threatened:boolean,modifier:number,defenses:Flags,
  advantage:boolean,disadvantage:boolean,againstGrappler:boolean,againstCharmer:boolean,
  fearVisible:boolean,canSeeInvisible:boolean,roll?:Evidence,damage?:Evidence,focus?:Evidence,
  reaction?:DodgeChoice|Omit<Cast,'actor'>
}

export function freeCast(t:Transition,cmd:Cantrip){
  const {actor,spell,classId,level}=cmd
  const caster=t.get(actor)
  const c=t.catalog
  const owner=caster.hero
  repertoire(c,caster,spell,classId)
  if(owner&&character(c,c.index.edition).derive(owner.training).level!==level) throw Error('LEVEL')
  const resources=caster.resources
  const plan=planCast(c,{spell,classId,slot:null,ritual:false,access:'ready'},
    {...resources,owner,available:{...resources.available,action:true},
      canSpeak:resources.canSpeak&&!t.view(actor).status.cannotSpeak})
  if(plan.cost!=='action'||plan.repeatAction||plan.level!==0) throw Error('CANTRIP')
  t.action(actor,'action',true)
  if(resolveSource(c.index,c.index.edition,spell,c.load).casting?.verbal) delete caster.hidden
  resources.turn=plan.turn
  return 1+Number(bounded(level,1,20)>=5)+Number(level>=11)+Number(level>=17)
}

// Resolve beams in declared order. No partial frame escapes when any
// individual attack, damage or concentration roll is outstanding.
export function rays(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Cast|Cantrip,shots:Ray[]){
  const t=new Transition(c,f,revision)
  const {actor,spell}=cmd
  const caster=t.get(actor)
  const {edition}=c.index
  const operation=c.index.spells[resolveSource(c.index,edition,spell,c.load).id]?.op
  const blast=operation==='blast',bolt=operation==='guide'
  const touch=edition==='2014'&&operation==='wounds'
  const sickness=edition==='2024'&&operation==='sickness'
  if(!blast&&!bolt&&!touch&&!sickness&&operation!=='scorch'||blast!==!('slot' in cmd)) throw Error('RAY')
  const rank='slot' in cmd?pay(t,cmd).level:freeCast(t,cmd)
  const quantity=blast?rank:bolt||touch||sickness?1:rank+1
  const type=sickness?'Poison':touch?'Necrotic':blast?'Force':bolt?'Radiant':'Fire'
  if(shots.length!==quantity) throw Error('RAY_COUNT')
  t.countAttacks(actor,quantity)
  const hits:boolean[]=[]
  for(const [i,shot] of shots.entries()){
    const {target,roll,damage,focus,reaction}=shot
    const id=t.id+'/ray/'+i
    const obj=t.frame.objects&&Object.hasOwn(t.frame.objects,target)?t.frame.objects[target]:undefined
    if(obj&&(sickness||touch||bolt||blast&&edition==='2014'||reaction||focus||Object.hasOwn(f.units,target))) throw Error('OBJECT')
    const u=obj?undefined:t.get(target)
    const hp=u?.health??objectHealth(obj!)
    const point=u?.position??obj!.position
    const feet=Math.ceil(distance(caster.position,point))
    if(hp.status==='dead'||(touch?!sight.touch(actor,target):feet>(sickness?60:120))||!sight.clear(caster.position,point)) throw Error('TARGET')
    const a=t.view(actor),b=u?t.view(target):undefined
    const visible=!!obj||!unnoticed(caster,target)&&sight.visible(target,caster.position,actor)
    const extra=nextAttack(caster,u,target)
    const resolve=(bonus:number)=>attack(c,a.status,b?.status??conditions(c,[]),{
      distance:feet,attackerVisibleToTarget:visible,attackerCanSeeTarget:!unnoticed(u,actor)&&sight.visible(actor,point,target),
      elusive:elusive(c,u),canSeeInvisible:a.seeInvisible||shot.canSeeInvisible,
      defenderDodging:f.battle.actors.find(x=>x.id===target)?.dodging??false,
      fearVisible:shot.fearVisible,againstCharmer:shot.againstCharmer,
      againstGrappler:grappler(caster,target,shot.againstGrappler)},
      {id:id+'/attack',target:(obj?.armor??t.view(target).armor)+cover(shot.cover),
        modifier:shot.modifier+bonus,exhaustion:caster.exhaustion,
        advantage:extra.advantage||shot.advantage||!!(caster.statblock&&u&&bloodFrenzy(c,caster.statblock,!touch,hp.hp,hp.maximum)),
        disadvantage:extra.disadvantage||shot.disadvantage||!touch&&shot.threatened||blurred(c,sight,actor,target,u)||
          !!(caster.statblock&&sunPenalty(c,caster.statblock,sight.sunlit?.(caster.position),'attack',sight.bright?.(caster.position)))||
          caster.effects.some(e=>e.kind==='undeadPenalty'&&e.owner===target)},roll)
    const aided=withInspiration(t,actor,id+'/attack',shot.inspiration,resolve)
    let result=aided.result
    if(typeof result!=='object') throw Error('RAY')
    if(!('success' in result)) return {kind:'attack',request:result} as const
    let half=false
    if(reaction){
      if(!result.success) throw Error('TRIGGER')
      if('uncanny' in reaction){
        if(reaction.roundUp?.length) throw Error('ROUNDING')
        uncanny(t,target,visible,reaction)
        half=true
      }else{
        interrupt(t,target,reaction)
        result=resolve(aided.bonus)
      }
    }
    if(typeof result!=='object'||!('success' in result)) throw Error('RAY')
    hits.push(!!result.success)
    if(!result.success){
      if(damage||focus) throw Error('UNREQUESTED')
      continue
    }
    const raw=execute(c.rules,edition,{op:'damageDice',id:id+'/damage',critical:!!result.critical,
      modifier:0,pool:[{count:sickness?rank+1:touch?rank+2:blast?1:bolt?rank+3:2,sides:sickness?8:blast||touch?10:6}]},damage)
    if(typeof raw!=='number') return {kind:'damage',request:raw} as const
    const amount=half?Math.floor(raw/2):raw
    const flags={...shot.defenses,resistant:shot.defenses.resistant||!!b?.status.resistant||protectedFrom(u,type)}
    const value=u?.statblock?creatureDamage(c,u.statblock,type,amount,
      {attack:true,magic:true,spell:true,weapon:false,blessed:false,silvered:false,good:false,adamantine:false},flags):
      execute(c.rules,edition,{...flags,op:'defenses',damage:amount}) as number
    if(obj) hurtObject(obj,value)
    else{
      if(touch) t.contact(target,actor)
      t.absorb(target,type,amount)
      t.hit(target,value,!!result.critical,focus,id+'/focus',{types:[type]})
      if(sickness&&u?.health.status!=='dead'){
        const id=c.index.progression['sickness:poisoned'][0]
        if(!u?.statblock||!conditionImmune(c,u.statblock,id,{}))
          t.add(target,{owner:actor,source:spell,kind:'condition',id,until:t.until(actor,'end')})
      }
      if(bolt) t.add(target,{owner:actor,source:spell,kind:'marked',until:t.until(actor,'end')})
    }
  }
  return {kind:'resolved',hits,frame:t.frame} as const
}

type Mockery={
  inspiration?:InspirationChoice,
  target:string,dc:number,modifier:number,advantage:boolean,disadvantage:boolean,defenses:Flags,
  audible:boolean,save?:Evidence,damage?:Evidence,focus?:Evidence
}
export function mockery(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Cantrip,input:Mockery){
  const t=new Transition(c,f,revision)
  const {actor,spell}=cmd
  const {target,damage,focus}=input
  const {edition}=c.index
  const modern=edition==='2024'
  if(c.index.spells[resolveSource(c.index,edition,spell,c.load).id]?.op!=='mockery') throw Error('SPELL')
  const count=freeCast(t,cmd)
  const from=t.get(actor).position,u=t.get(target)
  const a=t.view(actor).status,b=t.view(target).status
  const seen=a.canSee&&sight.visible(actor,u.position,target)
  if(typeof input.audible!=='boolean'||u.health.status==='dead'||distance(from,u.position)>60||
    !sight.clear(from,u.position)||!seen&&!(modern&&a.canHear&&input.audible)) throw Error('TARGET')
  if(!modern&&!(b.canHear&&input.audible)){
    if(input.save||input.inspiration||damage||focus) throw Error('UNREQUESTED')
    return {kind:'resolved',frame:t.frame} as const
  }
  const test={id:t.id+'/mockery',target:input.dc,advantage:input.advantage,disadvantage:input.disadvantage,
    exhaustion:u.exhaustion}
  const {result:save}=withInspiration(t,target,test.id,input.inspiration,bonus=>u.statblock?creatureSave(c,u.statblock,'Wis',{...test,health:u.health,magical:true,spell:true},input.save,bonus):
    execute(c.rules,edition,{...test,op:'d20',purpose:'save',modifier:input.modifier+bonus},input.save))
  if(typeof save!=='object') throw Error('SAVE')
  if(!('success' in save)) return {kind:'save',request:save} as const
  if(save.success){
    if(damage||focus) throw Error('UNREQUESTED')
  }else{
    const raw=execute(c.rules,edition,{op:'damageDice',id:t.id+'/damage',critical:false,modifier:0,
      pool:[{count,sides:modern?6:4}]},damage)
    if(typeof raw!=='number') return {kind:'damage',request:raw} as const
    const flags={...input.defenses,resistant:input.defenses.resistant||b.resistant}
    const value=u.statblock?creatureDamage(c,u.statblock,'Psychic',raw,
      {attack:false,magic:true,spell:true,weapon:false,blessed:false,silvered:false,good:false,adamantine:false},flags):
      execute(c.rules,edition,{...flags,op:'defenses',damage:raw}) as number
    t.hit(target,value,false,focus,undefined,{types:['Psychic']})
    t.add(target,{owner:actor,source:spell,kind:'mocked',until:t.until(target,'end')})
  }
  return {kind:'resolved',frame:t.frame} as const
}

type Volley={target:string,count:number,defenses:Flags,shield?:Omit<Cast,'actor'>,focus?:Evidence[]}
type DartRuling={rolls:'shared'|'perDart',source:'volley'|'perDart'}

// Simultaneous darts are assigned before any reaction or injury. The SRD
// specifies damage per dart without settling every grouping interaction.
// Require a trusted scenario ruling before spending anything.
export function missiles(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Cast,
  groups:Volley[],ruling?:DartRuling,proof?:Evidence){
  const t=new Transition(c,f,revision)
  const {level}=pay(t,cmd)
  const operation=c.index.spells[cmd.spell]?.op
  const {actor}=cmd
  if(operation!=='missiles') throw Error('SPELL')
  bounded(groups.length,1,level+2)
  if(new Set(groups.map(g=>g.target)).size!==groups.length||
    groups.reduce((n,g)=>n+bounded(g.count,1,11),0)!==level+2) throw Error('DARTS')
  const from=t.get(actor).position
  for(const g of groups){
    const u=t.get(g.target)
    if(u.health.status==='dead'||distance(from,u.position)>120||!sight.clear(from,u.position)||
      !t.view(actor).status.canSee||!sight.visible(actor,u.position,g.target)) throw Error('TARGET')
    bounded(g.focus?.length??0,0,g.count)
  }
  if(!ruling) return {kind:'adjudication',spell:cmd.spell,revision,
    rolls:['shared','perDart'],source:['volley','perDart']} as const
  if(!['shared','perDart'].includes(ruling.rolls)||!['volley','perDart'].includes(ruling.source)) throw Error('RULING')
  for(const g of groups) if(g.shield) interrupt(t,g.target,g.shield,'magicMissile')
  const active=groups.filter(g=>!t.view(g.target).shield)
  const quantity=!active.length?0:ruling.rolls==='shared'?1:active.reduce((n,g)=>n+g.count,0)
  const id=t.id+'/darts/'+level+'/'+ruling.rolls+'/'+ruling.source
  if(quantity&&!proof) return {kind:'damage',request:{id,edition:c.index.edition,sides:4,quantity}} as const
  if(proof&&(!quantity||proof.id!==id||proof.edition!==c.index.edition||proof.faces.length!==quantity))
    throw Error('ROLL_BINDING')
  const faces=Array.from(proof?.faces??[],n=>bounded(n,1,4)+1)
  let offset=0
  for(const [i,g] of groups.entries()){
    const u=t.get(g.target)
    const v=t.view(g.target)
    const amounts=v.shield?[]:Array.from({length:g.count},()=>faces[ruling.rolls==='shared'?0:offset++])
    const parts=amounts.length&&ruling.source==='volley'?[amounts.reduce((a,b)=>a+b,0)]:amounts
    const flags={...g.defenses,resistant:g.defenses.resistant||v.status.resistant}
    let saves=0
    for(const [j,raw] of parts.entries()){
      if(u.health.status==='dead') break
      const value=u.statblock?creatureDamage(c,u.statblock,'Force',raw,
        {magic:true,attack:false,weapon:false,spell:true,silvered:false,adamantine:false,good:false,blessed:false},flags):
        execute(c.rules,c.index.edition,{...flags,op:'defenses',damage:raw}) as number
      const focus=u.focus&&value>0&&value<u.health.hp+u.health.temporary?g.focus?.[saves++]:undefined
      t.hit(g.target,value,false,focus,id+'/focus/'+i+'/'+j,{types:['Force']})
    }
    if(saves!==(g.focus?.length??0)) throw Error('FOCUS_EVIDENCE')
  }
  return {kind:'resolved',frame:t.frame} as const
}

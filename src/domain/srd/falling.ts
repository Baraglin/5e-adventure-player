import {character} from './character.ts'
import {conditionImmune,creatureDamage} from './creatures.ts'
import {Transition,pay,distance,releaseBeyondReach} from './effects.ts'
import type {Frame,Catalog,Sight} from './effects.ts'
import {validateBonds} from './items.ts'
import {bounded,resolveSource} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'

type Fall={actor:string,feet:number,slow?:boolean}
type Rescue={cast:Parameters<typeof pay>[1],trigger:string,targets:string[]}

// The world owner provides simultaneous falling creatures and vertical
// distances. Start reactions are committed before descent and landing.
export function beginFall(c:Catalog,f:Frame,revision:number,falls:Fall[],sight:Sight,rescue?:Rescue){
  const t=new Transition(c,f,revision)
  bounded(falls.length,1,256)
  const ids=new Set(falls.map(x=>x.actor))
  if(ids.size!==falls.length) throw Error('TARGETS')
  for(const {actor,feet,slow} of falls){
    const u=t.get(actor)
    if(u.falling||u.health.status==='dead') throw Error('FALL')
    if(slow){
      if(!u.hero||!character(c,c.index.edition).derive(u.hero.training).features.includes(c.index.progression['monk:slowFall'][0]))
        throw Error('SLOW_FALL')
      t.action(actor,'reaction')
    }
    u.falling={feet:bounded(feet,1,2147483647),remaining:feet,slow}
  }
  if(rescue){
    const {cast,targets,trigger}=rescue
    const {actor}=cast
    bounded(targets.length,1,5)
    if(!ids.has(trigger)||new Set(targets).size!==targets.length) throw Error('TRIGGER')
    const from=t.get(actor).position
    const point=t.get(trigger).position
    pay(t,cast,{kind:'fall',distance:Math.ceil(distance(from,point)),self:actor===trigger,
      visible:t.view(actor).status.canSee&&sight.visible(actor,point,trigger)})
    for(const id of targets){
      const target=t.get(id)
      if(!target.falling||distance(from,target.position)>60||!sight.clear(from,target.position)) throw Error('TARGET')
      target.falling.expires=bounded(f.time+60,0,Number.MAX_SAFE_INTEGER)
    }
  }
  return t.frame
}

type Landing={
  ring?:{instance:string,bonds:Parameters<typeof validateBonds>[1]},
  landOnFeet?:boolean,liquid:boolean,dive?:{skill:'Athletics'|'Acrobatics',modifier:number,advantage:boolean,disadvantage:boolean},
  defenses:Parameters<typeof creatureDamage>[5]
}
export function descend(c:Catalog,f:Frame,revision:number,actor:string,input:Landing,
  proof:{dive?:Evidence,damage?:Evidence,focus?:Evidence}={}){
  const t=new Transition(c,f,revision)
  const u=t.get(actor),fall=u.falling
  const {edition}=c.index
  const hazard=c.index.progression['hazard:falling']
  if(hazard?.length!==1||!fall||fall.round===f.battle.round) throw Error('FALL')
  const prone=c.index.dependencies[hazard[0]].find(id=>resolveSource(c.index,edition,id,c.load).category==='condition')
  if(!prone) throw Error('PRONE')
  if(input.ring){
    const {instance,bonds}=input.ring
    validateBonds(c,bonds)
    const bond=bonds.find(b=>b.instance===instance&&b.owner===actor)
    if(!bond||c.index.items[bond.item]?.kind!=='feather') throw Error('RING')
  }
  const safe=!!input.ring||fall.expires!==undefined&&f.time<fall.expires
  const feet=safe?Math.min(fall.remaining,60):fall.remaining
  const [x,y,z]=u.position
  u.position=[x,y,z-feet]
  releaseBeyondReach(t,actor)
  fall.remaining-=feet
  fall.round=f.battle.round
  if(input.landOnFeet){
    if(edition!=='2014'||fall.remaining||fall.expires===undefined||f.time>=fall.expires||
      t.view(actor).status.incapacitated) throw Error('LANDING')
    u.effects=u.effects.filter(e=>e.kind!=='condition'||e.id!==prone)
  }
  const count=safe?0:Math.min(20,Math.floor(fall.feet/10))
  if(!count){
    if(input.dive||proof.dive||proof.damage||proof.focus) throw Error('UNREQUESTED')
    if(!fall.remaining) delete u.falling
    return {kind:fall.remaining?'falling':'landed',frame:t.frame} as const
  }
  let halve=false
  const status=t.view(actor).status
  if(input.dive){
    const d=input.dive
    if(edition!=='2024'||!input.liquid||!['Athletics','Acrobatics'].includes(d.skill)) throw Error('DIVE')
    t.action(actor,'reaction')
    const check=execute(c.rules,edition,{op:'d20',purpose:'ability',id:t.id+'/dive',target:15,
      modifier:d.modifier,advantage:d.advantage,disadvantage:d.disadvantage||status.poisoned,
      exhaustion:u.exhaustion},proof.dive)
    if(typeof check!=='object') throw Error('CHECK')
    if(!('success' in check)) return {kind:'check',roll:check} as const
    halve=!!check.success
  }else if(proof.dive) throw Error('UNREQUESTED')
  const damage=execute(c.rules,edition,{op:'damageDice',id:t.id+'/damage',critical:false,modifier:0,
    pool:[{sides:6,count}]},proof.damage)
  if(typeof damage!=='number') return {kind:'damage',roll:damage} as const
  const monk=fall.slow?character(c,edition).derive(u.hero!.training).levels[c.index.progression['class:Monk'][0]]:0
  const reduced=Math.floor(Math.max(0,damage-5*monk)/(halve?2:1))
  const flags={...input.defenses,resistant:input.defenses.resistant||status.resistant}
  const amount=u.statblock?creatureDamage(c,u.statblock,'Bludgeoning',reduced,
    {attack:false,magic:false,weapon:false,spell:false,silvered:false,adamantine:false,good:false,blessed:false},flags):
    execute(c.rules,edition,{...flags,op:'defenses',damage:reduced}) as number
  t.hit(actor,amount,false,proof.focus,undefined,{types:['Bludgeoning']})
  if(amount&&!status.has('Prone')&&(!u.statblock||!conditionImmune(c,u.statblock,prone,{})))
    t.add(actor,{owner:actor,source:hazard[0],kind:'condition',id:prone,until:{kind:'permanent'}})
  delete u.falling
  return {kind:'landed',frame:t.frame} as const
}

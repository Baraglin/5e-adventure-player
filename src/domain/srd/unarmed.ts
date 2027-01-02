import {withInspiration,type InspirationChoice} from './bard.ts'
import {weaponAction,rider,type Technique} from './mastery.ts'
import type {DodgeChoice,CheckInput} from './effects.ts'
import {unnoticed,nextAttack,uncanny,elusive,parry,blurred,contest,Transition,distance,grappler,releaseBeyondReach,takeAttack} from './effects.ts'
import type {Frame,Catalog,Sight} from './effects.ts'
import {attack} from './conditions.ts'
import {conditionImmune,creatureDamage,creatureSave} from './creatures.ts'
import {bounded,resolveSource,sizes,type Shot} from './registry.ts'
import {execute} from './rules.ts'
import type {Evidence} from './rules.ts'

type Intent={inspiration?:InspirationChoice,actor:string,target:string,start:boolean,advantage:boolean,disadvantage:boolean,
  proof?:Evidence,againstCharmer:boolean}&(
  (({kind:'damage'}|Technique&{kind:'weapon',weapon:string,hands:1|2,ability:'Strength'|'Dexterity',
    proficient:boolean,mounted:boolean,otherWeapon?:boolean,
    greatWeapon?:{indices:number[],reroll?:Evidence},damageProof?:Evidence,shot?:{instance:string,freeHand:boolean,threatened:boolean,landing?:Frame['units'][string]['position']}})&{reaction?:DodgeChoice|Parameters<typeof parry>[2],fearVisible:boolean,canSeeInvisible:boolean,cover:0|2|5,
    defenses:Parameters<typeof creatureDamage>[5],focus?:Evidence})|
  (({save:'Str'|'Dex',modifier:number}|{opposed:CheckInput,skill:'Athletics'|'Acrobatics',athletics:number})&(
    {kind:'grapple',hand:string,free:boolean}|{kind:'prone'}|
    {kind:'push',destination:Frame['units'][string]['position'],legal:boolean})))
// Standard Strength-based action only. Equipment, special reach, occupied
// destinations and the target's save selection are adjudicated by the caller.
export function unarmed(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Exclude<Intent,{kind:'weapon'}>){
  return personalAttack(c,f,revision,sight,cmd)
}

// Ordinary nonmagical attacks. The equipment owner supplies wielding and proficiency.
export function meleeAttack(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Extract<Intent,{kind:'weapon'}>){
  if(cmd.kind!=='weapon'||cmd.shot!==undefined) throw Error('WEAPON')
  return personalAttack(c,f,revision,sight,cmd)
}

type WeaponIntent=Extract<Intent,{kind:'weapon'}>
export function rangedAttack(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:WeaponIntent&{shot:NonNullable<WeaponIntent['shot']>}){
  if(cmd.kind!=='weapon'||!cmd.shot) throw Error('SHOT')
  return personalAttack(c,f,revision,sight,cmd)
}

function expend(t:Transition,cmd:WeaponIntent,profile:Shot){
  const u=t.get(cmd.actor),shot=cmd.shot!
  if(typeof shot.instance!=='string'||!shot.instance||shot.instance.length>128||
    typeof shot.freeHand!=='boolean'||typeof shot.threatened!=='boolean') throw Error('SHOT')
  if(profile.loading){
    const fired=t.frame.loadedShots??=[]
    if(fired.includes(shot.instance)||fired.length>=32) throw Error('LOADING')
    fired.push(shot.instance)
  }
  const key=profile.ammunition
  if(key){
    if(!u.ammunition||cmd.hands===1&&!shot.freeHand||shot.landing) throw Error('AMMUNITION')
    u.ammunition[key]=bounded(u.ammunition[key]!,1,2147483647)-1
    const used=u.expended??={}
    used[key]=bounded(used[key]??0,0,2147483646)+1
  }else{
    if(!shot.landing||!u.throwables) throw Error('THROW')
    u.throwables[cmd.weapon]=bounded(u.throwables[cmd.weapon],1,2147483647)-1
    t.drop(cmd.actor,cmd.weapon,shot.landing)
  }
}

// Called during post-combat cleanup. Clear spent ammunition even when the search is declined.
export function recoverAmmunition(c:Catalog,f:Frame,revision:number,actor:string,seconds:number){
  const t=new Transition(c,f,revision),u=t.get(actor)
  bounded(seconds,0,2147483647)
  if(!u.expended||!u.ammunition) throw Error('AMMUNITION')
  for(const key of ['Arrow','Bolt','Needle','Sling Bullet','Firearm Bullet'] as const){
    const spent=bounded(u.expended[key]??0,0,2147483647)
    if(seconds>=60&&spent) u.ammunition[key]=bounded((u.ammunition[key]??0)+Math.floor(spent/2),0,2147483647)
  }
  delete u.expended
  return t.frame
}

function personalAttack(c:Catalog,f:Frame,revision:number,sight:Sight,cmd:Intent){
  const t=new Transition(c,f,revision)
  const {actor,target,proof}=cmd
  const attacker=t.get(actor),victim=t.get(target)
  const a=t.view(actor),b=t.view(target)
  const from=attacker.position,to=victim.position
  const feet=distance(from,to)
  const row=cmd.kind==='weapon'?resolveSource(c.index,c.rules.edition,cmd.weapon,c.load):undefined
  const shot=cmd.kind==='weapon'&&cmd.shot?row?.shot:undefined
  if(cmd.kind==='weapon'&&cmd.shot&&!shot) throw Error('RANGE')
  const weapon=shot?.ranged?row?.ranged:row?.melee
  if(cmd.kind==='weapon'&&(!weapon||![1,2].includes(cmd.hands)||typeof cmd.proficient!=='boolean'||
    typeof cmd.mounted!=='boolean'||!(cmd.ability===(shot?.ranged?'Dexterity':'Strength')||weapon.finesse&&['Dexterity','Strength'].includes(cmd.ability))||
    cmd.hands===1&&(weapon.lance?!cmd.mounted:weapon.twoHands))) throw Error('WEAPON')
  const ids=cmd.kind==='weapon'?[cmd.weapon]:c.index.progression['attack:unarmed']
  if(ids?.length!==1||actor===target||victim.health.status==='dead'||feet>(shot?.long??(weapon?.reach?10:5))||!sight.clear(from,to)||
    a.status.has('Charmed')&&cmd.againstCharmer) throw Error('TARGET')
  let source=ids[0]
  if(cmd.kind==='weapon'&&cmd.shot&&cmd.instance&&cmd.instance!==cmd.shot.instance) throw Error('INSTANCE')
  const {sheet,training}=cmd.kind==='weapon'&&weapon?weaponAction(t,cmd,weapon,!!shot):takeAttack(t,actor,cmd.start)
  const styles=sheet.styles
  const reduced=cmd.kind==='weapon'&&!!cmd.extra&&
    (cmd.extra==='cleave'||!styles.includes('Two-Weapon Fighting'))
  const duel=cmd.kind==='weapon'&&!!row?.melee&&cmd.hands===1&&styles.includes('Dueling')
  if(duel&&typeof cmd.otherWeapon!=='boolean') throw Error('WIELDING')
  const aim=shot?.ranged&&styles.includes('Archery')?2:0
  if(shot&&cmd.kind==='weapon') expend(t,cmd,shot)
  const strength=Math.floor((training.scores.Strength-10)/2)
  const ability=cmd.kind==='weapon'&&cmd.ability==='Dexterity'?Math.floor((training.scores.Dexterity-10)/2):strength
  const modifier=ability+aim+(cmd.kind==='weapon'&&!cmd.proficient?0:sheet.bonus)
  const id=t.id+(weapon?'/weapon':'/unarmed')
  const {edition}=c.index
  if(cmd.kind==='damage'||cmd.kind==='weapon'){
    if(weapon?.heavy&&edition==='2014'&&(!attacker.size||!sizes.includes(attacker.size))) throw Error('SIZE')
    const awkward=!!weapon&&(edition==='2014'?weapon.lance&&feet<=5||weapon.heavy&&attacker.size==='Small':
      weapon.heavy&&training.scores[shot?.ranged?'Dexterity':'Strength']<13)||
      !!shot&&(feet>shot.normal||cmd.kind==='weapon'&&cmd.shot!.threatened)
    if(![0,2,5].includes(cmd.cover)) throw Error('COVER')
    const seen=!unnoticed(attacker,target)&&sight.visible(target,from,actor)
    const extra=nextAttack(attacker,victim,target)
    const resolve=(bonus:number,inspired:number)=>attack(c,a.status,b.status,{critical:sheet.critical,elusive:elusive(c,victim),distance:Math.ceil(feet),attackerVisibleToTarget:seen,
      attackerCanSeeTarget:!unnoticed(victim,actor)&&sight.visible(actor,to,target),defenderDodging:f.battle.actors.find(x=>x.id===target)!.dodging,
      againstGrappler:grappler(attacker,target,false),againstCharmer:cmd.againstCharmer,
      fearVisible:cmd.fearVisible,canSeeInvisible:a.seeInvisible||cmd.canSeeInvisible},
      {id,target:b.armor+cmd.cover+bonus,modifier:modifier+inspired,advantage:cmd.advantage||extra.advantage,disadvantage:awkward||cmd.disadvantage||extra.disadvantage||blurred(c,sight,actor,target,victim),
        exhaustion:attacker.exhaustion},proof)
    const roll=withInspiration(t,actor,id,cmd.inspiration,extra=>resolve(0,extra))
    let result=roll.result
    if(cmd.reaction){
      if(typeof result!=='object'||!('success' in result)||!result.success) throw Error('TRIGGER')
      if('uncanny' in cmd.reaction){
        if(cmd.reaction.roundUp?.length) throw Error('ROUNDING')
        uncanny(t,target,seen,cmd.reaction)
      }else result=resolve(parry(t,target,cmd.reaction,!!shot,seen),roll.bonus)
    }
    if(typeof result!=='object') throw Error('ATTACK')
    if(!('success' in result)) return {kind:'roll',request:result} as const
    const graze=cmd.kind==='weapon'&&cmd.mastery==='Graze'&&!result.success
    if(cmd.kind==='weapon'&&!result.success&&(cmd.damageProof||cmd.topple||cmd.greatWeapon)) throw Error('UNREQUESTED')
    if(result.success||graze){
      const flags={...cmd.defenses,resistant:b.status.resistant||cmd.defenses.resistant}
      const type=weapon?.damage??'Bludgeoning'
      let amount=Math.max(0,1+strength)
      const bonus=(reduced?Math.min(0,ability):ability)+(duel&&!cmd.otherWeapon?2:0)
      if(graze) amount=Math.max(0,ability)
      else if(cmd.kind==='weapon'&&weapon){
        if(cmd.greatWeapon&&(!cmd.damageProof||!styles.includes('Great Weapon Fighting')||cmd.hands!==2||
          !row?.melee||!(weapon.twoHands||weapon.versatile||weapon.lance))) throw Error('GREAT_WEAPON')
        const sides=!shot&&cmd.hands===2&&weapon.versatile?weapon.versatile:weapon.sides
        if(sides===null){
          if(!shot?.fixed||cmd.damageProof) throw Error('FIXED_DAMAGE')
          amount=Math.max(0,1+bonus)
        }else{
          const rolled=execute(c.rules,edition,{op:'damageDice',id:id+'/damage',modifier:bonus,
            critical:!!result.critical,pool:[{count:weapon.count,sides}]},cmd.damageProof)
          if(typeof rolled!=='number') return {kind:'damage',request:rolled} as const
          amount=rolled
          if(cmd.greatWeapon&&cmd.damageProof){
            const {indices,reroll}=cmd.greatWeapon
            const faces=cmd.damageProof.faces.slice()
            bounded(indices.length,1,faces.length)
            if(new Set(indices).size!==indices.length||indices.some(i=>!Number.isInteger(i)||i<0||i>=faces.length||faces[i]>2))
              throw Error('SELECTION')
            if(edition==='2014'){
              const request={edition,id:id+'/reroll',purpose:'weaponReroll',sides:indices.map(()=>sides)}
              if(!reroll) return {kind:'reroll',request} as const
              if(reroll.edition!==edition||reroll.id!==request.id||!Array.isArray(reroll.faces)||
                reroll.faces.length!==indices.length) throw Error('ROLL_BINDING')
              indices.forEach((i,j)=>{faces[i]=bounded(reroll.faces[j],1,sides)})
            }else{
              if(reroll) throw Error('UNREQUESTED')
              indices.forEach(i=>{faces[i]=3})
            }
            amount=Math.max(0,bonus+faces.reduce((sum,n)=>sum+n,0))
          }
        }
      }
      const raw=cmd.reaction&&'uncanny' in cmd.reaction?Math.floor(amount/2):amount
      const damage=victim.statblock?creatureDamage(c,victim.statblock,type,raw,
        {magic:false,attack:true,weapon:!!weapon,spell:false,silvered:false,adamantine:false,good:false,blessed:false},flags):
        execute(c.rules,edition,{...flags,op:'defenses',damage:raw}) as number
      if(result.success&&!shot) t.contact(target,actor)
      t.absorb(target,type,raw)
      t.hit(target,damage,!!result.critical,cmd.focus,undefined,{types:[type]})
      if(cmd.kind==='weapon'&&weapon&&result.success){
        const request=rider(t,cmd,weapon,damage,8+ability+sheet.bonus)
        if(request) return {kind:'save',request} as const
      }
    }else if(cmd.focus||cmd.kind==='weapon'&&cmd.damageProof) throw Error('UNREQUESTED')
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
    const outcome=contest(t,actor,target,{modifier:cmd.athletics,inspiration:cmd.inspiration,advantage:cmd.advantage,
      disadvantage:cmd.disadvantage,evidence:cmd.proof},cmd.opposed)
    if(outcome.kind==='roll') return {...outcome,frame:undefined}
    if(!outcome.success) return {kind:'resolved',frame:t.frame,success:false} as const
  }else if(edition!=='2024'||!['Dex','Str'].includes(cmd.save)) throw Error('MANEUVER')
  else if(!b.status.automatic){
    const test={id,target:dc,advantage:cmd.advantage,disadvantage:cmd.disadvantage||
      cmd.save==='Dex'&&b.status.dexDisadvantage,exhaustion:victim.exhaustion}
    const {result}=withInspiration(t,target,id,cmd.inspiration,bonus=>victim.statblock?creatureSave(c,victim.statblock,cmd.save,{...test,health:victim.health,magical:false},proof,bonus):
      execute(c.rules,edition,{...test,op:'d20',purpose:'save',modifier:bounded(cmd.modifier,-100,100)+bonus},proof))
    if(typeof result!=='object') throw Error('SAVE')
    if(!('success' in result)) return {kind:'roll',request:result} as const
    if(result.success) return {kind:'resolved',frame:t.frame,success:false} as const
  }else if(proof||cmd.inspiration) throw Error('UNREQUESTED')
  if(cmd.kind==='push'){
    if(!cmd.legal||Math.abs(distance(to,cmd.destination)-5)>1e-8||
      Math.abs(distance(from,cmd.destination)-feet-5)>1e-8) throw Error('PUSH')
    victim.position=[...cmd.destination]
    releaseBeyondReach(t,target)
  }else{
    const name=cmd.kind==='grapple'?'Grappled':'Prone'
    const condition=c.index.dependencies[source].find(k=>c.index.conditionKeys[k]===name)
    if(!condition) throw Error('CONDITION')
    if(victim.statblock&&conditionImmune(c,victim.statblock,condition,{}))
      return {kind:'resolved',frame:t.frame,success:false} as const
    t.add(target,{owner:actor,source,kind:'condition',id:condition,until:{kind:'permanent'},
      hold:cmd.kind==='grapple'?{key:t.id,reach:5,dc:edition==='2014'?null:dc,hand:cmd.hand}:undefined})
  }
  return {kind:'resolved',frame:t.frame,success:true} as const
}

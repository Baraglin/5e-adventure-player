import {bounded,resolveSource,sizes,type WeaponProfile,type Mastery} from './registry.ts'
import {character} from './character.ts'
import {creatureSave,conditionImmune} from './creatures.ts'
import {execute,type Evidence} from './rules.ts'
import {distance,releaseBeyondReach,takeAttack,type Transition,type Unit} from './effects.ts'

export type Technique={hand?:'left'|'right',instance?:string,mastery?:Mastery,extra?:'light'|'cleave'|'nick',
  push?:{destination:Unit['position'],legal:boolean},topple?:Evidence}

type Use=Technique&{hands:1|2,weapon:string,actor:string,target:string,start:boolean,proficient:boolean}

type Study={feature:string,weapons:readonly string[],proficient:ReadonlySet<string>}
type Hero=NonNullable<Unit['hero']>
type Catalog=Transition['catalog']

function limits(c:Catalog,hero:Hero,feature:string){
  const get=(id:string)=>resolveSource(c.index,c.rules.edition,id,c.load)
  const sheet=character(c,'2024').derive(hero.training)
  if(!c.index.progression['mastery:feature'].includes(feature)||!sheet.features.includes(feature))
    throw Error('MASTERY_FEATURE')
  const cls=get(String(get(feature).data.parent)),level=sheet.levels[cls.id]
  const row=get((cls.data.levels as string[])[level-1])
  const drills=cls.name==='Barbarian'||cls.name==='Fighter'
  const count=drills?bounded(Number(row.data.mastery),2,10):2
  return {count,drills,melee:cls.name==='Barbarian'}
}

// One selection per acquired feature. Growth preserves all earlier choices.
export function studyWeapons(c:Catalog,hero:Hero,study:Study,rest=false){
  const {feature,weapons,proficient}=study
  const {count,drills,melee}=limits(c,hero,feature)
  const previous=hero.masteries?.[feature]??[]
  if(weapons.length!==count||new Set(weapons).size!==count||rest&&previous.length!==count||
    previous.filter(id=>!weapons.includes(id)).length>(rest?(drills?1:count):0)) throw Error('MASTERY_SELECTION')
  for(const id of weapons){
    const row=resolveSource(c.index,'2024',id,c.load)
    if(row.category!=='weapon'||melee&&!row.melee||!drills&&!proficient.has(id)) throw Error('MASTERY_WEAPON')
  }
  return {...hero.masteries,[feature]:[...weapons]}
}

export function weaponAction(t:Transition,cmd:Use,profile:WeaponProfile,ranged:boolean){
  const c=t.catalog,f=t.frame,u=t.get(cmd.actor),battle=f.battle
  const get=(id:string)=>resolveSource(c.index,c.rules.edition,id,c.load)
  const {mastery,extra,instance,actor,weapon,target}=cmd
  if(instance!==undefined&&(typeof instance!=='string'||!instance||instance.length>128)) throw Error('INSTANCE')
  const old=c.index.edition==='2014'
  if(old&&(mastery||extra&&extra!=='light')) throw Error('TECHNIQUE')
  if((mastery||extra)&&(!u.hero||battle.actors[battle.current].id!==actor||
    t.view(actor).status.incapacitated)) throw Error('TECHNIQUE')
  if(cmd.push&&mastery!=='Push'||cmd.topple&&mastery!=='Topple') throw Error('RIDER')
  if(mastery){
    const swap=profile.mastery?.name!==mastery
    if(swap&&(!['Push','Sap','Slow'].includes(mastery)||
      !character(c,'2024').derive(u.hero!.training).features.includes(c.index.progression['mastery:tactical'][0])))
      throw Error('TACTICAL_MASTER')
    if(!profile.mastery||mastery==='Nick'&&extra!=='nick'||
      mastery==='Cleave'&&(!instance||ranged)) throw Error('MASTERY')
    const valid=c.index.progression['mastery:feature'].some(feature=>{
      const choices=u.hero!.masteries?.[feature]
      if(!choices||choices.length>10||!choices.includes(weapon)) return false
      const {count,drills,melee}=limits(c,u.hero!,feature)
      return choices.length===count&&(!melee||!!get(weapon).melee)&&(drills||cmd.proficient)
    })
    if(!valid) throw Error('MASTERY_TRAINING')
  }
  const turn=f.weaponTurn??={}
  const light=profile.light&&(!old||!ranged&&cmd.hands===1&&(cmd.hand==='left'||cmd.hand==='right'))
  if(extra){
    t.countAttacks(actor)
    if(cmd.start||!instance) throw Error('EXTRA')
    if(extra==='cleave'){
      const hit=turn.cleave
      if(!hit||turn.cleaved||ranged||hit.weapon!==weapon||hit.instance!==instance||hit.target===target||
        hit.revision!==f.revision-1||distance(t.get(hit.target).position,t.get(target).position)>5) throw Error('CLEAVE')
      turn.cleaved=true
      delete turn.cleave
    }else{
      if(!['light','nick'].includes(extra)||!light||turn.extra||!turn.light?.some(k=>k.instance!==instance&&(!old||k.hand!==cmd.hand))||
        extra==='nick'&&mastery!=='Nick') throw Error('LIGHT')
      if(extra==='light'){
        t.action(actor,'bonus')
        delete f.loadedShots
      }
      turn.extra=true
    }
    const training=u.hero!.training
    return {training,sheet:character(c,c.index.edition).derive(training)}
  }
  const result=takeAttack(t,actor,cmd.start)
  if(light&&instance){
    const used=turn.light??=[]
    if(used.length>=32) throw Error('LIGHT_LIMIT')
    used.push({instance,...(cmd.hand?{hand:cmd.hand}:{})})
  }
  return result
}

export function rider(t:Transition,cmd:Use,profile:WeaponProfile,damage:number,dc:number){
  const c=t.catalog,{actor,target,mastery}=cmd
  if(!mastery||!profile.mastery) return
  const source=profile.mastery.name===mastery?profile.mastery.id:c.index.progression['mastery:'+mastery][0]
  const effect={owner:actor,source,until:t.until(actor,'start')}
  const v=t.get(target)
  switch(mastery){
    case 'Sap':t.add(target,{...effect,kind:'sapped'});break
    case 'Slow':if(damage>0) t.add(target,{...effect,kind:'speed',amount:-10});break
    case 'Vex':if(damage>0) t.add(actor,{...effect,kind:'vex',target,until:t.until(actor,'end')});break
    case 'Cleave':{
      const turn=t.frame.weaponTurn!
      if(!turn.cleaved) turn.cleave={target,instance:cmd.instance!,weapon:cmd.weapon,revision:t.frame.revision}
      break
    }
    case 'Push':{
      if(!cmd.push) break
      const {destination,legal}=cmd.push
      const from=t.get(actor).position,feet=distance(from,v.position),delta=distance(v.position,destination)
      if(!v.size||!sizes.slice(0,4).includes(v.size)||!feet||!legal||delta>10||
        Math.abs(distance(from,destination)-feet-delta)>1e-8) throw Error('PUSH')
      v.position=[...destination]
      releaseBeyondReach(t,target)
      break
    }
    case 'Topple':{
      const test={id:t.id+'/topple',target:dc,advantage:v.saveAdvantage,disadvantage:v.saveDisadvantage,exhaustion:v.exhaustion}
      const roll=v.statblock?creatureSave(c,v.statblock,'Con',{...test,health:v.health,magical:false},cmd.topple):
        execute(c.rules,'2024',{...test,op:'d20',purpose:'save',modifier:bounded(v.constitutionSave,-100,100)},cmd.topple)
      if(typeof roll!=='object') throw Error('SAVE')
      if(!('success' in roll)) return roll
      const id=c.index.dependencies[cmd.weapon].find(k=>resolveSource(c.index,'2024',k,c.load).category==='condition')
      if(!id) throw Error('PRONE')
      if(!roll.success&&!(v.statblock&&conditionImmune(c,v.statblock,id,{})))
        t.add(target,{...effect,kind:'condition',id,until:{kind:'permanent'}})
    }
  }
}

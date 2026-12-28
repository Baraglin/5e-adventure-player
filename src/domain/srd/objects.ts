import {exceedsLoad,type Purse} from './coins.ts'
import type {Catalog,Frame} from './effects.ts'
import {bounded,resolveSource,sizes} from './registry.ts'
import {execute,type Evidence} from './rules.ts'

type Size=typeof sizes[number]
type Scenery=NonNullable<Frame['objects']>[string]

function entry(c:Catalog,key:string){
  const ids=c.index.progression[key]
  if(ids?.length!==1) throw Error('OBJECT_RULE')
  return resolveSource(c.index,c.rules.edition,ids[0],c.load)
}

// The caller supplies one section for larger objects and adjudicates its threshold.
export function objectProfile(c:Catalog,spec:Pick<Scenery,'position'|'threshold'|'flammable'|'carriedOrWorn'>&{
  material:string,size:Size,kind:'fragile'|'resilient'
},roll?:{id:string,proof?:Evidence}):Scenery|{edition:Catalog['rules']['edition'],id:string,purpose:string,sides:number[]}{
  const {material,size,kind,position,threshold,flammable,carriedOrWorn}=spec
  if(typeof material!=='string'||material.length>32||!sizes.includes(size)||
    !['fragile','resilient'].includes(kind)||typeof flammable!=='boolean'||typeof carriedOrWorn!=='boolean'||
    !Array.isArray(position)||position.length!==3) throw Error('OBJECT')
  for(const n of position) bounded(n,-2147483648,2147483647)
  bounded(threshold,0,2147483647)
  const armor=bounded((entry(c,'object:ac:'+material.toLowerCase()).data.cells as {ac:number}).ac,1,30)
  const dice=entry(c,'object:hp:'+size).durability?.[kind]
  if(!dice) throw Error('OBJECT_HP')
  const hp=roll?execute(c.rules,c.index.edition,{op:'damageDice',id:roll.id,critical:false,modifier:0,
    pool:[{count:dice.count,sides:dice.sides}]},roll.proof):dice.average
  if(typeof hp!=='number'){
    if(typeof hp==='object'&&hp&&'purpose' in hp&&hp.purpose==='damage') return {...hp,purpose:'objectHP'}
    throw Error('OBJECT_ROLL')
  }
  return {position:[position[0],position[1],position[2]],armor,hp,threshold,flammable,carriedOrWorn,burning:false}
}

export function loadLimit(c:Catalog,size:Size,strength:number,mode:'carry'|'lift'|'push'|'drag',ounces:number,speed:number,purse?:Purse){
  bounded(strength,1,30)
  bounded(speed,0,2147483647)
  if(!sizes.includes(size)||!['carry','lift','push','drag'].includes(mode)) throw Error('LOAD')
  entry(c,'capacity:rule')
  const modern=c.index.edition==='2024'
  const factor=size==='Tiny'?0.5:2**Math.max(0,sizes.indexOf(size)-2)
  const rates=modern?entry(c,'capacity:'+size).capacity:{carry:240*factor,haul:480*factor}
  if(!rates) throw Error('CAPACITY')
  const carry=rates.carry*strength,maximum=mode==='carry'?carry:rates.haul*strength
  const allowed=!exceedsLoad(c,maximum,ounces,purse)
  return {carry,maximum,allowed,speed:!allowed?0:exceedsLoad(c,carry,ounces,purse)&&(modern||mode!=='lift')?Math.min(5,speed):speed}
}

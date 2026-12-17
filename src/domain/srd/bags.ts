import {Transition,distance,type Catalog,type Frame,type Sight,type Unit} from './effects.ts'
import {bounded,resolveSource} from './registry.ts'
import {creatureHP} from './creatures.ts'
import type {Evidence} from './rules.ts'

type Point=Unit['position']
type Order={kind:'next',destination?:Point,action?:string}|{kind:'standing',directive:string}
type Companion={id:string,owner:string,position:Point,statblock:string,hp:number,attitude:'friendly',
  actedRound?:number,timing:'onTurn'|'immediatelyAfter',order?:Order}
export type Bag={item:string,color:'Gray'|'Rust'|'Tan',holder:string,dawn?:number,draws:number,companions:Companion[]}

function bagState(t:Transition,key:string){
  const bags=t.frame.bags
  if(!bags||!Object.hasOwn(bags,key)||Object.keys(bags).length>256) throw Error('BAG')
  const bag=bags[key],ids=t.catalog.index.progression['bag:item']
  if(ids?.length!==1||ids[0]!==bag.item||!['Gray','Rust','Tan'].includes(bag.color)) throw Error('BAG_BINDING')
  bounded(bag.draws,0,3)
  bounded(bag.companions.length,0,bag.draws)
  if(bag.dawn===undefined) throw Error('DAWN_REQUIRED')
  bounded(bag.dawn,t.frame.time+1,Number.MAX_SAFE_INTEGER)
  return bag
}

// World calendar supplies the next actual dawn, which need not be 24 hours away.
export function scheduleDawn(c:Catalog,f:Frame,revision:number,key:string,at:number){
  const t=new Transition(c,f,revision)
  if(!t.frame.bags||!Object.hasOwn(t.frame.bags,key)) throw Error('BAG')
  const bag=t.frame.bags[key]
  if(bag.dawn!==undefined||bag.draws||bag.companions.length) throw Error('DAWN_BOUND')
  bag.dawn=bounded(at,f.time+1,Number.MAX_SAFE_INTEGER)
  bagState(t,key)
  return t.frame
}

export function draw(c:Catalog,f:Frame,revision:number,key:string,actor:string,landing:Point,sight:Sight,proof?:Evidence){
  const t=new Transition(c,f,revision),bag=bagState(t,key),origin=t.get(actor).position
  const {edition,progression,dependencies}=c.index,id=t.id+'/draw'
  if(bag.holder!==actor||bag.draws>=3||distance(origin,landing)>20||!sight.clear(origin,landing)) throw Error('THROW')
  t.action(actor,'action',edition==='2024')
  if(!proof) return {kind:'roll' as const,id,edition,sides:[8],purpose:'bag'}
  if(proof.id!==id||proof.edition!==edition||!Array.isArray(proof.faces)||proof.faces.length!==1) throw Error('ROLL_BINDING')
  const face=bounded(proof.faces[0],1,8)
  const rows=progression['bag:'+bag.color+':'+face]
  if(rows?.length!==1) throw Error('BAG_ROW')
  const row=resolveSource(c.index,edition,rows[0],c.load)
  const links=dependencies[row.id].filter(k=>k!==row.data.parent)
  if(links.length!==1) throw Error('BAG_CREATURE')
  const statblock=links[0],hp=creatureHP(c,statblock,{kind:'average'}).hp
  if(!hp) throw Error('BAG_HP')
  bag.draws++
  bag.companions.push({id,owner:actor,statblock,hp,position:[...landing],attitude:'friendly',
    timing:edition==='2014'?'onTurn':'immediatelyAfter'})
  return {kind:'resolved' as const,frame:t.frame,row:row.id}
}

type Event={kind:'command',actor:string,order:Order}|{kind:'turn',actor:string,timing:Companion['timing']}|
  {kind:'zeroHP'}
export function companionEvent(c:Catalog,f:Frame,revision:number,key:string,id:string,event:Event){
  const t=new Transition(c,f,revision),bag=bagState(t,key)
  const pet=bag.companions.find(x=>x.id===id)
  if(!pet) throw Error('COMPANION')
  if(event.kind==='zeroHP'){
    bag.companions=bag.companions.filter(x=>x!==pet)
    return {frame:t.frame}
  }
  if(event.actor!==pet.owner) throw Error('OWNER')
  if(event.kind==='turn'){
    // The turn coordinator issues immediatelyAfter at the owner's closing boundary.
    const battle=t.frame.battle
    if(event.timing!==pet.timing||battle.actors[battle.current].id!==pet.owner||
      pet.actedRound===battle.round) throw Error('TIMING')
    pet.actedRound=battle.round
    const order=pet.order??{kind:'nature' as const,statblock:pet.statblock}
    if(order.kind==='next') delete pet.order
    return {frame:t.frame,order}
  }
  if(event.kind!=='command') throw Error('EVENT')
  const order=event.order
  if(order.kind==='standing'){
    if(c.index.edition!=='2014'||typeof order.directive!=='string'||!order.directive.trim()||order.directive.length>512)
      throw Error('DIRECTIVE')
  }else if(order.kind==='next'){
    if(!order.destination&&!order.action) throw Error('ORDER')
    if(order.destination) distance(pet.position,order.destination)
    if(order.action!==undefined&&(typeof order.action!=='string'||!order.action.trim()||order.action.length>128)) throw Error('ACTION')
  }else throw Error('ORDER')
  t.action(event.actor,'bonus')
  pet.order=structuredClone(order)
  return {frame:t.frame}
}

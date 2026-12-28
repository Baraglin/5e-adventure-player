import {bounded,resolveSource,marketSpec} from './registry.ts'
import type {Catalog} from './effects.ts'
import {copper,settle,exceedsLoad} from './coins.ts'
import {hurtObject} from './effects.ts'

type Cost={currency:'gp'|'sp'|'cp',amount:number}
type Hull={crew:number,passengers:number,halfTons:number,armor:number,hp:number,threshold:number}
export type Transport=Cost&(
  {kind:'mount',capacity:number,speed?:number}|
  {kind:'gear'|'vehicle'|'service'|'barding',weight:number}|
  {kind:'ship',quarterMph:number,hull?:Hull})
type Purse=Parameters<typeof settle>[1]
function entry(c:Catalog,id:string){
  const row=resolveSource(c.index,c.rules.edition,id,c.load)
  const spec=marketSpec(row,'transport')
  if(!spec) throw Error('TRANSPORT')
  return spec
}
function price(c:Catalog,product:Cost){
  return copper(c,{edition:c.index.edition,counts:{cp:0,sp:0,ep:0,gp:0,pp:0,[product.currency]:product.amount}})
}
export function purchase(c:Catalog,id:string,buyer:Purse,seller:Purse,tender:Purse['counts'],change:Purse['counts']){
  const item=entry(c,id)
  const payment=settle(c,buyer,seller,price(c,item),tender,change)
  return {...payment,receipt:{id,edition:c.index.edition,kind:item.kind}}
}

export function cargo(c:Catalog,team:readonly {animal:string,mount:string}[],vehicle:string|null,ounces:number,purse?:Purse){
  bounded(team.length,1,vehicle===null?1:256)
  const seen=new Set<string>()
  let limit=0
  for(const {animal,mount} of team){
    const row=entry(c,mount)
    if(row.kind!=='mount'||typeof animal!=='string'||!animal||animal.length>128||seen.has(animal)) throw Error('TEAM')
    seen.add(animal)
    limit+=row.capacity*16
  }
  if(vehicle!==null){
    const cart=entry(c,vehicle)
    if(cart.kind!=='vehicle') throw Error('VEHICLE')
    limit=limit*5-cart.weight*16
  }
  return {maximumOunces:Math.max(0,limit),allowed:!exceedsLoad(c,limit,ounces,purse)}
}

export function saddle(c:Catalog,id:string|null,aquaticOrFlying:boolean){
  if(typeof aquaticOrFlying!=='boolean') throw Error('MOUNT')
  if(id===null) return {allowed:!aquaticOrFlying,remainAdvantage:false}
  const item=entry(c,id)
  const key=(name:string)=>c.index.progression['saddle:'+name]?.[0]===id
  if(item.kind!=='gear'||!['Riding','Exotic','Military','Pack'].some(key)) throw Error('SADDLE')
  return {allowed:!aquaticOrFlying||key('Exotic'),remainAdvantage:key('Military')}
}

type Water={kind:'downstream',currentQuarterMph:number}|{kind:'upstream',significant:boolean,netQuarterMph?:number}|
  {kind:'sail',wind:'calm'|'strongHeadwind'|'normal'}|{kind:'base'}
export function vessel(c:Catalog,id:string,travel:Water){
  const ship=entry(c,id)
  if(ship.kind!=='ship') throw Error('SHIP')
  const river=c.index.progression['river']?.includes(id)
  let speed=ship.quarterMph
  if(travel.kind==='downstream'||travel.kind==='upstream'){
    if(!river) throw Error('RIVER')
    if(travel.kind==='downstream') speed+=bounded(travel.currentQuarterMph,0,2147483647-speed)
    else if(travel.significant===true) speed=0
    else if(travel.significant===false&&travel.netQuarterMph!==undefined) speed=bounded(travel.netQuarterMph,0,speed)
    else throw Error('CURRENT_RULING')
  }else if(travel.kind==='sail'){
    if(!ship.hull||!['calm','strongHeadwind','normal'].includes(travel.wind)) throw Error('SAIL')
    if(travel.wind==='strongHeadwind') speed/=2
    if(travel.wind==='calm'){
      if(c.index.progression.airship?.includes(id)) throw Error('AIRSHIP_WIND_RULING')
      speed=0
    }
  }else if(travel.kind!=='base') throw Error('TRAVEL')
  return {quarterMph:speed,carryPounds:c.index.progression.rowboat?.includes(id)?100:undefined}
}
function hull(c:Catalog,id:string){
  const ship=entry(c,id)
  if(ship.kind!=='ship'||!ship.hull||c.index.edition!=='2024') throw Error('HULL')
  return ship.hull
}
function passage(c:Catalog){
  const ids=c.index.operations['market.passage']
  if(c.rules.edition!=='2024'||ids?.length!==1) throw Error('PASSAGE')
  const spec=marketSpec(resolveSource(c.index,c.rules.edition,ids[0],c.load),'passage')
  if(!spec) throw Error('PASSAGE')
  return spec
}

export function board(c:Catalog,id:string,crew:number,skilled:number,passengers:number,privateCabins:boolean,cargoHalfTons:number){
  const h=hull(c,id)
  bounded(crew,0,2147483647)
  bounded(skilled,0,crew)
  bounded(passengers,0,2147483647)
  bounded(cargoHalfTons,0,2147483647)
  if(typeof privateCabins!=='boolean') throw Error('CABINS')
  const seats=privateCabins?Math.floor(h.passengers/passage(c).privateDivisor):h.passengers
  return {seats,allowed:(c.index.progression.river.includes(id)?crew:skilled)>=h.crew&&passengers<=seats&&cargoHalfTons<=h.halfTons}
}
// A booking covers one party aboard an already provisioned vessel.
// The world supplies any agreed ship-specific daily rate per traveler.
type Booking={crew:number,skilled:number,cargoHalfTons:number,occupied:number,privateCabins:boolean,
  party:readonly ('Small'|'Medium')[],days:number,agreedDailyCopper?:number}
export function bookPassage(c:Catalog,id:string,b:Booking,buyer:Purse,operator:Purse,
  tender:Purse['counts'],change:Purse['counts']){
  const rates=passage(c)
  if(!Array.isArray(b.party)) throw Error('PASSENGERS')
  const count=bounded(b.party.length,1,hull(c,id).passengers)
  for(const size of b.party) if(size!=='Small'&&size!=='Medium') throw Error('PASSENGER_SIZE')
  const occupied=bounded(b.occupied,0,2147483647-count)+count
  if(!board(c,id,b.crew,b.skilled,occupied,b.privateCabins,b.cargoHalfTons).allowed) throw Error('BOARDING')
  const daily=b.agreedDailyCopper===undefined?price(c,b.privateCabins?
    {currency:'gp',amount:rates.cabinGP}:{currency:'sp',amount:rates.hammockSP}):
    bounded(b.agreedDailyCopper,0,2147483647)
  const days=bounded(b.days,1,2147483647)
  const cost=bounded(daily*count*days,0,Number.MAX_SAFE_INTEGER)
  return {...settle(c,buyer,operator,cost,tender,change),occupied,
    receipt:{id,count,days,privateCabins:b.privateCabins,daily,cost}}
}

export function damageHull(c:Catalog,id:string,hp:number,damage:number){
  const h=hull(c,id)
  const obj={hp:bounded(hp,1,h.hp),threshold:h.threshold}
  hurtObject(obj,bounded(damage,0,2147483647))
  return obj.hp
}
export function repair(c:Catalog,id:string,hp:number,points:number,site:'berthed'|'abundant',hours:number,
  owner:Purse,yard:Purse,tender:Purse['counts'],change:Purse['counts']){
  const h=hull(c,id)
  bounded(hp,1,h.hp)
  bounded(points,1,h.hp-hp)
  if(!['berthed','abundant'].includes(site)) throw Error('BERTH')
  const units=points*(site==='abundant'?1:2)
  bounded(hours,12*units,2147483647)
  const cost=price(c,{currency:'gp',amount:10*units})
  return {...settle(c,owner,yard,cost,tender,change),hp:hp+points,hours:12*units}
}

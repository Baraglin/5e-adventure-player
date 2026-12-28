import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {resolveSource} from '../../src/domain/srd/registry.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'
import {bookPassage,cargo,purchase,saddle,vessel,board,damageHull,repair} from '../../src/domain/srd/transport.ts'

export function verifyTransport(c:Catalog,verified:Map<string,string>,cases:Witnesses){
  const {edition,category}=c.index,modern=edition==='2024'
  const get=(id:string)=>resolveSource(c.index,edition,id,c.load)
  const entries=new Map<string,string>()
  for(const id of category.tableRow){
    const row=get(id)
    if(row.transport) entries.set(row.name.toLowerCase(),id)
  }
  const key=(name:string)=>{
    const id=entries.get(name)
    assert(id,name)
    return id
  }
  const empty={cp:0,sp:0,ep:0,gp:0,pp:0}
  const purse=(gp:number)=>({edition,counts:{...empty,gp}})
  const sale=(id:string,gp:number)=>{
    const buyer=purse(gp)
    const result=purchase(c,id,buyer,purse(0),buyer.counts,empty)
    assert.equal(result.buyer.counts.gp,0)
    assert.equal(result.seller.counts.gp,gp)
    assert.equal(result.receipt.id,id)
    assert.equal(buyer.counts.gp,gp)
  }
  const mounts:[string,number,number,number][]=[
    ['camel',modern?450:480,50,50],[modern?'mule':'donkey or mule',420,8,40],['elephant',1320,200,40],
    ['horse, draft',540,50,40],['horse, riding',480,75,60],['mastiff',195,25,40],['pony',225,30,40],['warhorse',540,400,60]]
  for(const [name,capacity,gp,speed] of mounts){
    const mount=key(name),team=[{animal:'one',mount}]
    const item=get(mount).transport
    assert(item?.kind==='mount')
    assert.equal(item.speed,modern?undefined:speed)
    sale(mount,gp)
    const purse={edition,counts:{cp:10,sp:10,ep:10,gp:10,pp:10}}
    assert(cargo(c,team,null,16*(capacity-1),purse).allowed)
    purse.counts.pp++
    assert(!cargo(c,team,null,16*(capacity-1),purse).allowed)
    assert(cargo(c,team,null,16*capacity).allowed)
    assert(!cargo(c,team,null,16*capacity+1).allowed)
    verified.set(mount,'cargo')
    cases.set(mount,{family:'cargo',positive:['capacity'],negative:['over-capacity'],expected:capacity})
  }
  const team=[{animal:'a',mount:key('pony')},{animal:'b',mount:key('mastiff')}]
  const carts:[string,number,number][]=[['cart',200,15],['carriage',600,100],['wagon',400,35],['sled',300,20],['chariot',100,250]]
  for(const [name,weight,gp] of carts){
    const id=key(name)
    sale(id,gp)
    const max=(2100-weight)*16
    assert.deepEqual(cargo(c,team,id,max),{allowed:true,maximumOunces:max})
    assert(!cargo(c,team,id,max+1).allowed)
    assert.throws(()=>cargo(c,[team[0],team[0]],id,0))
    verified.set(id,'cargo')
    cases.set(id,{family:'cargo',positive:['team-load'],negative:['duplicate-team'],expected:max})
  }
  assert.throws(()=>cargo(c,team,key('pony'),0))
  const saddles:[string,number,number][]=[['military',20,30],['exotic',60,40],['riding',10,25]]
  if(!modern) saddles.push(['pack',5,15])
  for(const [name,gp,weight] of saddles){
    const id=key(name+' saddle')
    sale(id,gp)
    const item=get(id).transport
    assert(item?.kind==='gear'&&item.weight===weight)
    assert.equal(saddle(c,id,true).allowed,name==='exotic')
    assert.equal(saddle(c,id,false).remainAdvantage,name==='military')
    verified.set(id,'saddle')
    cases.set(id,{family:'saddle',positive:['purchase-weight'],negative:[name==='exotic'?'no-military-advantage':'flying-restriction'],expected:{name,weight,gp}})
  }
  assert(!saddle(c,null,true).allowed)
  for(const [i,id] of category.armor.slice(0,12).entries()){
    const item=get(id).transport
    assert(item?.kind==='barding')
    assert.equal(item.weight,[16,20,26,24,40,90,40,80,80,110,120,130][i])
    sale(id,[20,40,180,40,200,200,1600,3000,120,300,800,6000][i])
  }
  const ships:[string,number,number,number,number,number,number,number,number][]=[
    ['galley',16,30000,80,0,300,15,500,20],['keelboat',4,3000,1,6,1,15,100,10],
    ['longship',12,10000,40,150,20,15,300,15],['rowboat',6,50,1,3,0,11,50,0],
    ['sailing ship',8,10000,20,20,200,15,300,15],['warship',10,25000,60,60,400,15,500,20]]
  if(modern) ships.push(['airship',32,40000,10,20,2,13,300,0])
  const trip={crew:20,skilled:20,cargoHalfTons:0,occupied:0,privateCabins:false,
    party:['Small','Medium'] as const,days:2}
  const book=(input:Parameters<typeof bookPassage>[2],gp:number)=>bookPassage(c,key('sailing ship'),
    input,purse(10),purse(0),purse(gp).counts,empty)
  if(!modern) assert.throws(()=>book(trip,2),/PASSAGE/)
  else{
    // SRD 5.2.1 p101, two passengers for two days, 5 SP or 2 GP per day.
    const result=book(trip,2)
    assert.equal(result.occupied,2)
    assert.equal(result.seller.counts.gp,2)
    assert.equal(result.buyer.counts.gp,8)
    const cabin={...trip,privateCabins:true,occupied:2}
    assert.equal(book(cabin,8).occupied,4)
    assert.equal(book({...trip,agreedDailyCopper:75},3).receipt.cost,300)
    assert.throws(()=>book({...cabin,occupied:3},8),/BOARDING/)
    assert.throws(()=>book({...trip,skilled:19},2),/BOARDING/)
    assert.throws(()=>book({...trip,party:['Large' as 'Small']},1),/PASSENGER_SIZE/)
    assert.throws(()=>book({...trip,days:0},2),/RANGE/)
    assert.throws(()=>book(trip,1),/PRICE/)
    cases.set('bc227aab508cc083f656e7b3',{family:'passage',positive:['hammock','cabin','agreed-price'],
      negative:['size','capacity','crew','duration','payment'],expected:{hammockSP:5,cabinGP:2,privateDivisor:5}})
  }
  for(const [name,speed,gp,crew,seats,tons,ac,hp,threshold] of ships){
    const id=key(name)
    sale(id,gp)
    const base=vessel(c,id,{kind:'base'})
    assert.equal(base.quarterMph,speed)
    assert.equal(base.carryPounds,name==='rowboat'?100:undefined)
    if(name==='rowboat'||name==='keelboat'){
      assert.equal(vessel(c,id,{kind:'downstream',currentQuarterMph:12}).quarterMph,speed+12)
      assert.equal(vessel(c,id,{kind:'upstream',significant:true}).quarterMph,0)
      assert.throws(()=>vessel(c,id,{kind:'upstream',significant:false}))
    }
    if(!modern){
      assert.throws(()=>damageHull(c,id,hp,1))
      cases.set(id,{family:'vessel',positive:['base-speed'],negative:['unavailable-hull'],expected:speed})
      verified.set(id,'vessel')
      continue
    }
    const ship=get(id).transport
    assert(ship?.kind==='ship'&&ship.hull?.armor===ac)
    assert(board(c,id,crew,crew,seats,false,tons).allowed)
    assert(!board(c,id,crew,crew,seats+1,false,tons).allowed)
    assert(!board(c,id,crew,crew,seats,false,tons+1).allowed)
    assert.equal(board(c,id,crew,crew,0,true,0).seats,Math.floor(seats/5))
    assert(!board(c,id,crew-1,crew-1,0,false,0).allowed)
    assert.equal(board(c,id,crew,0,0,false,0).allowed,crew===1)
    if(name!=='airship') assert.equal(vessel(c,id,{kind:'sail',wind:'calm'}).quarterMph,0)
    assert.equal(vessel(c,id,{kind:'sail',wind:'strongHeadwind'}).quarterMph,speed/2)
    if(threshold) assert.equal(damageHull(c,id,hp,threshold-1),hp)
    const points=threshold||1
    assert.equal(damageHull(c,id,hp,points),hp-points)
    for(const site of ['berthed','abundant'] as const){
      const hours=site==='berthed'?24:12,cost=site==='berthed'?20:10
      const fix=(time:number)=>repair(c,id,hp-1,1,site,time,purse(cost),purse(0),purse(cost).counts,empty)
      assert.throws(()=>fix(hours-1))
      assert.equal(fix(hours).hp,hp)
      assert.equal(fix(hours).seller.counts.gp,cost)
    }
    cases.set(id,{family:'vessel',positive:['base-speed','repair'],negative:['early-repair'],expected:speed})
    verified.set(id,'vessel')
  }
}

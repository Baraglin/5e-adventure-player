import assert from 'node:assert/strict'
import {rangedAttack,recoverAmmunition} from '../../src/domain/srd/unarmed.ts'
import {resolveSource,type Missile} from '../../src/domain/srd/registry.ts'
import type {Catalog,Frame,Sight} from '../../src/domain/srd/effects.ts'

export function verifyRanged(c:Catalog,player:Frame,sight:Sight){
  const {edition}=c.index,old=edition==='2014'
  const profiles:[string,number,number,number,Missile?,boolean?][]=[
    ['Dagger',20,60,4],['Handaxe',20,60,6],['Javelin',30,120,6],['Light Hammer',20,60,4],
    ['Spear',20,60,6],['Trident',20,60,old?6:8],['Dart',20,60,4],
    ['Light Crossbow',80,320,8,'Bolt',true],['Shortbow',80,320,6,'Arrow'],
    ['Sling',30,120,4,'Sling Bullet'],['Blowgun',25,100,0,'Needle',true],
    ['Hand Crossbow',30,120,6,'Bolt',true],['Heavy Crossbow',100,400,10,'Bolt',true],
    ['Longbow',150,600,8,'Arrow']]
  if(!old) profiles.push(['Musket',40,120,12,'Firearm Bullet',true],['Pistol',30,90,10,'Firearm Bullet',true])
  const weapons=c.index.category.weapon.map(id=>resolveSource(c.index,edition,id,c.load))
  assert.equal(weapons.filter(w=>w.shot).length,profiles.length)
  for(const [name,normal,long,sides,ammo,loading] of profiles){
    const weapon=weapons.find(w=>w.name.split(', ').reverse().join(' ').toLowerCase()===name.toLowerCase())!.id
    const f=structuredClone(player)
    const u=f.units.a
    u.size='Medium'
    u.hero!.training.scores.Dexterity=14
    u.ammunition=ammo?{[ammo]:3}:{}
    u.throwables={[weapon]:3}
    f.units.b.position=[normal,0,0]
    const shot={instance:'one',freeHand:true,threatened:false,...(ammo?{}:{landing:f.units.b.position})}
    const dex=!!ammo||name==='Dart'
    const cmd:Parameters<typeof rangedAttack>[4]={actor:'a',target:'b',kind:'weapon',ability:dex?'Dexterity':'Strength',
      start:true,fearVisible:false,againstCharmer:false,canSeeInvisible:false,advantage:false,disadvantage:false,
      cover:0,defenses:{immune:false,vulnerable:false,resistant:false},proficient:true,mounted:false,hands:2,shot,weapon}
    const run=(state:Frame,patch:Partial<typeof cmd>)=>rangedAttack(c,state,state.revision,sight,{...cmd,...patch})
    const id='event/0/weapon'
    const proof={edition,id,faces:[10]}
    const miss=run(f,{proof:{...proof,faces:[1]}})
    assert(miss.kind==='resolved'&&!miss.success)
    const after=miss.frame.units.a
    if(ammo){
      assert.equal(after.ammunition![ammo],2)
      assert.equal(after.expended![ammo],1)
      assert.equal(u.ammunition![ammo],3)
      assert.throws(()=>run(f,{hands:1,shot:{...shot,freeHand:false}}))
    }else{
      assert.equal(after.throwables![weapon],2)
      assert.equal(miss.frame.landings![0].weapon,weapon)
    }
    const second=()=>run(miss.frame,{start:false})
    if(loading) assert.throws(second,/LOADING/)
    else assert.equal(second().kind,'roll')
    const hit=run(f,{proof,damageProof:sides?{edition,id:id+'/damage',faces:[sides]}:undefined})
    assert(hit.kind==='resolved'&&hit.success)
    assert.equal(hit.frame.units.b.health.hp,30-(sides||1)-(dex?2:3))
    if(ammo){
      hit.frame.units.a.expended={[ammo]:3}
      hit.frame.units.a.ammunition={[ammo]:0}
      const search=(seconds:number)=>recoverAmmunition(c,hit.frame,1,'a',seconds)
      assert.equal(search(59).units.a.ammunition![ammo],0)
      const found=search(60)
      assert.equal(found.units.a.ammunition![ammo],1)
      assert.throws(()=>recoverAmmunition(c,found,2,'a',60))
    }
    f.units.b.position=[long,0,0]
    const query=run(f,{})
    assert(query.kind==='roll'&&'select' in query.request&&query.request.select==='lower')
    f.units.b.position=[long+1,0,0]
    assert.throws(()=>run(f,{}),/TARGET/)
  }
}

import {inspired} from './inspiration.ts'
import assert from 'node:assert/strict'
import {project,type Catalog,type Frame,type Sight} from '../../src/domain/srd/effects.ts'
import {throwNet,freeNet} from '../../src/domain/srd/net.ts'

export function verifyNet(c:Catalog,player:Frame,sight:Sight,next:(f:Frame)=>Frame){
  const {edition}=c.index,id='event/0/net',net=c.index.progression.net[0]
  const f=structuredClone(player)
  f.units.a.throwables={[net]:1}
  f.units.b.size='Large'
  const common={missLanding:[4,4,0] as const,actor:'a',target:'b',cover:0 as const,advantage:false,disadvantage:false,againstCharmer:false}
  const cmd=edition==='2014'?{...common,edition,proficient:true,threatened:false,formless:false,fearVisible:false} as const:
    {...common,edition,start:true,modifier:0} as const
  const attempt=(n:number)=>throwNet(c,f,0,sight,{...cmd,proof:{edition,id,faces:[n]}})
  const hit=attempt(edition==='2014'?9:10)
  assert(hit.kind==='resolved'&&hit.caught)
  assert.equal(hit.frame.attacksLeft,edition==='2014'?0:1)
  assert.equal(hit.frame.units.a.throwables![net],0)
  assert.equal(f.units.a.throwables![net],1)
  assert(project(c,hit.frame,'b').status.has('Restrained'))
  const miss=attempt(edition==='2014'?8:11)
  assert(miss.kind==='resolved'&&!miss.caught)
  assert.deepEqual(miss.frame.landings,[{weapon:net,actor:'a',at:[4,4,0],hp:5}])
  assert.equal(hit.frame.landings,undefined)
  const legacy=edition==='2014',recipient=legacy?'a':'b'
  const grant=inspired(c,f,recipient,'net')
  const aided={...cmd,proof:{edition,id,faces:[legacy?8:10]},inspiration:grant.choice}
  const changed=throwNet(c,grant.f,0,sight,aided)
  assert(changed.kind==='resolved'&&changed.caught===legacy)
  assert(!changed.frame.units[recipient].effects.some(e=>e.kind==='inspiration'))
  assert.throws(()=>throwNet(c,grant.f,0,sight,{...aided,proof:undefined}),/INSPIRATION_ROLL/)
  assert.throws(()=>throwNet(c,f,0,sight,aided),/INSPIRATION_DIE/)
  assert.equal(grant.f.units.a.throwables![net],1)
  const ready=next(hit.frame)
  const rescue=inspired(c,ready,'a','escape')
  const freed=freeNet(c,rescue.f,ready.revision,'b',id,{kind:'escape',actor:'a',reach:5,
    skill:legacy?'Strength':'Athletics',fearVisible:false,check:{modifier:0,advantage:false,disadvantage:false,
      evidence:{edition,id:'event/'+ready.revision+'/escape',faces:[9]},inspiration:rescue.choice}})
  assert(freed.kind==='resolved'&&freed.freed&&!freed.frame.units.a.effects.some(e=>e.kind==='inspiration'))
  const escape=(face:number)=>freeNet(c,ready,ready.revision,'b',id,{kind:'escape',actor:'a',
    reach:5,skill:edition==='2014'?'Strength':'Athletics',fearVisible:false,
    check:{modifier:0,advantage:false,disadvantage:false,evidence:{edition,id:'event/'+ready.revision+'/escape',faces:[face]}}})
  const failed=escape(9),success=escape(10)
  assert(failed.kind==='resolved'&&!failed.freed&&!failed.frame.battle.action)
  assert(success.kind==='resolved'&&success.freed&&!project(c,success.frame,'b').status.has('Restrained'))
  assert.deepEqual(success.frame.landings,[{weapon:net,actor:'a',at:f.units.b.position,hp:5}])
  for(const damage of ['Bludgeoning','Poison','Psychic','Fire','Slashing'] as const){
    const first=freeNet(c,hit.frame,1,'b',id,{kind:'hit',amount:3,damage})
    assert(first.kind==='resolved'&&!first.freed)
    const second=freeNet(c,first.frame,2,'b',id,{kind:'hit',amount:2,damage})
    assert(second.kind==='resolved')
    assert.equal(second.freed,damage==='Slashing'||edition==='2024'&&damage==='Fire')
    assert.equal(second.frame.units.b.health.hp,30)
    assert.equal(second.frame.landings,undefined)
  }
  if(cmd.edition==='2014'){
    const immune=throwNet(c,f,0,sight,{...cmd,formless:true,proof:{edition,id,faces:[20]}})
    assert(immune.kind==='resolved'&&!immune.caught)
  }else assert.throws(()=>throwNet(c,f,0,{...sight,visible:()=>false},cmd))
  f.units.b.size='Huge'
  const huge=edition==='2014'?attempt(20):throwNet(c,f,0,sight,cmd)
  assert(huge.kind==='resolved'&&!huge.caught)
  f.units.b.position=[16,0,0]
  assert.throws(()=>throwNet(c,f,0,sight,cmd))
}

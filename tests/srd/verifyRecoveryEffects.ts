import {inspired} from './inspiration.ts'
import assert from 'node:assert/strict'
import {stabilize,revivify,powerWord,Transition,project} from '../../src/domain/srd/effects.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'
import {spellFixture} from './spellFixture.ts'

export function verifyRecoveryEffects(c:Catalog,fixture=spellFixture(c),verified:Map<string,string>){
  const {dying,word,kill,index,edition,modern,get,spell,cond,base,sight,cmd,b,a,advance,next,permanent}=fixture
  const wake={edition,id:'event/0/wake',faces:[2]}
  const rescueRoll=(n:number,successes=0,failures=0)=>{
    const tx=new Transition(c,dying,0)
    tx.get('b').health.successes=successes
    tx.get('b').health.failures=failures
    tx.advance(0,true,undefined,[],{die:{edition,id:'event/0/death',faces:[n]},wake:successes===2&&n>=10&&n<20?wake:undefined})
    return tx.frame
  }
  assert.throws(()=>advance(dying,0,true),/DEATH_SAVE/)
  assert.equal(rescueRoll(1).units.b.health.failures,2)
  assert.equal(rescueRoll(1,0,1).units.b.health.status,'dead')
  assert.equal(rescueRoll(9,0,2).units.b.health.status,'dead')
  assert.equal(rescueRoll(10,1,1).units.b.health.successes,2)
  assert.equal(rescueRoll(20,2,2).units.b.health.hp,1)
  const stable=rescueRoll(10,2,2)
  assert.equal(stable.units.b.health.status,'stable')
  assert.equal(advance(stable,7199).units.b.health.hp,0)
  assert.equal(advance(stable,7200).units.b.health.hp,1)
  const againDying=new Transition(c,stable,1)
  againDying.hit('b',1,true)
  assert.equal(againDying.get('b').health.failures,2)
  assert.equal(againDying.get('b').wakeAt,undefined)
  const medicine={kind:'medicine' as const,modifier:3,advantage:false,disadvantage:false}
  assert.equal(stabilize(c,dying,0,sight,'a','b',medicine).kind,'check')
  for(const n of [6,7]){
    const done=stabilize(c,dying,0,sight,'a','b',{...medicine,check:{edition,id:'event/0/medicine',faces:[n]}},n===7?wake:undefined)
    assert.equal(done.kind,'resolved')
    assert.equal(done.frame.units.b.health.status,n===7?'stable':'dying')
    assert.equal(done.frame.battle.action,false)
  }
  const granted=inspired(c,dying,'a','medicine')
  const aided=stabilize(c,granted.f,0,sight,'a','b',{...medicine,inspiration:granted.choice,
    check:{edition,id:'event/0/medicine',faces:[6]}},wake)
  assert(aided.kind==='resolved'&&aided.frame.units.b.health.status==='stable')
  assert(!aided.frame.units.a.effects.some(e=>e.kind==='inspiration'))
  const spare={...cmd('Spare the Dying'),kind:'spare' as const}
  for(const [level,feet] of [[1,15],[4,15],[5,30],[11,60],[17,120]]){
    const far=structuredClone(dying)
    far.units.b.position=[feet,0,0]
    if(modern) far.units.a.hidden={dc:15,invisible:index.progression['hide:invisible'][0]}
    const use=()=>stabilize(c,far,0,sight,'a','b',{...spare,level},wake)
    const stable=use().frame!
    assert.equal(stable.units.b.health.status,'stable')
    assert(!stable.units.a.hidden)
    far.units.b.position=[feet+1,0,0]
    if(modern) assert.throws(use,/RANGE/)
    else assert.throws(()=>stabilize(c,far,0,{...sight,touch:()=>false},'a','b',{...spare,level},wake),/RANGE/)
  }
  const undead=structuredClone(dying)
  undead.units.b.type='undead'
  assert.equal(stabilize(c,undead,0,sight,'a','b',{...spare,level:1},modern?wake:undefined).success,modern)
  const corpse=structuredClone(base)
  corpse.units.b.health={...dying.units.b.health,status:'dead'}
  corpse.units.b.diedAt=0
  corpse.time=60
  corpse.units.a.diamonds={one:150,two:150,three:300}
  const raise=(diamonds:string[],oldAge=false)=>revivify(c,corpse,0,sight,cmd('Revivify'),'b',
    {diamonds,oldAge,canReturn:true})
  assert.throws(()=>raise(['one']),/DIAMOND/)
  assert.throws(()=>raise(['three'],true),/REVIVAL/)
  if(modern) assert.throws(()=>raise(['one','two']))
  const revived=raise(modern?['three']:['one','two'])
  assert.equal(revived.units.b.health.hp,1)
  assert.equal(revived.units.b.diedAt,undefined)
  assert.equal(revived.units.a.resources.spent.spell[2],1)
  assert.deepEqual(revived.units.a.diamonds,modern?{one:150,two:150}:{three:300})
  const unknown=structuredClone(corpse)
  delete unknown.units.b.diedAt
  assert.equal(advance(unknown,1000).units.b.diedAt,undefined)
  assert.equal(rescueRoll(1,0,1).units.b.diedAt,0)
  corpse.time=61
  assert.throws(()=>raise(['three']),/TARGET/)
  verified.set(index.progression['life:death'][0],'advance')
  verified.set(index.progression['life:stable'][0],'stabilize')
  const stun=(hp:number)=>powerWord(c,word(hp),0,sight,cmd('Power Word Stun'),'b',{kind:'stun',dc:15})
  const stunned=stun(150)
  assert.equal(stunned.kind,'resolved')
  assert.ok(project(c,stunned.frame,'b').status.incapacitated)
  const affected=advance(stunned.frame,0,true)
  assert.throws(()=>advance(affected,0,true),/END_SAVES/)
  for(const n of [14,15]){
    const end=new Transition(c,affected,2)
    end.advance(6,true,undefined,[{edition,id:'event/2/end/0',faces:[n]}])
    assert.equal(end.view('b').status.has('Stunned'),n===14)
  }
  const powerful=stun(151)
  assert.equal(powerful.kind,'resolved')
  assert.equal(project(c,powerful.frame,'b').speed,modern?0:30)
  assert.equal(project(c,next(powerful.frame),'b').speed,30)
  const victim=word(100)
  victim.units.b.health.temporary=200
  const dead=powerWord(c,victim,0,sight,cmd('Power Word Kill'),'b',kill)
  assert.equal(dead.kind,'resolved')
  assert.equal(dead.frame.units.b.health.status,'dead')
  assert.equal(dead.frame.units.a.resources.spent.spell[8],1)
  const high=powerWord(c,word(101),0,sight,cmd('Power Word Kill'),'b',kill)
  if(modern){
    assert.equal(high.kind,'damage')
    const hit=powerWord(c,word(101),0,sight,cmd('Power Word Kill'),'b',
      {...kill,damage:{edition,id:'event/0/damage',faces:Array(12).fill(8)}})
    assert.equal(hit.kind,'resolved')
    assert.equal(hit.frame.units.b.health.hp,5)
    const prone=word(3)
    prone.units.b.effects=['Charmed','Frightened','Paralyzed','Poisoned','Stunned','Prone','Blinded']
      .map(n=>({...permanent,kind:'condition',id:cond(n)}))
    for(const stand of [true,false]){
      const done=powerWord(c,prone,0,sight,cmd('Power Word Heal'),'b',{kind:'heal',stand})
      assert.equal(done.kind,'resolved')
      assert.equal(done.frame.units.b.health.hp,800)
      assert.equal(done.frame.units.b.effects.length,stand?1:2)
      assert.equal(done.frame.battle.actors[1].reactionUsed,stand)
      assert.equal(project(c,done.frame,'b').status.has('Prone'),!stand)
    }
  }else{
    assert.equal(high.kind,'resolved')
    assert.equal(high.frame.units.b.health.hp,101)
  }
}

import {wingAttack} from '../../src/domain/srd/area.ts'
import assert from 'node:assert/strict'
import {detect,legendaryAttack,legendaryCost,Transition,project} from '../../src/domain/srd/effects.ts'
import {type CombatSuite,attackFixture} from './combatSuite.ts'

export function verifyLegendary({c,lines,maxima,verified,cases,fixture}:CombatSuite){
  const {index,edition,modern,get,base,sight,b,a,advance}=fixture
  const {defenses,move}=attackFixture()
  assert.equal(index.category.legendaryBudget.length,30)
  let wings=0,legendaryHits=0,detections=0
  for(const id of index.category.legendaryBudget){
    const row=get(id)
    const description=lines.slice(...row.span).join(' ')
    const lair=description.includes('4 in Lair')?4:3
    const owner=String(row.data.parent)
    const parts=(get(owner).data.parts as string[]).map(get).filter(p=>p.legendary)
    const start=structuredClone(base)
    start.units.b.statblock=owner
    start.units.a.armor=1
    start.units.a.health.hp=800
    for(const option of parts){
      const cost=Number(option.name.match(/Costs (\d+)/)?.[1]??1)
      for(const inLair of [false,true]){
        const maximum=inLair?lair:3
        const tx=new Transition(c,start,0)
        tx.get('b').legendary={round:0,turn:1,spent:maximum-cost}
        legendaryCost(tx,'b',option.id,inLair)
        assert.equal(tx.get('b').legendary!.spent,maximum)
        assert.throws(()=>legendaryCost(tx,'b',option.id,inLair),/WINDOW/)
        const exhausted=new Transition(c,tx.frame,1)
        exhausted.get('b').legendary!.round=0
        assert.throws(()=>legendaryCost(exhausted,'b',option.id,inLair),/COST/)
        tx.advance(0,true,undefined,[],undefined,!modern&&get(owner).name==="Vampire"?{vampire:{sunlight:false,runningWater:false}}:{})
        assert.equal(tx.get('b').legendary,undefined)
        assert.throws(()=>legendaryCost(tx,'b',option.id,inLair),/WINDOW/)
      }
      if(option.legendary!.wing){
        const text=lines.slice(...option.span).join(' ')
        const [,radius,dc,average]=text.match(/\d+/g)!.map(Number)
        const speed=parseInt(String(get(owner).data.speed).split('fly ')[1])
        const frame=structuredClone(start)
        frame.units.b.position=[0,0,0]
        frame.units.a.position=[radius,0,0]
        const flight=(feet:number)=>({destination:[0,0,feet] as const,cost:()=>feet})
        const use=(face?:number,roll=false,feet?:number)=>wingAttack(c,frame,0,'b',option.id,sight.clear,
          new Map([['a',{modifier:dc-10,cover:0,advantage:false,disadvantage:false,
            defenses:{resistant:false,immune:false,vulnerable:false},
            save:face?{id:'event/0/save/0',edition,faces:[face]}:undefined}]]),
          roll?{id:'event/0/damage',edition,faces:[3,4]}:undefined,feet?flight(feet):undefined)
        assert.equal(use().kind,'saves')
        assert.equal(use(9).kind,'damage')
        const safe=use(10)
        assert.equal(safe.kind,'resolved')
        assert.equal(safe.frame.units.a.health.hp,800)
        assert.ok(!project(c,safe.frame,'a').status.has('Prone'))
        assert.throws(()=>use(9,true,speed/2+1))
        const hit=use(9,true,speed/2)
        assert.equal(hit.kind,'resolved')
        assert.equal(hit.frame.units.a.health.hp,800-average)
        assert.ok(project(c,hit.frame,'a').status.has('Prone'))
        assert.equal(hit.frame.units.b.legendary!.spent,2)
        assert.equal(hit.frame.units.b.position[2],speed/2)
        assert.equal(frame.units.a.health.hp,800)
        frame.units.a.position=[radius+1,0,0]
        assert.throws(()=>use(10),/RESPONSES/)
        assert.equal(wingAttack(c,frame,0,'b',option.id,sight.clear,new Map()).kind,'resolved')
        verified.set(option.id,'wingAttack')
        cases.set(option.id,{family:'wingAttack',positive:['flight'],negative:['excess-flight'],expected:'wingAttack'})
        wings++
      }
      if(option.legendary!.skill){
        const attrs=get(owner).data.attributes as Record<string,string>
        const bonus=parseInt(attrs.Skills.split('Perception ')[1])
        const test={dc:10+bonus,light:'bright' as const,reliesOn:[],advantage:false,disadvantage:false}
        assert.equal(detect(c,start,0,'b',option.id,test).kind,'roll')
        for(const n of [9,10]){
          const done=detect(c,start,0,'b',option.id,test,{edition,id:'event/0',faces:[n]})
          assert.equal(done.kind,'resolved')
          assert.equal(done.success,n===10)
          assert.equal(done.frame.units.b.legendary!.spent,1)
        }
        verified.set(option.id,'detect')
        cases.set(option.id,{family:'detect',positive:['success'],negative:['failure'],expected:'detect'})
        detections++
      }
      const key=option.legendary!.attack
      if(!key) continue
      const attack=get(key)
      assert.equal(attack.name,modern?'Rend':'Tail')
      const proof={attack:{edition,id:'event/0/attack',faces:[15]},damage:attack.strike!.components
        .filter(x=>x.dice).map((x,i)=>({edition,id:'event/0/damage/'+i,faces:Array(x.dice!.count).fill(x.dice!.sides)}))}
      const path={destination:[0,0,0] as const,cost:()=>5}
      const command={...move,actor:'b',target:'a',option:option.id,inLair:false}
      assert.throws(()=>legendaryAttack(c,start,0,sight,{...command,path:{...path,cost:()=>9999}},proof))
      const landed=legendaryAttack(c,start,0,sight,{...command,path:modern?path:undefined},proof)
      assert.equal(landed.kind,'hit')
      assert.equal(landed.frame.units.a.health.hp,800-maxima.get(key)!)
      assert.equal(landed.frame.units.b.legendary!.spent,1)
      assert.equal(landed.frame.battle.action,true)
      if(modern) assert.deepEqual(landed.frame.units.b.position,path.destination)
      verified.set(option.id,'legendaryAttack')
      cases.set(option.id,{family:'legendaryAttack',positive:['damage-cost'],negative:['excess-movement'],expected:'legendaryAttack'})
      legendaryHits++
    }
    assert.ok(parts.length)
    verified.set(id,'legendaryCost')
    assert(parts.length)
    cases.set(id,{family:'legendaryCost',positive:['ordinary-pool','lair-pool','turn-reset'],
      negative:['exhausted-window'],expected:{lair,ordinary:3}})
  }
  assert.equal(wings,modern?0:20)
  assert.equal(detections,modern?0:21)
  assert.equal(legendaryHits,modern?18:20)
}

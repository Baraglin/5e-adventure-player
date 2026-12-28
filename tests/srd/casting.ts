import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {conditions} from '../../src/domain/srd/conditions.ts'
import {cantrip} from '../../src/domain/srd/cantrips.ts'
import {planCast} from '../../src/domain/srd/casting.ts'

type Cast=Parameters<typeof planCast>[1]
export function verifyCasting(catalog:Parameters<typeof planCast>[0],cases:Witnesses){
  const {index,load}=catalog
  const get=(id:string)=>load(index.primary[id]).values[id]
  const modern=index.edition==='2024'
  const context={canSpeak:true,canGesture:true,materialHand:true,blocked:false,material:'specific' as const,
    capacity:{spellSlots:[4,3,3,3,3,2,2,1,1],pact:{count:0,level:0}},spent:{spell:Array(9).fill(0),pact:0},
    available:{action:true,bonus:true,reaction:true},turn:{bonusSpell:false,otherThanActionCantrip:false,slotCast:false}}
  const hit={kind:'hit',melee:true,weapon:true,unarmed:false,creature:true} as const
  const triggers:Record<string,Cast['trigger']>={
    'Divine Smite':hit,'Ensnaring Strike':hit,'Shining Smite':hit,'Searing Smite':hit,
    Shield:{kind:'incoming',event:'magicMissile'},Counterspell:{kind:'cast',distance:60,visible:true,perceptibleComponent:true},
    'Feather Fall':{kind:'fall',distance:60,self:false,visible:true},
    'Hellish Rebuke':{kind:'damaged',distance:60,visible:true}}
  const plans:Witnesses=new Map()
  const tested=new Set<string>()
  const reviewed=new Set<string>()
  let listEntries=0,rituals=0,blocked=0
  for(const key of index.category.spellListRow){
    const link=get(key)
    const spell=get(String(link.data.spell))
    const cls=get(String(link.data.parent))
    const rank=Number(spell.data.level)
    const trigger=triggers[spell.name]
    const cast:Cast={spell:spell.id,classId:cls.id,access:'ready',ritual:false,trigger,
      slot:rank?{pool:'spell',rank}:null,growth:spell.name==='Plant Growth'?'overgrowth':undefined}
    if(modern&&['Mind Spike','Flaming Sphere'].includes(spell.name)){
      assert.throws(()=>planCast(catalog,cast,context),/SOURCE_REVIEW/)
      reviewed.add(spell.id)
      reviewed.add(key)
      blocked++
      continue
    }
    const result=planCast(catalog,cast,context)
    const timing=String(spell.data.casting).toLowerCase()
    const components=String(spell.data.components).split('(')[0]
    const cost=timing.includes('bonus action')?'bonus':timing.includes('reaction')?'reaction':'action'
    assert.equal(result.cost,cost)
    assert.equal(result.level,rank)
    assert.equal(result.spent.spell.reduce((a,b)=>a+b,0),Number(rank>0))
    assert.equal(result.maintainAfterCast,String(spell.data.duration).startsWith('Concentration'))
    assert.equal(result.repeatAction,/^\d+ (?:minute|hour)/.test(timing))
    assert.throws(()=>planCast(catalog,cast,{...context,available:{...context.available,[cost]:false}}),/ACTION/)
    if(components.includes('V')) assert.throws(()=>planCast(catalog,cast,{...context,canSpeak:false}),/COMPONENT/)
    if(components.includes('S')) assert.throws(()=>planCast(catalog,cast,{...context,canGesture:false}),/COMPONENT/)
    if(components.includes('M')) assert.throws(()=>planCast(catalog,cast,{...context,material:'none'}),/MATERIAL/)
    if(spell.name==='Revivify'){
      assert(result.consumeMaterial)
      assert.throws(()=>planCast(catalog,cast,{...context,material:'pouch'}),/MATERIAL/)
    }
    if(spell.name==='Counterspell'){
      const hidden={kind:'cast',distance:60,visible:true,perceptibleComponent:false} as const
      if(modern) assert.throws(()=>planCast(catalog,{...cast,trigger:hidden},context),/TRIGGER/)
      else assert.equal(planCast(catalog,{...cast,trigger:hidden},context).cost,'reaction')
    }
    if(spell.name==='Feather Fall'){
      const hidden={kind:'fall',distance:60,visible:false,self:false} as const
      if(modern) assert.throws(()=>planCast(catalog,{...cast,trigger:hidden},context),/TRIGGER/)
      else assert.equal(planCast(catalog,{...cast,trigger:hidden},context).cost,'reaction')
      assert.throws(()=>planCast(catalog,{...cast,trigger:{...hidden,visible:true,distance:61}},context),/TRIGGER/)
    }
    if(trigger) assert.throws(()=>planCast(catalog,{...cast,trigger:undefined},context),/TRIGGER/)
    if(spell.name==='Plant Growth') assert.equal(planCast(catalog,{...cast,growth:'enrichment'},context).extraSeconds,28800)
    if(rank){
      assert.throws(()=>planCast(catalog,{...cast,slot:null},context),/SLOT/)
      const prior={...context,turn:{...context.turn,slotCast:true,otherThanActionCantrip:true}}
      if(modern||cost==='bonus') assert.throws(()=>planCast(catalog,cast,prior),modern?/SLOT/:/BONUS_SPELL/)
      else assert.equal(planCast(catalog,cast,prior).level,rank)
    }
    if(!modern&&!(rank===0&&cost==='action'))
      assert.throws(()=>planCast(catalog,cast,{...context,turn:{...context.turn,bonusSpell:true}}),/BONUS_SPELL/)
    const ritual:Cast={...cast,slot:null,ritual:true,access:cls.name==='Wizard'?'book':'ready'}
    if(spell.data.ritual&&(modern||['Bard','Cleric','Druid','Wizard'].includes(cls.name))){
      const res=planCast(catalog,ritual,context)
      assert.equal(res.extraSeconds,result.extraSeconds+600)
      assert.equal(res.spent,context.spent)
      rituals++
    }else assert.throws(()=>planCast(catalog,ritual,context),/RITUAL/)
    const check={family:'casting-plan',positive:['timing','slot','concentration'],
      negative:['unavailable-action'],expected:{cost,rank}}
    cases.set(key,check)
    const bySpell=plans.get(spell.id)??{family:'casting-plan',positive:[],negative:[],expected:{cost,rank}}
    bySpell.positive.push(...check.positive.map(k=>key+'/'+k))
    bySpell.negative.push(...check.negative.map(k=>key+'/'+k))
    plans.set(spell.id,bySpell)
    tested.add(key)
    tested.add(spell.id)
    listEntries++
  }
  for(const [id,plan] of plans) cases.set(id,plan)
  if(modern){
    const key=index.names['phantasmal force'].find(k=>get(k).category==='spell')!
    assert.throws(()=>planCast(catalog,{classId:index.category.class[0],spell:key,ritual:false,access:'ready',slot:null},context),/SOURCE_REVIEW/)
    reviewed.add(key)
  }
  assert.equal(tested.size+reviewed.size,index.category.spell.length+index.category.spellListRow.length)
  const status=conditions(catalog,[])
  const intent={id:'cast',level:1,attackModifier:5,dc:15,reach:5,actor:status,target:status,
    context:{distance:5,attackerVisibleToTarget:true,attackerCanSeeTarget:true,defenderDodging:false,
      againstGrappler:false,fearVisible:false,againstCharmer:false,canSeeInvisible:true},
    advantage:false,disadvantage:false,exhaustion:0,armor:15,object:false,flammable:true,
    carriedOrWorn:false,undead:true,metalArmor:false,blocked:false,
    health:{status:'alive' as const,hp:100,maximum:100,successes:0,failures:0,temporary:0},
    save:{base:3,cover:5,advantage:false,disadvantage:false,exhaustion:0},
    defenses:{resistant:false,vulnerable:false,immune:false}}
  const evidence=(n:number)=>({edition:index.edition,id:'cast/test',faces:[n]})
  let cantrips=0
  for(const [name,sides,type,range] of [
    ['Fire Bolt',10,'Fire',120],['Sacred Flame',8,'Radiant',60],['Shocking Grasp',8,'Lightning',5],
    ['Poison Spray',12,'Poison',modern?30:10],['Chill Touch',modern?10:8,'Necrotic',modern?5:120],
    ['Ray of Frost',8,'Cold',60]] as const){
    const spell=get(index.names[name.toLowerCase()].find(k=>get(k).category==='spell')!)
    const cast:Cast={spell:spell.id,classId:(spell.data.lists as string[])[0],access:'ready',ritual:false,slot:null}
    const save=name==='Sacred Flame'||name==='Poison Spray'&&!modern
    const test=evidence(save?11:10)
    const apply=(input:typeof intent,proof:Parameters<typeof cantrip>[4])=>cantrip(catalog,cast,context,input,proof)
    assert.throws(()=>apply({...intent,context:{...intent.context,distance:range+1}},{}),/TARGET/)
    assert.equal(apply(intent,{test:evidence(save?12:9)}).kind,'avoided')
    for(const level of [1,4,5,10,11,16,17,20]){
      const count=[5,11,17].filter(n=>n<=level).length+1
      const damage={edition:index.edition,id:'cast/damage',faces:Array(count).fill(sides)}
      const input={...intent,level}
      assert.equal(apply(input,{test}).kind,'damage')
      const result=apply(input,{test,damage})
      assert.equal(result.kind,'hit')
      assert.equal(result.type,type)
      assert.equal(result.health!.hp,100-count*sides)
      if(!save){
        const critical=apply(input,{test:evidence(20),damage:{...damage,faces:Array(count*2).fill(sides)}})
        assert.equal(critical.kind,'hit')
        assert.equal(critical.damage,count*sides*2)
      }
      if(name==='Ray of Frost') assert.deepEqual(result.effects,[{kind:'speedMinus10',expiry:'casterStart'}])
      if(name==='Chill Touch'){
        assert.equal(result.effects.length,modern?1:2)
        assert.deepEqual(result.effects[0],{kind:'blockHealing',expiry:modern?'casterEnd':'casterStart'})
      }
      if(name==='Shocking Grasp'){
        assert.deepEqual(result.effects,[{kind:modern?'cannotOpportunity':'cannotReact',expiry:'targetStart'}])
        const metal=apply({...input,metalArmor:true},{})
        assert.equal(metal.kind,'test')
        assert.equal((metal.test as {quantity:number}).quantity,modern?1:2)
      }
      if(name==='Fire Bolt'){
        const object=apply({...input,object:true},{test,damage})
        assert.equal(object.kind,'hit')
        assert.deepEqual(object.effects,[{kind:'ignite'}])
      }
      cantrips++
    }
  }
  return {tested,reviewed,counts:{cantrips,spells:tested.size-listEntries,listEntries,rituals,blocked}}
}

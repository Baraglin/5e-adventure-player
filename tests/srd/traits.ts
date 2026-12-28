import type {Witnesses} from './evidence.ts'
import assert from 'node:assert/strict'
import {jumpCost,bloodiedEdge,evade,regeneration,incorporeal,swarmMember,appearance,illumination,sunPenalty,reactive,parryBonus,iceWalk,amorphousPassage,bloodFrenzy,senses,flyby,strikeTraits,standingLeap,webContact,breathing,creatureSave,creatureSkill,legendarySave,packAdvantage,spiderClimb} from '../../src/domain/srd/creatures.ts'
import type {Corpus} from '../../tools/srd/content.ts'

export function verifyTraits(catalog:Parameters<typeof breathing>[0],corpus:Corpus,cases:Witnesses){
  const {index,load}=catalog
  const get=(id:string)=>load(index.primary[id]).values[id]
  const perception=index.category.skill.find(k=>get(k).name==='Perception')!
  const control=index.category.statblock.find(k=>get(k).name==='Cat')!
  assert(control)
  const counts:Record<string,number>={}
  const input={id:'test',target:15,advantage:false,disadvantage:false,modifier:0,exhaustion:0}
  const rest={day:9,spent:0}
  for(const key of index.category.creaturePart){
    const row=get(key)
    if(!row.trait) continue
    const id=String(row.data.parent)
    const source=corpus.lines.slice(...row.span).join(' ').replaceAll('- ','')
    const kind=row.trait.kind
    assert.equal(get(id).creature?.traits[kind],key)
    counts[kind]=(counts[kind]??0)+1
    if(kind==='water'||kind==='amphibious'||kind==='breath'){
      assert.throws(()=>breathing(catalog,id,'invalid' as 'air'),/MEDIUM/)
      cases.set(key,{family:'breathing',positive:[kind+'-medium'],negative:['invalid-medium'],expected:kind})
    }
    switch(kind){
      case 'restoration':
        assert(source.includes('outside '+(row.trait.home==='Mount Celestia'?'':'the ')+row.trait.home))
        assert(source.includes('instantly, reviving with all its Hit Points'))
        break
      case 'undeadReturn':
        assert(source.includes('AC 17, HP 10'))
        break
      case 'hellish':
        assert.equal(get(row.trait.bless).name,'Bless')
        assert.equal(get(row.trait.water).name,'Holy Water')
        break
      case 'naga':
        assert.equal(get(row.trait.spell).name,row.trait.prevent)
        assert(index.dependencies[key].includes(row.trait.spell)&&index.reverse[row.trait.spell].includes(key))
        assert(source.includes('1d6 days')&&source.toLowerCase().includes(row.trait.prevent.toLowerCase()))
        break
      case 'rebuild':
        assert(source.includes(row.trait.anchor))
        assert(source.includes(row.trait.dice?row.trait.dice+'d10 days':'24 hours'))
        break
      case 'rush':
        assert.equal(row.trait.half,source.includes('half its'))
        assert.equal(row.trait.cost,row.data.section==='Actions'?'action':'bonus')
        break
      case 'evasive':
        assert.equal(row.trait.access,/dim light/i.test(source)?'shadow':source.includes('Dash')?'cunning':'nimble')
        break
      case 'throes':
        assert(source.includes('DC 20')&&source.includes(row.trait.count+'d6'))
        break
      case 'fireAura':
        assert(source.includes(row.trait.count+'d'+row.trait.sides))
        assert.equal(row.trait.choose,source.includes('choice'))
        assert.equal(row.trait.ignite,source.includes('start burning'))
        break
      case 'heated':
        assert(source.includes(row.trait.count+'d'+row.trait.sides))
        assert.equal(row.trait.aura,source.includes('start of each'))
        break
      case 'fireForm':
        assert.equal(row.trait.legacy,source.includes('douse'))
        assert(amorphousPassage(catalog,id,1)&&!amorphousPassage(catalog,id,0.99))
        break
      case 'tunnel':case 'glide':
        assert(source.includes(kind==='tunnel'?'half its':'unworked'))
        break
      case 'waterForm':
        assert(amorphousPassage(catalog,id,1)&&!amorphousPassage(catalog,id,0.99))
        break
      case 'waterHarm':
        assert.equal(row.trait.roll,source.includes('1d6'))
        break
      case 'absorb':
        assert(source.startsWith(row.trait.damage+' Absorption.'))
        break
      case 'freeze':
        assert(source.includes('20 feet'))
        break
      case 'bloodied':{
        cases.set(key,{family:kind,positive:['below-half'],negative:['above-half','missing-health'],expected:{maximum:21,threshold:10}})
        assert.throws(()=>bloodiedEdge(catalog,id,undefined,'melee'),/BLOODIED_HEALTH/)
        for(const hp of [10,11]){
          const health={hp,maximum:21,temporary:20,successes:0,failures:0,status:'alive' as const}
          assert.equal(bloodiedEdge(catalog,id,health,'melee'),hp===10)
          assert.equal(bloodiedEdge(catalog,id,health,'ranged'),hp===10&&!source.includes('melee'))
          const saves=hp===10&&source.includes('saving throws')
          const result=creatureSave(catalog,id,'Dex',{...input,health,magical:false},
            {edition:'2024',id:'test',faces:saves?[1,19]:[1]})
          assert(typeof result==='object'&&'face' in result)
          assert.equal(result.face,saves?19:1)
        }
        break
      }
      case 'burst':
        assert.equal(row.trait.radius,source.includes('10 feet')||source.includes('10-foot')?10:5)
        assert.equal(row.trait.ability,source.replaceAll('- ','').includes('Constitution')?'Con':'Dex')
        break
      case 'jump':{
        const running=source.startsWith('Running Leap.')
        const mode=running?'running':'bonus',range=running?25:30,cost=running?25:10
        assert.equal(row.trait.range,source.includes('25 feet')?25:30)
        assert.equal(jumpCost(catalog,id,mode,range,running?10:0),cost)
        assert.throws(()=>jumpCost(catalog,id,mode,range+1,10),/LEAP/)
        assert.throws(()=>jumpCost(catalog,id,running?'bonus':'running',range,10),/LEAP/)
        if(running) assert.throws(()=>jumpCost(catalog,id,mode,range,9),/LEAP/)
        cases.set(key,{family:'jumpCost',positive:['maximum-range'],negative:['over-range','wrong-mode'],expected:{range,cost}})
        break
      }
      case 'evasion':
        assert(!evade(catalog,control,false))
        cases.set(key,{family:kind,positive:['active'],negative:['ordinary-cat'],expected:true})
        assert(evade(catalog,id,false))
        assert.equal(evade(catalog,id,true),!source.includes('Incapacitated'))
        break
      case 'saveEdge':{
        assert.equal(index.edition,'2014')
        cases.set(key,{family:kind,positive:['applicable-advantage'],negative:['unrelated-cause'],expected:row.name})
        if(source.startsWith('Duergar Resilience.')){
          for(const against of ['Poison','Paralyzed','Charmed','Frightened','Prone',undefined] as const)
            for(const cause of ['spell','illusion','otherMagic','mundane']){
              const test={...input,against,magical:cause!=='mundane',spell:cause==='spell',illusion:cause==='illusion'}
              const applies=['spell','illusion'].includes(cause)||['Poison','Paralyzed','Charmed'].includes(against??'')
              const roll=creatureSave(catalog,id,'Con',test)
              assert(typeof roll==='object'&&'select' in roll)
              assert.equal(roll.select,applies?'higher':'single')
              const result=creatureSave(catalog,id,'Con',test,{edition:'2014',id:'test',faces:applies?[1,19]:[1]})
              assert(typeof result==='object'&&'success' in result)
              assert.equal(result.success,applies)
            }
          break
        }
        for(const ability of ['Str','Dex','Con','Int','Wis','Cha'] as const)
          for(const against of ['Frightened','Charmed','Prone',undefined] as const)
            for(const magical of [true,false]){
              const applies=source.includes('against magic')?magical&&['Int','Wis','Cha'].includes(ability):
                against==='Prone'?source.includes('knock it prone')&&['Str','Dex'].includes(ability):
                !!against&&source.includes(against.toLowerCase())
              for(const disadvantage of [false,true]){
                const test={...input,against,magical,disadvantage}
                const roll=creatureSave(catalog,id,ability,test)
                assert(typeof roll==='object'&&'select' in roll)
                assert.equal(roll.select,applies===disadvantage?'single':applies?'higher':'lower')
                const result=creatureSave(catalog,id,ability,test,{id:'test',edition:'2014',
                  faces:applies===disadvantage?[10]:[1,20]})
                assert(typeof result==='object'&&'face' in result)
                assert.equal(result.face,applies===disadvantage?10:applies?20:1)
              }
            }
        break
      }
      case 'relentless':
        assert.equal(row.trait.threshold,Number(source.split('takes ')[1].split(' ')[0]))
        break
      case 'regeneration':
        assert.equal(regeneration(catalog,id)?.points,Number(source.split('regains ')[1].split(' ')[0]))
        break
      case 'incorporeal':
        assert(incorporeal(catalog,id))
        assert(source.toLowerCase().includes('5 (1d10) force damage'))
        break
      case 'swarm':
        assert.equal(swarmMember(catalog,id),source.split('Tiny ')[1].split('.')[0])
        break
      case 'agile':
        assert(source.includes('enemy’s reach'))
        break
      case 'awareness':
        assert(source.includes('hears a lie'))
        break
      case 'snow':case 'underwater':{
        cases.set(row.id,{family:kind,positive:['in-terrain'],negative:['outside-terrain','missing-context'],expected:'higher'})
        const key=kind==='snow'?'hidingInSnow':'underwater'
        const skill=index.progression['travel:Stealth'][0]
        const attempt=(active?:boolean)=>creatureSkill(catalog,id,skill,'bright',{...input,[key]:active,reliesOn:[]})
        assert.throws(()=>attempt(),/CONTEXT/)
        for(const active of [true,false]){
          const roll=attempt(active)
          assert(typeof roll==='object'&&'select' in roll)
          assert.equal(roll.select,active?'higher':'single')
        }
        break
      }
      case 'stone':{
        const stealth=index.category.skill.find(k=>get(k).name==='Stealth')!
        for(const hidingInRock of [true,false]){
          const roll=creatureSkill(catalog,id,stealth,'bright',{...input,hidingInRock,reliesOn:[]})
          assert(typeof roll==='object'&&'select' in roll)
          assert.equal(roll.select,hidingInRock?'higher':'single')
        }
        cases.set(key,{family:kind,positive:['hiding-in-rock'],negative:['outside-rock'],expected:kind})
        break
      }
      case 'bright':
        assert.throws(()=>sunPenalty(catalog,id,false,'attack'),/CONTEXT/)
        for(const light of ['bright','dim','dark'] as const){
          assert.equal(sunPenalty(catalog,id,false,'attack',light==='bright'),light==='bright')
          for(const sense of ['sight','hearing'] as const){
            const roll=creatureSkill(catalog,id,perception,light,{...input,sunlight:false,reliesOn:[sense]})
            assert(typeof roll==='object'&&'select' in roll)
            assert.equal(roll.select,index.edition==='2014'&&light==='bright'&&sense==='sight'?'lower':'single')
          }
        }
        cases.set(key,{family:kind,positive:['bright-sight'],negative:['missing-light'],expected:kind})
        break
      case 'sun':
        assert(sunPenalty(catalog,id,true,'attack'))
        assert(!sunPenalty(catalog,id,false,'attack'))
        assert.throws(()=>sunPenalty(catalog,id,undefined,'attack'),/CONTEXT/)
        for(const sense of ['sight','hearing'] as const){
          const roll=creatureSkill(catalog,id,perception,'bright',{...input,sunlight:true,reliesOn:[sense]})
          assert(typeof roll==='object'&&'select' in roll)
          assert.equal(roll.select,sense==='sight'||index.edition==='2024'?'lower':'single')
        }
        cases.set(key,{family:kind,positive:['sunlight'],negative:['missing-light'],expected:kind})
        break
      case 'illumination':{
        const [inner,extra]=source.match(/\d+/g)!.map(Number)
        assert.equal(illumination(catalog,id,inner),'bright')
        assert.equal(illumination(catalog,id,inner+1),'dim')
        assert.equal(illumination(catalog,id,inner+extra),'dim')
        assert.equal(illumination(catalog,id,inner+extra+1),null)
        cases.set(key,{family:kind,positive:['bright-dim'],negative:['outside-radius'],expected:kind})
        break
      }
      case 'appearance':{
        const still={moving:false,exposed:false,flying:false}
        const form=source.split('indistinguishable from ')[1].slice(0,-1).toLowerCase()
        assert.equal(appearance(catalog,id,still),form)
        assert.equal(appearance(catalog,id,{...still,moving:true}),null)
        assert.equal(appearance(catalog,id,{...still,flying:true}),source.includes('isn’t flying')?null:form)
        assert.equal(appearance(catalog,id,{...still,exposed:true}),source.includes('underside')?null:form)
        cases.set(key,{family:kind,positive:['motionless'],negative:['moving'],expected:kind})
        break
      }
      case 'parry':{
        const ac=Number(source.match(/adds (\d+)/)![1])
        assert.equal(parryBonus(catalog,id,'melee',true),ac)
        if(index.edition==='2014'){
          assert.throws(()=>parryBonus(catalog,id,'other',true),/PARRY/)
          assert.throws(()=>parryBonus(catalog,id,'melee',false),/PARRY/)
        }else assert.equal(parryBonus(catalog,id,'other',false),ac)
        assert.throws(()=>parryBonus(catalog,id,'invalid' as 'melee',true),/PARRY/)
        cases.set(key,{family:kind,positive:['visible-melee'],negative:['invalid-weapon'],expected:kind})
        break
      }
      case 'reactive':
        assert(reactive(catalog,id))
        assert.equal(reactive(catalog,control),false)
        cases.set(key,{family:kind,positive:['trait-present'],negative:['cat-without-trait'],expected:true})
        break
      case 'echo':
        assert(senses(catalog,id,{deafened:false,ratForm:false}).blindsight>0)
        assert.equal(senses(catalog,id,{deafened:true,ratForm:false}).blindsight,0)
        cases.set(key,{family:kind,positive:['hearing-blindsight'],negative:['deafened'],expected:0})
        break
      case 'devil':
        assert(senses(catalog,id,{deafened:false,ratForm:false}).magicalDarkness)
        assert(!senses(catalog,control,{deafened:false,ratForm:false}).magicalDarkness)
        cases.set(key,{family:kind,positive:['magical-darkness'],negative:['cat-without-trait'],expected:true})
        break
      case 'webSense':
        cases.set(key,{family:kind,positive:['same-web'],negative:['other-web'],expected:true})
        assert(webContact(catalog,id,true).located)
        assert(!webContact(catalog,id,false).located)
        break
      case 'ice':
        assert(iceWalk(catalog,id))
        assert(!iceWalk(catalog,control))
        cases.set(key,{family:kind,positive:['ice-walk'],negative:['ordinary-cat'],expected:true})
        break
      case 'amorphous':
        assert(amorphousPassage(catalog,id,1))
        assert(!amorphousPassage(catalog,id,0.9))
        cases.set(key,{family:kind,positive:['one-inch'],negative:['smaller-opening'],expected:kind})
        break
      case 'frenzy':
        assert(!bloodFrenzy(catalog,id,false,12,12))
        assert(bloodFrenzy(catalog,id,false,11,12))
        assert.equal(bloodFrenzy(catalog,id,true,11,12),!source.includes('melee'))
        cases.set(key,{family:kind,positive:['wounded'],negative:['full-health'],expected:kind})
        break
      case 'enchanted':case 'siege':{
        const attack={magic:false,attack:true,weapon:true,silvered:false,adamantine:false,
          good:false,blessed:false,spell:false}
        const hit=strikeTraits(catalog,id,attack,false)
        assert.equal(hit.multiplier,1)
        if(source.includes('magical')){
          cases.set(key,{family:kind,positive:['weapon'],negative:['nonweapon'],expected:'magic'})
          assert(hit.source.magic)
          assert(!strikeTraits(catalog,id,{...attack,weapon:false},false).source.magic)
        }else{
          cases.set(key,{family:kind,positive:['object'],negative:['nonobject'],expected:2})
          assert(source.includes('double damage'))
          assert.equal(strikeTraits(catalog,id,attack,true).multiplier,2)
        }
        break
      }
      case 'flyby':
        assert(source.includes('flies out'))
        assert(flyby(catalog,id))
        assert.equal(flyby(catalog,control),false)
        cases.set(key,{family:kind,positive:['trait-present'],negative:['cat-without-trait'],expected:true})
        break
      case 'web':
        assert.deepEqual(webContact(catalog,id,false),{unimpeded:true,located:false})
        assert.equal(webContact(catalog,id,true).located,source.includes('knows the location')||!!get(id).creature!.traits.webSense)
        cases.set(key,{family:kind,positive:['web-contact'],negative:['outside-web'],expected:kind})
        break
      case 'leap':{
        const feet=[...source.matchAll(/(\d+) feet/g)].map(x=>Number(x[1]))
        assert.throws(()=>standingLeap(catalog,control,'long'),/LEAP/)
        cases.set(key,{family:kind,positive:['long','high'],negative:['ordinary-cat'],expected:feet})
        assert.deepEqual([standingLeap(catalog,id,'long'),standingLeap(catalog,id,'high')],feet)
        break
      }
      case 'magic':{
        for(const magical of [true,false]){
          const roll=creatureSave(catalog,id,'Dex',{...input,magical})
          assert(typeof roll==='object'&&'select' in roll)
          assert.equal(roll.select,magical?'higher':'single')
        }
        cases.set(key,{family:kind,positive:['magical-advantage'],negative:['mundane-save'],expected:kind})
        break
      }
      case 'pack':
        assert(!packAdvantage(catalog,id,[]))
        assert(!packAdvantage(catalog,id,[{distanceToTarget:6,incapacitated:false}]))
        assert(!packAdvantage(catalog,id,[{distanceToTarget:5,incapacitated:true}]))
        assert(packAdvantage(catalog,id,[{distanceToTarget:7,incapacitated:false},{distanceToTarget:5,incapacitated:false}]))
        cases.set(key,{family:kind,positive:['nearby-ally'],negative:['incapacitated-ally'],expected:kind})
        break
      case 'keen':
        assert.throws(()=>creatureSkill(catalog,id,perception,'bright',{...input,reliesOn:['sight','smell','hearing','sight']}),/RANGE/)
        cases.set(key,{family:kind,positive:['sight','hearing','smell'],negative:['too-many-senses'],expected:row.name})
        for(const sense of ['sight','smell','hearing'] as const){
          const roll=creatureSkill(catalog,id,perception,'bright',{...input,reliesOn:[sense]})
          assert(typeof roll==='object'&&'select' in roll)
          const relevant=row.name==='Keen Senses'||row.name.toLowerCase().includes(sense)
          assert.equal(roll.select,relevant?'higher':'single')
        }
        break
      case 'spider':
        assert(spiderClimb(catalog,id,true))
        assert.equal(spiderClimb(catalog,id,false),get(id).name!=='Swarm of Insects')
        assert.equal(spiderClimb(catalog,control,true),false)
        cases.set(key,{family:kind,positive:['trait-present'],negative:['cat-without-trait'],expected:true})
        break
      case 'amphibious':
        for(const medium of ['air','water'] as const) assert(breathing(catalog,id,medium).canBreathe)
        break
      case 'water':
        assert(breathing(catalog,id,'water').canBreathe)
        assert.equal(breathing(catalog,id,'air').canBreathe,false)
        if(source.includes('1 hour')) assert.equal(breathing(catalog,id,'air').holdMinutes,60)
        break
      case 'breath':
        assert.equal(breathing(catalog,id,'air').holdMinutes,source.includes('hour')?60:Number(source.match(/\d+/)![0]))
        break
      case 'legendary':{
        const daily=row.name.match(/\d+/g)!.map(Number)
        const failed={success:false}
        cases.set(key,{family:'legendarySave',positive:['ordinary','lair','new-day'],negative:['overdraw','already-successful'],expected:daily})
        for(const inLair of [false,true]){
          const maximum=inLair?daily.at(-1)!:daily[0]
          let pool=rest
          for(let n=0;n<maximum;n++){
            const result=legendarySave(catalog,id,failed,inLair,pool,9,true)
            assert(result.success)
            assert.equal(result.pool.spent,n+1)
            pool=result.pool
          }
          assert.throws(()=>legendarySave(catalog,id,failed,inLair,pool,9,true),/UNAVAILABLE/)
          assert.equal(legendarySave(catalog,id,failed,inLair,pool,10,true).pool.spent,1)
          assert(!legendarySave(catalog,id,failed,inLair,rest,9,false).success)
          assert.throws(()=>legendarySave(catalog,id,{success:true},inLair,rest,9,true),/UNAVAILABLE/)
        }
        break
      }
    }
  }
  assert.deepEqual(counts,index.edition==='2014'?
    {absorb:4,waterHarm:1,waterForm:1,glide:2,tunnel:1,fireForm:1,heated:4,throes:1,snow:1,underwater:2,awareness:2,evasive:3,rush:1,bright:1,rebuild:2,naga:2,freeze:1,burst:5,jump:1,evasion:1,saveEdge:9,relentless:3,regeneration:5,incorporeal:5,swarm:6,stone:5,appearance:15,illumination:4,sun:7,reactive:1,parry:6,ice:3,devil:8,echo:5,webSense:4,amorphous:4,frenzy:5,leap:4,web:6,siege:4,enchanted:12,flyby:3,magic:31,pack:16,keen:48,spider:11,amphibious:30,water:9,breath:8,legendary:23}:
    {absorb:4,waterHarm:1,waterForm:1,glide:2,tunnel:2,fireForm:1,fireAura:4,throes:1,agile:2,awareness:2,evasive:9,rush:4,bright:1,hellish:1,undeadReturn:1,rebuild:1,naga:2,restoration:15,freeze:1,bloodied:3,burst:5,jump:7,evasion:1,regeneration:4,incorporeal:5,swarm:7,illumination:5,sun:5,reactive:1,parry:7,ice:4,amorphous:4,frenzy:1,leap:3,web:5,siege:4,flyby:7,magic:34,pack:18,spider:15,amphibious:31,water:9,breath:6,legendary:32})
  return counts
}

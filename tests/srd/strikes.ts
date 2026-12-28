import assert from 'node:assert/strict'
import {initiative} from '../../src/domain/srd/combat.ts'
import {beginSeries,nextStrike,strike} from '../../src/domain/srd/strikes.ts'
import {conditions} from '../../src/domain/srd/conditions.ts'
import {damageTypes} from '../../src/domain/srd/registry.ts'
import type {Corpus} from '../../tools/srd/content.ts'

export function verifyStrikes(catalog:Parameters<typeof strike>[0],corpus:Pick<Corpus,"lines">){
  const {index,load}=catalog
  const {edition}=index
  const status=conditions(catalog,[])
  const context={distance:5,attackerVisibleToTarget:true,attackerCanSeeTarget:true,defenderDodging:false,
    againstGrappler:false,fearVisible:false,againstCharmer:false,canSeeInvisible:true}
  const source={magic:false,attack:true,weapon:true,silvered:false,adamantine:false,
    good:false,blessed:false,spell:false}
  const health={status:'alive' as const,hp:1000,maximum:1000,successes:0,failures:0,temporary:0}
  const defenses=Object.fromEntries(damageTypes.map(k=>[k,{resistant:false,immune:false,vulnerable:false}]))
  const target={con:{modifier:0,advantage:false,disadvantage:false,exhaustion:0},kind:'creature' as const,id:'target',armor:1,status,health,defenses}
  const base={attackerHealth:health,round:2,heldByAttacker:false,sunlight:false,bright:false,id:'a',actor:status,allies:[],context,advantage:false,disadvantage:false,exhaustion:0,source,target}
  const start=initiative(catalog,'start',[{members:['a'],controller:'gm',modifier:0,
    advantage:false,disadvantage:false,surprised:false,exhaustion:0}],[{id:'start/0',edition,faces:[5]}])
  assert.equal(start.kind,'ready')
  const turn={actor:'a',speed:30,incapacitated:false}
  const witnesses=new Map<string,{family:'strike'|'series',positive:string[],negative:string[],expected:number}>()
  const maxima=new Map<string,number>()
  let wounded=0,grips=0,knockdowns=0,simple=0,paired=0,multi=0,ranged=0,dual=0
  for(const action of index.category.creaturePart){
    const row=load(index.primary[action]).values[action]
    if(row.multi){
      const text=corpus.lines.slice(...row.span).join(' ').toLowerCase().replaceAll('- ','')
      const opened=beginSeries(catalog,start.state,turn,String(row.data.parent),row.id,'series')
      let series=opened.series
      const printed=text.slice(text.indexOf(' makes ')+7)
      const qty=row.humanoidOrHybrid||row.repeatForms?2:row.meleeSequence==='alternative'?3:printed.split(', or it makes ')[0].split(' or uses ')[0].split(', using ')[0].split(':')[0].split(/, and |, (?=one )| and /).reduce((n,s)=>
        n+['zero','one','two','three','four','five','six'].indexOf(s.split(' ')[0]),0)
      assert.equal(series.remaining.length,qty,text)
      if(row.extraBlade){
        assert(printed.includes('shortsword drawn'))
        assert.equal(load(index.primary[row.extraBlade]).values[row.extraBlade].name,'Shortsword')
        assert(index.dependencies[row.id].includes(row.extraBlade)&&index.reverse[row.extraBlade].includes(row.id))
        const select=(drawn:boolean,use:boolean):ReturnType<typeof beginSeries>['series']=>beginSeries(catalog,start.state,turn,String(row.data.parent),row.id,
          'series',undefined,false,{drawn,use}).series
        assert.throws(()=>select(false,true),/BLADE/)
        assert.equal(select(true,false).remaining.length,2)
        assert.equal(select(true,true).remaining.length,3)
      }
      if(row.alternateSeries){
        const alternate=row.alternateSeries
        const turtle=printed.includes('in place of its two claw attacks')
        assert.equal(alternate.length,printed.includes('holy burst twice')||turtle||row.meleeSequence==='alternative'?2:qty)
        if(turtle){
          const [bite,tail]=alternate
          const claw=row.multi[1] as string
          assert.deepEqual(row.multi,[bite,claw,claw])
          const miss=(s:typeof series,action:string)=>nextStrike(catalog,opened.state,s,{...base,action},
            {attack:{edition,id:'series/'+s.step+'/attack',faces:[1]}}).series
          assert.deepEqual(miss(series,tail).remaining,[bite])
          assert.deepEqual(miss(miss(series,bite),tail).remaining,[])
          assert.throws(()=>miss(miss(series,claw),tail),/BINDING/)
          assert.throws(()=>miss(miss(series,tail),claw),/BINDING/)
        }
        for(const key of alternate){
          const part=load(index.primary[key]).values[key]
          if(turtle) assert(part.strike?.reach&&['Bite','Tail'].includes(part.name))
          else if(row.meleeSequence==='alternative') assert(part.strike?.range&&(text.includes(part.name.toLowerCase())||text.includes('gladiator')&&part.name==='Spear'))
          else if(printed.includes('two ranged attacks')) assert(part.strike?.range&&!part.strike.reach)
          else assert.ok(printed.split(' or ')[1].includes(part.name.toLowerCase()))
          assert.ok(index.dependencies[row.id].includes(key))
          assert.ok(index.reverse[key].includes(row.id))
        }
      }
      assert.throws(()=>beginSeries(catalog,opened.state,turn,String(row.data.parent),row.id,'dup'),/ACTION/)
      assert.throws(()=>nextStrike(catalog,opened.state,series,{...base,action:row.id}),/BINDING/)
      for(let step=0;step<qty;step++){
        const slot=series.remaining.at(-1)!
        const key=typeof slot==='string'?slot:slot[step%2]
        if(typeof slot!=='string'){
          const names=slot.map(k=>load(index.primary[k]).values[k].name.toLowerCase())
          if(row.humanoidOrHybrid){
            const boar=text.includes('wereboar')
            const ordinary=boar?['maul']:['shortsword','hand crossbow']
            assert.deepEqual(names.map(n=>n.split(' (')[0]),[...ordinary,boar?'tusks':'bite'])
            if(!step){
              const action=slot.at(-1)!
              const test={...base,action,form:'Hybrid'}
              for(const form of ['Humanoid',boar?'Boar':'Rat'])
                assert.throws(()=>nextStrike(catalog,opened.state,series,{...test,form}),/FORM/)
              const miss=nextStrike(catalog,opened.state,series,test,{attack:{edition,id:'series/0/attack',faces:[1]}})
              assert.throws(()=>nextStrike(catalog,opened.state,miss.series,test),/BINDING/)
            }
          }else if(row.repeatForms){
            const bear=text.includes('werebear')
            assert.deepEqual(names.map(n=>n.split(' ')[0]),bear?['claw','greataxe']:['scimitar','longbow','claw'])
            for(const candidate of slot){
              const part=load(index.primary[candidate]).values[candidate]
              for(const form of ['Bear','Tiger','Hybrid','Humanoid']){
                const intent={...base,form,action:candidate,ranged:part.strike!.reach?undefined:{threatened:false}}
                const permitted=form==='Hybrid'||(form==='Humanoid'?!part.name.startsWith('Claw'):bear&&form==='Bear'&&part.name.startsWith('Claw'))
                if(!permitted) assert.throws(()=>nextStrike(catalog,opened.state,series,intent),/FORM/)
                else{
                  const first=nextStrike(catalog,opened.state,series,intent,{attack:{edition,id:'series/0/attack',faces:[1]}})
                  assert.deepEqual(first.series.remaining,[candidate])
                  assert.throws(()=>nextStrike(catalog,opened.state,first.series,{...intent,action:slot.find(k=>k!==candidate)!}),/BINDING/)
                }
              }
            }
          }else if(row.meleeSequence){
            const expected=text.includes('gladiator')?['spear','shield bash']:printed.includes('different weapon')?['bite','heavy club','javelin','spiked shield']:
              text.includes('sahuagin')?['claws','spear']:['slam','sword']
            assert.deepEqual(names,expected.filter(n=>!printed.includes('different weapon')||!step||n!=='bite'))
          }else if(printed.includes('replace one attack with a ')){
            assert.deepEqual(names,[printed.split(' attacks.')[0].split(' ').slice(1).join(' '),printed.split('with a ')[1].split(' attack.')[0]])
            if(!step){
              const swapped=nextStrike(catalog,opened.state,series,{...base,action:slot[1]},
                {attack:{edition,id:'series/0/attack',faces:[1]}})
              assert.throws(()=>nextStrike(catalog,opened.state,swapped.series,{...base,action:slot[1]}),/BINDING/)
              assert(swapped.series.remaining.every(k=>k===slot[0]))
            }
          }else if(text.includes('erinyes')) assert.deepEqual(names,['longsword','longbow'])
          else if(text.includes('merrow')) assert.deepEqual(names,edition==='2014'?['claws','harpoon']:['bite','claw','harpoon'])
          else assert.deepEqual(names,printed.split('using ')[1].split(' in any')[0].split(/ and | or /))
          for(const k of slot){
            assert.ok(index.dependencies[row.id].includes(k))
            assert.ok(index.reverse[k].includes(row.id))
          }
        }
        const part=load(index.primary[key]).values[key]
        assert.equal(part.data.parent,row.data.parent)
        if(row.meleeSequence) assert(part.strike!.reach)
        else if(printed.includes('two melee attacks or two ranged attacks')) assert(part.strike!.reach&&!part.strike!.range)
        else if(row.humanoidOrHybrid) assert(part.strike!.forms!.includes('Hybrid'))
        else if(row.repeatForms) assert(text.includes(part.name.split(' ')[0].toLowerCase()))
        else assert(text.includes('erinyes')||text.includes(part.name.toLowerCase()))
        const distinct=printed.includes('can’t make both attacks against the same target')
        assert.equal(!!row.differentTargets,distinct)
        if(distinct&&step) assert.throws(()=>nextStrike(catalog,opened.state,series,{...base,action:key}),/SAME_TARGET/)
        const event={...base,form:row.humanoidOrHybrid||row.repeatForms?'Hybrid':undefined,target:distinct&&step?{...target,id:'other'}:target,action:key,energy:part.strike?.energyChoice?'Lightning' as const:undefined,ranged:part.strike!.reach?undefined:{threatened:false}}
        const pending=nextStrike(catalog,opened.state,series,event)
        assert.equal(pending.series,series)
        const done=nextStrike(catalog,opened.state,series,event,{attack:{edition,id:'series/'+step+'/attack',faces:[1]}})
        assert.equal(done.result.kind,'miss')
        series=done.series
        assert.equal(series.remaining.length,qty-step-1)
      }
      assert.throws(()=>nextStrike(catalog,opened.state,series,{...base,action:row.id}),/SERIES/)
      witnesses.set(action,{family:'series',positive:['printed-length','pending-preserves-series','miss-consumes-slot'],
        negative:['reject-after-exhaustion'],expected:qty})
      multi++
    }
    if(!row.strike) continue
    const text=corpus.lines.slice(...row.span).join(' ').replaceAll('- ','')
    const [header,printed]=text.replace(', ranged 150/600',', range 150/600').split(' Hit: ')
    const choice=printed.includes('djinni’s choice')
    assert.equal(!!row.strike.energyChoice,choice)
    assert.equal(!!row.strike.rangedDamage,printed.includes(' in melee or '))
    const negate=printed.includes('Constitution saving throw or take')
    const poison=negate||printed.includes('Constitution saving throw, taking')
    assert.equal(!!row.strike.spellAttack,header.includes(' Spell Attack: '))
    assert.equal(!!row.strike.ignite,printed.includes('flammable object'))
    const versatile=printed.includes('if used with two hands')
    assert.equal(!!row.strike.twoHanded,versatile)
    assert.equal(!!row.strike.underwaterFire,printed.includes('Being underwater'))
    assert.equal(!!row.strike.momentum,printed.includes('the pirate has Advantage'))
    const enlarged=printed.endsWith('while enlarged.')
    const smaller=printed.endsWith('in Small or Medium form.')
    assert.equal(row.strike.formDamage?.when,enlarged?'enlarged':smaller?'smallerForm':undefined)
    const single=enlarged||smaller?printed.split(', or ')[0]+'.':printed.includes('the pirate has Advantage')?printed.split(', and the pirate')[0]+'.':versatile?printed.split(', or ')[0]+(printed.includes(', plus ')?' plus '+printed.split(', plus ')[1]:'.'):printed
    const timed=printed.includes(' next turn.')||printed.includes('next turn has Advantage')
    assert.equal(!!row.strike.timed,timed)
    const moving=printed.includes('straight toward')&&!printed.includes('pulls the target')
    const force=/ (pulls|pushes) the target (up to )?(\d+) feet/.exec(printed)
    assert.equal(!!row.strike.displacement,printed.includes('Strength contest')||printed.includes('away from the dragon turtle')||!!force||printed.includes('pushed up to 15 feet straight away'))
    if(force){
      assert.equal(row.strike.displacement!.feet,Number(force[3]))
      assert.equal(row.strike.displacement!.pull,force[1]==='pulls')
      assert.equal(row.strike.displacement!.fixed,!force[2])
    }
    assert.equal(!!row.strike.charge&&!row.strike.charge.legacy,moving)
    const riderDC=/DC (\d+) Constitution saving throw or (?:be|become) poisoned/.exec(printed)
    assert.equal(row.strike.poisonRider?.dc,riderDC?Number(riderDC[1]):undefined)
    const hit=printed.includes('lycanthropy')?printed.split('. If the target')[0]+'.':riderDC?printed.split(/, and the target must|\. The target must/)[0]+'.':choice?printed.replace(' or thunder damage (djinni’s choice)',' damage'):
      printed.includes(' in melee or ')?printed.split(' in melee or ')[0]+'.':moving&&printed.includes(', or ')?printed.split(', or ')[0]+'.':timed?printed.split(/, and the next attack roll|, and the target|\. If the target is a creature, /)[0]+'.':poison?printed.split(/, and the target must (?:make|succeed)|\. The target must make/)[0]+'.':single
    assert.equal(!!row.strike.venom,poison)
    const [dc,average,nDice,die]=poison?printed.split('DC ')[1].match(/\d+/g)!.map(Number):[0,0,0,0]
    const extra=riderDC?{poisonSave:{id:'a/poison-save',edition,faces:[1]}}:poison?{poisonSave:{id:'a/poison-save',edition,faces:[dc-1]},
      poisonDamage:{id:'a/poison-damage',edition,faces:Array(nDice).fill(die)}}:{}
    if(poison) assert.equal(average,Math.floor(nDice*(die+1)/2))
    const reach=parseInt(header.split('reach ')[1])||0
    const [normal,long=normal]=(header.replace(' ft./','/').split('range ')[1]??'0').split(' ')[0].split('/').map(Number)
    if(normal) ranged++
    if(normal&&reach) dual++
    assert.equal(row.strike.reach,reach)
    assert.deepEqual(row.strike.range,normal?{normal,long}:undefined)
    const bonus=Number(header.split(': ')[1].split(/[ ,]/)[0].replace('−','-'))
    const form=header.includes('Form Only)')?header.split('. ')[0].split('(')[1]?.split(' ')[0]:undefined
    assert.equal(!!row.strike.excludesOwnGrapple,header.includes("not grappled by the crocodile"))
    const prone=header.includes('one prone creature.')
    assert.equal(!!row.strike.requiresProne,prone)
    const victim=prone?{...target,status:conditions(catalog,[row.strike.requiresProne!])}:target
    const intent={...base,enlarged:false,formSize:'Large',energy:choice?'Lightning' as const:undefined,target:victim,form,ranged:reach||!normal?undefined:{threatened:false},attacker:String(row.data.parent),action,context:{...context,distance:header.includes('in the swarm’s space')?0:reach||normal}}
    assert.equal(!!row.strike.advantageAgainstWounded,header.includes('doesn’t have all its Hit Points'))
    assert.equal(!!row.strike.openingRound,header.includes('first round of each combat'))
    assert.equal(!!row.strike.advantageOnHold,header.includes('Grappled by the '))
    if(row.strike.openingRound||row.strike.advantageOnHold){
      const hold=row.strike.advantageOnHold
      const eligible=hold?{...intent,heldByAttacker:true,target:{...target,status:conditions(catalog,[hold])}}:
        {...intent,round:1}
      const attack={edition,id:'a/attack',faces:[1,15]}
      assert.equal(strike(catalog,eligible,{attack}).kind,'damage')
      if(header.includes('by the mimic')){
        const damage=[4,2].map((n,i)=>({edition,id:'a/damage/'+i,faces:Array(n).fill(8)}))
        const crit=strike(catalog,eligible,{attack:{...attack,faces:[1,20]},damage})
        assert.equal(crit.kind,'hit')
        assert.deepEqual(crit.components.map(c=>c.value),[35,16])
      }
      assert.throws(()=>strike(catalog,intent,{attack}))
      if(hold) assert.throws(()=>strike(catalog,{...eligible,heldByAttacker:false},{attack}))
      else assert.throws(()=>strike(catalog,{...intent,round:0}))
    }
    if(row.strike.advantageAgainstWounded){
      wounded++
      const injured={...intent,target:{...target,health:{...health,hp:999,temporary:10}}}
      const proof={edition,id:'a/attack',faces:[1,15]}
      assert.notEqual(strike(catalog,injured,{attack:proof}).kind,'miss')
      assert.equal(strike(catalog,{...injured,disadvantage:true},{attack:{...proof,faces:[1]}}).kind,'miss')
      assert.throws(()=>strike(catalog,intent,{attack:proof}))
    }
    if(!versatile) assert.throws(()=>strike(catalog,{...intent,twoHanded:true}),/GRIP/)
    else if(normal) assert.throws(()=>strike(catalog,{...intent,twoHanded:true,ranged:{threatened:false}}),/GRIP/)
    if(prone) assert.throws(()=>strike(catalog,{...intent,target}),/TARGET_PRONE/)
    if(form){
      assert.throws(()=>strike(catalog,{...intent,form:undefined}),/FORM/)
      assert.throws(()=>strike(catalog,{...intent,form:'Other'}),/FORM/)
      if(header.includes(' or Hybrid Form Only')) assert.equal(strike(catalog,{...intent,form:'Hybrid'}).kind,'attack')
    }
    const swarm=hit.includes('if the swarm')
    assert.equal(!!row.strike.diminished,swarm)
    if(swarm){
      if(header.includes('swarm’s space')) assert.throws(()=>strike(catalog,{...intent,context:{...context,distance:1}}),/TARGET/)
      const reduced=hit.split(/, or |—or /)[1].split(' if the swarm')[0]
      const [n,sides,bonus=0]=reduced.split('(')[1].match(/\d+/g)!.map(Number)
      const actor={...health,hp:500,maximum:1001,temporary:200}
      assert.throws(()=>strike(catalog,{...intent,attackerHealth:undefined}),/SWARM_HEALTH/)
      for(const critical of [false,true]){
        const count=n*(critical?2:1)
        const attack={edition,id:'a/attack',faces:[critical?20:15]}
        const damage=[{id:'a/damage/0',edition,faces:Array(count).fill(sides)}]
        if(hit.includes('—plus')) damage.push({id:'a/damage/1',edition,faces:Array(critical?6:3).fill(6)})
        const hitResult=strike(catalog,{...intent,attackerHealth:actor},{attack,damage,...extra})
        assert.equal(hitResult.kind,'hit')
        assert.equal(hitResult.amount,nDice*die+count*sides+bonus+(damage.length>1?(critical?36:18):0))
        assert.equal(hitResult.health!.hp,1000-hitResult.amount)
      }
    }
    const primary=swarm?hit.split(/, or |—or /)[0]+(hit.includes('—plus')?' plus '+hit.split('—plus ')[1]:hit.slice(hit.indexOf('.'))):hit
    const conditional=/, (?:plus|or) .+ if (?:the chimera had Advantage|the attack roll had Advantage|the target is Bloodied)/.test(primary)
    assert.equal(Boolean(row.strike.alternateDamage),conditional)
    const [main,rider]=(conditional?primary.split(', ')[0]+'.':primary).slice(0,-1).replace('damage, and the target has the Grappled condition','damage. The target has the Grappled condition').replace('damage, and the target is grappled','damage. The target is grappled').split('. ')
    const triple=printed.includes("rolls damage dice three times")
    assert.equal(!!row.strike.tripleCritical,triple)
    const parts=main.replace(/—or .*?—plus /,' plus ').split(' plus ')
    if(edition==='2014'&&hit.includes('escape DC')){
      grips++
      const hold=row.strike.grapple!
      assert.equal(hold.dc,parseInt(hit.split('escape DC ')[1]))
      assert.equal(hold.parts,hit.includes('ten tentacles')?10:hit.includes('has two')?2:1)
      assert.equal(hold.max,hit.includes('Medium or smaller')?'Medium':hit.includes('Large or smaller')?'Large':'Gargantuan')
      assert.equal(!!hold.restrained,hit.includes('restrained'))
    }else if(rider?.includes('Grappled')){
      grips++
      const hold=row.strike.grapple!
      assert.equal(!!hold.escapeDisadvantage,hit.includes('escape this grapple have Disadvantage'))
      assert.equal(hold.max,rider.startsWith('The target')?'Gargantuan':rider.split(' ')[5])
      assert.equal(hold.dc,parseInt(rider.split('escape DC ')[1]))
      assert.equal(!!hold.restrained,hit.includes('Restrained'))
      assert.equal(hold.parts,rider.includes('one of ten')?10:rider.includes('one of four')?4:rider.includes('one of two')?2:1)
    }else if(rider&&!printed.includes('Strength contest')&&!triple&&!row.strike.underwaterFire&&!row.strike.ignite&&(!force||rider.includes('Prone'))){
      knockdowns++
      assert.ok(row.strike.prone)
      if(row.strike.prone.kind==='size') assert.equal(row.strike.prone.max,rider.split(' or smaller')[0].split(' ').at(-1))
      else assert.equal(row.strike.prone.dc,parseInt(rider.split('DC ')[1]))
    }else assert.equal(row.strike.prone,undefined)
    assert.equal(parts.length,row.strike.components.length)
    if(!normal&&!rider){
      if(parts.length===1) simple++
      else paired++
    }
    const evidence=(face:number)=>({edition,id:'a/attack',faces:prone?[face,1]:[face]})
    if(choice){
      assert.throws(()=>strike(catalog,{...intent,energy:undefined}),/ENERGY_CHOICE/)
      const thunder=strike(catalog,{...intent,energy:'Thunder'},{attack:evidence(15),damage:[
        {edition,id:'a/damage/0',faces:[6,6]},{edition,id:'a/damage/1',faces:[6]}]})
      assert.equal(thunder.kind,'hit')
      assert.equal(thunder.components[1].damage,'Thunder')
      assert.equal(thunder.amount,23)
    }
    assert.equal(strike(catalog,intent).kind,'attack')
    const block=load(index.primary[intent.attacker]).values[intent.attacker]
    if(block.creature?.traits.bright){
      assert.throws(()=>strike(catalog,{...intent,bright:undefined}),/CONTEXT/)
      const light=strike(catalog,{...intent,bright:true,sunlight:false})
      assert(light.kind==='attack'&&'select' in light.roll)
      assert.equal(light.roll.select,'lower')
    }
    if(block.creature?.traits.sun){
      const inSun=strike(catalog,{...intent,sunlight:true})
      assert.equal(inSun.kind,'attack')
      assert('select' in inSun.roll)
      assert.equal(inSun.roll.select,'lower')
    }
    assert.throws(()=>strike(catalog,{...intent,attacker:'wrong'}),/BINDING/)
    assert.throws(()=>strike(catalog,{...intent,context:{...context,distance:(reach||long)+1}}),/TARGET/)
    assert.equal(strike(catalog,intent,{attack:evidence(1)}).kind,'miss')
    if(normal){
      const shot={...intent,ranged:{threatened:false}}
      const attempt=(distance:number,threatened=false)=>strike(catalog,
        {...shot,ranged:{threatened},context:{...context,distance}})
      assert.throws(()=>attempt(long+1),/TARGET/)
      const check=(feet:number,threat:boolean,qty:number)=>{
        const res=attempt(feet,threat)
        assert.equal(res.kind,'attack')
        assert.equal((res.roll as {quantity:number}).quantity,qty)
      }
      check(normal,false,1)
      check(normal,true,2)
      if(long>normal) check(long,false,2)
      if(!reach) assert.throws(()=>strike(catalog,{...intent,ranged:undefined}),/MODE/)
    }else assert.throws(()=>strike(catalog,{...intent,ranged:{threatened:false}}),/MODE/)
    for(const face of [15,20]){
      const attack=evidence(face)
      const damage:(typeof attack)[]=[]
      const expected=[]
      for(const part of parts){
        const body=part.split('(')[1]?.split(')')[0]
        const type=part.split(' ').at(-2)!.toLowerCase()
        let raw=parseInt(part)
        if(body){
          const [count,sides,delta]=body.match(/\d+/g)!.map(Number)
          const quantity=face===20?count*(triple?3:2):count
          damage.push({id:'a/damage/'+damage.length,edition,faces:Array(quantity).fill(sides)})
          const modifier=(delta??0)*(/[−–-]/.test(body)?-1:1)
          raw=quantity*sides+modifier
        }
        expected.push({type,raw})
      }
      if(damage.length) assert.equal(strike(catalog,intent,{attack}).kind,'damage')
      if(enlarged||smaller){
        const body=printed.split(', or ')[1].split('(')[1]
        const [n,die,bonus]=body.match(/\d+/g)!.map(Number)
        const qty=n*(face===20?2:1)
        const variant={...intent,enlarged:true,formSize:'Small'}
        assert.throws(()=>strike(catalog,{...variant,enlarged:undefined,formSize:undefined},{attack}),/FORM_CONTEXT/)
        const res=strike(catalog,variant,{attack,damage:[{...damage[0],faces:Array(qty).fill(die)}]})
        assert.equal(res.kind,'hit')
        assert.equal(res.amount,qty*die+bonus)
      }
      if(versatile){
        const [n,die,bonus=0]=printed.split(', or ')[1].split('(')[1].match(/\d+/g)!.map(Number)
        const qty=face===20?2*n:n
        const both=strike(catalog,{...intent,twoHanded:true},{attack,damage:[
          {...damage[0],faces:Array(qty).fill(die)},...damage.slice(1)]})
        assert.equal(both.kind,'hit')
        assert.deepEqual(both.components.map(c=>c.value),[qty*die+bonus,...expected.slice(1).map(c=>c.raw)])
      }
      if(poison){
        assert.throws(()=>strike(catalog,intent,{attack,damage,...extra,
          poisonSave:{id:'wrong',edition,faces:[dc]}}),/ROLL_BINDING/)
        if(header.includes('Sting (Bite in Beast Form)')){
          const bite=strike(catalog,{...intent,form:'Beast'},{attack,damage,...extra})
          assert.equal(bite.kind,'hit')
          assert.equal(bite.components[1].value,18)
        }
        const saved=strike(catalog,intent,{attack,damage,...extra,
          poisonSave:{id:'a/poison-save',edition,faces:[dc]},
          poisonDamage:negate?undefined:{id:'a/poison-damage',edition,faces:[1,...Array(nDice-1).fill(die)]}})
        assert.equal(saved.kind,'hit')
        if(negate) assert.equal(saved.components.length,1)
        else assert.equal(saved.components.at(-1)!.value,Math.floor((1+(nDice-1)*die)/2))
        expected.push({type:'poison',raw:nDice*die})
      }
      const result=strike(catalog,intent,{attack,damage,...extra})
      assert.equal(result.kind,'hit')
      assert.equal(result.roll.total,face+bonus)
      assert.equal(result.roll.critical,face===20)
      assert.deepEqual(result.components.map(c=>({type:c.damage.toLowerCase(),raw:c.value})),expected)
      if(face===15) maxima.set(action,expected.reduce((n,c)=>n+c.raw,0))
      assert.equal(result.health!.hp,1000-expected.reduce((n,c)=>n+c.raw,0))
    }
    witnesses.set(action,{family:'strike',positive:['miss','normal-components-and-hp','critical-components-and-hp'],
      negative:['wrong-attacker','beyond-range'],expected:maxima.get(action)!})
  }
  assert.deepEqual([simple,paired],edition==='2014'?[328,45]:[161,98])
  assert.deepEqual([multi,ranged,dual,knockdowns,grips],edition==='2014'?[108,53,18,10,17]:[106,63,16,36,26])
  assert.equal(wounded,edition==='2014'?0:4)
  return {counts:{simple,paired,multi,ranged,dual,knockdowns,grips},maxima,witnesses}
}

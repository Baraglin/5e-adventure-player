import {hearStatement,discover,evasiveAction,reveal,traverse} from '../../src/domain/srd/traverse.ts'
import {deathThroes,clearDust,deathBurst} from '../../src/domain/srd/area.ts'
import assert from 'node:assert/strict'
import {splashWater,douseElemental,contactHeat,burnObject,extinguish,heartProfile,damageHeart,mummyReturn,rebuildBody,timedReturn,preventReturn,planarRestoration,nextAttack,powerWord,locomotion,recoverPools,Transition,project} from '../../src/domain/srd/effects.ts'
import {opportunity} from '../../src/domain/srd/combat.ts'
import {type CombatSuite,attackFixture} from './combatSuite.ts'

export function verifyTraits({c,lines,verified,cases,fixture}:CombatSuite){
  const {boost,vitality,proofLife,dying,word,kill,index,edition,modern,get,spell,cond,base,before,sight,cmd,b,a,run,advance,next,permanent}=fixture
  const {defenses,source,move}=attackFixture()
  for(const id of index.category.creaturePart){
    const row=get(id)
    if(row.trait){
      const creature=structuredClone(base)
      creature.units.a.statblock=String(row.data.parent)
      const segment={kind:'segment' as const,destination:[5,0,0] as const,feet:5,difficult:false}
      if(row.trait.kind==='awareness'){
        const event={statement:'s1',audible:true,lie:true}
        const heard=hearStatement(c,creature,0,'a',event)
        assert.deepEqual(heard.units.a.detectedLies,['s1'])
        assert(!heard.units.b.detectedLies)
        assert.deepEqual(hearStatement(c,heard,1,'a',event).units.a.detectedLies,['s1'])
        for(const ignored of [{...event,lie:false},{...event,audible:false}])
          assert(!hearStatement(c,creature,0,'a',ignored).units.a.detectedLies)
        assert(!hearStatement(c,base,0,'a',event).units.a.detectedLies)
        const deaf=structuredClone(creature)
        deaf.units.a.effects.push({...permanent,kind:'condition',id:cond('Deafened')})
        assert(!hearStatement(c,deaf,0,'a',event).units.a.detectedLies)
        verified.set(id,'hearStatement')
        cases.set(id,{family:'hearStatement',positive:['detect-lie', 'deduplicate'],negative:['truth', 'inaudible', 'deafened'],expected:['s1']})
      }
      if(!modern&&row.trait.kind==='evasive'){
        const hide={kind:'Hide',light:'dim',appropriate:true,observers:[{id:'b',passive:10,clear:false}],
          fearVisible:false,advantage:false,disadvantage:false} as const
        const action=(kind:'Dash'|'Disengage')=>evasiveAction(c,creature,0,'a',{kind})
        if(row.name==='Shadow Stealth'){
          assert.throws(()=>action('Disengage'),/EVASIVE_ACTION/)
          assert.throws(()=>evasiveAction(c,creature,0,'a',{...hide,light:'bright'}),/CONCEALMENT/)
        }else assert(action('Disengage').frame?.battle.disengaged)
        if(row.name==='Cunning Action') assert.deepEqual(action('Dash').frame?.battle.dashes,[30])
        else assert.throws(()=>action('Dash'),/EVASIVE_ACTION/)
        const use=(clear=false,passive=10)=>evasiveAction(c,creature,0,'a',{...hide,observers:[{id:'b',clear,passive}]},
          {id:'event/0/hide',edition,faces:[20]}).frame!
        const hidden=use()
        const total=hidden.units.a.concealed!.total
        assert(!hidden.battle.bonus&&!project(c,hidden,'a').status.has('Invisible'))
        assert(!use(true).units.a.concealed&&!use(false,total).units.a.concealed)
        assert(discover(c,hidden,1,'a',{kind:'search',observer:'b',total}).units.a.concealed)
        assert(!discover(c,hidden,1,'a',{kind:'search',observer:'b',total:total+1}).units.a.concealed)
        assert(!discover(c,hidden,1,'a',{kind:'noise'}).units.a.concealed)
        const attack=new Transition(c,hidden,1)
        nextAttack(attack.get('a'),attack.get('b'),'b')
        assert(!attack.get('a').concealed)
        verified.set(id,'evasiveAction')
        cases.set(id,{family:'evasiveAction',positive:['conceal', 'search-tie'],negative:['clear-view', 'noise'],expected:total})
      }
      if(modern&&row.trait.kind==='evasive'){
        const hide={kind:'Hide',light:'dim',outOfSight:true,cover:'total',fearVisible:false,advantage:false,disadvantage:false} as const
        const action=(kind:'Dash'|'Disengage')=>evasiveAction(c,creature,0,'a',{kind})
        const shadow=row.name==='Shadow Stealth'
        if(shadow){
          assert.throws(()=>action('Disengage'),/EVASIVE_ACTION/)
          assert.throws(()=>evasiveAction(c,creature,0,'a',{...hide,light:'bright'}),/CONCEALMENT/)
        }else assert(action('Disengage').frame?.battle.disengaged)
        if(row.name==='Cunning Action') assert.deepEqual(action('Dash').frame?.battle.dashes,[30])
        else assert.throws(()=>action('Dash'),/EVASIVE_ACTION/)
        assert.throws(()=>evasiveAction(c,creature,0,'a',{...hide,outOfSight:false}),/CONCEALMENT/)
        const request=evasiveAction(c,creature,0,'a',hide)
        assert(request.kind==='roll')
        const use=(face:number)=>evasiveAction(c,creature,0,'a',hide,{id:'event/0/hide',edition,faces:[face]})
        const fail=use(1)
        assert(fail.kind==='resolved'&&!fail.frame.units.a.hidden&&!fail.frame.battle.bonus)
        const success=use(20)
        assert(success.kind==='resolved')
        const hidden=success.frame
        const dc=hidden.units.a.hidden!.dc
        assert(dc>=20&&project(c,hidden,'a').status.has('Invisible'))
        assert(!hidden.battle.bonus&&hidden.battle.action)
        assert.throws(()=>evasiveAction(c,hidden,1,'a',hide),/ACTION/)
        for(const total of [dc-1,dc]){
          const seen=reveal(c,hidden,1,'a',{kind:'search',enemy:true,total})
          assert.equal(project(c,seen,'a').status.has('Invisible'),total<dc)
        }
        for(const aboveWhisper of [false,true]){
          const heard=reveal(c,hidden,1,'a',{kind:'noise',aboveWhisper})
          assert.equal(project(c,heard,'a').status.has('Invisible'),!aboveWhisper)
        }
        const attack=new Transition(c,hidden,1)
        nextAttack(attack.get('a'),attack.get('b'),'b')
        assert(!attack.view('a').status.has('Invisible'))
        assert(!creature.units.a.hidden)
        verified.set(id,'evasiveAction')
        cases.set(id,{family:'evasiveAction',positive:['hide-20'],negative:['hide-1', 'reused-bonus'],expected:{invisible:true}})
      }
      if(row.trait.kind==='rush'){
        const block=creature.units.a.statblock
        const name=get(block).name
        const swim=row.name==='Bubble Dash'
        const feet=swim?20:name==='Troll'?15:name==='Xorn'?20:30
        const bonus=name!=='Seahorse'
        creature.units.b.position=[100,0,0]
        creature.units.a.speed=name==='Xorn'?20:30
        creature.battle.spent=7
        const rush=swim?{mode:'swim',underwater:true} as const:
          {mode:name==='Xorn'?'burrow':'walk',hostile:true,enemy:'b',perception:name==='Xorn'?'sensed':'visible'} as const
        const move=(n:number)=>({...segment,rush,feet:n,destination:[n,0,0] as const})
        const snapshot=structuredClone(creature)
        if(rush.mode==='swim'){
          const invalid=structuredClone(move(feet))
          Object.assign(invalid.rush,{underwater:false})
          assert.throws(()=>locomotion(c,creature,0,'a',invalid),/UNDERWATER/)
        }else{
          const invalid=structuredClone(move(feet))
          Object.assign(invalid.rush,{hostile:false})
          assert.throws(()=>locomotion(c,creature,0,'a',invalid),/ENEMY/)
          if(modern) assert.throws(()=>locomotion(c,creature,0,'a',{...move(feet),destination:[5,5,0]}),/DIRECTION/)
        }
        const result=locomotion(c,creature,0,'a',move(feet))
        assert.equal(result.battle.spent,7)
        assert.equal(result.battle.bonus,!bonus)
        assert.equal(result.battle.action,bonus)
        assert.deepEqual(result.units.a.position,[feet,0,0])
        assert.throws(()=>locomotion(c,creature,0,'a',move(feet+1)),/MOVEMENT/)
        assert.throws(()=>locomotion(c,creature,0,'a',{...move(feet),difficult:true}),/MOVEMENT/)
        assert.deepEqual(creature,snapshot)
        assert.throws(()=>locomotion(c,result,1,'a',{...move(5),destination:[feet+5,0,0]}),/ACTION/)
        if(swim){
          const observer={actor:'b',speed:30,incapacitated:false}
          const crossing={mover:'a',leavesReach:true,visible:true,hostile:true,cause:bonus?'bonus':'action'} as const
          assert(!opportunity(c,result.battle,observer,{...crossing,bubbleDashStatblock:block}))
          assert(opportunity(c,result.battle,observer,crossing))
        }else assert.throws(()=>locomotion(c,creature,0,'a',{...move(feet),destination:[-feet,0,0]}),/DIRECTION/)
        verified.set(id,'locomotion')
        cases.set(id,{family:'locomotion',positive:['movement-limit'],negative:['excess-distance', 'difficult-terrain'],expected:feet})
      }
      if(row.trait.kind==='incorporeal'){
        const enter={...segment,objectPassage:'inside' as const}
        assert.throws(()=>locomotion(c,base,0,'a',enter),/PHASE/)
        const inside=locomotion(c,creature,0,'a',enter)
        assert.equal(inside.battle.spent,10)
        assert.deepEqual(new Transition(c,inside,1).phaseRequest(),
          {edition,id:'event/1/phase',quantity:1,sides:10,average:5})
        assert.throws(()=>advance(inside,1,true),/PHASE_DAMAGE/)
        const exit=locomotion(c,inside,1,'a',{...segment,destination:[10,0,0],objectPassage:'through'})
        assert.equal(advance(exit,1,true).units.a.health.hp,30)
        for(const roll of ['average' as const,{edition,id:'event/1/phase',faces:[8]}]){
          const turn=new Transition(c,inside,1)
          turn.advance(1,true,undefined,[],undefined,{phase:{roll,
            defenses:{resistant:false,immune:false,vulnerable:false}}})
          assert.equal(turn.get('a').health.hp,roll==='average'?25:22)
        }
        creature.units.a.size='Medium'
        creature.units.b.size='Medium'
        const occupiedBy={id:'b',stop:false,relation:'hostile' as const}
        assert.equal(locomotion(c,creature,0,'a',{...segment,occupiedBy}).battle.spent,10)
        cases.set(id,{family:'incorporeal',positive:['enter', 'exit', 'phase-damage'],negative:['missing-roll', 'ordinary-actor'],expected:{average:5,sides:10}})
      }
      if(row.trait.kind==='relentless'){
        const limit=new Map([['Boar',7],['Giant Boar',10],['Wereboar',14]]).get(get(String(row.data.parent)).name)!
        assert.equal(row.trait.threshold,limit)
        creature.units.a.health.hp=limit
        const tx=new Transition(c,creature,0)
        tx.hit('a',limit,true)
        assert.equal(tx.get('a').health.hp,1)
        assert.equal(tx.get('a').relentlessSpent,true)
        for(const rest of ['short','long'] as const){
          const recovered=recoverPools(c,tx.frame,tx.frame.revision,'a',rest)
          const next=new Transition(c,recovered,recovered.revision)
          next.hit('a',1,false)
          assert.equal(next.get('a').health.hp,1)
        }
        tx.hit('a',1,false)
        assert.equal(tx.get('a').health.hp,0)
        const heavy=new Transition(c,creature,0)
        heavy.hit('a',limit+1,false)
        assert.equal(heavy.get('a').health.hp,0)
        assert.equal(heavy.get('a').relentlessSpent,undefined)
        cases.set(id,{family:'relentless',positive:['threshold','short-rest','long-rest'],negative:['spent','over-threshold'],expected:limit})
      }
      if(row.trait.kind==='regeneration'){
        const text=lines.slice(...row.span).join(' ').toLowerCase()
        const amount=Number(text.split('regains ')[1].split(' ')[0])
        const vampire=text.includes('holy water')
        const environment=vampire?{vampire:{sunlight:false,runningWater:false}}:{}
        const start=advance(creature,0,true)
        const activate=(type:'Cold'|'Fire'|'Acid'|'Radiant',damage=5,holyWater=false)=>{
          const turn=new Transition(c,start,1)
          turn.hit('a',damage,false,undefined,undefined,{types:[type],holyWater})
          turn.advance(1,true,undefined,[],undefined,environment)
          return turn.frame
        }
        assert.equal(activate('Cold').units.a.health.hp,25+amount)
        const blocked=new Transition(c,start,1)
        blocked.add('a',{kind:'noHealing',owner:'b',source:spell('Chill Touch').id,until:{kind:'time',at:10}})
        blocked.hit('a',5,false,undefined,undefined,{types:['Cold']})
        blocked.advance(1,true,undefined,[],undefined,environment)
        assert.equal(blocked.get('a').health.hp,25)
        cases.set(id,{family:'regeneration',positive:['turn-start'],negative:['healing-blocked'],expected:amount})
        if(text.includes('acid or fire')){
          const dilemma=word(100)
          dilemma.units.b.statblock=creature.units.a.statblock
          const cast=cmd('Power Word Kill')
          const pending=powerWord(c,dilemma,0,sight,cast,'b',kill)
          assert.equal(pending.kind,'adjudication')
          assert.equal(pending.trait,id)
          assert.equal(dilemma.units.a.resources.spent.spell[8],0)
          const settle=(priority:'regeneration'|'instantDeath',request=pending.request)=>
            powerWord(c,dilemma,0,sight,cast,'b',{...kill,ruling:{priority,request}})
          assert.throws(()=>settle('instantDeath','wrong'),/RULING_BINDING/)
          for(const priority of pending.choices){
            const result=settle(priority)
            assert.equal(result.kind,'resolved')
            assert.equal(result.frame.units.b.health.hp,priority==='instantDeath'?0:100)
            assert.equal(result.frame.units.a.resources.spent.spell[8],1)
          }
          for(const d of ['Acid','Fire'] as const){
            assert.equal(activate(d).units.a.health.hp,25)
            assert.equal(activate(d,30).units.a.health.status,'dead')
            assert.equal(next(activate(d)).units.a.health.hp,25+amount)
          }
          assert.equal(activate('Cold',30).units.a.health.hp,amount)
          const prevented=new Transition(c,start,1)
          prevented.add('a',{kind:'noHealing',owner:'b',source:spell('Chill Touch').id,until:{kind:'time',at:10}})
          prevented.hit('a',30,false,undefined,undefined,{types:['Cold']})
          prevented.advance(1,true)
          assert.equal(prevented.get('a').health.status,'dead')
          assert.equal(prevented.get('a').diedAt,1)
        }else if(vampire){
          assert.throws(()=>advance(start,1,true),/VAMPIRE_ENVIRONMENT/)
          assert.equal(activate('Radiant').units.a.health.hp,25)
          assert.equal(activate('Cold',5,true).units.a.health.hp,25)
          for(const sunlight of [true,false]){
            const turn=new Transition(c,start,1)
            turn.advance(1,true,undefined,[],undefined,{vampire:{sunlight,runningWater:!sunlight}})
            assert.equal(turn.get('a').health.hp,30)
          }
        }else assert.equal(activate('Fire').units.a.health.hp,25+amount)
      }
      if(row.trait.kind==='swarm'){
        creature.units.a.size='Medium'
        creature.units.b.size='Medium'
        creature.units.b.position=[5,0,0]
        const occupiedBy={id:'b',relation:'hostile' as const,stop:true}
        const opening={member:row.trait.member,admitsTiny:true}
        const share=locomotion(c,creature,0,'a',{...segment,opening,occupiedBy})
        assert.deepEqual(share.units.a.position,share.units.b.position)
        assert.throws(()=>locomotion(c,creature,0,'a',{...segment,opening:{...opening,admitsTiny:false}}),/OPENING/)
        const swarmed=structuredClone(creature)
        swarmed.units.b.statblock=creature.units.a.statblock
        delete swarmed.units.a.statblock
        assert.equal(locomotion(c,swarmed,0,'a',{...segment,occupiedBy}).battle.spent,10)
        delete swarmed.units.b.statblock
        assert.throws(()=>locomotion(c,swarmed,0,'a',{...segment,occupiedBy}),/OCCUPIED/)
        assert.equal(run(creature,'Heal',[a]).units.a.health.hp,30)
        assert.equal(boost('False Life',{...vitality,proof:proofLife},creature,3).units.a.health.temporary,0)
        cases.set(id,{family:'swarm',positive:['share-space'],negative:['narrow-opening', 'temporary-hp'],expected:{temporary:0}})
      }
      if(row.trait.kind==='ice'){
        for(const frozen of ['ice','snow'] as const){
          assert.equal(locomotion(c,creature,0,'a',{...segment,frozen}).battle.spent,5)
          assert.equal(locomotion(c,base,0,'a',{...segment,frozen}).battle.spent,10)
        }
        const check={dc:15,training:null,jack:false,reliable:false,advantage:false,disadvantage:false,fearVisible:false}
        const up=traverse(c,creature,0,'a',{...segment,mode:'Climbing',specialSpeed:30,
          requiresAdhesion:false,check,frozen:'ice'})
        assert.equal(up.kind,'moved')
        assert.equal(up.frame.battle.spent,5)
      }
      if(row.trait.kind==='amorphous'){
        assert.equal(locomotion(c,creature,0,'a',{...segment,narrowInches:1}).battle.spent,5)
        assert.throws(()=>locomotion(c,creature,0,'a',{...segment,narrowInches:0.99}),/CLEARANCE/)
      }
      if(row.trait.kind==='web'){
        const web={...segment,web:'blocked' as const}
        assert.throws(()=>locomotion(c,base,0,'a',web),/WEB/)
        assert.equal(locomotion(c,creature,0,'a',web).battle.spent,5)
      }
      if(row.trait.kind==='bloodied'&&row.trait.scope==='attackSave'){
        const tx=new Transition(c,dying,0)
        tx.get('b').statblock=String(row.data.parent)
        tx.advance(0,true,undefined,[],{die:{edition,id:'event/0/death',faces:[1,20]}})
        assert.equal(tx.get('b').health.hp,1)
      }
      if(row.trait.kind==='freeze'){
        const tx=new Transition(c,creature,0)
        tx.hit('a',1,false,undefined,undefined,{types:['Fire']})
        assert.equal(tx.view('a').speed,30)
        for(let i=0;i<2;i++){
          tx.hit('a',1,false,undefined,undefined,{types:['Cold']})
          assert.equal(tx.view('a').speed,10)
        }
        const again=next(tx.frame)
        assert.equal(project(c,again,'a').speed,10)
        assert.equal(project(c,advance(again,0,true),'a').speed,30)
        verified.set(id,'hit')
        cases.set(id,{family:'freeze',positive:['cold', 'expiration'],negative:['fire'],expected:{speed:10}})
      }
      if(row.trait.kind==='hellish'||row.trait.kind==='undeadReturn'){
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        if(row.trait.kind==='hellish'){
          const cause={kind:'hellish',inNineHells:true,killerBless:null} as const
          const key=spell('Bless').id
          for(const input of [{...cause,inNineHells:false},{...cause,killerBless:key}]){
            const result=timedReturn(c,f,1,'b',input)
            assert(result.kind==='prevented')
            assert.equal(advance(result.frame,f.time+864000).units.b.health.status,'dead')
          }
          assert.equal(timedReturn(c,f,1,'b',cause).request?.sides,10)
          const scheduled=timedReturn(c,f,1,'b',cause,{edition,id:'event/1/return/b',faces:[10]})
          assert(scheduled.kind==='scheduled')
          const before=advance(scheduled.frame,f.time+863999)
          assert.equal(before.units.b.health.status,'dead')
          assert.equal(advance(before,f.time+864000).units.b.health.hp,start.units.b.health.maximum)
          assert.throws(()=>preventReturn(c,before,3,'b',{source:key,target:'remains'}),/PREVENTION/)
          const stopped=preventReturn(c,before,3,'b',{source:row.trait.water,target:'remains'})
          assert.equal(advance(stopped,f.time+864000).units.b.health.status,'dead')
          verified.set(id,'timedReturn')
          cases.set(id,{family:'timedReturn',positive:['deadline'],negative:['early', 'prevented'],expected:864000})
        }else{
          const at=f.time+86400
          const pending=mummyReturn(c,f,1,'b')
          assert.deepEqual(heartProfile(c,pending,'b'),{ac:17,hp:10,size:'Tiny'})
          const immune=damageHeart(c,pending,2,'b','Cold',100)
          assert.equal(immune.units.b.heartHP,10)
          const burnt=damageHeart(c,immune,3,'b','Fire',9)
          assert.equal(burnt.units.b.heartHP,1)
          const destroyed=damageHeart(c,burnt,4,'b','Fire',1)
          assert.equal(advance(destroyed,at).units.b.restoration?.kind,'prevented')
          const before=advance(burnt,at-1)
          assert.throws(()=>advance(before,at),/PLACEMENT/)
          const tr=new Transition(c,before,before.revision)
          tr.advance(at,false,undefined,[],undefined,{placements:new Map([['b',
            {anchor:'lair',location:'tomb',position:[30,0,0],unoccupied:true,inLair:true}]])})
          const restored=tr.frame.units.b.restoration
          assert(restored?.kind==='rebuilt')
          assert.equal(restored.body.health.hp,start.units.b.health.maximum)
          assert.equal(restored.body.at,at)
          verified.set(id,'mummyReturn')
          cases.set(id,{family:'mummyReturn',positive:['tomb-placement'],negative:['destroyed-anchor', 'missing-placement'],expected:at})
        }
      }
      if(row.trait.kind==='rebuild'){
        const start=structuredClone(base)
        const owner=get(String(row.data.parent))
        start.units.b.statblock=owner.id
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        const anchor=modern?'Far Realm':owner.name==='Lich'?'phylactery':'heart'
        const cause={anchor,intact:true} as const
        const faces=modern?[1,2,3,4,10]:anchor==='heart'?[]:[9]
        const proof={edition,id:'event/1/rebuild/b',faces}
        if(!modern){
          const stopped=rebuildBody(c,f,1,'b',{anchor:anchor as 'heart'|'phylactery',intact:false})
          assert(stopped.kind==='resolved'&&stopped.frame.units.b.restoration?.kind==='prevented')
        }
        if(faces.length) assert.equal(rebuildBody(c,f,1,'b',cause).request?.quantity,faces.length)
        assert.throws(()=>rebuildBody(c,f,1,'b',cause,{...proof,faces:[11]}))
        const pending=rebuildBody(c,f,1,'b',cause,faces.length?proof:undefined)
        assert(pending.kind==='resolved')
        const at=f.time+(modern?20:anchor==='heart'?1:9)*86400
        const before=advance(pending.frame,at-1)
        assert.throws(()=>advance(before,at),/PLACEMENT/)
        const place=(x:number)=>{
          const tr=new Transition(c,before,before.revision)
          const site={anchor,location:'crypt',position:[x,0,0],origin:[0,0,0],choice:'GM'} as const
          tr.advance(at,false,undefined,[],undefined,{placements:new Map([['b',site]])})
          return tr.frame.units.b.restoration
        }
        if(!modern) assert.throws(()=>place(6),/ANCHOR_RANGE/)
        const restored=place(modern?100:5)
        assert(restored?.kind==='rebuilt')
        assert.equal(restored.body.health.hp,start.units.b.health.maximum)
        assert.equal(restored.body.at,at)
        assert.equal(restored.body.statblock,owner.id)
        verified.set(id,'rebuildBody')
        cases.set(id,{family:'rebuildBody',positive:['restored-body'],negative:['invalid-roll', 'missing-placement'],expected:at})
      }
      if(row.trait.kind==='naga'){
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        const request=timedReturn(c,f,1,'b',{kind:'naga'})
        assert.deepEqual(request,{kind:'roll',request:{edition,id:'event/1/return/b',quantity:1,sides:6}})
        const schedule=(face:number)=>timedReturn(c,f,1,'b',{kind:'naga'},{edition,id:'event/1/return/b',faces:[face]})
        assert.throws(()=>schedule(7))
        for(const day of [1,6]){
          const pending=schedule(day)
          assert(pending.kind==='scheduled')
          const at=f.time+86400*day
          const before=advance(pending.frame,at-1)
          assert.equal(before.units.b.health.status,'dead')
          const alive=advance(before,at)
          assert.equal(alive.units.b.health.hp,start.units.b.health.maximum)
          assert.equal(alive.units.b.health.status,'alive')
          assert(!alive.units.b.restoration)
          const celestial=row.name==='Celestial Restoration'
          const spellId=spell(celestial?'Dispel Evil and Good':'Wish').id
          assert.throws(()=>preventReturn(c,before,before.revision,'b',{source:spellId,target:celestial?'preventReturn':'remains'}),/PREVENTION/)
          const stopped=preventReturn(c,before,before.revision,'b',{source:spellId,target:celestial?'remains':'preventReturn'})
          assert.equal(advance(stopped,at).units.b.health.status,'dead')
        }
        verified.set(id,'timedReturn')
        cases.set(id,{family:'timedReturn',positive:['return-at-deadline'],negative:['early', 'wrong-target', 'prevented'],expected:'alive'})
      }
      if(row.trait.kind==='restoration'){
        assert(modern)
        const start=structuredClone(base)
        const statblock=String(row.data.parent)
        start.units.b.statblock=statblock
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        const plane=row.name==='Demonic Restoration'?'Abyss':row.name==='Diabolical Restoration'?'Nine Hells':'Mount Celestia'
        const destination={plane,location:'gate'} as const
        assert.throws(()=>advance(f,1),/RESTORATION_PENDING:b/)
        assert.throws(()=>planarRestoration(c,f,1,'b',{deathPlane:plane,destination}),/HOME_DEATH/)
        assert.throws(()=>planarRestoration(c,f,1,'b',{deathPlane:'other',destination:null}),/DESTINATION/)
        const local=planarRestoration(c,f,1,'b',{deathPlane:plane,destination:null})
        assert.equal(local.units.b.health.status,'dead')
        assert.deepEqual(local.units.b.restoration,{kind:'homeDeath'})
        const away=planarRestoration(c,f,1,'b',{deathPlane:'other',destination})
        const maximum=start.units.b.health.maximum
        assert.deepEqual(away.units.b.restoration,{kind:'departed',remains:plane==='Abyss'?'ichor':plane==='Nine Hells'?'sulfurous smoke':'none',
          body:{plane,location:'gate',statblock,at:start.time,health:{hp:maximum,maximum,status:'alive',temporary:0,successes:0,failures:0}}})
        assert.throws(()=>planarRestoration(c,away,2,'b',{deathPlane:'other',destination}),/NO_RESTORATION/)
        assert(!f.units.b.restoration)
        verified.set(id,'planarRestoration')
        cases.set(id,{family:'planarRestoration',positive:['home-death', 'away-return'],negative:['wrong-destination', 'repeat-settlement'],expected:plane})
      }
      if(row.trait.kind==='absorb'){
        const name=get(String(row.data.parent)).name
        const element=name==='Iron Golem'?'Fire':name==='Clay Golem'?'Acid':'Lightning'
        creature.units.a.health.maximum=30
        creature.units.a.health.hp=12
        const tx=new Transition(c,creature,0)
        assert(!tx.absorb('a','Cold',5))
        assert.equal(tx.get('a').health.hp,12)
        assert(tx.absorb('a',element,7))
        assert.equal(tx.get('a').health.hp,19)
        assert(tx.absorb('a',element,100))
        assert.equal(tx.get('a').health.hp,30)
        const blocked=new Transition(c,creature,0)
        blocked.add('a',{...permanent,kind:'noHealing'})
        assert(blocked.absorb('a',element,10))
        assert.equal(blocked.get('a').health.hp,12)
        cases.set(id,{family:'absorb',positive:['heal','cap'],negative:['healing-blocked'],expected:element})
        verified.set(id,'absorb')
      }
      if(row.trait.kind==='waterHarm'){
        const exp={defenses:{immune:false,vulnerable:false,resistant:false}}
        const hit=(rev:number,i:number,n:number)=>modern?{die:{edition,id:'event/'+rev+'/water/a/'+i,faces:[n]}}:{}
        const route={mode:'Swimming' as const,destination:[3,0,0] as const,feet:3,difficult:false,
          specialSpeed:null,requiresAdhesion:false,check:null}
        const part=traverse(c,creature,0,'a',route).frame!
        assert.equal(part.units.a.wetFeet,3)
        assert.equal(part.units.a.health.hp,30)
        const rest={...route,feet:2,destination:[5,0,0] as const}
        assert.throws(()=>traverse(c,part,1,'a',rest),/WATER_EVIDENCE/)
        const wet=traverse(c,part,1,'a',{...rest,water:{...exp,hits:[hit(1,0,6)]}}).frame!
        assert.equal(wet.units.a.health.hp,modern?24:29)
        assert.equal(wet.units.a.wetFeet,0)
        const two={...exp,hits:[hit(0,0,6),hit(0,1,3)]}
        assert.equal(splashWater(c,creature,0,'a',2,two).units.a.health.hp,modern?21:28)
        const frail=structuredClone(creature)
        frail.units.a.health.hp=frail.units.a.health.maximum=1
        assert.equal(splashWater(c,frail,0,'a',2,two).units.a.health.hp,0)
        assert.throws(()=>splashWater(c,creature,0,'a',3,two),/WATER_EVIDENCE/)
        assert.throws(()=>traverse(c,part,1,'a',{...route,destination:[6,0,0]}),/WATER_BOUNDARY/)
        assert.equal(creature.units.a.health.hp,30)
        verified.set(id,'waterExposure')
        cases.set(id,{family:'waterExposure',positive:['splash', 'lethal'],negative:['missing-evidence', 'boundary'],expected:modern?21:28})
      }
      if(row.trait.kind==='waterForm'){
        creature.units.a.size='Large'
        creature.units.b.size='Medium'
        creature.units.b.position=[5,0,0]
        const crossing={...segment,narrowInches:1,occupiedBy:{id:'b',relation:'hostile',stop:true}} as const
        assert.throws(()=>locomotion(c,creature,0,'a',{...crossing,narrowInches:0.99}),/CLEARANCE/)
        const step=locomotion(c,creature,0,'a',crossing)
        assert.deepEqual(step.units.a.position,step.units.b.position)
        assert.equal(step.units.b.health.hp,30)
        assert.equal(locomotion(c,creature,0,'a',{...segment,narrowInches:1}).battle.spent,5)
        verified.set(id,'locomotion')
        cases.set(id,{family:'waterForm',positive:['one-inch', 'shared-space'],negative:['narrow-opening'],expected:{spent:5}})
      }
      if(row.trait.kind==='glide'||row.trait.kind==='tunnel'){
        const name=get(String(row.data.parent)).name
        const speed=name==='Ankheg'?10:name==='Xorn'?20:name==='Purple Worm'&&modern?50:30
        const glide=row.name==='Earth Glide'
        for(const material of ['solidRock','earth'] as const){
          const limit=material==='solidRock'&&!glide?speed/2:speed
          const move=(feet:number,worked=false,magical=false)=>locomotion(c,creature,0,'a',
            {...segment,feet,destination:[feet,0,0],burrow:{material,magical,worked}})
          const moved=move(limit)
          assert.equal(moved.battle.spent,limit)
          assert.throws(()=>move(limit+1),/MOVEMENT/)
          if(glide){
            assert(!moved.tunnels)
            assert.throws(()=>move(5,true),/GLIDE/)
            assert.throws(()=>move(5,false,true),/GLIDE/)
          }else assert.deepEqual(moved.tunnels,[{from:[0,0,0],to:[limit,0,0],diameter:10}])
          assert(!creature.tunnels)
        }
        verified.set(id,'locomotion')
        cases.set(id,{family:'burrow',positive:['earth', 'solid-rock'],negative:['excess-distance'],expected:{speed,glide}})
      }
      if(row.trait.kind==='fireForm'){
        creature.units.a.size='Large'
        creature.units.b.size='Medium'
        creature.units.b.position=[5,0,0]
        const exp={submerged:false,defenses:{immune:false,vulnerable:false,resistant:false}}
        const crossing={...segment,narrowInches:1,occupiedBy:{id:'b',relation:'hostile',stop:true}} as const
        const entryFire={...exp,proof:{edition,id:'event/0/entry/b',faces:[8]}}
        assert.throws(()=>locomotion(c,creature,0,'a',crossing),/ENTRY_FIRE/)
        assert.throws(()=>locomotion(c,creature,0,'a',{...crossing,narrowInches:0.5,entryFire}),/CLEARANCE/)
        const step=locomotion(c,creature,0,'a',{...crossing,entryFire})
        assert.equal(step.units.b.health.hp,22)
        assert.equal(!!step.units.b.elementalFire,!modern)
        const leave=locomotion(c,step,1,'a',{...segment,destination:[0,0,0]})
        assert.throws(()=>locomotion(c,leave,2,'a',{...crossing,entryFire}),/UNREQUESTED_ENTRY/)
        const again=locomotion(c,leave,2,'a',crossing)
        assert.equal(again.units.b.health.hp,22)
        const tr=new Transition(c,again,3)
        if(modern){
          tr.advance(0,true,undefined,[],undefined,{aura:{clear:()=>false,targets:new Map()}})
          assert.equal(tr.get('b').health.hp,22)
          assert.throws(()=>contactHeat(c,step,1,{...exp,touch:{source:'a',target:'b'}}),/NO_CONTACT/)
        }else{
          assert.equal(contactHeat(c,step,1,{...exp,touch:{source:'a',target:'b'}}).kind,'damage')
          assert.throws(()=>advance(again,0,true),/ELEMENTAL_FIRE/)
          tr.advance(0,true,undefined,[],undefined,{elementalFire:{...exp,proof:{edition,id:'event/3/ongoing/b',faces:[7]}}})
          assert.equal(tr.get('b').health.hp,15)
          const out=douseElemental(c,tr.frame,4,'b','b',true)
          assert(!out.units.b.elementalFire&&!out.battle.action)
        }
        assert(!tr.frame.flameEntries)
        verified.set(id,'locomotion')
        cases.set(id,{family:'fireForm',positive:['entry', 'turn-end'],negative:['duplicate-entry'],expected:{ongoing:!modern}})
      }
      if(row.trait.kind==='heated'){
        const name=get(String(row.data.parent)).name
        const faces=name==='Azer'?[9]:name==='Salamander'?[6,5]:[6,5,4]
        const loss=faces.reduce((a,b)=>a+b)
        creature.units.b.position=[5,0,0]
        const touch={source:'a',target:'b'}
        const exp={submerged:false,defenses:{immune:false,vulnerable:false,resistant:false}}
        const rolled=contactHeat(c,creature,0,{...exp,touch,proof:{edition,id:'event/0/heat/a/b',faces}})
        assert(rolled.kind==='resolved')
        assert.equal(rolled.frame.units.b.health.hp,30-loss)
        const hit=new Transition(c,creature,0)
        hit.contact('a','b')
        assert.throws(()=>advance(hit.frame,0),/CONTACT_PENDING/)
        const result=contactHeat(c,hit.frame,1,{...exp,submerged:true,proof:{edition,id:'event/1/heat/a/b',faces}})
        assert(result.kind==='resolved')
        assert.equal(result.frame.units.b.health.hp,30-Math.floor(loss/2))
        assert.throws(()=>contactHeat(c,result.frame,2,exp),/NO_CONTACT/)
        if(name==='Balor'){
          const wood={position:[5,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
          creature.objects={wood,worn:{...wood,carriedOrWorn:true}}
          const other=advance(creature,0,true)
          assert.throws(()=>advance(other,0,true),/FIRE_AURA/)
          const tr=new Transition(c,other,1)
          tr.advance(0,true,undefined,[],undefined,{startAura:{clear:sight.clear,targets:new Map([['b',exp]]),
            proof:{edition,id:'event/1/aura',faces}}})
          assert.equal(tr.get('b').health.hp,30-loss)
          assert(!tr.get('b').burning)
          assert(tr.frame.objects!.wood.burning&&!tr.frame.objects!.worn.burning)
        }
        creature.units.b.position=[6,0,0]
        assert.throws(()=>contactHeat(c,creature,0,{...exp,touch}),/NO_CONTACT/)
        verified.set(id,'contactHeat')
        cases.set(id,{family:'contactHeat',positive:['touch', 'submerged'],negative:['no-contact', 'pending'],expected:loss})
      }
      if(row.trait.kind==='fireAura'){
        const name=get(String(row.data.parent)).name
        const ignite=name==='Fire Elemental'
        const choice=name!=='Balor'&&!ignite
        const dice=ignite||name.startsWith('Azer')?[7]:choice?[6,4]:[7,6,5]
        const radius=ignite?10:5
        creature.units.b.position=[radius,0,0]
        const wood={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:true,burning:false}
        creature.objects={wood}
        const exposure={defenses:{immune:false,resistant:false,vulnerable:false},submerged:false}
        const proof={edition,id:'event/0/aura',faces:dice}
        const tick={edition,id:'event/0/burning',faces:[4]}
        const end=(target:boolean,clear:boolean,submerged=false)=>{
          const tr=new Transition(c,creature,0)
          tr.advance(0,true,undefined,[],undefined,{aura:{clear:()=>clear,targets:new Map(target?[['b',{...exposure,submerged}]]:[]),
            proof:target?proof:undefined},burning:ignite&&target&&!submerged?{...exposure,proof:tick}:undefined})
          return tr.frame
        }
        assert.throws(()=>end(true,false),/AURA_TARGET/)
        if(choice) assert.equal(end(false,true).units.b.health.hp,30)
        else assert.throws(()=>end(false,true),/AURA_TARGET/)
        const raw=dice.reduce((a,b)=>a+b)
        assert.equal(end(true,true,true).units.b.health.hp,30-Math.floor(raw/2))
        const result=end(true,true)
        assert.equal(result.units.b.health.hp,30-raw-(ignite?4:0))
        assert.equal(result.objects!.wood.burning,ignite)
        if(ignite){
          const roll=extinguish(c,result,1,'b',{kind:'roll',ground:true})
          assert(!roll.units.b.burning&&!roll.battle.action&&project(c,roll,'b').status.has('Prone'))
          const burned=burnObject(c,result,1,'wood',{...tick,id:'event/1/burning'})
          assert.equal(burned.objects!.wood.hp,16)
          for(const kind of ['doused','submerged','suffocated'] as const){
            assert(!extinguish(c,burned,2,'wood',{kind,target:'object'}).objects!.wood.burning)
            assert(!extinguish(c,burned,2,'b',{kind,target:'creature'}).units.b.burning)
          }
          assert.equal(burned.objects!.wood.burning,true)
          if(!cases.has(index.progression['hazard:burning'][0]))
            cases.set(index.progression['hazard:burning'][0],{family:'extinguish',positive:['doused','submerged','suffocated'],negative:['untreated'],expected:false})
          verified.set(index.progression['hazard:burning'][0],'extinguish')
        }
        if(name.startsWith('Azer')){
          creature.units.a.effects.push({...permanent,kind:'condition',id:cond('Incapacitated')})
          assert.throws(()=>end(true,true),/UNREQUESTED_AURA/)
          const tr=new Transition(c,creature,0)
          tr.advance(0,true)
          assert.equal(tr.get('b').health.hp,30)
        }
        verified.set(id,'fireAura')
        cases.set(id,{family:'fireAura',positive:['end-turn', 'submerged'],negative:['blocked'],expected:{raw,ignite}})
      }
      if(row.trait.kind==='throes'){
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        start.units.b.position=[30,0,0]
        start.units.a.health.hp=start.units.a.health.maximum=150
        const wood={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
        start.objects={wood,worn:{...wood,carriedOrWorn:true}}
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        assert.throws(()=>advance(f,1),/BURST_PENDING/)
        const fire={edition,id:'event/1/damage',faces:Array(modern?9:20).fill(3)}
        const force={edition,id:'event/1/force',faces:Array(9).fill(5)}
        const world={deathPlane:'other',destination:{plane:'Abyss',location:'rift'}} as const
        for(const face of [19,20]){
          const defenses={resistant:false,immune:false,vulnerable:false}
          const target={modifier:0,cover:0 as const,advantage:false,disadvantage:false,
            defenses:{...defenses,resistant:true},force:modern?defenses:undefined,save:{edition,id:'event/1/save/0',faces:[face]}}
          const responses=new Map([['a',target]])
          if(modern){
            const request=deathThroes(c,f,1,'b',sight.clear,responses,fire,{world})
            assert.equal(request.kind,'damage')
            assert.throws(()=>deathThroes(c,f,1,'b',sight.clear,responses,fire,{world,force:fire}),/BINDING/)
          }
          const outcome=deathThroes(c,f,1,'b',sight.clear,responses,fire,modern?{world,force}:undefined)
          assert(outcome.kind==='resolved')
          const result=outcome.frame
          const loss=modern?(face===19?13+45:6+22):(face===19?30:15)
          assert.equal(result.units.a.health.hp,150-loss)
          assert.equal(result.objects!.wood.burning,!modern)
          assert(!result.objects!.worn.burning)
          assert.equal(!!result.units.b.weaponsDestroyed,!modern)
          assert.equal(result.units.b.restoration?.kind,modern?'departed':undefined)
          assert.throws(()=>deathThroes(c,result,2,'b',sight.clear,responses),/NO_BURST/)
          assert(!f.units.b.burstSpent)
        }
        const blocked=deathThroes(c,f,1,'b',()=>false,new Map(),undefined,
          modern?{world:{deathPlane:'Abyss',destination:null}}:undefined)
        assert(blocked.kind==='resolved'&&!blocked.frame.objects!.wood.burning)
        assert.equal(blocked.frame.units.b.restoration?.kind,modern?'homeDeath':undefined)
        verified.set(id,'deathThroes')
        cases.set(id,{family:'deathThroes',positive:['burst'],negative:['repeat', 'blocked'],expected:{destroyWeapons:!modern}})
      }
      if(row.trait.kind==='burst'){
        const monster=get(String(row.data.parent)).name
        const large=monster==='Magmin'
        const fire=large||monster==='Magma Mephit'
        const blind=!modern&&monster==='Dust Mephit'
        const negate=!modern&&monster==='Steam Mephit'
        const radius=large?10:5
        const dc=fire?11:10
        const dice=fire?[5,2]:modern?[2,3]:[5]
        const raw=fire?7:5
        const start=structuredClone(base)
        start.units.b.statblock=String(row.data.parent)
        start.units.b.position=[radius,0,0]
        const wood={position:[0,0,0] as const,armor:12,hp:20,threshold:0,flammable:true,carriedOrWorn:false,burning:false}
        start.objects={wood,worn:{...wood,carriedOrWorn:true}}
        const tx=new Transition(c,start,0)
        tx.hit('b',900,false)
        const f=tx.frame
        assert.throws(()=>advance(f,1),/BURST_PENDING:b/)
        const response={modifier:0,cover:0 as const,advantage:false,disadvantage:false,
          defenses:{resistant:false,immune:false,vulnerable:false}}
        const save=(face:number,n=1)=>({...response,save:{edition,id:'event/'+n+'/save/0',faces:[face]}})
        const damage={edition,id:'event/1/damage',faces:dice}
        const use=(face:number,hurt=false)=>deathBurst(c,f,1,'b',sight.clear,new Map([['a',save(face)]]),hurt?damage:undefined)
        assert.throws(()=>deathBurst(c,f,1,'b',sight.clear,new Map()),/RESPONSES/)
        assert.equal(deathBurst(c,f,1,'b',()=>false,new Map()).kind,'resolved')
        assert.equal(deathBurst(c,f,1,'b',sight.clear,new Map([['a',response]])).kind,'saves')
        if(!blind) assert.equal(use(dc-1).kind,'damage')
        for(const pass of [true,false]){
          const done=use(pass?dc:dc-1,!blind&&!(pass&&negate))
          assert.equal(done.kind,'resolved')
          const state=done.frame
          assert.equal(state.units.a.health.hp,30-(blind||pass&&negate?0:pass?Math.floor(raw/2):raw))
          assert.equal(state.objects!.wood.burning,!modern&&large)
          assert(!state.objects!.worn.burning)
          assert.equal(project(c,state,'a').status.has('Blinded'),blind&&!pass)
          assert.throws(()=>deathBurst(c,state,2,'b',sight.clear,new Map()),/NO_BURST/)
          if(blind&&!pass){
            const retry=clearDust(c,state,2,'a','b',save(9,2))
            assert.equal(retry.kind,'resolved')
            assert.throws(()=>clearDust(c,retry.frame,3,'a','b',response),/DUST_WINDOW/)
            const later=next(retry.frame)
            const clear=clearDust(c,later,5,'a','b',save(10,5))
            assert.equal(clear.kind,'resolved')
            assert(!project(c,clear.frame,'a').status.has('Blinded'))
            assert(!project(c,advance(state,60),'a').status.has('Blinded'))
          }
        }
        assert(!f.units.b.burstSpent)
        assert(!f.objects!.wood.burning)
        if(monster==='Ice Mephit'){
          const chain=structuredClone(f)
          chain.units.a.statblock=index.category.statblock.find(k=>get(k).name==='Magmin')!
          chain.units.a.health.hp=chain.units.a.health.maximum=1
          const first=deathBurst(c,chain,1,'b',sight.clear,new Map([['a',save(1)]]),damage)
          assert.equal(first.kind,'resolved')
          assert.throws(()=>advance(first.frame,0),/BURST_PENDING:a/)
          const second=deathBurst(c,first.frame,2,'a',sight.clear,new Map())
          assert.equal(second.kind,'resolved')
          assert(second.frame.units.a.burstSpent&&second.frame.units.b.burstSpent)
        }
        verified.set(row.id,'deathBurst')
        cases.set(row.id,{family:'deathBurst',positive:['saved','failed','blocked'],negative:['missing-response'],expected:{dc,blind,negate}})
      }
      if(row.trait.kind==='jump'){
        const bonus=row.name==='Leap'
        const leap=bonus?'bonus' as const:'running' as const
        creature.units.a.speed=35
        const jump={...segment,leap,feet:bonus?30:25,destination:[bonus?30:35,0,0] as const}
        const run=bonus?creature:locomotion(c,creature,0,'a',{...segment,feet:10,destination:[10,0,0]})
        if(!bonus) assert.throws(()=>locomotion(c,creature,0,'a',{...jump,destination:[25,0,0]}),/LEAP/)
        const landed=locomotion(c,run,run.revision,'a',jump)
        assert.equal(landed.battle.spent,bonus?10:35)
        assert.equal(landed.battle.bonus,!bonus)
        assert.deepEqual(landed.units.a.position,jump.destination)
        assert.throws(()=>locomotion(c,run,run.revision,'a',{...jump,feet:jump.feet+1,destination:[jump.destination[0]+1,0,0]}),/LEAP/)
        if(bonus) assert.throws(()=>locomotion(c,landed,landed.revision,'a',{...jump,destination:[60,0,0]}),/ACTION/)
      }
      if(row.trait.kind==='leap'){
        const feet=row.trait.long
        creature.units.a.speed=60
        const leap={...segment,leap:'long' as const,feet,destination:[feet,0,0] as const}
        assert.equal(locomotion(c,creature,0,'a',leap).battle.spent,feet)
        assert.throws(()=>locomotion(c,creature,0,'a',{...leap,feet:feet+1}),/LEAP/)
      }
    }
  }
}

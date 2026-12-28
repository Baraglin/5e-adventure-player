import assert from 'node:assert/strict'
import {compileMulti} from './creatures.ts'
import type {SourceIndex,SourceRow,Index} from '../../src/domain/srd/registry.ts'

type Context={
  index:SourceIndex,lines:string[],rows:Map<string,SourceRow>,sorted:SourceRow[],
  compiled:(r:SourceRow)=>SourceRow,replace:(row:SourceRow,value:SourceRow)=>void,
  put:(map:Index,key:string,id:string)=>void,conditionIds:Map<string,string>,skillIds:Map<string,string>
}
const alternatives=new Map<string,[string[],string]>([
    ['multiattack. the devil makes three melee attacks: one with its tail and two with its claws. alternatively, it can use hurl flame twice.',[['Tail','Claw','Claw'],'Hurl Flame']],
    ['multiattack. the medusa makes either three melee attacks—one with its snake hair and two with its shortsword—or two ranged attacks with its longbow.',[['Snake Hair','Shortsword','Shortsword'],'Longbow']],
    ['multiattack. the captain makes three melee attacks: two with its scimitar and one with its dagger. or the captain makes two ranged attacks with its daggers.',[['Scimitar','Scimitar','Dagger'],'Dagger']]
  ])

// Preserve source order for reverse edges shared by several families.
export function compileActions(ctx:Context){
  for(const row of ctx.sorted){
    if(row.category!=='creaturePart') continue
    if(row.name==='Multiattack'||ctx.index.edition==='2014'&&row.name==='Multiattack (Humanoid or Hybrid Form Only)')
      compileSeries(ctx,row)
    else compileOptions(ctx,row)
  }
}
function compileOptions({index,lines,rows,sorted,compiled,put,replace,conditionIds,skillIds}:Context,row:SourceRow){
  const {edition}=index
    if(edition==='2014'&&row.name==='Tail Spike Regrowth'){
      const text=lines.slice(...row.span).join(' ').replace(/[\u00ad\u2010\u2011]/g,'')
      assert.equal(text,'Tail Spike Regrowth. The manticore has twenty-four tail spikes. Used spikes regrow when the manticore finishes a long rest.')
      const parent=rows.get(String(row.data.parent))!
      const hits=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(p=>p.name==='Tail Spike')
      assert(hits.length===1&&hits[0].strike)
      hits[0].strike.spikes={capacity:24,source:row.id}
      put(index.dependencies,hits[0].id,row.id)
      put(index.reverse,row.id,hits[0].id)
      return
    }
    if(edition==='2014'&&(row.name==='Pounce'||row.name==='Trampling Charge')){
      const text=lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')
      const m=/^(?:Pounce|Trampling Charge)\. If the (\w+) moves at least (\d+) feet straight toward a creature and then hits it with a (\w+) attack on the same turn, that target must succeed on a DC (\d+) Strength saving throw or be knocked prone\. If the target is prone, the \1 can make (?:one (\w+) attack|(?:one|another) attack with its (\w+)) against it as a bonus action\.$/.exec(text)
      if(!m) return
      const parent=rows.get(String(row.data.parent))!
      const parts=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!))
      const pick=(name:string)=>{
        const matches=parts.filter(p=>p.name.toLowerCase()===name)
        assert(matches.length===1&&matches[0].strike)
        return matches[0]
      }
      const attack=pick(m[3]),bonus=pick(m[5]??m[6]).id
      const condition=conditionIds.get('Prone')!
      assert(condition&&!attack.strike!.charge&&!attack.strike!.prone)
      attack.strike!.charge={feet:Number(m[2]),legacy:{source:row.id,bonus,condition,dc:Number(m[4])}}
      compiled(row).chargeAttack=attack.id
      put(index.progression,'charge:'+parent.id,attack.id)
      for(const ref of new Set([condition,attack.id,bonus])){
        put(index.dependencies,row.id,ref)
        put(index.reverse,ref,row.id)
      }
      return
    }
    if(edition==='2014'&&row.name==='Charge'){
      const text=lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')
      // The Sea Horse prints “It the target”. Both elk entries specify extra
      // damage without a separate type, added to the single Ram damage roll.
      const m=/^Charge\. If the [a-z ]+ moves at least (\d+) feet straight toward a target and then hits it with a (\w+) attack on the same turn, the target takes an extra (\d+) \((\d+)d(4|6|8)\)(?: (\w+))? damage\.(?: (?:If|It) the target is a creature, it must succeed on a DC (\d+) Strength saving throw or be (?:pushed up to (\d+) feet away and )?knocked prone\.)?$/.exec(text)
      if(!m) return
      const parent=rows.get(String(row.data.parent))!
      const hits=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(p=>p.name.toLowerCase()===m[2])
      assert(hits.length===1)
      const attack=hits[0],spec=attack.strike!
      assert(spec?.components.length===1&&spec.components[0].dice&&!spec.charge&&!spec.prone)
      assert(m[6]?spec.components[0].damage.toLowerCase()===m[6]:m[2]==='ram')
      const count=Number(m[4]),sides=Number(m[5]) as 4|6|8
      assert.equal(Number(m[3]),Math.floor(count*(sides+1)/2))
      const condition=m[7]?conditionIds.get('Prone'):undefined
      if(m[7]) assert(condition)
      spec.charge={feet:Number(m[1]),extra:{count,sides},legacy:{source:row.id,
        condition,dc:m[7]?Number(m[7]):undefined,push:m[8]?Number(m[8]):undefined}}
      compiled(row).chargeAttack=attack.id
      put(index.progression,'charge:'+parent.id,attack.id)
      for(const ref of [condition,attack.id]) if(ref){
        put(index.dependencies,row.id,ref)
        put(index.reverse,ref,row.id)
      }
      return
    }
    if(row.name.startsWith('Teleport')){
      const text=lines.slice(...row.span).join(' ')
      const legacy=edition==='2014'&&/^Teleport(?: \(Costs 2 Actions\))?\. The (?:solar|balor|marilith|nalfeshnee|sphinx) magically teleports, along with any equipment it is wearing or carrying, up to 120 feet to an unoccupied space it can see\.$/.test(text)
      const modern=edition==='2024'&&/^Teleport(?: \(Recharge ([45])–6\))?\. The (?:dog|marilith|nalfeshnee) teleports up to (40|120) feet to an unoccupied space it can see\.$/.exec(text)
      if(edition==='2014'&&text==='Teleport (Recharge 4–6). The dog magically teleports, along with any equipment it is wearing or carrying, up to 40 feet to an unoccupied space it can see. Before or after teleporting, the dog can make one bite attack.'){
        const parent=rows.get(String(row.data.parent))!
        const hits=(parent.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(p=>p.name==='Bite'&&p.strike)
        assert(hits.length===1&&row.data.section==='Actions')
        const bite=hits[0].id
        compiled(row).teleport={range:40,cost:'action',recharge:4,bite}
        put(index.dependencies,row.id,bite)
        put(index.reverse,bite,row.id)
      }
      if(edition==='2024'&&text==='Teleport. The balor teleports itself or a willing demon within 10 feet of itself up to 60 feet to an unoccupied space the balor can see.'){
        assert.equal(row.data.section,'Bonus Actions')
        compiled(row).teleport={range:60,cost:'bonus',willingDemonReach:10}
      }
      if(legacy||modern){
        assert(['Actions','Bonus Actions','Legendary Actions'].includes(String(row.data.section)))
        compiled(row).teleport={range:modern?Number(modern[2]):120,
          cost:row.data.section==='Actions'?'action':row.data.section==='Bonus Actions'?'bonus':'legendary',
          ...(modern&&modern[1]?{recharge:modern[1]==='4'?4 as const:5 as const}:{})}
      }
    }
    if(edition==='2024'&&['Pummel','Trample','Lightning Strike'].includes(row.name)){
      const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
      const trample=/^Trample\. Dexterity Saving Throw: DC (\d+), one creature within 5 feet that has the Prone condition\. Failure: (\d+) \((\d+)d10 \+ (\d+)\) Bludgeoning damage\. Success: Half damage\.$/.exec(text)
      if(trample&&row.data.section==='Bonus Actions'){
        const [,dc,average,count,bonus]=trample.map(Number)
        assert.equal(Math.floor(count*5.5)+bonus,average)
        compiled(row).saveHit={kind:'trample',dc,count,sides:10,bonus}
      }
      if(row.data.section==='Actions'&&text==='Pummel. Dexterity Saving Throw: DC 17, one creature Grappled by the glabrezu. Failure: 15 (3d6 + 5) Bludgeoning damage. Success: Half damage.')
        compiled(row).saveHit={kind:'pummel',dc:17,count:3,sides:6,bonus:5}
      if(row.data.section==='Actions'&&text==='Lightning Strike. Dexterity Saving Throw: DC 23, one creature the kraken can see within 120 feet. Failure: 33 (6d10) Lightning damage. Success: Half damage.')
        compiled(row).saveHit={kind:'lightning',dc:23,count:6,sides:10,bonus:0}
    }
    if(row.name.startsWith('Death Glare')){
      assert.equal(row.data.section,'Actions')
      const legacy=edition==='2014'
      assert.equal(lines.slice(...row.span).join(' ').replaceAll('- ',''),legacy?
        'Death Glare. The hag targets one frightened creature she can see within 30 feet of her. If the target can see the hag, it must succeed on a DC 11 Wisdom saving throw against this magic or drop to 0 hit points.':
        'Death Glare (Recharge 5–6). Wisdom Saving Throw: DC 11, one Frightened creature the hag can see within 30 feet. Failure: If the target has 20 Hit Points or fewer, it drops to 0 Hit Points. Otherwise, the target takes 13 (3d8) Psychic damage.')
      compiled(row).glare=legacy?{dc:11,range:30,mutual:true}:{dc:11,range:30,mutual:false,recharge:5,threshold:20}
    }
    if(row.name==='Shape-Shift'||row.name==='Change Shape'||row.name==='Shapechanger'){
      const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
      const owner=rows.get(String(row.data.parent))!
      const natural=String(owner.data.identity).split(' ')[0]
      const legacy=edition==='2014'
      const unchanged='. Any equipment it is wearing or carrying isn’t transformed.'
      const forms:NonNullable<SourceRow['shape']>['forms']=[]
      const beast=owner.name==='Imp'||owner.name==='Quasit'
      if(beast){
        const subject=owner.name.toLowerCase()
        const prefix=legacy?'Shapechanger. The '+subject+' can use its action to polymorph into a beast form that resembles a ':
          'Shape-Shift. The '+subject+' shape-shifts to resemble a '
        const suffix=legacy?', or back into its true form. Its statistics are the same in each form, except for the speed changes noted'+unchanged+' It reverts to its true form if it dies.':
          ', or it returns to its true form. Its game statistics are the same in each form, except for its Speed'+unchanged
        assert(text.startsWith(prefix)&&text.endsWith(suffix))
        const choices=text.slice(prefix.length,-suffix.length).toLowerCase().split(/, (?:or )?a /)
        assert.equal(choices.length,3)
        for(const entry of choices){
          const m=/^([a-z]+) \((?:speed )?(\d+) ft\.(?:,? (fly|climb|swim) (\d+) ft\.)?\)$/.exec(entry)
          assert(m)
          const profile={walk:Number(m[2]),fly:0,climb:0,swim:0,burrow:0}
          if(m[3]) profile[m[3] as 'fly'|'climb'|'swim']=Number(m[4])
          forms.push([m[1][0].toUpperCase()+m[1].slice(1),'Tiny',profile])
        }
      }else if(legacy&&row.name==='Shapechanger'&&owner.name!=='Vampire'){
        const source=text.replace(/[-\u00ad\u2010\u2011]+humanoid/g,'-humanoid')
        const end=unchanged+' It reverts to its true form if it dies.'
        assert(source.endsWith(end))
        const clause=source.slice(0,-end.length)
        if(owner.name==='Doppelganger'){
          assert.equal(clause,'Shapechanger. The doppelganger can use its action to polymorph into a Small or Medium humanoid it has seen, or back into its true form. Its statistics, other than its size, are the same in each form')
          forms.push(['Humanoid','Small'],['Humanoid','Medium'])
        }else if(owner.name==='Mimic'){
          assert.equal(clause,'Shapechanger. The mimic can use its action to polymorph into an object or back into its true, amorphous form. Its statistics are the same in each form')
          forms.push(['Object','Medium'])
        }else if(owner.name==='Succubus/Incubus'){
          assert.equal(clause,'Shapechanger. The fiend can use its action to polymorph into a Small or Medium humanoid, or back into its true form. Without wings, the fiend loses its flying speed. Other than its size and speed, its statistics are the same in each form')
          forms.push(['Humanoid','Small'],['Humanoid','Medium'])
        }else{
          const were=/^Shapechanger\. The were(bear|rat|tiger|wolf|boar) can use its action to polymorph into a (Large )?\1-humanoid hybrid or into a (Large |giant )?\1, or back into its true form, which is humanoid\. Its statistics, other than its (size and AC|AC|size), are the same in each form$/.exec(clause)
          assert(were,owner.name)
          const animal=were[1][0].toUpperCase()+were[1].slice(1)
          let size:'Small'|'Medium'|'Large'=were[3]==='Large '?'Large':'Medium'
          if(were[4]==='size'){
            const title=were[3]?'Giant '+animal:animal
            const refs=sorted.filter(p=>p.category==='statblock'&&p.name===title)
            assert.equal(refs.length,1)
            const ref=refs[0]
            const printed=String(ref.data.identity).split(' ')[0]
            assert(printed==='Small'||printed==='Large')
            size=printed
            put(index.dependencies,row.id,ref.id)
            put(index.reverse,ref.id,row.id)
          }
          forms.push(['Hybrid',were[2]?'Large':'Medium'],[animal,size])
        }
      }else if(legacy&&owner.name==='Oni'){
        assert.equal(text,'Change Shape. The oni magically polymorphs into a Small or Medium humanoid, into a Large giant, or back into its true form. Other than its size, its statistics are the same in each form. The only equipment that is transformed is its glaive, which shrinks so that it can be wielded in humanoid form. If the oni dies, it reverts to its true form, and its glaive reverts to its normal size.')
        forms.push(['Humanoid','Small'],['Humanoid','Medium'],['Giant','Large'])
      }else if(!legacy&&text.endsWith(unchanged)){
        const clause=text.slice(0,-unchanged.length)
        const were=/^Shape-Shift\. The were(bear|boar|rat|tiger|wolf) shape-shifts into a (Large|Medium) \1-humanoid hybrid(?: form)? or a (Large|Medium|Small) \1, or it returns to its true humanoid form\. Its game statistics, other than its size, are the same in each form$/.exec(clause)
        if(were){
          const animal=were[1][0].toUpperCase()+were[1].slice(1)
          forms.push(['Hybrid',were[2] as 'Medium'|'Large'],[animal,were[3] as 'Small'|'Medium'|'Large'])
        }else if(['Oni','Doppelganger','Night Hag','Succubus'].includes(owner.name)){
          const label=owner.name==='Night Hag'?'hag':owner.name.toLowerCase()
          const order=['Oni','Night Hag'].includes(owner.name)
          const changes=owner.name==='Succubus'?'Its game statistics are the same in each form, except its Fly Speed is available only in its true form':
            order?'Other than its size, its game statistics are the same in each form':'Its game statistics, other than its size, are the same in each form'
          assert.equal(clause,'Shape-Shift. The '+label+' shape-shifts into a '+(order?'Small or Medium':'Medium or Small')+
            ' Humanoid'+(owner.name==='Oni'?' or a Large Giant':'')+', or it returns to its true form. '+changes)
          forms.push(['Humanoid','Small'],['Humanoid','Medium'])
          if(owner.name==='Oni') forms.push(['Giant','Large'])
        }else if(owner.name==='Mimic'){
          assert.equal(clause,'Shape-Shift. The mimic shape-shifts to resemble a Medium or Small object while retaining its game statistics, or it returns to its true blob form')
          forms.push(['Object','Small'],['Object','Medium'])
        }
      }
      if(forms.length){
        assert(natural==='Medium'||natural==='Large'||natural==='Tiny')
        const cost=legacy||beast||owner.name==='Oni'?'action':'bonus'
        assert.equal(row.data.section,legacy&&row.name==='Shapechanger'?'Traits':cost==='action'?'Actions':'Bonus Actions')
        compiled(row).shape={cost,forms,natural,original:owner.name.startsWith('Were')?'Humanoid':owner.name==='Succubus/Incubus'?'Fiend':owner.name,
          changesGlaive:legacy&&owner.name==='Oni',reverts:legacy,losesFlight:owner.name.startsWith('Succubus'),
          seenOnly:legacy&&owner.name==='Doppelganger',animalProfile:legacy&&owner.name.startsWith('Were')}
      }
    }
    if(edition==='2024'&&row.name==='Deathless Agility'){
      assert(row.data.section==='Bonus Actions'&&/^Deathless Agility\. The (?:vampire|familiar) takes the Dash or Disengage action\.$/.test(lines.slice(...row.span).join(' ').replaceAll('- ','')))
      compiled(row).agility=true
    }
    if(edition==='2024'&&row.name==='Holy Burst'){
      assert(row.data.section==='Actions'&&lines.slice(...row.span).join(' ').replaceAll('- ','')===
        'Holy Burst. Dexterity Saving Throw: DC 20, each enemy in a 20-foot-radius Sphere centered on a point the planetar can see within 120 feet. Failure: 24 (7d6) Radiant damage. Success: Half damage.')
      compiled(row).holyBurst={range:120,radius:20,dc:20}
    }
    if(row.data.section==='Legendary Actions'){
      const cost=Number(/Costs (\d+) Actions/.exec(row.name)?.[1]??1)
      const text=lines.slice(...row.span).join(' ')
      const flash=edition!=='2024'?undefined:
        text.replaceAll('- ','')==='Deathly Teleport. The lich teleports up to 60 feet to an unoccupied space it can see, and each creature within 10 feet of the space it left takes 11 (2d10) Necrotic damage.'?'departure':
        text.replaceAll('- ','')==='Radiant Teleport. The solar teleports up to 60 feet to an unoccupied space it can see. Dexterity Saving Throw: DC 25, each creature in a 10-foot Emanation originating from the solar at its destination space. Failure: 11 (2d10) Radiant damage. Success: Half damage.'?'arrival':undefined
      const beat=edition==='2014'&&/^Wing Attack \(Costs 2 Actions\)\. The dragon beats its wings\. Each creature within (\d+) feet of the dragon must succeed on a DC (\d+) Dexterity saving throw or take (\d+) \(2d6 \+ (\d+)\) bludgeoning damage and be knocked prone\. The dragon can then fly up to half its flying speed\.$/.exec(text)
      const wing=beat?{radius:Number(beat[1]),dc:Number(beat[2]),bonus:Number(beat[4]),prone:conditionIds.get('Prone')!}:undefined
      if(wing&&beat){
        assert(wing.prone&&wing.radius>0&&wing.dc>0&&wing.bonus+7===Number(beat[3]))
        put(index.dependencies,row.id,wing.prone)
        put(index.reverse,wing.prone,row.id)
      }
      const skill=/^Detect\. The [a-z ]+ makes a Wisdom \(Perception\) check\.$/.test(text)?skillIds.get('Perception'):undefined
      if(skill){
        put(index.dependencies,row.id,skill)
        put(index.reverse,skill,row.id)
      }
      const move=text==='Pounce. The dragon moves up to half its Speed, and it makes one Rend attack.'
      const name=move?'Rend':text==='Tail Attack. The dragon makes a tail attack.'?'Tail':null
      const owner=rows.get(String(row.data.parent))!
      const hits=(owner.data.parts as string[]).map(k=>compiled(rows.get(k)!)).filter(r=>r.name===name&&r.strike)
      const attack=hits.length===1?hits[0].id:undefined
      if(attack){
        put(index.dependencies,row.id,attack)
        put(index.reverse,attack,row.id)
      }
      replace(row,{...compiled(row),legendary:{cost,move,attack,skill,...(flash?{flash}:{}),...(wing?{wing}:{})}})
      return
    }
}

function compileSeries({index,lines,rows,sorted,compiled,put,replace}:Context,row:SourceRow){
  const {edition}=index
    const owner=rows.get(String(row.data.parent))
    assert(owner?.category==='statblock')
    const parts=(owner.data.parts as string[]).map(k=>compiled(rows.get(k)!))
    if(edition==='2014'&&lines.slice(...row.span).join(' ')==='Multiattack. The fungus makes 1d4 Rotting Touch attacks.'){
      const strikes=parts.filter(p=>p.name==='Rotting Touch'&&p.strike)
      assert.equal(strikes.length,1)
      const attack=strikes[0].id
      put(index.dependencies,row.id,attack)
      put(index.reverse,attack,row.id)
      replace(row,{...row,repeat:{sides:4,attack}})
      return
    }
    const dragon=edition==='2014'&&lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')===
      'Multiattack. The dragon can use its Frightful Presence. It then makes three attacks: one with its bite and two with its claws.'
    let multi:SourceRow['multi'],openingPresence:string|undefined,alternateSeries:string[]|undefined
    const text=lines.slice(...row.span).join(' ').toLowerCase().replace(/- (?=[a-z])/g,'')
    const bear=edition==='2014'&&text==='multiattack. in bear form, the werebear makes two claw attacks. in humanoid form, it makes two greataxe attacks. in hybrid form, it can attack like a bear or a humanoid.'
    const tiger=edition==='2014'&&text==='multiattack (humanoid or hybrid form only). in humanoid form, the weretiger makes two scimitar attacks or two longbow attacks. in hybrid form, it can attack like a humanoid or make two claw attacks.'
    const capped=edition==='2014'&&(
      text==='multiattack (humanoid or hybrid form only). the wereboar makes two attacks, only one of which can be with its tusks.'||
      text==='multiattack (humanoid or hybrid form only). the wererat makes two attacks, only one of which can be a bite.')
    if(row.name!=='Multiattack'&&!tiger&&!capped) return
    const split=edition==='2014'&&/^multiattack\. the \w+ makes (two|three) attacks: one with its (\w+) and (one|two) with its (hooves|claws) or (two|three) with its (longbow|tail spikes)\.$/.exec(text)
    const efreeti=edition==='2014'&&text==='multiattack. the efreeti makes two scimitar attacks or uses its hurl flame twice.'
    const scout=edition==='2014'&&text==='multiattack. the scout makes two melee attacks or two ranged attacks.'
    let meleeSequence:SourceRow['meleeSequence']
    const anyMelee=edition==='2014'&&/^multiattack\. the [a-z]+ makes two melee attacks(, each one with a different weapon)?\.$/.exec(text)
    const choice=edition==='2014'&&alternatives.get(text)
    let extraBlade:string|undefined
    const swap=edition==='2024'&&/^multiattack\. the [a-z]+ makes (two|three) ([a-z ]+) attacks\. it can replace one attack with a ([a-z ]+) attack\.$/.exec(text)
    const either=edition==='2024'&&/^multiattack\. the [a-z]+ makes (one|two) ([a-z ]+) attacks? and one ([a-z ]+) attack, or it makes (two|three) ([a-z ]+) attacks\.$/.exec(text)
    const strikeId=(name:string)=>{
      const matches=parts.filter(p=>p.name.toLowerCase()===name&&p.strike&&!p.strike.forms)
      return matches.length===1?matches[0].id:undefined
    }
    let breathSwap:SourceRow['breathSwap']
    const cone=edition==='2024'&&/^multiattack\. the dragon makes three rend attacks\. it can replace (one attack|two attacks) with a use of (sleep|repulsion|slowing|paralyzing) breath\.$/.exec(text)
    const chimera=edition==='2014'?
      text==='multiattack. the chimera makes three attacks: one with its bite, one with its horns, and one with its claws. when its fire breath is available, it can use the breath in place of its bite or horns.':
      text==='multiattack. the chimera makes one ram attack, one bite attack, and one claw attack. it can replace the claw attack with a use of fire breath if available.'
    const differentTargets=edition==='2014'&&text==='multiattack. the tyrannosaurus makes two attacks: one with its bite and one with its tail. it can’t make both attacks against the same target.'
    let followOnHit:string|undefined
    let strikeSwap:SourceRow['strikeSwap']
    if(capped){
      const picks=(owner.name==='Wereboar'?['Maul','Tusks']:['Shortsword','Hand Crossbow','Bite']).map(name=>{
        const found=parts.filter(p=>p.name.startsWith(name+' (')&&p.strike?.forms?.includes('Hybrid'))
        assert.equal(found.length,1)
        return found[0].id
      })
      // Ordinary attacks consume the narrower slot before the optional natural weapon.
      multi=[picks.slice(0,-1),picks]
    }else if(bear||tiger){
      const picks=(bear?['Claw','Greataxe']:['Scimitar','Longbow','Claw']).map(name=>{
        const found=parts.filter(p=>p.name.startsWith(name+' (')&&p.strike?.forms?.includes('Hybrid'))
        assert.equal(found.length,1)
        return found[0].id
      })
      multi=[picks,picks]
    }else if(edition==='2014'&&text==='multiattack. the merrow makes two attacks: one with its bite and one with its claws or harpoon.'){
      const bite=strikeId('bite'),claws=strikeId('claws'),hook=strikeId('harpoon')
      assert(bite&&claws&&hook)
      multi=[bite,[claws,hook]]
    }else if(edition==='2024'&&text==='multiattack. the planetar makes three radiant sword attacks or uses holy burst twice.'){
      const sword=strikeId('radiant sword')
      const burst=parts.filter(p=>p.name==='Holy Burst'&&p.data.section==='Actions')
      assert(sword&&burst.length===1)
      multi=[sword,sword,sword]
      alternateSeries=[burst[0].id,burst[0].id]
    }else if(edition==='2014'&&text==='multiattack. the wyvern makes two attacks: one with its bite and one with its stinger. while flying, it can use its claws in place of one other attack.'){
      const bite=strikeId('bite'),sting=strikeId('stinger'),claws=strikeId('claws')
      assert(bite&&sting&&claws)
      multi=[bite,sting]
      strikeSwap={action:claws,flying:true}
    }else if(edition==='2014'&&text==='multiattack. the drider makes three attacks, either with its longsword or its longbow. it can replace one of those attacks with a bite attack.'){
      const bite=strikeId('bite'),sword=strikeId('longsword'),bow=strikeId('longbow')
      assert(bite&&sword&&bow)
      multi=[sword,sword,sword]
      alternateSeries=[bow,bow,bow]
      strikeSwap={action:bite,flying:false}
    }else if(edition==='2014'&&text==='multiattack. the grick makes one attack with its tentacles. if that attack hits, the grick can make one beak attack against the same target.'){
      const tentacles=strikeId('tentacles')
      followOnHit=strikeId('beak')
      assert(tentacles&&followOnHit)
      multi=[tentacles]
    }else if(differentTargets){
      const bite=strikeId('bite'),tail=strikeId('tail')
      assert(bite&&tail)
      multi=[bite,tail]
    }else if(cone||chimera){
      const label=cone?cone[2]+' breath':'fire breath (recharge 5–6)'
      const breaths=parts.filter(p=>p.name.toLowerCase()===label&&(p.breath||p.controlBreath||p.repulsion||p.slowing))
      assert.equal(breaths.length,1)
      const names=cone?['rend','rend','rend']:edition==='2014'?['bite','horns','claws']:['ram','bite','claw']
      const strikes=names.map(name=>{
        const key=strikeId(name)
        assert(key)
        return key
      })
      multi=strikes
      breathSwap={action:breaths[0].id,eligible:cone?[strikes[0]]:edition==='2014'?strikes.slice(0,2):[strikes[2]],
        cost:cone&&cone[1]==='two attacks'?2:1}
    }else if(swap){
      const base=strikeId(swap[2]),sub=strikeId(swap[3])
      if(!base||!sub) return
      // Spend the fixed slots first so the substitution remains available.
      multi=[...Array<string>(swap[1]==='two'?1:2).fill(base),[base,sub]]
    }else if(either){
      const a=strikeId(either[2]),b=strikeId(either[3]),alt=strikeId(either[5])
      if(!a||!b||!alt) return
      multi=either[1]==='two'?[a,a,b]:[a,b]
      alternateSeries=Array<string>(either[4]==='two'?2:3).fill(alt)
    }else if(edition==='2014'&&text==='multiattack. the erinyes makes three attacks.'){
      const bow=strikeId('longbow'),blade=strikeId('longsword')
      assert(bow&&blade)
      multi=Array.from({length:3},()=>[blade,bow])
    }else if(edition==='2014'&&text==='multiattack. the dragon turtle makes three attacks: one with its bite and two with its claws. it can make one tail attack in place of its two claw attacks.'){
      const [bite,claw,tail]=['Bite','Claw','Tail'].map(name=>{
        const found=parts.filter(p=>p.name===name&&p.strike?.reach)
        assert.equal(found.length,1)
        return found[0].id
      })
      multi=[bite,claw,claw]
      alternateSeries=[bite,tail]
    }else if(edition==='2014'&&text==='multiattack. the veteran makes two longsword attacks. if it has a shortsword drawn, it can also make a shortsword attack.'){
      const blades=['Longsword','Shortsword'].map(name=>{
        const found=parts.filter(p=>p.name===name&&p.strike?.reach)
        assert.equal(found.length,1)
        return found[0].id
      })
      multi=[blades[0],blades[0]]
      extraBlade=blades[1]
      put(index.dependencies,row.id,extraBlade)
      put(index.reverse,extraBlade,row.id)
    }else if(edition==='2014'&&text==='multiattack. the gladiator makes three melee attacks or two ranged attacks.'){
      const melee=parts.filter(p=>p.strike?.reach)
      const shots=parts.filter(p=>p.strike?.range)
      assert.deepEqual(melee.map(p=>p.name),['Spear','Shield Bash'])
      assert.deepEqual(shots.map(p=>p.name),['Spear'])
      multi=Array.from({length:3},()=>melee.map(p=>p.id))
      alternateSeries=[shots[0].id,shots[0].id]
      meleeSequence='alternative'
    }else if(choice){
      function pickMode(name:string,ranged:boolean){
        const matched=parts.filter(p=>p.name===name&&(ranged?p.strike?.range:p.strike?.reach))
        assert.equal(matched.length,1)
        return matched[0].id
      }
      multi=choice[0].map(name=>pickMode(name,false))
      alternateSeries=Array<string>(2).fill(pickMode(choice[1],true))
      meleeSequence='alternative'
    }else if(anyMelee){
      const melee=parts.filter(p=>p.data.section==='Actions'&&/\. Melee (?:or Ranged )?(Weapon|Spell) Attack:/.test(lines.slice(...p.span).join(' ')))
      assert(melee.length&&melee.every(p=>p.strike?.reach))
      const options=melee.map(p=>p.id)
      meleeSequence=anyMelee[1]?'distinct':'free'
      assert(meleeSequence!=='distinct'||options.length>=2)
      const slot=options.length===1?options[0]:options
      multi=[slot,slot]
    }else if(edition==='2014'&&text==='multiattack. the sahuagin makes two melee attacks: one with its bite and one with its claws or spear.'){
      const attacks=['Bite','Claws','Spear'].map(name=>{
        const found=parts.filter(p=>p.name===name&&p.strike?.reach)
        assert.equal(found.length,1)
        return found[0].id
      })
      meleeSequence='paired'
      multi=[attacks[0],attacks.slice(1)]
    }else if(split||efreeti||scout){
      const pick=(title:string)=>{
        const matches=parts.filter(p=>p.name.toLowerCase()===title&&p.strike)
        assert(matches.length===1)
        return matches[0].id
      }
      const count=split&&split[1]==='three'?3:2
      if(split) assert(split[1]===split[5]&&(split[3]==='two')===(count===3))
      multi=split?[pick(split[2]),...Array<string>(count-1).fill(pick(split[4]==='claws'?'claw':'hooves'))]:
        Array<string>(2).fill(pick(scout?'shortsword':'scimitar'))
      alternateSeries=Array<string>(count).fill(pick(split?(split[6]==='tail spikes'?'tail spike':split[6]):scout?'longbow':'hurl flame'))
      assert(!multi.includes(alternateSeries[0]))
    }else if(dragon){
      const fear=parts.filter(p=>p.presence)
      const bite=parts.filter(p=>p.name==='Bite'&&p.strike)
      const claw=parts.filter(p=>p.name==='Claw'&&p.strike)
      assert(fear.length===1&&bite.length===1&&claw.length===1)
      openingPresence=fear[0].id
      put(index.dependencies,row.id,openingPresence)
      put(index.reverse,openingPresence,row.id)
      multi=[bite[0].id,claw[0].id,claw[0].id]
    }else multi=compileMulti(row,lines,parts)
    if(!multi) return
    replace(row,{...row,multi,...(capped?{humanoidOrHybrid:true as const}:{}),...(bear||tiger?{repeatForms:bear?['Bear','Hybrid','Humanoid']:['Hybrid','Humanoid']}:{}),...(strikeSwap?{strikeSwap}:{}),...(followOnHit?{followOnHit}:{}),...(differentTargets?{differentTargets:true as const}:{}),...(breathSwap?{breathSwap}:{}),...(extraBlade?{extraBlade}:{}),...(meleeSequence?{meleeSequence}:{}),...(alternateSeries?{alternateSeries}:{}),...(openingPresence?{openingPresence}:{})})
    for(const key of new Set([...multi.flat(),...alternateSeries??[],...(strikeSwap?[strikeSwap.action]:[]),...(followOnHit?[followOnHit]:[]),...(breathSwap?[breathSwap.action]:[])])){
      put(index.dependencies,row.id,key)
      put(index.reverse,key,row.id)
    }
}

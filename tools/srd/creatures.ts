import assert from 'node:assert/strict'
import {damageTypes,sizes} from '../../src/domain/srd/registry.ts'
import type {Strike,Trait,Defense,CreatureStats,Edition,SourceRow} from '../../src/domain/srd/registry.ts'

export function compileStats(row:SourceRow,edition:Edition,skillIds:Map<string,string>,conditionIds:Map<string,string>):CreatureStats{
  const {name,data}=row
  const attributes=data.attributes as Record<string,string>
  const abilities=data.abilities as Record<string,{modifier:number,score:number,save?:number|string}>
  const saves:CreatureStats['saves']={}
  for(const key of ['Str','Dex','Con','Int','Wis','Cha']){
    const {score,modifier,save}=abilities[key]
    assert.equal(modifier,Math.floor((score-10)/2))
    if(edition==='2014') saves[key]=modifier
    else if(typeof save==='number'&&Number.isInteger(save)) saves[key]=save
    else {
      assert(name==='Young White Dragon'&&key==='Int'&&save==='2')
      saves[key]=null
    }
  }
  if(edition==='2014'&&attributes['Saving Throws']){
    for(const entry of attributes['Saving Throws'].split(', ')){
      const match=/^(Str|Dex|Con|Int|Wis|Cha) ([+−-]\d+)$/.exec(entry)
      assert(match)
      saves[match[1]]=Number(match[2].replace('−','-'))
    }
  }
  let initiative=abilities.Dex.modifier
  let score:number|null=null
  if(data.initiative!==null){
    const digits=/^([+−-]\d+) \((\d+)\)$/.exec(String(data.initiative))
    assert(edition==='2024'&&digits)
    initiative=Number(digits[1].replace('−','-'))
    score=Number(digits[2])
  }
  const value=String(data.hitPoints)
  const match=/^(\d+) \((\d+)d(\d+)(?: ([+−-]) (\d+))?\)$/.exec(value)
  let hp:CreatureStats['hp']
  if(match){
    const [average,count,sides]=match.slice(1,4).map(Number)
    const adjustment=Number(match[5]??0)*(match[4]===undefined||match[4]==='+'?1:-1)
    assert.equal(adjustment,count*abilities.Con.modifier)
    assert.equal(average,Math.max(1,Math.floor(count*(sides+1)/2)+adjustment))
    hp={kind:'fixed',size:String(data.identity).split(' ')[0],count,average}
  }else if(name==='Avatar of Death'){
    assert(/^half the (hit point|HP) maximum of its summoner$/i.test(value))
    hp={kind:'avatar'}
  }else{
    assert.equal(edition,'2024')
    if(name==='Animated Object'){
      assert.equal(value,'10 (Medium or smaller), 20 (Large), 40 (Huge)')
      hp={kind:'object'}
    }else{
      const formula=/^(\d+) \+ (\d+) (?:per spell level |for each spell level above (\d+))/.exec(value)
      assert(formula)
      const minimum=Number(formula[3]??2)
      hp={kind:'summoned',base:Number(formula[1])+(formula[3]?0:minimum*Number(formula[2])),
        minimum,perLevel:Number(formula[2])}
    }
  }
  const skills:CreatureStats['skills']={}
  for(const entry of attributes.Skills?.split(', ')??[]){
    const match=/^([A-Za-z ]+) \+(\d+)(?: \(\+(\d+) in dim light or darkness\))?$/.exec(entry)
    assert(match,'skill '+entry)
    const id=skillIds.get(match[1])
    assert(id&&!Object.hasOwn(skills,id))
    skills[id]={bonus:Number(match[2])}
    if(match[3]) skills[id].lowLight=Number(match[3])
  }
  const senses:CreatureStats['senses']={passive:0,blindsight:0,blindBeyond:false,darkvision:0,
    magicalDarkness:false,ratOnly:false,truesight:0,tremorsense:0}
  for(const entry of attributes.Senses.toLowerCase().split(/[,;] /)){
    const passive=/^passive perception (\d+)$/.exec(entry)
    if(passive){assert.equal(senses.passive,0);senses.passive=Number(passive[1]);continue}
    const match=/^(blindsight|darkvision|truesight|tremorsense) (\d+) ft\.(.*)$/.exec(entry)
    assert(match,'sense '+entry)
    const key=match[1] as 'blindsight'|'darkvision'|'truesight'|'tremorsense'
    assert.equal(senses[key],0)
    senses[key]=Number(match[2])
    if(!match[3]) continue
    switch(match[3]){
      case ' (rat form only)':senses.ratOnly=true;break
      case ' (unimpeded by magical darkness)':senses.magicalDarkness=true;break
      case ' or 10 ft. while deafened (blind beyond this radius)':
        senses.deafenedRange=10
        senses.blindBeyond=true
        break
      case ' (blind beyond this radius)':senses.blindBeyond=true;break
      default:throw Error('sense exception '+entry)
    }
  }
  assert(senses.passive>0)
  const {defenses,conditionImmunity}=compileDefenses(attributes,conditionIds)
  const demon=edition==='2024'&&String(data.identity).includes('Fiend (Demon)')
  return {...(demon?{demon:true as const}:{}),traits:{},hp,initiative,score,saves,skills,senses,defenses,conditionImmunity,...mobility(data)}
}

function compileDefenses(attrs:Record<string,string>,conditionIds:Map<string,string>){
  const defenses:Defense[]=[]
  const conditionImmunity:CreatureStats['conditionImmunity']={}
  for(const [field,text] of Object.entries(attrs)){
    if(!/Immunities|Vulnerabilities|Resistance/.test(field)) continue
    const effect=field.includes('Immunities')?'immune':field.includes('Resistance')?'resistant':'vulnerable'
    for(const segment of text.split('; ')){
      const phrase=segment.toLowerCase()
      const physical=['Bludgeoning','Piercing','Slashing'] as const
      if(phrase.includes('from nonmagical attacks')){
        const [prefix,suffix]=phrase.split(' from nonmagical attacks')
        assert(prefix==='piercing and slashing'||prefix==='bludgeoning, piercing, and slashing')
        const when=!suffix?'nonmagical':suffix===' that aren’t adamantine'?'notAdamantine':
          [' that aren’t silvered',' not made with silvered weapons'].includes(suffix)?'notSilvered':null
        assert(when)
        defenses.push({effect,types:prefix.startsWith('piercing')?['Piercing','Slashing']:[...physical],when})
      }else if(phrase==='nonmagical bludgeoning, piercing, and slashing (from stoneskin)'){
        defenses.push({effect,types:[...physical],when:'stoneskin'})
      }else if(phrase==='damage from spells'){
        defenses.push({effect,types:['spell'],when:'always'})
      }else if(phrase==='damage type chosen for the draconic origin trait below'){
        defenses.push({effect,types:['origin'],when:'always'})
      }else if(phrase==='piercing from magic weapons wielded by good creatures'){
        defenses.push({effect,types:['Piercing'],when:'goodMagic'})
      }else if(phrase==='piercing damage from weapons wielded by creatures under the effect of a bless spell'){
        defenses.push({effect,types:['Piercing'],when:'blessed'})
      }else{
        const types:Defense['types']=[]
        for(const token of segment.split(', ')){
          const label=token[0].toUpperCase()+token.slice(1)
          const damage=damageTypes.find(d=>d===label)
          if(damage){types.push(damage);continue}
          const id=conditionIds.get(label.split(' (')[0])
          assert(id&&effect==='immune'&&(!label.includes('(')||['Charmed (with Mind Blank)',
            'Charmed (except from its vampire master)'].includes(label)),'unknown defense '+token)
          conditionImmunity[id]=label.endsWith('(with Mind Blank)')?'mindBlank':
            label.includes('except from')?'exceptMaster':'always'
        }
        // Mind Blank explicitly grants both Psychic and Charmed immunity.
        if(types.length) defenses.push({effect,types,when:text==='Psychic; Charmed (with Mind Blank)'?'mindBlank':'always'})
      }
    }
  }
  return {defenses,conditionImmunity}
}

function mobility(data:SourceRow['data']){
  const armor=String(data.armor)
  const ac:CreatureStats['ac']={base:parseInt(armor),spell:armor.includes('spell level')||armor.includes('spell’s level')}
  const other=armor.match(/\d+/g)!
  if(!ac.spell&&other.length>1){
    const when=armor.includes('while prone')?'prone':armor.includes('with mage armor')?'mage armor':
      armor.includes('with barkskin')?'barkskin':armor.includes('hybrid form')?'changed':null
    assert(when&&other.length===2)
    ac.alternative={when,value:Number(other[1])}
  }
  const speed=String(data.speed).toLowerCase()
  const movement:CreatureStats['movement']={walk:parseInt(speed),fly:0,climb:0,swim:0,burrow:0,hover:speed.includes('(hover)')}
  const form=/^\d+ ft\. (?:\(|, )?(\d+) ft\./.exec(speed.replace(' ft., ',' ft. '))
  if(form){
    const climb=/climb (\d+) ft\./.exec(speed)
    movement.animal={walk:Number(form[1]),climb:climb?Number(climb[1]):0,hybrid:speed.includes('hybrid')}
  }
  for(const match of speed.matchAll(/(fly|climb|swim|burrow) (\d+) ft\./g)){
    const key=match[1] as 'fly'|'climb'|'swim'|'burrow'
    if(!form||key!=='climb') movement[key]=Number(match[2])
  }
  if(speed.includes('wasp only')) movement.flight='wasp'
  if(speed.includes('requires level 4+')) movement.flight='level4'
  if(speed.includes('gm’s choice')) movement.flight='choice'
  assert(Number.isInteger(movement.walk)&&Number.isInteger(ac.base))
  assert.equal(Boolean(form),speed.includes('form'))
  return {movement,ac}
}

export function compileBurst(row:SourceRow,lines:string[],edition:Edition,conditions:Map<string,string>):Trait{
  const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
  const base={kind:'burst'} as const
  if(edition==='2014'&&text==='Death Burst. When the mephit dies, it explodes in a burst of dust. Each creature within 5 feet of it must then succeed on a DC 10 Constitution saving throw or be blinded for 1 minute. A blinded creature can repeat the saving throw on each of its turns, ending the effect on itself on a success.'){
    const condition=conditions.get('Blinded')
    assert(condition)
    return {...base,radius:5,dc:10,ability:'Con',effect:{kind:'blind',condition}}
  }
  if(edition==='2014'&&text==='Death Burst. When the mephit dies, it explodes in a cloud of steam. Each creature within 5 feet of the mephit must succeed on a DC 10 Dexterity saving throw or take 4 (1d8) fire damage.')
    return {...base,radius:5,dc:10,ability:'Dex',effect:{kind:'damage',count:1,sides:8,damage:'Fire',ignite:false,negate:true}}
  const modern=edition==='2024'
  const m=modern?
    /^Death Burst\. The (?:magmin|mephit) explodes when it dies\. (Dexterity|Constitution) Saving Throw: DC (\d+), each creature in a (\d+)-foot Emanation originating from the (?:magmin|mephit)\. Failure: (\d+) \((\d+)d([46])\) (Fire|Cold|Bludgeoning) damage\. Success: Half damage\.$/.exec(text):
    /^Death Burst\. When the (?:magmin|mephit) dies, it explodes in a burst of (?:fire and magma|jagged ice|lava)\. Each creature within (\d+) feet of it must make a DC (\d+) (Dexterity) saving throw, taking (\d+) \((\d+)d([68])\) (fire|slashing) damage on a failed save, or half as much damage on a successful one\.( Flammable objects that aren’t being worn or carried in that area are ignited\.)?$/.exec(text)
  assert(m,text)
  const count=Number(m[5]),sides=Number(m[6]) as 4|6|8
  assert.equal(Math.floor(count*(sides+1)/2),Number(m[4]))
  const damage=damageTypes.find(d=>d.toLowerCase()===m[7].toLowerCase())
  assert(damage)
  return {...base,radius:Number(m[modern?3:1]),dc:Number(m[2]),ability:m[1]==='Constitution'?'Con':'Dex',
    effect:{kind:'damage',count,sides,damage,ignite:!!m[8],negate:false}}
}

export function compileTrait(row:SourceRow,lines:string[],edition:Edition,prevention:ReadonlyMap<string,string>):Trait|undefined{
  const {name}=row
  if(['Exalted Restoration','Demonic Restoration','Diabolical Restoration'].includes(name)){
    assert.equal(edition,'2024')
    const home=name==='Exalted Restoration'?'Mount Celestia':name==='Demonic Restoration'?'Abyss':'Nine Hells'
    const place=home==='Mount Celestia'?home:'the '+home
    const remains=home==='Abyss'?'ichor':home==='Nine Hells'?'sulfurous smoke':'none'
    const fate=remains==='ichor'?'dissolves into ichor':remains==='none'?'disappears':'disappears in sulfurous smoke'
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    assert(text.startsWith(name+'. If the ')&&text.endsWith(' dies outside '+place+', its body '+fate+
      ', and it gains a new body instantly, reviving with all its Hit Points somewhere in '+place+'.'))
    return {kind:'restoration',home,remains}
  }
  if(['Rejuvenation','Fiendish Restoration','Celestial Restoration'].includes(name)){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    if(text.includes('the naga')){
      const celestial=name==='Celestial Restoration'
      assert.equal(edition==='2014',name==='Rejuvenation')
      assert.equal(text,name+'. '+(celestial?
        'If the naga dies, it returns to life in 1d6 days and regains all its Hit Points unless Dispel Evil and Good is cast on its remains.':
        'If it dies, the naga returns to life in 1d6 days and regains all its '+(edition==='2014'?'hit points':'Hit Points')+
        '. Only a '+(edition==='2014'?'wish':'Wish')+' spell can prevent this trait from functioning.'))
      const prevent=celestial?'Dispel Evil and Good':'Wish'
      const spell=prevention.get(prevent)
      assert(spell)
      return {kind:'naga',prevent,spell}
    }
  }
  if(name==='Rejuvenation'||name==='Eldritch Restoration'){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    if(name==='Eldritch Restoration'){
      assert.equal(edition,'2024')
      assert.equal(text,'Eldritch Restoration. If destroyed, the aboleth gains a new body in 5d10 days, reviving with all its Hit Points in the Far Realm or another location chosen by the GM.')
      return {kind:'rebuild',anchor:'Far Realm',dice:5}
    }
    assert.equal(edition,'2014')
    const lich=text.includes('phylactery')
    assert.equal(text,lich?
      'Rejuvenation. If it has a phylactery, a destroyed lich gains a new body in 1d10 days, regaining all its hit points and becoming active again. The new body appears within 5 feet of the phylactery.':
      'Rejuvenation. A destroyed mummy lord gains a new body in 24 hours if its heart is intact, regaining all its hit points and becoming active again. The new body appears within 5 feet of the mummy lord’s heart.')
    return {kind:'rebuild',anchor:lich?'phylactery':'heart',dice:lich?1:0}
  }
  if(name==='Hellish Restoration'){
    assert.equal(edition,'2024')
    assert.equal(lines.slice(...row.span).join(' ').replaceAll('- ',''),
      'Hellish Restoration. If the lemure dies in the Nine Hells, it revives with all its Hit Points in 1d10 days unless it is killed by a creature under the effects of a Bless spell or its remains are sprinkled with Holy Water.')
    const bless=prevention.get('Bless'),water=prevention.get('Holy Water')
    assert(bless&&water)
    return {kind:'hellish',bless,water}
  }
  if(name==='Undead Restoration'){
    assert.equal(edition,'2024')
    assert.equal(lines.slice(...row.span).join(' ').replaceAll('- ',''),
      'Undead Restoration. If destroyed, the mummy gains a new body in 24 hours if its heart is intact, reviving with all its Hit Points. The new body appears in an unoccupied space within the mummy’s lair. The heart is a Tiny object that has AC 17, HP 10, and Immunity to all damage except Fire.')
    return {kind:'undeadReturn',ac:17,hp:10,size:'Tiny'}
  }
  if(name==='Aggressive'||name==='Bubble Dash'||name==='Charge'&&edition==='2024'&&row.data.section==='Bonus Actions'){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    if(name==='Aggressive'){
      assert(edition==='2014'&&text==='Aggressive. As a bonus action, the orc can move up to its speed toward a hostile creature that it can see.')
      return {kind:'rush',cost:'bonus',mode:'aggressive',half:false}
    }
    assert.equal(edition,'2024')
    if(name==='Bubble Dash'){
      const half=text.includes('half its')
      assert.equal(row.data.section,half?'Bonus Actions':'Actions')
      assert.equal(text,'Bubble Dash. While underwater, the seahorse moves up to '+(half?'half ':'')+'its Swim Speed without provoking Opportunity Attacks.')
      return {kind:'rush',cost:half?'bonus':'action',mode:'swim',half}
    }
    const half=text.includes('troll')
    assert.equal(text,half?'Charge. The troll moves up to half its Speed straight toward an enemy it can see.':
      'Charge. The xorn moves up to its Speed or Burrow Speed straight toward an enemy it can sense.')
    return {kind:'rush',cost:'bonus',mode:half?'charge':'burrowCharge',half}
  }
  if(edition==='2014'&&['Cunning Action','Nimble Escape','Shadow Stealth'].includes(name)){
    assert.equal(row.data.section,'Traits')
    const access=name==='Shadow Stealth'?'shadow':name==='Nimble Escape'?'nimble':'cunning'
    assert.equal(lines.slice(...row.span).join(' '),access==='shadow'?
      'Shadow Stealth. While in dim light or darkness, the shadow can take the Hide action as a bonus action.':access==='nimble'?
      'Nimble Escape. The goblin can take the Disengage or Hide action as a bonus action on each of its turns.':
      'Cunning Action. On each of its turns, the spy can use a bonus action to take the Dash, Disengage, or Hide action.')
    return {kind:'evasive',access}
  }
  if(edition==='2024'&&['Cunning Action','Nimble Escape','Shadow Stealth'].includes(name)){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    assert.equal(row.data.section,'Bonus Actions')
    if(name==='Shadow Stealth'){
      assert.equal(text,'Shadow Stealth. While in Dim Light or Darkness, the shadow takes the Hide action.')
      return {kind:'evasive',access:'shadow'}
    }
    const dash=name==='Cunning Action'
    assert(dash?/^Cunning Action\. The (assassin|spy) takes the Dash, Disengage, or Hide action\.$/.test(text):
      /^Nimble Escape\. The (goblin|tiger|panther) takes the Disengage or Hide action\.$/.test(text))
    return {kind:'evasive',access:dash?'cunning':'nimble'}
  }
  if(name==='Agile'){
    assert(edition==='2024'&&/^Agile\. The (deer|rat) doesn’t provoke an Opportunity Attack when it moves out of an enemy’s reach\.$/.test(lines.slice(...row.span).join(' ')))
    return {kind:'agile'}
  }
  if(name==='Divine Awareness'){
    assert(/^Divine Awareness\. The (planetar|solar) knows if it hears a lie\.$/.test(lines.slice(...row.span).join(' ')))
    return {kind:'awareness'}
  }
  if(name==='Underwater Camouflage'||name==='Snow Camouflage'){
    const snow=name==='Snow Camouflage'
    assert.equal(edition,'2014')
    assert.equal(lines.slice(...row.span).join(' '),snow?
      'Snow Camouflage. The wolf has advantage on Dexterity (Stealth) checks made to hide in snowy terrain.':
      'Underwater Camouflage. The octopus has advantage on Dexterity (Stealth) checks made while underwater.')
    return {kind:snow?'snow':'underwater'}
  }
  if(name==='Death Throes'){
    const modern=edition==='2024'
    assert.equal(lines.slice(...row.span).join(' ').replaceAll('- ',''),modern?
      'Death Throes. The balor explodes when it dies. Dexterity Saving Throw: DC 20, each creature in a 30-foot Emanation originating from the balor. Failure: 31 (9d6) Fire damage plus 31 (9d6) Force damage. Success: Half damage. Failure or Success: If the balor dies outside the Abyss, it gains a new body instantly, reviving with all its Hit Points somewhere in the Abyss.':
      'Death Throes. When the balor dies, it explodes, and each creature within 30 feet of it must make a DC 20 Dexterity saving throw, taking 70 (20d6) fire damage on a failed save, or half as much damage on a successful one. The explosion ignites flammable objects in that area that aren’t being worn or carried, and it destroys the balor’s weapons.')
    return {kind:'throes',ability:'Dex',radius:30,dc:20,count:modern?9:20,sides:6,damage:'Fire'}
  }
  if(name==='Fire Aura'&&edition==='2024'){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    const m=/^Fire Aura\. At the end of each of the (azer|salamander|balor|elemental)’s turns, each creature( of the \1’s choice)? in a (5|10)-foot Emanation originating from the \1 takes (\d+) \(([123])d(6|8|10)\) Fire damage( unless the azer has the Incapacitated condition)?\.( Creatures and flammable objects in the Emanation start burning\.)?$/.exec(text)
    assert(m,text)
    const count=Number(m[5]) as 1|2|3,sides=Number(m[6]) as 6|8|10
    assert.equal(Math.floor(count*(sides+1)/2),Number(m[4]))
    return {kind:'fireAura',radius:Number(m[3]) as 5|10,count,sides,choose:!!m[2],conscious:!!m[7],ignite:!!m[8]}
  }
  if(edition==='2014'&&(name==='Heated Body'||name==='Fire Aura')){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    const aura=name==='Fire Aura'
    const prefix=aura?'Fire Aura. At the start of each of the balor’s turns, each creature within 5 feet of it takes 10 (3d6) fire damage, and flammable objects in the aura that aren’t being worn or carried ignite. ':'Heated Body. '
    assert(text.startsWith(prefix))
    const m=/^A creature that touches the (azer|salamander|remorhaz|balor) or hits it with a melee attack while within 5 feet of it takes (\d+) \(([123])d(6|10)\) fire damage\.$/.exec(text.slice(prefix.length))
    assert(m)
    const count=Number(m[3]) as 1|2|3,sides=Number(m[4]) as 6|10
    assert.equal(Math.floor(count*(sides+1)/2),Number(m[2]))
    if(aura) assert(count===3&&sides===6)
    return {kind:'heated',count,sides,aura}
  }
  if(name==='Fire Form'){
    const legacy=edition==='2014'
    assert.equal(lines.slice(...row.span).join(' ').replaceAll('- ',''),legacy?
      'Fire Form. The elemental can move through a space as narrow as 1 inch wide without squeezing. A creature that touches the elemental or hits it with a melee attack while within 5 feet of it takes 5 (1d10) fire damage. In addition, the elemental can enter a hostile creature’s space and stop there. The first time it enters a creature’s space on a turn, that creature takes 5 (1d10) fire damage and catches fire; until someone takes an action to douse the fire, the creature takes 5 (1d10) fire damage at the start of each of its turns.':
      'Fire Form. The elemental can move through a space as narrow as 1 inch without expending extra movement to do so, and it can enter a creature’s space and stop there. The first time it enters a creature’s space on a turn, that creature takes 5 (1d10) Fire damage.')
    return {kind:'fireForm',count:1,sides:10,legacy}
  }
  if(name==='Earth Glide'||name==='Tunneler'||name==='Water Form'){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','').replace(/[\u00ad\u2010]/g,'')
    if(name==='Earth Glide'){
      assert(/^Earth Glide\. The (elemental|xorn) can burrow through nonmagical, unworked earth and stone\. While doing so, the \1 doesn’t disturb the material it moves through\.$/.test(text),text)
      return {kind:'glide'}
    }
    if(name==='Tunneler'){
      assert(/^Tunneler\. The (ankheg|worm) can burrow through solid rock at half its burrow speed and leaves a 10-foot-diameter tunnel in its wake\.$/i.test(text),text)
      return {kind:'tunnel'}
    }
    assert.equal(text,edition==='2014'?
      'Water Form. The elemental can enter a hostile creature’s space and stop there. It can move through a space as narrow as 1 inch wide without squeezing.':
      'Water Form. The elemental can enter an enemy’s space and stop there. It can move through a space as narrow as 1 inch without expending extra movement to do so.')
    return {kind:'waterForm'}
  }
  if(name==='Water Susceptibility'){
    const roll=edition==='2024'
    assert.equal(lines.slice(...row.span).join(' ').replaceAll('- ',''),roll?
      'Water Susceptibility. The elemental takes 3 (1d6) Cold damage for every 5 feet the elemental moves in water or for every gallon of water splashed on it.':
      'Water Susceptibility. For every 5 feet the elemental moves in water, or for every gallon of water splashed on it, it takes 1 cold damage.')
    return {kind:'waterHarm',roll}
  }
  if(['Acid Absorption','Fire Absorption','Lightning Absorption'].includes(name)){
    const damage=name==='Acid Absorption'?'Acid':name==='Fire Absorption'?'Fire':'Lightning'
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    const m=/^(Acid|Fire|Lightning) Absorption\. Whenever the (?:golem|shambling mound) is subjected to \1 damage, it (?:takes no damage and (?:instead )?)?regains a number of hit points equal to the \1 damage dealt\.$/i.exec(text)
    assert(m&&m[1]===damage,text)
    return {kind:'absorb',damage}
  }
  if(name==='Freeze'){
    assert.equal(lines.slice(...row.span).join(' '),edition==='2014'?
      'Freeze. If the elemental takes cold damage, it partially freezes; its speed is reduced by 20 feet until the end of its next turn.':
      'Freeze. If the elemental takes Cold damage, its Speed decreases by 20 feet until the end of its next turn.')
    return {kind:'freeze'}
  }
  if(edition==='2024'&&(name==='Bloodied Frenzy'||name==='Bloodied Fury')){
    const text=lines.slice(...row.span).join(' ').replaceAll('- ','')
    if(text==='Bloodied Frenzy. While Bloodied, the berserker has Advantage on attack rolls and saving throws.')
      return {kind:'bloodied',scope:'attackSave'}
    if(text==='Bloodied Fury. While Bloodied, the boar has Advantage on attack rolls.')
      return {kind:'bloodied',scope:'attack'}
    assert.equal(text,'Bloodied Fury. The boar has Advantage on melee attack rolls while it is Bloodied.')
    return {kind:'bloodied',scope:'melee'}
  }
  if(name==='Leap'||name==='Running Leap'||name==='Evasion'){
    const text=lines.slice(...row.span).join(' ').replace(/[\u00ad\u2010]/g,'')
    if(name==='Evasion'){
      const modern=edition==='2024'
      assert.equal(text,modern?
        'Evasion. If the assassin is subjected to an effect that allows it to make a Dexterity saving throw to take only half damage, the assassin instead takes no damage if it succeeds on the save and only half damage if it fails. It can’t use this trait if it has the Incapacitated condition.':
        'Evasion. If the assassin is subjected to an effect that allows it to make a Dexterity saving throw to take only half damage, the assassin instead takes no damage if it succeeds on the saving throw, and only half damage if it fails.')
      return {kind:'evasion',requiresCapacity:modern}
    }
    if(name==='Leap'){
      assert(edition==='2024'&&row.data.section==='Bonus Actions'&&
        /^Leap\. The (?:ape|bulette|half-dragon|hezrou|lamia) jumps up to 30 feet by spending 10 feet of movement\.$/.test(text))
      return {kind:'jump',mode:'bonus',range:30,cost:10}
    }
    assert(/^Running Leap\. With a 10-foot running start, the (?:lion|tiger) can long jump up to 25 feet\.$/i.test(text))
    return {kind:'jump',mode:'running',range:25,cost:10}
  }
  if(edition==='2014'){
    const text=lines.slice(...row.span).join(' ').replace(/[\u00ad\u2010]/g,'')
    if(/^Brave\. The (?:gladiator|knight) has advantage on saving throws against being frightened\.$/.test(text))
      return {kind:'saveEdge',against:'brave'}
    if(/^Dark Devotion\. The (?:cultist|fanatic) has advantage on saving throws against being charmed or frightened\.$/.test(text))
      return {kind:'saveEdge',against:'devotion'}
    if(/^Sure-Footed\. The (?:goat|mule) has advantage on Strength and Dexterity saving throws made against effects that would knock it prone\.$/.test(text))
      return {kind:'saveEdge',against:'footing'}
    if(text==='Duergar Resilience. The duergar has advantage on saving throws against poison, spells, and illusions, as well as to resist being charmed or paralyzed.')
      return {kind:'saveEdge',against:'resilience'}
    if(text==='Gnome Cunning. The gnome has advantage on Intelligence, Wisdom, and Charisma saving throws against magic.')
      return {kind:'saveEdge',against:'cunning'}
  }
  if(edition==='2014'&&name==='Relentless (Recharges after a Short or Long Rest)'){
    const match=/^If the (?:were)?boar takes (\d+) damage or less that would reduce it to 0 hit points, it is reduced to 1 hit point instead\.$/.exec(lines.slice(...row.span).join(' ').slice(name.length+2))
    assert(match)
    return {kind:'relentless',threshold:Number(match[1])}
  }
  if(!/^(Regeneration$|Incorporeal Movement$|Swarm$|Illumination$|False Appearance$|Stone Camouflage$|Light Sensitivity$|Sunlight Sensitivity$|Parry$|Reactive$|Devil’s Sight|Echolocation|Web Sense|Blood Frenzy|Ice Walk|Amorphous|Flyby|Magic Weapons|Siege Monster|Standing Leap|Web Walker|Magic Resistance|Pack Tactics|Amphibious|Water Breathing|Spider Climb|Legendary Resistance|Keen |Hold Breath)/.test(name)) return
  const body=lines.slice(...row.span).join(' ').replaceAll('- ','').toLowerCase()
  if(name==='Regeneration'){
    const amount=/regains (\d+) hit points at the start of (?:each of its turns|its turn)/.exec(body)
    assert(amount)
    const points=Number(amount[1])
    if(body.includes('acid or fire damage')){
      assert(body.endsWith('dies only if it starts its turn with 0 hit points and doesn’t regenerate.'))
      return {kind:'regeneration',points,mode:'troll'}
    }
    assert(body.includes('if it has at least 1 hit point'))
    if(body.includes('sunlight or running water')){
      assert(body.includes('radiant damage or damage from holy water'))
      return {kind:'regeneration',points,mode:'vampire'}
    }
    assert(body.endsWith('at least 1 hit point.'))
    return {kind:'regeneration',points,mode:'living'}
  }
  if(name==='Incorporeal Movement'){
    assert(body.endsWith('can move through other creatures and objects as if they were difficult terrain. it takes 5 (1d10) force damage if it ends its turn inside an object.'))
    return {kind:'incorporeal'}
  }
  if(name==='Swarm'){
    const match=/^swarm\. the swarm can occupy another creature’s space and vice versa, and the swarm can move through any opening large enough for a tiny (\w+)\. the swarm can’t regain hit points or gain temporary hit points\.$/.exec(body)
    assert(match)
    return {kind:'swarm',member:match[1]}
  }
  if(name==='Illumination'){
    const light=/sheds bright light in a (\d+)foot radius and dim light (?:in|for) an additional (\d+) feet\.$/.exec(body.replace(/[-­‐ ]+(?=foot radius)/g,''))
    assert(light)
    return {kind:'illumination',bright:Number(light[1]),dim:Number(light[2])}
  }
  if(name==='False Appearance'){
    const match=/remains motionless( and isn’t flying| without its underside exposed)?, it is indistinguishable from (.+)\.$/.exec(body)
    assert(match)
    return {kind:'appearance',form:match[2],except:match[1]?.includes('flying')?'flying':match[1]?'exposed':null}
  }
  if(name==='Stone Camouflage'){
    assert(body.endsWith('has advantage on dexterity (stealth) checks made to hide in rocky terrain.'))
    return {kind:'stone'}
  }
  if(name==='Light Sensitivity'){
    const visual=edition==='2014'
    assert.equal(body,'light sensitivity. while in bright light, the cloaker has disadvantage on attack rolls'+
      (visual?' and wisdom (perception) checks that rely on sight.':'.'))
    return {kind:'bright',visual}
  }
  if(name==='Sunlight Sensitivity'){
    assert(body.includes('while in sunlight')&&body.endsWith(edition==='2014'?
      'has disadvantage on attack rolls, as well as on wisdom (perception) checks that rely on sight.':
      'has disadvantage on ability checks and attack rolls.'))
    return {kind:'sun',allChecks:edition==='2024'}
  }
  if(name==='Reactive'){
    assert(/can take one reaction on every turn (in a|of) combat\.$/.test(body))
    return {kind:'reactive'}
  }
  if(name==='Parry'){
    const bonus=/adds ([2-5]) to its ac/.exec(body)
    assert(bonus)
    assert(edition==='2014'?body.includes('against one melee attack that would hit it')&&
      body.endsWith('must see the attacker and be wielding a melee weapon.'):
      body.includes('hit by a melee attack roll while holding a weapon.')&&body.endsWith('against that attack, possibly causing it to miss.'))
    return {kind:'parry',bonus:Number(bonus[1])}
  }
  if(name==='Devil’s Sight'){
    assert(body.includes('magical darkness doesn’t impede')&&body.endsWith('darkvision.'))
    return {kind:'devil'}
  }
  if(name==='Echolocation'){
    assert(body.endsWith('can’t use its blindsight while deafened.'))
    return {kind:'echo'}
  }
  if(name==='Web Sense'){
    assert(body.includes('while in contact with a web')&&body.endsWith('knows the exact location of any other creature in contact with the same web.'))
    return {kind:'webSense'}
  }
  if(name==='Amorphous'){
    assert(/can move through a space as narrow as 1 inch( wide without squeezing| without expending extra movement to do so)\.$/.test(body))
    return {kind:'amorphous'}
  }
  if(name==='Ice Walk'){
    // Legacy text prints "moment" in the difficult terrain clause.
    assert(/can move across and climb icy surfaces without needing to make an ability check. additionally, difficult terrain composed of ice or snow doesn’t cost it extra (moment|movement)\.$/.test(body))
    return {kind:'ice'}
  }
  if(name==='Blood Frenzy'){
    assert(/has advantage on (melee )?attack rolls against any creature that doesn’t have all its hit points\.$/.test(body))
    assert.equal(body.includes('melee'),edition==='2014')
    return {kind:'frenzy',meleeOnly:edition==='2014'}
  }
  if(name==='Flyby'){
    assert(/doesn’t provoke (an opportunity attack|opportunity attacks) when it flies out of an enemy’s reach\.$/.test(body))
    return {kind:'flyby'}
  }
  if(name==='Magic Weapons'){
    assert(edition==='2014'&&body.endsWith('weapon attacks are magical.'))
    return {kind:'enchanted'}
  }
  if(name==='Siege Monster'){
    assert(body.endsWith('deals double damage to objects and structures.'))
    return {kind:'siege'}
  }
  if(name==='Web Walker'){
    const locates=edition==='2024'
    assert(locates?/ignores movement restrictions caused by webs, and .+ knows the location of any other creature in contact with the same web\.$/.test(body):
      body.endsWith('ignores movement restrictions caused by webbing.'))
    return {kind:'web',locates}
  }
  if(name==='Standing Leap'){
    const match=/long jump is up to (\d+) feet and its high jump is up to (\d+) feet,? with or without a running start\.$/.exec(body)
    assert(match)
    return {kind:'leap',long:Number(match[1]),high:Number(match[2])}
  }
  if(name==='Magic Resistance'){
    assert(body.endsWith('has advantage on saving throws against spells and other magical effects.'))
    return {kind:'magic'}
  }
  if(name==='Pack Tactics'){
    assert(/has advantage on (an attack roll|attack rolls) against a creature if at least one of .+ allies is within 5 feet of the creature and the ally /.test(body))
    assert(body.endsWith(edition==='2014'?'isn’t incapacitated.':'doesn’t have the incapacitated condition.'))
    return {kind:'pack'}
  }
  if(name==='Amphibious'){
    assert(body.endsWith('can breathe air and water.'))
    return {kind:'amphibious'}
  }
  if(name==='Water Breathing'){
    assert(/can breathe only underwater\.( it can hold its breath for 1 hour outside water\.)?$/.test(body))
    return {kind:'water',outsideMinutes:body.includes('1 hour')?60:null}
  }
  if(name==='Hold Breath'){
    const match=/can hold its breath for (\d+) (hour|minutes)\.$/.exec(body)
    assert(match)
    return {kind:'breath',minutes:Number(match[1])*(match[2]==='hour'?60:1)}
  }
  if(name==='Spider Climb'){
    assert(/can climb difficult surfaces, including (along|upside down on) ceilings, without needing to make an ability check\.$/.test(body))
    return {kind:'spider',requiresClimb:body.includes('has a climb speed')}
  }
  if(name.startsWith('Keen ')){
    const match=/has advantage on wisdom \(perception\) checks that rely on (.+)\.$/.exec(body)
    assert(match)
    const senses=match[1].split(/, (?:or )?| or /)
    assert(senses.every(s=>['smell','sight','hearing'].includes(s)))
    return {kind:'keen',senses}
  }
  const limits=/^Legendary Resistance \((\d+)\/Day(?:, or (\d+)\/Day in Lair)?\)$/.exec(name)
  assert(limits&&body.endsWith('fails a saving throw, it can choose to succeed instead.'))
  return {kind:'legendary',daily:Number(limits[1]),lair:Number(limits[2]??limits[1])}
}

// Only complete, single-target melee entries with unconditional hit components.
// Keep any additional rider, choice or continuation out of this operation.
export function compileStrike(row:SourceRow,lines:string[],edition:Edition,conditionIds:Map<string,string>):Strike|undefined{
  if(row.data.section!=='Actions') return
  const body=lines.slice(...row.span).join(' ').replace(/- (?=[a-z])/g,'')
  const normalized=body.replace('reach 5 ft. and range 20/60 ft.','reach 5 ft. or range 20/60 ft.').replace(', ranged 150/600 ft.',', range 150/600 ft.').replace(' ft or range ',' ft. or range ').replace(' – ',' − ').replace(/(\d+) feet\./g,'$1 ft.').replace(/ ft\.\//g,'/').replace(/ ft\. one target\./,' ft., one target.')
  const header=edition==='2014'?
    /^[^.]+\. (Melee or Ranged|Melee|Ranged) (?:Weapon|Spell) Attack: ([+−-]\d+) to hit, (.+?), one (target|creature|prone creature)(?: in the swarm’s space)?\. Hit: (.+)\.$/:
    /^[^.]+\. (Melee or Ranged|Melee|Ranged) Attack Roll: ([+−-]\d+)(?: to hit)?, (.+?\.) Hit: (.+)\.$/
  const wounded=' (with Advantage if the target doesn’t have all its Hit Points)'
  const opening=' (with Advantage during the first round of each combat)'
  const hold=' (with Advantage if the target is Grappled by the bugbear)'
  const bite=' (with Advantage if the target is Grappled by the ankheg)'
  const mimic=' (with Advantage if the target is Grappled by the mimic)'
  const clause=edition==='2024'?[opening,hold,bite,mimic,wounded].find(s=>normalized.includes(s+', reach ')):undefined
  const restrictionText='one target not grappled by the crocodile.'
  const excludesOwnGrapple=edition==='2014'&&row.name==='Tail'&&normalized.includes(restrictionText)
  const match=header.exec(excludesOwnGrapple?normalized.replace(restrictionText,'one target.'):clause?normalized.replace(clause,''):normalized)
  if(!match) return
  const limits=/^(?:reach (\d+) ft\.(?: or )?)?(?:range (\d+)(?:\/(\d+))? ft\.)?$/.exec(match[3])
  if(!limits||!!limits[1]!==match[1].includes('Melee')||!!limits[2]!==match[1].includes('Ranged')) return
  const reach=Number(limits[1]??0)
  const range=limits[2]?{normal:Number(limits[2]),long:Number(limits[3]??limits[2])}:undefined
  if(range) assert(range.normal>0&&range.long>=range.normal)
  const restriction=/\(([A-Za-z]+(?: or [A-Za-z]+)?) Form Only\)$/.exec(row.name)
  // The imp's Bite is the same attack renamed in beast form, not a form restriction.
  const renamed=edition==='2014'&&['Sting (Bite in Beast Form)','Claws (Bite in Beast Form)'].includes(row.name)
  const gore=edition==='2024'&&row.name==='Gore (Recharge 5–6)'
  const rock=edition==='2024'&&row.name==='Rock (Recharge 6)'
  if(row.name.includes('(')&&!restriction&&!renamed&&!gore&&!rock) return
  const components:Strike['components']=[]
  let printed=match.at(-1)!
  const curse=edition==='2014'&&/\. If the target is a humanoid, it must succeed on a DC (\d+) Constitution saving throw or be cursed with were(bear|boar|rat|tiger|wolf) lycanthropy$/.exec(printed)
  let lycanthropy:Strike['lycanthropy']
  if(curse){
    const animal=(['bear','boar','rat','tiger','wolf'] as const).find(name=>name===curse[2])
    assert(animal&&restriction?.[1].toLowerCase()===animal+' or hybrid')
    lycanthropy={dc:Number(curse[1]),animal}
    printed=printed.slice(0,curse.index)
  }
  const exception=". If the balor scores a critical hit, it rolls damage dice three times, instead of twice"
  const tripleCritical=edition==="2014"&&row.name==="Longsword"&&printed.endsWith(exception)
  if(tripleCritical) printed=printed.slice(0,-exception.length)
  const energyChoice=edition==='2014'&&printed.endsWith(' lightning or thunder damage (djinni’s choice)')
  if(energyChoice) printed=printed.replace(' lightning or thunder damage (djinni’s choice)',' lightning damage')
  const steam='. Being underwater doesn’t grant Resistance to this Fire damage'
  const pirate=', and the pirate has Advantage on the next attack roll it makes before the end of this turn'
  const underwaterFire=edition==='2024'&&printed.endsWith(steam)
  const momentum=edition==='2024'&&printed.endsWith(pirate)
  if(underwaterFire||momentum) printed=printed.slice(0,-(momentum?pirate:steam).length)
  let displacement:Strike['displacement']
  const hook='. If the target is a Huge or smaller creature, it must succeed on a Strength contest against the merrow or be pulled up to 20 feet toward the merrow'
  if(edition==='2014'&&row.name==='Harpoon'&&printed.endsWith(hook)){
    displacement={max:'Huge',feet:20,pull:true,fixed:false,strengthContest:true}
    printed=printed.slice(0,-hook.length)
  }
  const turtle='pushed up to 10 feet away from the dragon turtle and knocked prone'
  if(edition==='2014'&&row.name==='Tail'&&printed.endsWith(turtle)){
    displacement={max:null,feet:10,pull:false,fixed:false,onFailedSave:true}
    printed=printed.slice(0,-turtle.length)+'knocked prone'
  }
  const force=edition==='2024'?/\. If the target is a (Medium|Large|Huge) or smaller creature, the (?:balor|merrow|satyr|shambling mound|tough) (pulls|pushes) the target (up to )?(\d+) feet straight (toward|away from) itself(, and the target has the Prone condition)?$/.exec(printed):null
  if(force){
    const max=sizes.find(s=>s===force[1])
    assert(max&&(force[2]==='pulls')===(force[5]==='toward'))
    displacement={max,feet:Number(force[4]),pull:force[2]==='pulls',fixed:!force[3]}
    printed=printed.slice(0,force.index)+(force[6]?'. If the target is a '+max+' or smaller creature, it has the Prone condition':'')
  }
  let timed:Strike['timed']
  if(edition==='2024'){
    const hammer=', and the target is pushed up to 15 feet straight away from the giant and has Disadvantage on the next attack roll it makes before the end of its next turn'
    if(printed.endsWith(hammer)){
      displacement={max:null,feet:15,pull:false,fixed:false}
      timed={kind:'sapped',phase:'end',turn:'target'}
      printed=printed.slice(0,-hammer.length)
    }
    const mark=', and the next attack roll made against the target before the start of the worg’s next turn has Advantage'
    const sap=', and the target has Disadvantage on the next attack roll it makes before the end of its next turn'
    if(printed.endsWith(mark)){
      timed={kind:'marked',phase:'start',turn:'attacker'}
      printed=printed.slice(0,-mark.length)
    }else if(printed.endsWith(sap)){
      timed={kind:'sapped',phase:'end',turn:'target'}
      printed=printed.slice(0,-sap.length)
    }
  }
  const lock=edition==='2024'&&printed.match(/\. (?:Until this poison ends|While Poisoned), the target can’t regain Hit Points$/)
  if(lock) printed=printed.slice(0,-lock[0].length)
  const duration=edition==='2024'?/(?:, and |\. If the target is a creature, )(the target has the (Poisoned|Charmed|Frightened|Incapacitated|Paralyzed|Blinded and Deafened) conditions?|the target can’t take Reactions|the target’s Speed is reduced to 0|(?:the target’s|its) Speed decreases by 10 feet) until the (start|end) of (its|the [a-z]+’s) next turn$/.exec(printed):null
  if(lock) assert(duration?.[2]==='Poisoned')
  if(duration){
    const phase=duration[3]==='start'?'start':'end'
    const turn=duration[4]==='its'?'target':'attacker'
    if(duration[2]){
      const ids=duration[2].split(' and ').map(name=>{
        const id=conditionIds.get(name)
        assert(id)
        return id
      })
      timed={kind:'condition',ids,phase,turn,...(lock?{blocksHealing:true as const}:{})}
    }else{
      const kind=duration[1].includes('Reactions')?'noReaction':duration[1].includes('reduced to 0')?'immobile':'slow'
      timed={kind,phase,turn}
    }
    printed=printed.slice(0,duration.index)
  }
  const spellAttack=edition==='2014'&&normalized.includes(' Spell Attack: ')
  const ignition='. If the target is a flammable object that isn’t being worn or carried, it '+
    (edition==='2014'?'also catches fire':'starts burning')
  const burn='. If the target is a creature or a flammable object, it starts burning'
  const legacyFlame='. If the target is a creature or a flammable object, it ignites. Until a creature takes an action to douse the fire, the target takes '
  const rules:readonly [string,Strike['ignition']][]=edition==='2014'?
    [[legacyFlame+'5 (1d10) fire damage at the start of each of its turns','elementalFire'],
      [legacyFlame+'3 (1d6) fire damage at the end of each of its turns','magminFire']]:
    [[burn,'all'],[burn.replace('object,','object that isn’t being worn or carried,'),'unattended']]
  const matchFire=rules.find(([text])=>printed.endsWith(text))
  const ignite=!!matchFire||printed.endsWith(ignition)
  if(ignite) printed=printed.slice(0,-(matchFire?.[0]??ignition).length)
  const poison=edition==='2014'?/(?:, and the|\. The) target must make (?:on )?a DC (\d+) Constitution saving throw, taking (\d+) \((\d+)d(4|6|8|10|12)\) poison damage on a failed save, or half as much damage on a successful one$/.exec(printed):null
  const negate=edition==='2014'?/, and the target must succeed on a DC (\d+) Constitution saving throw or take (\d+) \((\d+)d4\) poison damage( and become poisoned for 1 minute\. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success)?$/.exec(printed):null
  const inflict=edition==='2014'?/(?:, and the|\. The) target must succeed on a DC (\d+) Constitution saving throw or (?:become|be) poisoned( for 1 minute\. The (?:target|creature) can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success|\. The poison lasts until it is removed by the lesser restoration spell or similar magic)$/.exec(printed):null
  let poisonRider:Strike['poisonRider']
  if(inflict){
    const condition=conditionIds.get('Poisoned')
    assert(condition)
    poisonRider={condition,dc:Number(inflict[1]),repeat:inflict[2].startsWith(' for')}
    printed=printed.slice(0,inflict.index)
  }
  let venom:Strike['venom']
  if(negate){
    const count=Number(negate[3])
    assert.equal(Math.floor(count*2.5),Number(negate[2]))
    const condition=negate[4]?conditionIds.get('Poisoned'):undefined
    assert(!negate[4]||condition)
    venom={dc:Number(negate[1]),count,sides:4,negate:true,condition}
    printed=printed.slice(0,negate.index)
  }else if(poison){
    const dc=Number(poison[1]),count=Number(poison[3]),sides=Number(poison[4]) as 4|6|8|10|12
    assert(dc>0&&dc<=30&&count>0&&count<=256)
    assert.equal(Math.floor(count*(sides+1)/2),Number(poison[2]))
    printed=printed.slice(0,poison.index)
    venom={dc,count,sides}
  }
  const sticky='. Ability checks made to escape this grapple have Disadvantage'
  const difficult=edition==='2024'&&printed.endsWith(sticky)&&printed.includes('the Grappled condition')
  if(difficult) printed=printed.slice(0,-sticky.length)
  if(clause===mimic){
    const variant='—or 12 (2d8 + 3) Piercing damage if the target is Grappled by the mimic—plus'
    assert(printed.startsWith('7 (1d8 + 3) Piercing damage'+variant))
    printed=printed.replace(variant,' plus')
  }
  const legacy=edition==='2014'&&printed.includes('escape DC')?
    /^(.*? damage)(?:, and the target is|\. If the target is (?:a )?(?:(Medium|Large) or smaller(?: creature)?|creature), it is) grappled \(escape DC (\d+)\)(.+)$/.exec(printed):null
  const follow=', and the allosaurus can make one Bite attack against it'
  if(edition==='2024'&&printed.endsWith(follow)) printed=printed.slice(0,-follow.length)
  let charge:Strike['charge']
  const rush=edition==='2024'?/\. If (?:the )?target is (?:a )?(Medium|Large|Huge) or smaller(?: creature)? and the [a-z]+ moved (\d+)\+ feet straight toward it immediately before the hit, the target (?:takes an extra (\d+) \((\d+)d(4|6|8)\) (Piercing|Bludgeoning) damage and )?has the Prone condition$/.exec(printed):null
  if(rush){
    const extra=rush[3]?{count:Number(rush[4]),sides:Number(rush[5]) as 4|6|8}:undefined
    if(extra) assert(Math.floor(extra.count*(extra.sides+1)/2)===Number(rush[3]))
    charge={feet:Number(rush[2]),extra}
    printed=printed.slice(0,rush.index)+'. If the target is a '+rush[1]+' or smaller creature, it has the Prone condition'
  }
  const tail=edition==='2024'&&/ and can’t be targeted by the (?:crocodile|tyrannosaurus)’s Tail$/.test(printed)
  const anchored=edition==='2024'&&printed.endsWith('. Until the grapple ends, the target has the Restrained condition and can’t teleport')
  if(edition==='2024'){
    if(tail) printed=printed.split(' and can’t be targeted by')[0]
    if(anchored) printed=printed.replace(', and the target has the Grappled condition','. The target has the Grappled condition')
      .replace('. Until the grapple ends, the target has the Restrained condition and can’t teleport',', and it has the Restrained condition until the grapple ends')
    printed=printed.replace('. While Grappled, the target has the Restrained condition',', and it has the Restrained condition until the grapple ends')
  }
  const [hit,rider,...other]=(legacy?legacy[1]:printed).split('. ')
  if(other.length) return
  let prone:Strike['prone'],grapple:Strike['grapple']
  if(legacy){
    const end=legacy[4],max=sizes.find(s=>s===(legacy[2]??'Gargantuan'))
    const single=/^\. Until this grapple ends, (?:the (?:target|creature) is restrained, and )?the [a-z]+ can’t (?:constrict|bite|use its (?:talons|tentacles) on) another target$/
    const many=/^(?:\. Until this grapple ends, the target is restrained| and restrained until the grapple ends)?\. The [a-z]+ has (two|ten) (?:tentacles|pincers|claws), each of which can grapple (?:only )?one target$/.exec(end)
    if(!max||range||!(single.test(end)||many)) return
    const condition=conditionIds.get('Grappled')!
    const restrained=end.includes('restrained')?conditionIds.get('Restrained'):undefined
    assert(condition&&(!end.includes('restrained')||restrained))
    grapple={condition,restrained,max,dc:Number(legacy[3]),parts:many?many[1]==='ten'?10:2:1}
  }else if(edition==='2024'&&rider?.includes('Grappled')){
    const clause=/^(?:If the target is a (\w+) or smaller creature, it|The target) has the Grappled condition \(escape DC (\d+)\)(?: from (?:one of (two|four|ten) (?:tentacles|claws|pincers|hands|chains)|both (?:claws|talons|of the griffon’s front claws)|all (?:four|eight) tentacles))?(, and it has the Restrained condition until the grapple ends)?$/.exec(rider)
    const max=sizes.find(s=>s===(clause?.[1]??'Gargantuan'))
    if(!clause||!max||range) return
    const condition=conditionIds.get('Grappled')!
    const restrained=clause[4]?conditionIds.get('Restrained'):undefined
    assert(condition&&(!clause[4]||restrained))
    grapple={...(tail?{exclusion:'tail' as const}:anchored?{exclusion:'teleport' as const}:{}),...(difficult?{escapeDisadvantage:true as const}:{}),condition,restrained,max,dc:Number(clause[2]),parts:clause[3]==='ten'?10:clause[3]==='four'?4:clause[3]?2:1}
  }else if(rider){
    const condition=conditionIds.get('Prone')
    assert(condition)
    if(edition==='2024'){
      const clause=/^If the target is a (\w+) or smaller creature, it has the Prone condition$/.exec(rider)
      const max=sizes.find(s=>s===clause?.[1])
      if(!max) return
      prone={kind:'size',condition,max}
    }else{
      const clause=/^If the target is a (Medium or smaller )?creature, it must succeed on a DC (\d+) Strength saving throw or be knocked prone$/.exec(rider)
      if(!clause) return
      prone={kind:'save',condition,dc:Number(clause[2]),...(clause[1]?{max:'Medium' as const}:{})}
    }
  }
  const split=edition==='2014'?
    /^(.+? damage), or (.+? damage) if the swarm has half of its hit points or fewer$/.exec(hit):
    /^(.+? damage)(?:, or |—or )(.+? damage) if the swarm is Bloodied(?:—plus (.+))?$/.exec(hit)
  const sameSpace=body.includes('in the swarm’s space')
  if(sameSpace&&(!split||range)||!reach&&!range&&!sameSpace) return
  const grip=edition==='2014'&&reach?
    /^(.+? damage), or (.+? damage) if used with two hands(?: to make a melee attack)?(?:, plus (.+))?$/.exec(hit):null
  const ram=edition==='2024'?/^(.+? damage), or (.+? damage) if the [a-z]+ moved (\d+)\+ feet straight toward the target immediately before the hit$/.exec(hit):null
  const conditional=edition==='2024'?/^(.+? damage), (?:or|plus) (.+? damage) if (?:the chimera had Advantage on the attack roll|the attack roll had Advantage|the target is Bloodied)$/.exec(hit):null
  const thrown=edition==='2014'&&reach&&range?/^(.+ damage) in melee or (.+ damage) at range$/.exec(hit):null
  const changed=edition==='2014'?/^(.+ damage), or (.+ damage) (?:while enlarged|in Small or Medium form)$/.exec(hit):null
  const alternate=split??grip??ram??conditional??thrown??changed
  const parts=alternate?[alternate[2],alternate[1],...(!ram&&alternate[3]?[alternate[3]]:[])]:hit.split(' plus ')
  for(const part of parts){
    const m=/^(\d+) (?:\((\d+)d(\d+)(?: ([+−-]) (\d+))?\) )?([A-Za-z]+) damage$/.exec(part)
    if(!m) return
    const damage=damageTypes.find(d=>d.toLowerCase()===m[6].toLowerCase())
    assert(damage)
    const amount=Number(m[1])
    if(!m[2]) components.push({damage,amount,dice:null})
    else{
      const count=Number(m[2]),sides=Number(m[3])
      const modifier=Number(m[5]??0)*(!m[4]||m[4]==='+'?1:-1)
      assert([4,6,8,10,12,20].includes(sides)&&count>0&&count<=256)
      assert.equal(Math.floor(count*(sides+1)/2)+modifier,amount,row.name)
      components.push({damage,amount,dice:{count,sides:sides as 4|6|8|10|12|20,modifier}})
    }
  }
  const variant=alternate?components.shift():undefined
  if(variant) assert(variant.dice&&(ram||components[0].dice)&&variant.damage===components[0].damage)
  if(ram) charge={feet:Number(ram[3]),replacement:variant}
  if(charge?.extra) assert(components[0].dice&&components[0].damage===rush?.[6])
  const diminished=split?variant:undefined
  if(clause===mimic) components[0].heldCount=2
  assert(components.length<=2)
  if(ignite||underwaterFire) assert(components.some(c=>c.damage==='Fire'))
  if(energyChoice) assert(components.length===2&&components[1].damage==='Lightning')
  return {...(lycanthropy?{lycanthropy}:{}),...(changed?{formDamage:{when:hit.endsWith('enlarged')?'enlarged':'smallerForm',component:variant!}}:{}),...(excludesOwnGrapple?{excludesOwnGrapple:true as const}:{}),...(tripleCritical?{tripleCritical:true as const}:{}),...(poisonRider?{poisonRider}:{}),...(energyChoice?{energyChoice:true as const}:{}),...(thrown?{rangedDamage:variant}:{}),...(conditional?{alternateDamage:{when:hit.endsWith('Bloodied')?'bloodied':'advantage',
    extra:hit.includes(', plus '),component:variant!}}:{}),...(rock?{recharge:6 as const}:{}),...(gore?{recharge:5 as const}:{}),...(charge?{charge}:{}),...(timed?{timed}:{}),...(spellAttack?{spellAttack:true as const}:{}),...(ignite?{ignite:true as const}:{}),...(matchFire?{ignition:matchFire[1]}:{}),...(displacement?{displacement}:{}),...(momentum?{momentum:true as const}:{}),...(underwaterFire?{underwaterFire:true as const}:{}),
    ...(grip?{twoHanded:variant}:{}),...(venom?{venom}:{}),...(sameSpace?{sameSpace:true as const}:{}),...(diminished?{diminished}:{}),grapple,prone,forms:restriction?.[1].split(' or '),modifier:Number(match[2].replace('−','-')),reach,range,
    ...(clause===opening?{openingRound:true as const}:{}),
    ...(clause===hold||clause===bite||clause===mimic?{advantageOnHold:conditionIds.get('Grappled')!}:{}),
    ...(clause===wounded?{advantageAgainstWounded:true as const}:{}),
    ...(edition==='2014'&&match[4]==='prone creature'?{requiresProne:conditionIds.get('Prone')!}:{}),
    creatureOnly:edition==='2014'&&match[4]!=='target',components}
}

export function compileMulti(row:SourceRow,lines:string[],parts:SourceRow[]){
  const text=lines.slice(...row.span).join(' ').toLowerCase().replace(/- (?=[a-z])/g,'')
  const clause=/^multiattack\. [^.]+? makes ([^.]+)\.$/.exec(text)?.[1]
  if(!clause) return
  const numbers=new Map([['one',1],['two',2],['three',3],['four',4],['five',5],['six',6]])
  if(text==='multiattack. the merrow makes two attacks, using bite, claw, or harpoon in any combination.'){
    const options=['Bite','Claw','Harpoon'].map(name=>{
      const found=parts.filter(p=>p.name===name&&p.strike)
      assert.equal(found.length,1)
      return found[0].id
    })
    return [options,options]
  }
  const flexible=/^(two|three|four|five|six) attacks, using (.+?) (?:and|or) (.+?) in any combination$/.exec(clause)
  if(flexible){
    const choices:string[]=[]
    for(const title of flexible.slice(2)){
      const matches=parts.filter(p=>p.name.toLowerCase()===title)
      if(matches.length!==1||!matches[0].strike||matches[0].strike.forms) return
      choices.push(matches[0].id)
    }
    assert(choices[0]!==choices[1])
    return Array.from({length:numbers.get(flexible[1])!},()=>choices)
  }
  const hit=/^(two|three|four|five|six) (.+) attacks$/.exec(clause)
  const sequence:string[]=[]
  if(hit){
    for(let i=0;i<numbers.get(hit[1])!;i++) sequence.push(hit[2])
  }else{
    const list=/^(two|three|four) attacks: (.+)$/.exec(clause)
    const entries=(list?.[2]??clause).split(/, and |, | and /)
    if(entries.length<2||entries.length>4) return
    for(const part of entries){
      const named=(list?/^(one|two|three) with (?:its|his|her) (.+)$/:/^(one|two|three) (.+) attacks?$/).exec(part)
      if(!named) return
      for(let i=0;i<numbers.get(named[1])!;i++) sequence.push(named[2])
    }
    if(list&&sequence.length!==numbers.get(list[1])) return
  }
  const ids:string[]=[]
  for(const title of sequence){
    const hits=parts.filter(p=>p.name.toLowerCase()===title||title==='claws'&&p.name==='Claw')
    if(hits.length!==1||!hits[0].strike) return
    ids.push(hits[0].id)
  }
  assert(ids.length>=2&&ids.length<=6)
  return ids
}

// Match the entire action. Additional riders or adjacent section text
// require independent review before the record can be credited.
export function compileControl(row:SourceRow,text:string,edition:Edition,ids:Map<string,string>){
  const modern=edition==='2024'
  const m=modern?
    /^(Sleep|Paralyzing) Breath\. Constitution Saving Throw: DC (\d+), each creature in a (\d+)-foot Cone\. (.+)$/.exec(text):
    / (Sleep|Paralyzing) Breath\. The dragon exhales (?:sleep|paralyzing) gas in a (\d+)-foot cone\. Each creature in that area must succeed on a DC (\d+) Constitution saving throw or (.+)$/.exec(text)
  if(!m) return
  const sleep=m[1]==='Sleep'
  const dc=Number(m[modern?2:3]),length=Number(m[modern?3:2])
  const minutes=sleep?Number(/for (\d+) minutes?\./.exec(m[4])?.[1]):1
  assert([1,5,10].includes(minutes)&&length>0&&dc>0)
  const duration=minutes===1?'1 minute':minutes+' minutes'
  const expected=modern?sleep?
    'Failure: The target has the Incapacitated condition until the end of its next turn, at which point it repeats the save. Second Failure: The target has the Unconscious condition for '+duration+'. This effect ends for the target if it takes damage or a creature within 5 feet of it takes an action to wake it.':
    'First Failure: The target has the Incapacitated condition until the end of its next turn, when it repeats the save. Second Failure: The target has the Paralyzed condition, and it repeats the save at the end of each of its turns, ending the effect on itself on a success. After 1 minute, it succeeds automatically.':
    sleep?'fall unconscious for '+duration+'. This effect ends for a creature if the creature takes damage or someone uses an action to wake it.':
    'be paralyzed for 1 minute. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.'
  assert.equal(m[4],expected)
  const condition=ids.get(sleep?'Unconscious':'Paralyzed')!
  const first=modern?ids.get('Incapacitated'):undefined
  const prone=sleep?ids.get('Prone'):undefined
  assert(condition&&(!modern||first)&&(!sleep||prone))
  const controlBreath={condition,first,prone,dc,length,seconds:minutes*60}
  if(modern) return {controlBreath}
  const element=sleep?'Fire':'Cold'
  const prefix=row.name+'. The dragon uses one of the following breath weapons. '+element+' Breath. '
  assert(text.replace('breath weapons:', 'breath weapons.').startsWith(prefix))
  const name=element+' Breath (Recharge 5–6)'
  const breath=compileBreath({...row,name,span:[0,1]},[name+'. '+text.slice(prefix.length,m.index)],edition)
  assert(breath&&breath.damage===element)
  return {controlBreath,breath}
}

export function compileBreath(row:SourceRow,lines:string[],edition:Edition):SourceRow['breath']{
  if(edition==='2014'&&row.data.section==='Actions'&&row.name==='Acid Spray (Recharge 6)'){
    assert.equal(lines.slice(...row.span).join(' '),'Acid Spray (Recharge 6). The ankheg spits acid in a line that is 30 feet long and 5 feet wide, provided that it has no creature grappled. Each creature in that line must make a DC 13 Dexterity saving throw, taking 10 (3d6) acid damage on a failed save, or half as much damage on a successful one.')
    return {requiresFreeJaws:true,steam:false,slow:false,recharge:6,ability:'Dex',dc:13,length:30,width:5,count:3,sides:6,damage:'Acid'}
  }
  if(row.data.section!=='Actions'||!/^(?:Acid Spray|\w+ Breath) \(Recharge (?:5–)?6\)$/.test(row.name)) return
  const body=lines.slice(...row.span).join(' ').replace(/[\u00ad\u2010\u2011]/g,'').replace(/- (?=[a-z])/g,'')
  if(!body.startsWith(row.name+'. ')) return
  const modern=edition==='2024'
  let text=body.slice(row.name.length+2)
  const exception=modern?' Failure or Success: Being underwater doesn’t grant Resistance to this Fire damage.':
    ' Being underwater doesn’t grant resistance against this damage.'
  const steam=text.endsWith(exception)
  if(steam) text=text.slice(0,-exception.length)
  const rider=', and the target’s Speed decreases by 10 feet until the end of the mephit’s next turn. Success: Half damage only.'
  const slow=steam&&modern&&text.endsWith(rider)
  if(slow) text=text.slice(0,-rider.length)+'. Success: Half damage.'
  if(!modern) text=text.replace('15foot cone','15-foot cone')
  const m=modern?
    /^(Dexterity|Constitution) Saving Throw: DC (\d+), each creature in an? (\d+)-foot(?: Cone|-long, (\d+)-foot-?wide Line)\. Failure: (\d+) \((\d+)d(\d+)\) (\w+) damage\. Success: Half damage\.$/.exec(text):
    /^The [a-z ]+ exhales [a-z ]+ (\d+)(?:-foot cone(?: of cold air| of scalding steam| of fire)?|-foot line that is (\d+) feet wide| feet long and (\d+) feet wide)\. Each creature in that (?:area|line) must (?:make|succeed on) a DC (\d+) (Dexterity|Constitution) saving throw, taking (\d+) \((\d+)d(\d+)\) (\w+) damage on a failed save, or half as much damage on a successful one\.$/.exec(text)
  if(!m) return
  const [ability,dc,length,width]=modern?m.slice(1,5):[m[5],m[4],m[1],m[2]??m[3]]
  const [average,count,sides]=m.slice(-4,-1).map(Number)
  const damage=damageTypes.find(t=>t.toLowerCase()===m.at(-1)!.toLowerCase())
  assert(damage&&[4,6,8,10,12].includes(sides)&&count>0&&count<=256)
  assert.equal(average,Math.floor(count*(sides+1)/2))
  return {steam,slow,recharge:row.name.endsWith('(Recharge 6)')?6:5,
    ability:ability==='Dexterity'?'Dex':'Con',dc:Number(dc),length:Number(length),
    width:width?Number(width):null,count,sides:sides as 4|6|8|10|12,damage}
}

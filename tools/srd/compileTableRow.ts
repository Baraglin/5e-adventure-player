import assert from 'node:assert/strict'
import {sizes,type SourceRow} from '../../src/domain/srd/registry.ts'
import {subscribe,type RowContext} from './dispatch.ts'
import {axes,tableKey} from '../../src/domain/srd/tableBinding.ts'
import {quantity,pounds,money} from './measures.ts'

export function compileTableRow(row:SourceRow,ctx:RowContext&{compiled:(row:SourceRow)=>SourceRow}){
  const {index,rows,edge,put,compiled}=ctx
  const {edition}=index
  const {id,data,name}=row
  edge('parent',data.parent,['table'])
  const title=rows.get(String(data.parent))!.name
  const cells=data.cells as Record<string,unknown>
  if(cells.product!==undefined||title==='Lifestyle Expenses'){
    const cost=String(cells.price??cells.dailyPrice)
    const unit=cost.endsWith('per mile')?'mile':cost.endsWith('per day')||name.includes('per day')||
      name.includes('per Day')||title==='Lifestyle Expenses'?'day':'each'
    const minimum=cost.endsWith(' minimum')||name==='Hireling / Skilled'||name==='Skilled hireling'
    const price=cost==='—'?{amount:0,currency:'gp' as const}:money(cost.replace(/ (per (mile|day)|minimum)$/,''))
    compiled(row).tariff={kind:'rate',unit,minimum,...price}
  }
  if(title==='Spell Scroll Costs'){
    const rank=Number(String(cells.spellLevel).replace('Cantrip','0'))
    const days=/^(\d+) days?$/.exec(String(cells.time))
    const cost=money(cells.price)
    assert(edition==='2024'&&days&&cost.currency==='gp'&&Number.isInteger(rank)&&rank>=0&&rank<=9)
    compiled(row).scroll={days:quantity(days[1]),gp:cost.amount}
    put(index.progression,'scroll:'+rank,id)
  }
  if(title==='Spellcasting Services'){
    assert(edition==='2024')
    const towns=['Village, town, or city','Town or city only','City only']
    const location=towns.indexOf(String(cells.availability))
    assert(location>=0)
    const settlement=(['village','town','city'] as const)[location]
    compiled(row).tariff={kind:'casting',settlement,...money(cells.price)}
    const [low,high=low]=String(cells.spellLevel).replace('Cantrip','0').split('–').map(Number)
    assert(low>=0&&high>=low&&high<=9)
    for(let rank=low;rank<=high;rank++) put(index.progression,'castingFee:'+rank,id)
  }
  if(title==='Mounts and Other Animals'){
    const speed=edition==='2014'?quantity(String(cells.speed).replace(/ ft\.$/,'')):undefined
    compiled(row).transport={kind:'mount',capacity:pounds(cells.capacity),...money(cells.price),
      ...(speed===undefined?{}:{speed})}
  }
  if(title==='Tack, Harness, and Drawn Vehicles'&&name!=='Barding'){
    const kind=['Carriage','Cart','Chariot','Sled','Wagon'].includes(name)?'vehicle':
      name.startsWith('Stabling')?'service':'gear'
    compiled(row).transport={kind,weight:pounds(cells.weight),...money(cells.price)}
    if(name.endsWith(' Saddle')) put(index.progression,'saddle:'+name.split(' ')[0],id)
  }
  if(title==='Waterborne Vehicles'||title==='Airborne and Waterborne Vehicles'){
    const m=/^(\d+)(½?) mph$/.exec(String(cells.speed))
    assert(m)
    const quarterMph=4*Number(m[1])+(m[2]?2:0)
    const hull=edition==='2024'?{crew:quantity(cells.crew),passengers:quantity(cells.passengers),
      halfTons:cells.cargo==='1/2'?1:quantity(cells.cargo)*2,armor:quantity(cells.ac),
      hp:quantity(cells.hp),threshold:quantity(cells.threshold)}:undefined
    compiled(row).transport={kind:'ship',quarterMph,...money(cells.price),...(hull?{hull}:{})}
    if(name==='Rowboat'||name==='Keelboat') put(index.progression,'river',id)
    if(name==='Rowboat'||name==='Airship') put(index.progression,name.toLowerCase(),id)
  }
  if(title==='Trap Save DCs and Attack Bonuses'){
    assert(edition==='2014'&&['Setback','Dangerous','Deadly'].includes(name))
    const save=/^(\d+)–(\d+)$/.exec(String(cells.save))
    const attack=/^\+(\d+) to \+(\d+)$/.exec(String(cells.attack))
    assert(save&&attack)
    compiled(row).trap={save:[Number(save[1]),Number(save[2])],attack:[Number(attack[1]),Number(attack[2])]}
    put(index.progression,'trap:'+name,id)
  }
  if(title==='Damage Severity by Level'){
    const span=/^(\d+)(?:st|th)–(\d+)th$/.exec(String(cells.range))
    assert(edition==='2014'&&span&&Number(span[1])>=1&&Number(span[2])<=20)
    const dice=(value:unknown)=>{
      const match=/^(\d+)d10$/.exec(String(value))
      assert(match)
      return Number(match[1])
    }
    compiled(row).severity={Setback:dice(cells.setback),Dangerous:dice(cells.dangerous),Deadly:dice(cells.deadly)}
    for(let level=Number(span[1]);level<=Number(span[2]);level++) put(index.progression,'trap:'+level,id)
  }
  if(title==='Trinkets'){
    assert(edition==='2024'&&typeof cells.trinket==='string'&&cells.trinket.trim())
    const face=Number(cells.roll)
    assert(Number.isInteger(face)&&face>=1&&face<=100&&name===String(face%100).padStart(2,'0'))
    put(index.progression,'trinket:'+face,id)
  }
  if(title==='Object Armor Class'){
    assert(Number.isInteger(cells.ac)&&typeof cells.substance==='string')
    for(const material of cells.substance.toLowerCase().split(', ')) put(index.progression,'object:ac:'+material,id)
  }
  if(title==='Object Hit Points'){
    const size=name.split(' ')[0]
    assert(sizes.slice(0,4).some(s=>s===size))
    function hp(value:unknown){
      const m=/^(\d+) \((\d+)d(4|6|8|10)\)$/.exec(String(value))
      assert(m)
      return {average:Number(m[1]),count:Number(m[2]),sides:Number(m[3]) as 4|6|8|10}
    }
    compiled(row).durability={fragile:hp(cells.fragile),resilient:hp(cells.resilient)}
    put(index.progression,'object:hp:'+size,id)
  }
  if(title==='Carrying Capacity'){
    const multiplier=(value:unknown)=>{
      const m=/^Str\. × (\d+(?:\.5)?) lb\.$/.exec(String(value))
      assert(m)
      return Number(m[1])*16
    }
    compiled(row).capacity={carry:multiplier(cells.carry),haul:multiplier(cells.haul)}
    for(const size of name.split('/')) put(index.progression,'capacity:'+size,id)
  }
  if(cells.stage!==undefined){
    const axis=axes.find(key=>key===title)
    assert(axis&&typeof cells.stage==='number')
    subscribe(index,id,{op:'forecast'},['weather.change'])
    put(index.progression,tableKey(edition,{op:'forecast',axis,stage:cells.stage}),id)
  }
  if(cells.draw!==undefined){
    const blocks=index.names[String(cells.monster).toLowerCase()].filter(k=>rows.get(k)!.category==='statblock')
    assert.equal(blocks.length,1)
    edge('monster',blocks[0],['statblock'])
    put(index.progression,'bag:'+title.split(' ')[0]+':'+cells.draw,id)
  }
  if(cells.spells!==undefined){
    edge('owner',cells.owner,['class'])
    const cls=rows.get(String(cells.owner))!
    assert.equal(cells.threshold,Number(name))
    assert(Number.isInteger(cells.threshold)&&Number(name)>0&&Number(name)<=20)
    const expanded=edition==='2014'&&cls.name==='Warlock'
    assert.equal(cells.mode,expanded?'expanded':'prepared')
    assert.equal(cells.choice,cls.name==='Druid'?title:null)
    assert(Array.isArray(cells.spells)&&cells.spells.length>0&&cells.spells.length<=4)
    assert.equal(new Set(cells.spells).size,cells.spells.length)
    for(const k of cells.spells){
      edge('spells',k,['spell'])
      if(expanded) assert.equal(rows.get(k)!.data.level,cells.threshold)
    }
    put(index.progression,'grant:'+cls.id+':'+(cells.choice??''),id)
    if(cells.choice) index.lands[String(data.parent)]=String(cells.choice)
    if(cells.choice&&cells.threshold===3) put(index.progression,'land:'+cls.id,String(data.parent))
  }
  if(title==='Typical Difficulty Classes'){
    assert.equal(cells.difficulty,name)
    assert(Number.isInteger(cells.dc)&&Number(cells.dc)>0&&Number(cells.dc)<=30)
    put(index.progression,'dc:'+name,id)
  }
  if(title==='Hit Dice by Size'){
    assert(/^d(4|6|8|10|12|20)$/.test(String(cells.die)))
    assert.equal(cells.average,Number(String(cells.die).slice(1))/2+'½')
    assert.equal(cells.size,name)
    put(index.progression,'die:'+name,id)
  }
  if(title==='XP Budget per Character'){
    assert(edition==='2024'&&cells.level===Number(name))
    for(const k of ['low','moderate','high']) assert(Number.isSafeInteger(cells[k])&&Number(cells[k])>0)
    put(index.progression,'budget:'+name,id)
  }
  if(title==='Experience Points by Challenge Rating'){
    assert.equal(cells.challenge,name)
    assert(name==='0'?cells.xp==='0 or 10':Number.isSafeInteger(cells.xp)&&Number(cells.xp)>0)
    put(index.progression,'xp:'+name,id)
  }
  if(title==='Proficiency Bonus by Challenge Rating'){
    assert.equal(cells.challenge,name)
    assert(Number.isInteger(cells.bonus)&&Number(cells.bonus)>=2&&Number(cells.bonus)<=9)
    if(edition==='2014') put(index.progression,'pb:'+name,id)
    else {
      const [low,high]=name.split('–').map(Number)
      assert(Number.isInteger(low)&&Number.isInteger(high)&&low>=0&&low<=high&&high<=30)
      for(let n=low;n<=high;n++) put(index.progression,'pb:'+n,id)
      if(!low) for(const key of ['1/8','1/4','1/2']) put(index.progression,'pb:'+key,id)
    }
  }
  if(title==='Ability Score Point Costs'){
    assert(edition==='2024'&&/^(8|9|1[0-5])$/.test(String(cells.score)))
    assert(Number.isInteger(cells.cost)&&Number(cells.cost)>=0&&Number(cells.cost)<=9)
    subscribe(index,id,{op:'pointBuy'},['score.allocate'])
    put(index.progression,tableKey(edition,{op:'pointBuy',score:Number(cells.score)}),id)
  }
  if(['Level 1 Hit Points by Class','Fixed Hit Points by Class'].includes(title)){
    assert(edition==='2024'&&Array.isArray(cells.classes))
    const first=title.startsWith('Level')
    for(const key of cells.classes){
      edge('classes',key,['class'])
      const die=Number(rows.get(key)!.data.hitDie)
      assert.equal(cells.base,first?die:die/2+1)
      put(index.progression,(first?'first:':'fixed:')+key,id)
    }
  }
}

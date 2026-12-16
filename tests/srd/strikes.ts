import assert from 'node:assert/strict'
import {initiative} from '../../src/domain/srd/combat.ts'
import {beginSeries,nextStrike,strike} from '../../src/domain/srd/strikes.ts'
import {conditions} from '../../src/domain/srd/conditions.ts'
import {damageTypes} from '../../src/domain/srd/registry.ts'
import type {Corpus} from '../../tools/srd/content.ts'

export function verifyStrikes(catalog:Parameters<typeof strike>[0],corpus:Corpus){
  const {index,load}=catalog
  const {edition}=index
  const status=conditions(catalog,[])
  const context={distance:5,attackerVisibleToTarget:true,attackerCanSeeTarget:true,defenderDodging:false,
    againstGrappler:false,fearVisible:false,againstCharmer:false,canSeeInvisible:true}
  const source={magic:false,attack:true,weapon:true,silvered:false,adamantine:false,
    good:false,blessed:false,spell:false}
  const health={status:'alive' as const,hp:1000,maximum:1000,successes:0,failures:0,temporary:0}
  const defenses=Object.fromEntries(damageTypes.map(k=>[k,{resistant:false,immune:false,vulnerable:false}]))
  const target={kind:'creature' as const,id:'target',armor:1,status,health,defenses}
  const base={id:'a',actor:status,allies:[],context,advantage:false,disadvantage:false,exhaustion:0,source,target}
  const start=initiative(catalog,'start',[{members:['a'],controller:'gm',modifier:0,
    advantage:false,disadvantage:false,surprised:false,exhaustion:0}],[{id:'start/0',edition,faces:[5]}])
  assert.equal(start.kind,'ready')
  const turn={actor:'a',speed:30,incapacitated:false}
  const maxima=new Map<string,number>()
  let simple=0,paired=0,multi=0
  for(const action of index.category.creaturePart){
    const row=load(index.primary[action]).values[action]
    if(row.multi){
      const text=corpus.lines.slice(...row.span).join(' ').toLowerCase()
      const opened=beginSeries(catalog,start.state,turn,String(row.data.parent),row.id,'series')
      let series=opened.series
      const printed=text.split(' makes ')[1]
      const qty=printed.split(':')[0].split(' and ').reduce((n,s)=>
        n+['zero','one','two','three','four','five','six'].indexOf(s.split(' ')[0]),0)
      assert.equal(series.remaining.length,qty,text)
      assert.throws(()=>beginSeries(catalog,opened.state,turn,String(row.data.parent),row.id,'dup'),/ACTION/)
      assert.throws(()=>nextStrike(catalog,opened.state,series,{...base,action:row.id}),/BINDING/)
      for(let step=0;step<qty;step++){
        const key=series.remaining.at(-1)!
        const part=load(index.primary[key]).values[key]
        assert.equal(part.data.parent,row.data.parent)
        assert(text.includes(part.name.toLowerCase()))
        const event={...base,action:key}
        const pending=nextStrike(catalog,opened.state,series,event)
        assert.equal(pending.series,series)
        const done=nextStrike(catalog,opened.state,series,event,{attack:{edition,id:'series/'+step+'/attack',faces:[1]}})
        assert.equal(done.result.kind,'miss')
        series=done.series
        assert.equal(series.remaining.length,qty-step-1)
      }
      assert.throws(()=>nextStrike(catalog,opened.state,series,{...base,action:row.multi![0]}),/SERIES/)
      multi++
    }
    if(!row.strike) continue
    const text=corpus.lines.slice(...row.span).join(' ').replaceAll('- ','')
    const [header,hit]=text.split(' Hit: ')
    const reach=Number(header.split('reach ')[1].split(' ')[0])
    const bonus=Number(header.split(': ')[1].split(/[ ,]/)[0].replace('−','-'))
    const form=header.split('(')[1]?.split(' ')[0]
    const intent={...base,form,attacker:String(row.data.parent),action,context:{...context,distance:reach}}
    if(form){
      assert.throws(()=>strike(catalog,{...intent,form:undefined}),/FORM/)
      assert.throws(()=>strike(catalog,{...intent,form:'Other'}),/FORM/)
      if(header.includes(' or Hybrid Form Only')) assert.equal(strike(catalog,{...intent,form:'Hybrid'}).kind,'attack')
    }
    const parts=hit.slice(0,-1).split(' plus ')
    assert.equal(parts.length,row.strike.components.length)
    if(parts.length===1) simple++
    else paired++
    const evidence=(face:number)=>({edition,id:'a/attack',faces:[face]})
    assert.equal(strike(catalog,intent).kind,'attack')
    assert.throws(()=>strike(catalog,{...intent,attacker:'wrong'}),/BINDING/)
    assert.throws(()=>strike(catalog,{...intent,context:{...context,distance:reach+1}}),/TARGET/)
    assert.equal(strike(catalog,intent,{attack:evidence(1)}).kind,'miss')
    for(const face of [15,20]){
      const attack=evidence(face)
      const damage=[]
      const expected=[]
      for(const part of parts){
        const body=part.split('(')[1]?.split(')')[0]
        const type=part.split(' ').at(-2)!.toLowerCase()
        let raw=parseInt(part)
        if(body){
          const [count,sides,delta]=body.match(/\d+/g)!.map(Number)
          const quantity=face===20?count*2:count
          damage.push({id:'a/damage/'+damage.length,edition,faces:Array(quantity).fill(sides)})
          const modifier=(delta??0)*(/[−-]/.test(body)?-1:1)
          raw=quantity*sides+modifier
        }
        expected.push({type,raw})
      }
      if(damage.length) assert.equal(strike(catalog,intent,{attack}).kind,'damage')
      const result=strike(catalog,intent,{attack,damage})
      assert.equal(result.kind,'hit')
      assert.equal(result.roll.total,face+bonus)
      assert.equal(result.roll.critical,face===20)
      assert.deepEqual(result.components.map(c=>({type:c.damage.toLowerCase(),raw:c.value})),expected)
      if(face===15) maxima.set(action,expected.reduce((n,c)=>n+c.raw,0))
      assert.equal(result.health!.hp,1000-expected.reduce((n,c)=>n+c.raw,0))
    }
  }
  assert.deepEqual([simple,paired],edition==='2014'?[289,40]:[132,89])
  assert.equal(multi,edition==='2014'?34:48)
  return {counts:{simple,paired,multi},maxima}
}

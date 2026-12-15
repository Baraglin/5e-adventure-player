import assert from 'node:assert/strict'
import {breathing,creatureSave,creatureSkill,legendarySave,packAdvantage,spiderClimb} from '../../src/domain/srd/creatures.ts'
import type {Corpus} from '../../tools/srd/content.ts'

export function verifyTraits(catalog:Parameters<typeof breathing>[0],corpus:Corpus){
  const {index,load}=catalog
  const get=(id:string)=>load(index.primary[id]).values[id]
  const perception=index.category.skill.find(k=>get(k).name==='Perception')!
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
    switch(kind){
      case 'magic':{
        for(const magical of [true,false]){
          const roll=creatureSave(catalog,id,'Dex',{...input,magical})
          assert(typeof roll==='object'&&'select' in roll)
          assert.equal(roll.select,magical?'higher':'single')
        }
        break
      }
      case 'pack':
        assert(!packAdvantage(catalog,id,[]))
        assert(!packAdvantage(catalog,id,[{distanceToTarget:6,incapacitated:false}]))
        assert(!packAdvantage(catalog,id,[{distanceToTarget:5,incapacitated:true}]))
        assert(packAdvantage(catalog,id,[{distanceToTarget:7,incapacitated:false},{distanceToTarget:5,incapacitated:false}]))
        break
      case 'keen':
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
    {magic:31,pack:16,keen:48,spider:11,amphibious:30,water:9,breath:8,legendary:23}:
    {magic:34,pack:18,spider:15,amphibious:31,water:9,breath:6,legendary:32})
  return counts
}

import assert from 'node:assert/strict'
import type {Catalog} from '../../src/domain/srd/effects.ts'
import {forecast,beginWeather,advanceWeather,changeWeather} from '../../src/domain/srd/weather.ts'

export function verifyWeather(c:Catalog,verified:Map<string,string>){
  const {edition,progression}=c.index,legacy=edition==='2014'
  const env={outdoors:true,sky:true,concentrating:true}
  const current={Temperature:1,Wind:1,Precipitation:1,direction:0}
  const next={Temperature:2,Wind:2,Precipitation:2,direction:90}
  const initial=beginWeather(c,0,current,env)
  const expected=[
    [legacy?'Unbearable heat':'Heat wave','Hot','Warm','Cool','Cold',legacy?'Arctic cold':'Freezing'],
    ['Calm','Moderate wind','Strong wind','Gale','Storm'],
    ['Clear','Light clouds','Overcast or ground fog','Rain, hail, or snow','Torrential rain, driving hail, or blizzard']]
  for(const [i,axis] of (['Temperature','Wind','Precipitation'] as const).entries()){
    for(const [j,label] of expected[i].entries()){
      const target={...current,[axis]:j+1}
      const start=beginWeather(c,0,{...current,[axis]:j||2},env)
      const r=changeWeather(c,start,target,'delay',{id:'delay',edition,faces:[4]})
      assert(r.kind==='scheduled')
      assert.throws(()=>changeWeather(c,r.state,current,'again'))
      assert.deepEqual(advanceWeather(c,r.state,2399,env).kind,'active')
      const result=advanceWeather(c,r.state,2400,env)
      assert(result.kind==='active')
      assert.deepEqual(result.state.current,target)
      assert.equal(result.state.pending,undefined)
      assert.equal(forecast(c,result.state.current)[i],label)
      verified.set(progression['weather:'+axis+':'+(j+1)][0],'changeWeather')
    }
  }
  assert.throws(()=>beginWeather(c,0,current,{...env,outdoors:false}))
  assert.throws(()=>changeWeather(c,initial,{...next,Wind:1},'x'))
  assert.throws(()=>changeWeather(c,initial,{...next,Wind:3},'x'))
  assert.throws(()=>changeWeather(c,initial,next,'x',{id:'x',edition,faces:[5]}))
  assert.equal(changeWeather(c,initial,next,'x').kind,'roll')
  const r=changeWeather(c,initial,next,'x',{id:'x',edition,faces:[1]})
  assert(r.kind==='scheduled')
  const lost={...env,concentrating:false}
  assert.deepEqual(advanceWeather(c,r.state,599,lost),{kind:'gradualReturn',from:current})
  assert.throws(()=>advanceWeather(c,r.state,600,lost),/ORDER/)
  assert.deepEqual(advanceWeather(c,r.state,600,lost,'change'),{kind:'gradualReturn',from:next})
  assert.deepEqual(advanceWeather(c,r.state,600,lost,'end'),{kind:'gradualReturn',from:current})
  assert.equal(advanceWeather(c,r.state,1,{...env,sky:false}).kind,legacy?'gradualReturn':'active')
  assert.equal(advanceWeather(c,r.state,1,{...env,outdoors:false}).kind,legacy?'active':'gradualReturn')
  assert.deepEqual(advanceWeather(c,r.state,28800,env),{kind:'gradualReturn',from:next})
}

import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {session} from '../../tools/reference/session.ts'
import {render} from '../../tools/reference/server.ts'

const dir=mkdtempSync(join(tmpdir(),'5eap-'))
try{
  const path=(key:string,answers:string[])=>{
    const file=join(dir,key)
    let view=session(file)
    for(const answer of answers){
      assert(!render(view).includes('D minor'))
      const command={revision:view.revision,answer}
      view=session(file,command)
      assert.deepEqual(session(file),view)
      assert.throws(()=>session(file,command),/STALE/)
    }
    return view
  }
  assert.equal(path('leave',['choice:leave']).inventory.length,0)
  const success=path('win',['choice:try','20'])
  assert.match(success.text,/D minor/)
  assert.deepEqual(success.inventory,[{name:'Encore medal',count:1}])
  assert.throws(()=>session(join(dir,'win'),{revision:2,answer:'20'}),/EXTRA_COMMAND/)
  assert.equal(session(join(dir,'win')).inventory[0].count,1)
  assert.equal(path('save',['choice:try','1','20']).hp,5)
  assert.equal(path('hit',['choice:try','1','1','2']).hp,3)
  assert.equal(path('fall',['choice:try','1','1','6']).hp,0)
  const waiting=path('pending',['choice:try','1','1'])
  assert.equal(waiting.die,6)
  const file=join(dir,'pending')
  assert.throws(()=>session(file,{revision:3,answer:'7'}),/FACE/)
  assert.deepEqual(waiting,session(file))
  const saved=JSON.parse(readFileSync(file,'utf8'))
  saved.results[0].tag='success'
  writeFileSync(file,JSON.stringify(saved))
  assert.throws(()=>session(file),/REPLAY/)
  saved.results[0].tag='failure'
  saved.log[1].answer='2'
  writeFileSync(file,JSON.stringify(saved))
  assert.throws(()=>session(file),/REPLAY/)
  console.log('Solo replay, projections, manual dice, receipt and stale command checks passed')
}finally{rmSync(dir,{recursive:true,force:true})}

import {existsSync,readFileSync,renameSync,statSync,writeFileSync} from 'node:fs'
import {verify} from '../amp.ts'
import {qualify} from '../qualification.ts'
import {openCatalog,hash} from '../srd/catalog.ts'
import {replay,type Input,type SoloPackage} from '../../src/domain/solo.ts'
import type {Ledger} from '../../src/domain/srd/amp.ts'

// Authorize this original test fixture for local use only.
const digest='7e3a62a6590ebf58311d62d93e40fe5745b5898425ddac86c41e89afd344ee4a'
const limits=JSON.parse(readFileSync('contracts/amp/1.0.0/test-limits.json','utf8'))
const p=verify(readFileSync('tests/reference/stage.json'))
if(p.sha256!==digest||!qualify(p,limits,{digest,privateSources:['source:primary'],redistribution:[],
  disclosuresReviewed:false,playabilityReviewed:false}).privateDraft) throw Error('PACKAGE')
const c=openCatalog('2014')
const classId=c.index.names.fighter.find(id=>c.index.category.class.includes(id))!
const initial:Ledger={revision:0,inventory:new Map(),receipts:new Map(),heroes:[{
  id:'solo',version:1,progression:{edition:'2014',source:c.index.source,choices:[{classId,hp:'fixed'}],
    scores:{Strength:14,Dexterity:14,Constitution:12,Intelligence:10,Wisdom:10,Charisma:16}},
  health:{maximum:11,hp:5,temporary:0,successes:0,failures:0,status:'alive'},
  entitled:true,conditions:[],training:'proficient',exhaustion:0,advantage:false,disadvantage:false,
  resistant:false,immune:false,vulnerable:false}]}
const run=(log:Input[])=>replay(c,p as SoloPackage,initial,log,limits.automaticSteps)
export function session(file:string,input?:Input){
  let log:Input[]=[]
  if(existsSync(file)){
    if(statSync(file).size>65536) throw Error('SIZE')
    const saved=JSON.parse(readFileSync(file,'utf8'))
    if(saved.release!==digest||saved.catalog!==c.identity||!Array.isArray(saved.log)||saved.log.length>4)
      throw Error('SAVE')
    log=saved.log
    const prior=run(log)
    if(JSON.stringify(saved.results)!==JSON.stringify(prior.results)||saved.evidence!==hash(JSON.stringify(prior))) throw Error('REPLAY')
    if(!input) return prior.view
  }
  if(!input) return run(log).view
  if(input.revision!==log.length||input.answer.length>80||log.length>=4) throw Error('STALE')
  log.push({revision:input.revision,answer:input.answer})
  const result=run(log)
  const data={release:digest,catalog:c.identity,log,results:result.results,evidence:hash(JSON.stringify(result))}
  writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600,flag:'wx',flush:true})
  renameSync(file+'.tmp',file)
  return result.view
}

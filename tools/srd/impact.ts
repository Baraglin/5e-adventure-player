import {existsSync,readFileSync,writeFileSync,renameSync,globSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {hash,openCatalog} from './catalog.ts'

type Inputs=Record<string,string>
const scopes:Record<string,string>={
  'tests/srd/verifyCastingEffects.ts':'casting','tests/srd/verifyRecoveryEffects.ts':'recovery',
  'tests/srd/temporal.ts':'temporal','tests/srd/amp.ts':'amp'
}
export function impact(before:Inputs,after:Inputs){
  const families=new Set<string>()
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
    if(before[key]===after[key]) continue
    if(!Object.hasOwn(scopes,key)||!before[key]||!after[key]) return ['aggregate']
    families.add(scopes[key])
  }
  return [...families].sort()
}
function inputs(){
  const files=globSync(['src/**/*','tests/**/*','tools/**/*','contracts/**/*','tsconfig.json','package*.json'],
    {withFileTypes:true}).filter(x=>x.isFile()&&!x.parentPath.includes('__pycache__'))
  const keys=files.map(x=>x.parentPath+'/'+x.name).sort()
  const data:Inputs={node:process.version,npm:process.env.npm_config_user_agent??'direct',
    platform:process.platform+'/'+process.arch}
  for(const file of ['typescript/lib/tsc.js','typescript/lib/_tsc.js','@types/node/package.json','ajv/package.json'])
    data[file]=hash(readFileSync('node_modules/'+file))
  for(const path of keys) data[path.replace(process.cwd()+'/','').replace(/^\.\//,'')]=hash(readFileSync(path))
  for(const ed of ['2014','2024'] as const){
    const c=openCatalog(ed)
    data[ed]=c.identity
    // Include every linked content partition, independent source and regression input.
    for(const file of ['source.pdf','audit.json','layout.json','poppler.txt','inventory.json','tables.json','semantic.json'])
      data[ed+'/'+file]=hash(readFileSync(c.root+file))
    if(data[ed+'/source.pdf']!==c.index.source) throw Error('SOURCE')
    for(const id of new Set([...Object.values(c.index.primary),...c.index.pages,c.index.citations,c.index.findings])){
      if(id&&hash(readFileSync(c.root+id+'.json'))!==id) throw Error('PARTITION')
    }
  }
  return data
}
function outputs(){
  return ['2014','2024'].flatMap(ed=>['source-coverage.json','reconciliation.json'].map(file=>{
    const pins=JSON.parse(readFileSync('tools/srd/sources.json','utf8'))
    const path='.srd-cache/'+pins[ed].sha256+'/'+file
    return existsSync(path)?hash(readFileSync(path)):null
  }))
}
if(import.meta.main){
  const file='.srd-cache/impact.json'
  const snapshot=inputs()
  let prior:Inputs={}
  if(existsSync(file)&&process.argv[2]!=='--aggregate'){
    const lock=JSON.parse(readFileSync(file,'utf8'))
    if(hash(JSON.stringify([lock.inputs,lock.outputs]))!==lock.digest) throw Error('CORRUPT_EVIDENCE')
    if(JSON.stringify(lock.outputs)===JSON.stringify(outputs())) prior=lock.inputs
  }
  const record=process.argv[2]==='--aggregate'
  const selected=record?['aggregate']:impact(prior,snapshot)
  if(selected.length&&!selected.includes('aggregate')) execFileSync('npm',['run','typecheck'],{stdio:'inherit'})
  for(const name of selected){
    if(name==='aggregate') execFileSync('npm',['run','qualify'],{stdio:'inherit'})
    else execFileSync(process.execPath,['tests/srd/recovery.ts',name],{stdio:'inherit'})
  }
  const reports=outputs()
  if(reports.includes(null)) throw Error('MISSING_REPORT')
  const digest=hash(JSON.stringify([snapshot,reports]))
  if(selected.length){
    if(hash(JSON.stringify([inputs(),outputs()]))!==digest) throw Error('INPUT_DRIFT')
    writeFileSync(file+'.tmp',JSON.stringify({digest,inputs:snapshot,outputs:reports}))
    renameSync(file+'.tmp',file)
  }
  console.log(JSON.stringify({selected,digest,reused:!selected.length}))
}

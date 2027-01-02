import type {Catalog,Frame} from '../../src/domain/srd/effects.ts'
import type {InspirationChoice} from '../../src/domain/srd/bard.ts'

// A previously granted d6 at a command boundary. Grant rules are tested in bard.ts.
export function inspired(c:Catalog,frame:Frame,actor:string,suffix:string,face=1){
  const f=structuredClone(frame)
  const {edition}=c.index
  const event='event/'+f.revision
  f.units[actor].effects.push({kind:'inspiration',sides:6,owner:actor==='a'?'b':'a',
    source:c.index.operations.bardicInspiration[0],until:{kind:'time',at:f.time+(edition==='2014'?600:3600)}})
  const choice:InspirationChoice={window:edition==='2014'?'beforeDisclosure':'failure',
    proof:{edition,id:event+'/inspire/'+actor+'/'+event+'/'+suffix,faces:[face]}}
  return {f,choice}
}

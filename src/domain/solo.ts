import {settle,type Ledger} from './srd/amp.ts'
import type {Catalog} from './srd/effects.ts'
type Command=Parameters<typeof settle>[2]
type Step={effects:({op:'grant',fact:string}|{op:'reward',ref:string})[],next:{kind:'request'|'ending',ref:string}}
type Guard={op:'always'}|{op:'knows',fact:string}
export type SoloPackage={
  compatibility:Command['compatibility'],entries:{scene:string}[],
  scenes:{id:string,choices:string[],present:string[]}[],
  choices:{id:string,visible:Guard,eligible:Guard,label:string,transition:Step}[],
  presentations:{id:string,text:string,guard:Guard,audience:'party'}[],
  endings:{id:string,epilogue:string}[],
  requests:{id:string,operation:Exclude<Command['operation'],{op:'inventory.grant'}>&{outcomes:Record<string,Step>}}[],
  rewards:{id:string,item:string,quantity:number,recipient:'partyRecipient'}[],items:{id:string,name:string}[]
}
export type Input={revision:number,answer:string}
function find<T extends {id:string}>(rows:T[],id:string){
  const row=rows.find(x=>x.id===id)
  if(!row) throw Error('REFERENCE')
  return row
}

// Only a digest-qualified solo package may enter this projection and reducer.
// Replaying the short bounded command log restores all authority from scratch.
export function replay(c:Catalog,p:SoloPackage,initial:Ledger,log:Input[],limit:number){
  let state=initial
  const scene=find(p.scenes,p.entries[0].scene)
  const facts=new Set<string>()
  const treasure=new Set(p.items.map(x=>x.id))
  const results:ReturnType<typeof settle>['outcome'][]=[]
  const active=state.heroes[0].id
  const allows=(g:Guard)=>g.op==='always'||g.op==='knows'&&facts.has(g.fact)
  const display=(id:string)=>{
    const view=find(p.presentations,id)
    if(view.audience!=='party'||!allows(view.guard)) throw Error('DISCLOSURE')
    return view.text
  }
  const offered=scene.choices.map(id=>find(p.choices,id)).filter(x=>allows(x.visible)&&allows(x.eligible))
  let step:Step|undefined
  let cursor=0
  let die=0
  let purpose=''
  let ending:string|undefined
  const consume=()=>{
    const input=log[cursor]
    if(input.revision!==cursor||typeof input.answer!=='string') throw Error('STALE')
    cursor++
    return input.answer
  }
  if(log.length){
    step=find(offered,consume()).transition
    for(let n=0;step;n++){
      if(n>=limit) throw Error('STEP_LIMIT')
      for(const effect of step.effects){
        if(effect.op==='grant') facts.add(effect.fact)
        else if(effect.op==='reward'){
          const r=find(p.rewards,effect.ref)
          const grant=settle(c,state,{id:r.id,revision:state.revision,active,compatibility:p.compatibility,reward:r.id,
            operation:{op:'inventory.grant',actor:r.recipient,item:r.item,quantity:r.quantity}},{treasure})
          if(grant.outcome.tag!=='granted') throw Error('SETTLEMENT')
          state=grant.state
          results.push(grant.outcome)
        }else throw Error('EFFECT')
      }
      if(step.next.kind==='ending'){
        ending=display(find(p.endings,step.next.ref).epilogue)
        break
      }
      if(step.next.kind!=='request') throw Error('CONTINUATION')
      const request:SoloPackage['requests'][number]=find(p.requests,step.next.ref)
      const {outcomes,...operation}=request.operation
      const cmd={id:request.id,active,operation,revision:state.revision,compatibility:p.compatibility}
      let action=settle(c,state,cmd,{treasure})
      if(action.outcome.tag==='pending'){
        if(action.outcome.rolls.length!==1) throw Error('ROLL_COUNT')
        const sides=operation.op==='damage.slashing'?6:20
        if(cursor===log.length){die=sides;purpose=operation.op;break}
        const answer=consume()
        if(!/^[1-9][0-9]?$/.test(answer)||Number(answer)>sides) throw Error('FACE')
        action=settle(c,state,cmd,{treasure,evidence:[{edition:c.index.edition,id:cmd.id+'/'+cmd.revision+'/0',faces:[Number(answer)]}]})
      }
      if(!Object.hasOwn(outcomes,action.outcome.tag)) throw Error('OUTCOME')
      state=action.state
      results.push(action.outcome)
      step=outcomes[action.outcome.tag]
    }
  }
  if(cursor!==log.length) throw Error('EXTRA_COMMAND')
  const inventory=Array.from(state.inventory.get(active)??[],([id,count])=>({name:find(p.items,id).name,count}))
  const view={revision:cursor,hp:state.heroes[0].health.hp,inventory,die,purpose,
    text:ending??(die?'Manual roll required':scene.present.map(display).join(' ')),
    choices:cursor?[]:offered.map(x=>({id:x.id,label:display(x.label)}))}
  return {view,results}
}

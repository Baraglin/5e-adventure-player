import type {Casting,Sight,Transition,pay} from './effects.ts'
import type {Evidence} from './rules.ts'
import {bounded,supportBinding} from './registry.ts'
import {distance} from './distance.ts'
import {heal} from './healing.ts'

export type Selection={target:string,amount?:number,remove?:string}

// Payment and all target changes remain on one staged transaction, including
// when a later selection fails or the caller must retry with roll evidence.
export function applySupport(t:Transition,sight:Sight,cmd:Casting,selections:Selection[],
  payment:ReturnType<typeof pay>,proof?:Evidence){
  const c=t.catalog,f=t.frame
  const {actor,spell,slot}=cmd
  const {level,modifier,spent}=payment
  const spec=supportBinding(c.index,spell)
  if(!spec) throw Error('UNSUPPORTED_SPELL')
  const operation=spec.op
  const modern=c.index.edition==='2024'
  const caster=t.get(actor)
  const mass=operation==='massHeal'
  bounded(selections.length,1,spec.limit==='slot'?level:spec.limit)
  if(new Set(selections.map(x=>x.target)).size!==selections.length) throw Error('DUPLICATE_TARGET')
  const touch=spec.range==='touch'
  const rolled=spec.outcome==='roll'
  if(proof&&!rolled) throw Error('UNREQUESTED')
  let remaining=700
  for(const {target,amount,remove} of selections){
    const u=t.get(target)
    const feet=distance(caster.position,u.position)
    if(u.health.status==='dead'||!sight.clear(caster.position,u.position)||
      (touch?!sight.touch(actor,target):feet>spec.range||spec.visible&&
        (!t.view(actor).status.canSee||!sight.visible(actor,u.position,target)))) throw Error('TARGET')
    if(!mass&&amount!==undefined||operation!=='restore'&&remove!==undefined) throw Error('SELECTION')
    const source={owner:actor,source:spell}
    const label=(id:string)=>c.index.conditionKeys[id]
    if(rolled){
      if(slot.pool==='natural') throw Error('CIRCLE_CAST')
      const result=heal(c,caster.resources.capacity,spent,{id:t.id,spell,modifier,rank:slot.rank,pool:slot.pool,
        verbal:true,somatic:true,castingBlocked:false,target:{health:u.health,type:u.type,visible:!touch,touched:touch,feet}},proof)
      if(result.kind==='roll') return result
      if(!t.view(target).noHealing) u.health=result.health
    }else switch(operation){
      case 'aid':
        t.add(target,{...source,kind:'aid',amount:5*(level-1),until:{kind:'time',at:f.time+28800}})
        break
      case 'stride':
        t.add(target,{...source,kind:'speed',amount:10,until:{kind:'time',at:f.time+3600}})
        break
      case 'faith':
        t.focus(actor,{kind:'begin',effect:t.id,expiresAt:f.time+600})
        t.add(target,{...source,focus:t.id,kind:'armor',amount:2,until:{kind:'time',at:f.time+600}})
        break
      case 'restore':{
        const before=u.effects.length
        u.effects=u.effects.filter(e=>{
          if(e.kind==='condition'&&e.id===remove)
            return !['Blinded','Deafened','Paralyzed','Poisoned'].includes(label(e.id))
          return modern||e.kind!=='disease'||e.id!==remove
        })
        if(u.effects.length===before) throw Error('RESTORATION')
        break
      }
      case 'massHeal':case 'heal':{
        const points=mass?bounded(amount!,1,remaining):70+10*(level-6)
        remaining-=points
        if(!modern&&u.type!=='other') break
        const hp=u.health.hp
        t.heal(target,points)
        if(!mass||hp<u.health.hp) u.effects=u.effects.filter(e=>
          e.kind==='disease'?modern:e.kind!=='condition'||!['Blinded','Deafened',...(modern?['Poisoned']:[])].includes(label(e.id)))
        break
      }
      default:throw Error('UNSUPPORTED_SPELL')
    }
    t.refresh(target)
  }
  return {kind:'resolved',frame:t.frame} as const
}

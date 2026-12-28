import {bounded,type Edition} from './registry.ts'

export const axes=['Temperature','Wind','Precipitation'] as const
export type TableBinding=
  | {op:'pointBuy',score:number}
  | {op:'forecast',axis:typeof axes[number],stage:number}

// Stable dispatch keys in the existing progression index.
export function tableKey(edition:Edition,b:TableBinding){
  switch(b.op){
    case 'pointBuy':
      if(edition!=='2024') throw Error('EDITION')
      return 'cost:'+bounded(b.score,8,15)
    case 'forecast':
      if(!axes.includes(b.axis)) throw Error('AXIS')
      return 'weather:'+b.axis+':'+bounded(b.stage,1,b.axis==='Temperature'?6:5)
    default:throw Error('OPERATION')
  }
}

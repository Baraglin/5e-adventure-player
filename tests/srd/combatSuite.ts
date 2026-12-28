import type {Witnesses} from './evidence.ts'
import type {Catalog} from '../../src/domain/srd/effects.ts'
import type {spellFixture} from './spellFixture.ts'
import {damageTypes} from '../../src/domain/srd/registry.ts'

export type CombatSuite={
  c:Catalog,fixture:ReturnType<typeof spellFixture>,lines:string[],maxima:Map<string,number>,
  verified:Map<string,string>,cases:Witnesses
}
export function attackFixture(){
  const defenses=Object.fromEntries(damageTypes.map(k=>[k,{resistant:false,immune:false,vulnerable:false}]))
  const source={magic:false,attack:true,weapon:true,silvered:false,adamantine:false,
    good:false,blessed:false,spell:false}
  const move={actor:'a',target:'b',defenses,source,allies:[],advantage:false,disadvantage:false,
    againstGrappler:false,againstCharmer:false,fearVisible:false,canSeeInvisible:true,coverAC:0}
  return {defenses,source,move}
}

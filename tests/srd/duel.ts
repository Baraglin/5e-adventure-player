import assert from 'node:assert/strict'
import {initiative} from '../../src/domain/srd/combat.ts'
import type {Frame,Unit,Catalog} from '../../src/domain/srd/effects.ts'

export function duel(c:Catalog,ready:Unit['ready']=[]){
  const edition=c.index.edition
  const init=initiative(c,'init',['a','b'].map(id=>({members:[id],controller:'players',
    modifier:0,advantage:false,disadvantage:false,exhaustion:0,surprised:false})),
    [14,7].map((n,i)=>({edition,id:'init/'+i,faces:[n]})))
  assert.equal(init.kind,'ready')
  const make=():Unit=>({
    health:{hp:30,maximum:800,successes:0,failures:0,temporary:0,status:'alive'},
    position:[0,0,0],type:'other',speed:30,armor:12,focus:null,effects:[],ready,
    exhaustion:0,constitutionSave:0,saveAdvantage:false,saveDisadvantage:false,
    resources:{canSpeak:true,canGesture:true,materialHand:true,blocked:false,material:'pouch',
      capacity:{spellSlots:[4,3,3,3,3,2,2,1,1],pact:{count:0,level:0}},spent:{spell:Array(9).fill(0),pact:0},
      available:{action:true,bonus:true,reaction:true},turn:{bonusSpell:false,otherThanActionCantrip:false,slotCast:false}}})
  const base:Frame={revision:0,time:0,battle:init.state,units:{a:make(),b:make()}}
  base.units.b.position=[3,4,0]
  return base
}

import type {Edition,SpellBinding} from '../../src/domain/srd/registry.ts'

// Names are source selectors only. Execution addresses the pinned record ID.
export function spellBinding(edition:Edition,name:string):SpellBinding|undefined{
  const modern=edition==='2024'
  switch(name){
    case 'Eldritch Blast':return {op:'blast'}
    case 'Guiding Bolt':return {op:'guide'}
    case 'Inflict Wounds':return {op:'wounds'}
    case 'Ray of Sickness':return {op:'sickness'}
    case 'Scorching Ray':return {op:'scorch'}
    case 'Vicious Mockery':return {op:'mockery'}
    case 'Magic Missile':return {op:'missiles'}
    case 'Goodberry':return {op:'berries'}
    case 'Blindness/Deafness':return {op:'sensory'}
    case 'Color Spray':return {op:'color'}
    case 'Acid Splash':return {op:'splash'}
    case 'Shatter':return {op:'shatter'}
    case 'Cone of Cold':return {op:'freeze'}
    case 'Fireball':return {op:'fireSphere'}
    case 'Circle of Death':return {op:'deathSphere'}
    case 'Burning Hands':return {op:'fireCone'}
    case 'Lightning Bolt':return {op:'lightningLine'}
    case 'Thunderwave':return {op:'wave'}
    case 'Mass Heal':return {op:'massHeal'}
    case 'Aid':return {op:'aid'}
    case 'Longstrider':return {op:'stride'}
    case 'Shield of Faith':return {op:'faith'}
    case 'Lesser Restoration':return {op:'restore'}
    case 'Cure Wounds':return {op:'touchHeal'}
    case 'Healing Word':return {op:'visibleHeal'}
    case 'Heal':return {op:'heal'}
    case 'Spider Climb':return {op:'climb'}
    case 'Blur':return {op:'blur'}
    case 'Protection from Energy':return {op:'protection'}
    case 'Barkskin':return {op:'barkskin'}
    case 'Greater Invisibility':return {op:'invisibility'}
    case 'Darkvision':return {op:'darkvision'}
    case 'See Invisibility':return {op:'detectInvisible'}
    case 'False Life':return {op:'falseLife'}
    case 'Expeditious Retreat':return {op:'retreat'}
    case 'Spare the Dying':return {op:'stabilize'}
    case 'Wish':return {op:'wish'}
    case 'Mass Cure Wounds':return {op:'groupHeal',area:'sphere',base:modern?5:3,rank:5,sides:8}
    case 'Mass Healing Word':return {op:'groupHeal',area:'visible',base:modern?2:1,rank:3,sides:4}
    case 'Power Word Heal':return modern?{op:'word',effect:'heal'}:undefined
    case 'Power Word Stun':return {op:'word',effect:'stun'}
    case 'Power Word Kill':return {op:'word',effect:'kill'}
    case 'Misty Step':return {op:'teleportSelf'}
    case 'Revivify':return {op:'revive'}
    case 'Shield':case 'Feather Fall':return {op:'reaction'}
  }
}

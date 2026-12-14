import type { EffectKind, EffectRule } from './effects'
import type { DamageResult, HitRule } from './combat'
import type { Hero, Loadout, Panel, SkillSlot } from './types'

export type Side = 'ally' | 'enemy'
export type BattleScene = 'arena' | 'adventure' | 'hall'
export type UnitCategory = 'hero' | 'elite' | 'boss'
export type HitDecision = 'auto' | 'normal' | 'critical' | 'crushing' | 'miss'
export type Targeting = 'enemy' | 'enemies' | 'ally' | 'allies' | 'self' | 'fallen'
export type ActionSource = 'manual' | 'counter' | 'dual' | 'extraHit'
export type StatusKind = EffectKind

export interface BattleSkill {
  slot: SkillSlot
  name: string
  targeting: Targeting
  cooldown: number
  rank: number
  hit?: HitRule
  effects: EffectRule[]
  incomplete?: string
  soulGain?: number
  soulCost?: number
  soulHit?: HitRule
  soulEffect?: EffectRule
}

export interface BattleStatus {
  id: string
  sourceId: string
  sourceName: string
  kind: StatusKind
  value: number
  turns: number
  appliedTurn: number
  condition?: EffectRule['condition']
  skill?: SkillSlot
  maxStacks?: number
  stacks?: number
  checks?: EffectRule['checks']
  hpScaled?: boolean
  namedBuff?: string
  onceNextHit?: boolean
  tickAttack?: number
  resetOnTurn?: boolean
  expiresAtTurnEnd?: number
  perTargetDebuff?: number
}

export interface Fighter {
  id: string
  name: string
  portrait?: string
  characterInfo?: Pick<Hero, 'skills' | 'equipment' | 'monster'>
  artifactName?: string
  artifactDescription?: string
  category?: UnitCategory
  scene?: BattleScene
  pendingArtifactEffects?: Array<{ rule: EffectRule; targetId: string }>
  element: string
  side: Side
  position: number
  loadout: Loadout
  panel: Panel
  skills: BattleSkill[]
  rules: EffectRule[]
  unmodeled: string[]
  hp: number
  barrier: number
  barrierTurns?: number
  barrierAppliedTurn?: number
  meter: number
  statuses: BattleStatus[]
  cooldowns: Record<SkillSlot, number>
  activations: string[]
  counters: Record<string, number>
}

export interface TimelineEntry {
  id: number
  turn: number
  parent?: number
  type: 'round' | 'action' | 'damage' | 'effect' | 'skip' | 'end'
  actorId?: string
  targetId?: string
  targetName?: string
  side?: Side
  label: string
  details?: string
  source?: ActionSource
  damage?: DamageResult
  damageKind?: 'direct' | 'transfer' | 'additional'
  before?: number
  after?: number
  absorbed?: number
  hpLost?: number
}

export interface Turn {
  actorId: string
  token: number
  extra: boolean
}

export interface BattleState {
  dataVersion: string
  scene?: BattleScene
  rulesVersion: string
  seed: number
  random: number
  openingRandom: boolean
  fighters: Fighter[]
  turn: Turn | null
  queue: string[]
  timeline: TimelineEntry[]
  inputLog: Array<ManualAction | { skill: 'pass'; token: number }>
  souls: Record<Side, number>
  winner: Side | 'draw' | null
  sequence: number
  turnCount: number
}

export interface ManualAction {
  token: number
  actorId: string
  skill: SkillSlot
  targetId: string
  hit: HitDecision
  soulBurn: boolean
}

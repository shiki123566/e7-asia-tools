import type { EffectRule, ExtraLoadout } from './effects'
import type { HitDecision, Targeting } from './battleTypes'

// 技能槽位和当前强化等级以游戏的 S1、S2、S3 为单位。
export type SkillSlot = 's1' | 's2' | 's3'
export type SkillRanks = Record<SkillSlot, number>

// 暴击率、暴伤、命中和抗性使用游戏面板上的百分数。
export interface Panel {
  attack: number
  health: number
  defense: number
  speed: number
  criticalRate: number
  criticalDamage: number
  effectiveness: number
  resistance: number
}

// 资料包记录面板录入、选人和详情所需的稳定字段。
export interface Hero {
  id: string
  name: string
  aliases: string[]
  job: string
  element: string
  rarity: number
  portrait?: string
  artwork?: string
  monster?: boolean
  stats: Panel
  skills: SkillInfo[]
  equipment?: Array<{ name: string; description: string; effects: string[]; stat?: { type: string; min: number; max: number } }>
}

export interface SkillInfo {
  slot: SkillSlot
  name: string
  description: string
  ranks: string[]
  rate?: number
  pow?: number
  targeting?: Targeting
  cooldown?: number
  soulGain?: number
  soulCost?: number
  soulText?: string
  scaling?: Partial<Record<'targetHealth' | 'health' | 'defense' | 'speed' | 'penetration', number>>
}

export interface Artifact {
  id: string
  name: string
  aliases: string[]
  job: string
  rarity: number
  attack: [number, number]
  health: [number, number]
  description?: string
  portrait?: string
  artwork?: string
}

export interface Catalog {
  schemaVersion: 1
  dataVersion: string
  rulesVersion: string
  sources: string[]
  heroes: Hero[]
  artifacts: Artifact[]
  heroRules?: Record<string, EffectRule[]>
  artifactRules?: Record<string, EffectRule[]>
}

// 以单件神器本身的强化等级保存配装。
export interface ArtifactChoice {
  id: string
  level: number
}

// 录入时计入的贡献与原始读数一起保存，确保数据更新后仍可还原。
export interface PanelSnapshot {
  panel: Panel
  artifact: ArtifactChoice | null
  artifactBonus: Pick<Panel, 'attack' | 'health'>
  innateAttackRate?: number
  gearBonus?: Partial<Panel>
  skillRanks: SkillRanks
  dataVersion: string
}

export interface Loadout extends ExtraLoadout {
  heroId: string
  snapshot: PanelSnapshot
  artifact: ArtifactChoice | null
  skillRanks: SkillRanks
  passiveStacks: number
}

export interface Preset {
  id: string
  name: string
  loadout: Loadout
}

export interface TargetInput {
  defense: number
  health: number | null
  barrier: number
  maxHealth: number | null
  debuffed?: boolean
  reduction?: number
}

export interface CalculatorDraft {
  loadout: Loadout
  presetId: string | null
  skill: SkillSlot
  critical: boolean
  hitDecision?: Exclude<HitDecision, 'auto'>
  target: TargetInput
  party?: Array<Loadout | null>
  activeSlot?: number
}

import type { EffectKind, EffectRule, EffectTarget, EffectTrigger, RuleCheck } from './effects'

// 数值对分别表示 +0、+30。固定数值在各强化等级一致。
export type Curve = number | readonly [number, number]
export interface ArtifactEffect extends Omit<Partial<EffectRule>, 'value' | 'chance' | 'choices'> {
  kind: EffectKind
  value: Curve
  chance?: Curve
  choices?: Array<NonNullable<EffectRule['choices']>[number] & { parameter?: string }>
  parameter?: string
  reviveBarrierParameter?: string
}
export interface ArtifactParameter { key: string; label: string; max: number }
export interface ArtifactRecipe { rules: ArtifactEffect[]; pending?: string; parameters?: ArtifactParameter[] }

export function effect(kind: EffectKind, value: Curve, trigger: EffectTrigger = 'opening', target: EffectTarget = 'self',
  options: Omit<Partial<ArtifactEffect>, 'kind' | 'value' | 'trigger' | 'target'> = {}): ArtifactEffect {
  return { kind, value, trigger, target, ...options }
}

export function checks(...when: RuleCheck[]): Pick<ArtifactEffect, 'checks'> { return { checks: when } }

export function hp(kind: 'ownerHp' | 'targetHp' | 'receivedPercent' | 'targetDamagePercent', compare: 'atLeast' | 'below' | 'above' | 'atMost',
  value: number): RuleCheck { return { kind, compare, value } }

const BUFFS = {
  attackUp: { kind: 'attack', value: 50 },
  greatAttack: { kind: 'attack', value: 75 },
  defenseUp: { kind: 'defense', value: 60 },
  speedUp: { kind: 'speed', value: 30 },
  critUp: { kind: 'critRate', value: 50 },
  critDamageUp: { kind: 'critDamage', value: 50 },
  evasionUp: { kind: 'evasion', value: 50 },
  critResistUp: { kind: 'critResist', value: 50 },
  immunity: { kind: 'immunity', value: 1 },
  stealth: { kind: 'stealth', value: 1 },
  skillNullifier: { kind: 'skillNullifier', value: 1 },
  regeneration: { kind: 'regeneration', value: 15 },
  attackDown: { kind: 'attack', value: -50 },
  defenseDown: { kind: 'defense', value: -70 },
  speedDown: { kind: 'speed', value: -30 },
  accuracyDown: { kind: 'blind', value: 1 },
} satisfies Record<string, Pick<ArtifactEffect, 'kind' | 'value'>>

export function buff(type: keyof typeof BUFFS, trigger: EffectTrigger, target: EffectTarget, turns: number,
  options: Omit<Partial<ArtifactEffect>, 'kind' | 'value' | 'trigger' | 'target' | 'turns'> = {}): ArtifactEffect {
  return { ...BUFFS[type], trigger, target, turns, namedBuff: type === 'greatAttack' ? 'attackUp' : type, ...options }
}

export const MANUAL = { kind: 'manual' } as const
export const REACTION = { kind: 'reaction' } as const
export const NON_ATTACK = { kind: 'attacking', not: true } as const
export const BASIC = { kind: 'basic' } as const
export const NON_BASIC = { kind: 'basic', not: true } as const
export const SINGLE = { kind: 'single' } as const
export const AREA = { kind: 'area' } as const
export const CRITICAL = { kind: 'critical' } as const
export const NO_CRITICAL = { kind: 'critical', not: true } as const
export const OTHER_ALLY = { kind: 'otherAlly' } as const
export const NO_DEBUFF = { kind: 'ownerDebuffed', not: true } as const

export function recipe(...rules: ArtifactEffect[]): ArtifactRecipe { return { rules } }
export function measured(parameters: ArtifactParameter[], rules: ArtifactEffect[], pending?: string): ArtifactRecipe {
  return { rules, parameters, pending }
}
export function partial(pending: string, ...rules: ArtifactEffect[]): ArtifactRecipe { return { rules, pending } }

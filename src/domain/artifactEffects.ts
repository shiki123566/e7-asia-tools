import { ATTACK_ARTIFACT_RECIPES } from './artifactRecipesAttack'
import { SUPPORT_ARTIFACT_RECIPES } from './artifactRecipesSupport'
import { effect as e, checks as c, recipe as r, BASIC, AREA, type ArtifactRecipe, type ArtifactParameter, type Curve } from './artifactRecipeTypes'
import { createRule, type EffectKind, type EffectRule } from './effects'
import type { Artifact } from './types'

const flatAttributes: Readonly<Record<string, EffectKind>> = {
  攻击力: 'attack', 防御力: 'defense', 最大生命值: 'health', 速度: 'speed',
  暴击率: 'critRate', 暴击伤害: 'critDamage', 效果命中: 'effectiveness', 效果抗性: 'resistance',
}
const flatAttributeText = /^(攻击力|防御力|最大生命值|速度|暴击率|暴击伤害|效果命中|效果抗性)提升([\d.]+)(?:\(([\d.]+)\))?%。$/

// 独立结算逻辑与纯关卡结算型神器也覆盖审查，避免把没有战斗效果误报为缺失。
const SPECIAL_CORE = new Set(['efk03', 'ef505', 'ef317', 'ef403', 'ef316', 'ef501'])
const NON_BATTLE = new Set(['ef405', 'ef408', 'ef414', 'ef420', 'ef424', 'ef426', 'ef434', 'ef436', 'ef437', 'ef443', 'ef511'])
const GENERAL: Readonly<Record<string, ArtifactRecipe>> = {
  ef304: r(e('damageUp', [8, 16], 'opening', 'self', c(BASIC))),
  ef322: r(e('accuracy', [10, 20])),
  ef406: r(e('critRate', [8, 16], 'opening', 'allies', { unique: true })),
  ef435: r(e('damageUp', 20, 'opening', 'self', c({ kind: 'eliteTarget' }))),
  ef440: r(e('damageUp', 20, 'opening', 'self', c({ kind: 'eliteTarget' }))),
  ef503: r(e('attack', [20, 40], 'opening', 'self', { ...c({ kind: 'hall' }), unique: true })),
  ef510: r(e('critRate', [6, 12]), e('accuracy', [10, 20])),
  efk08: r(e('damageDown', [15, 30], 'opening', 'self', c({ kind: 'eliteAttacker' }))),
  efk10: r(e('defense', 5, 'opening', 'allies', { unique: true }),
    e('damageDown', [10, 20], 'opening', 'self', { ...c({ kind: 'eliteAttacker' }), unique: true })),
  efm09: r(e('damageUp', [25, 50], 'opening', 'self', c(AREA, { kind: 'eliteTarget' }))),
  efm22: r(e('attack', 15), e('damageDown', [10, 20], 'opening', 'self', { ...c({ kind: 'eliteAttacker' }), unique: true })),
  efm26: r(e('accuracy', [10, 20]), e('attack', [7, 14])),
}

export interface ArtifactCoverage {
  rules: EffectRule[]
  remaining: boolean
  scope: 'battle' | 'settlement' | 'custom' | 'unavailable'
  pending?: string
  parameters?: ArtifactParameter[]
}

function interpolate(curve: Curve, level: number): number {
  return typeof curve === 'number' ? curve : Math.round((curve[0] + (curve[1] - curve[0]) * level / 30) * 100) / 100
}

// 将神器等级换算为真实的规则属性。遇到资料缺项时保留可执行部分和具体缺项。
export function artifactTextRules(artifact: Artifact | undefined, level: number, measurements: Record<string, number> = {}): ArtifactCoverage {
  if (!artifact) return { rules: [], remaining: false, scope: 'unavailable' }
  if (artifact.id === 'custom') return { rules: [], remaining: false, scope: 'custom' }
  if (SPECIAL_CORE.has(artifact.id)) return { rules: [], remaining: false, scope: 'battle' }
  if (NON_BATTLE.has(artifact.id)) return { rules: [], remaining: false, scope: 'settlement' }
  const stored = GENERAL[artifact.id] ?? SUPPORT_ARTIFACT_RECIPES[artifact.id] ?? ATTACK_ARTIFACT_RECIPES[artifact.id]
  const token = flatAttributeText.exec(artifact.description ?? '')
  const flat = token ? r(e(flatAttributes[token[1]], [Number(token[2]), Number(token[3] ?? token[2])])) : undefined
  const definition = stored ?? flat
  if (!definition) return { rules: [], remaining: true, scope: 'unavailable', pending: '该描述尚未转换成模拟规则' }
  const enhancement = Math.max(0, Math.min(30, level))
  const parameters = definition.parameters ?? []
  const confirmed = Object.fromEntries(parameters.filter(({ key, max }) => Number.isFinite(measurements[key])
    && measurements[key] >= 0 && measurements[key] <= max).map(({ key }) => [key, measurements[key]]))
  const missing = parameters.filter(({ key }) => !(key in confirmed)).map(({ label }) => label)
  const pending = [definition.pending, ...missing].filter(Boolean).join('；')
  return {
    rules: definition.rules.flatMap(({ kind, value, chance, parameter, reviveBarrierParameter, choices, ...options }, index) => {
      if (parameter && !(parameter in confirmed)) return []
      const resolvedChoices = choices?.map(({ parameter: option, ...choice }) =>
        option && !(option in confirmed) ? { kind: 'unresolved' as const, value: 0 } : { ...choice, value: option ? confirmed[option] : choice.value })
      return [createRule(artifact.id + ':' + index, {
        label: artifact.name, kind, value: parameter ? confirmed[parameter] : interpolate(value, enhancement),
        chance: interpolate(chance ?? 100, enhancement), ...options, choices: resolvedChoices,
        reviveBarrier: reviveBarrierParameter ? confirmed[reviveBarrierParameter] : undefined,
      })]
    }),
    remaining: Boolean(pending), scope: 'battle', pending: pending || undefined, parameters,
  }
}

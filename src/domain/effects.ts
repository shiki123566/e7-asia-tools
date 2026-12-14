import type { Artifact, SkillSlot } from './types'

// 配装里可启用的数值项或行动类效果。
export type EffectKind = 'attack' | 'defense' | 'health' | 'speed' | 'critRate' | 'critDamage' | 'effectiveness' | 'resistance'
  | 'damageUp' | 'damageDown' | 'penetration' | 'share' | 'counter' | 'dual' | 'extraHit' | 'extraTurn'
  | 'push' | 'heal' | 'barrier' | 'stun' | 'silence' | 'provoke' | 'immunity' | 'unhealable' | 'restrict'
  | 'revive' | 'cleanse' | 'additionalDamage' | 'dispel' | 'steal' | 'shortenDebuff' | 'cooldown'
  | 'souls' | 'accuracy' | 'evasion' | 'critResist' | 'healingReceived' | 'healOutput' | 'vampirism'
  | 'regeneration' | 'stealth' | 'invincible' | 'skillNullifier' | 'buffBlock' | 'sleep'
  | 'burn' | 'bleed' | 'poison' | 'blind' | 'injury' | 'detonate' | 'counterNow' | 'followUp' | 'forceDual'
  | 'reduceShare' | 'ignoreShare' | 'frontProtection' | 'deferExtraTurn' | 'marked' | 'bomb' | 'swift' | 'vampiricTouch' | 'sharedHeal' | 'unresolved'
export type EffectTrigger = 'opening' | 'turnStart' | 'beforeHit' | 'afterHit' | 'attacked' | 'turnEnd'
  | 'afterAction' | 'enemyTurnEnd' | 'allyTurnEnd' | 'allyAttacked' | 'allyAction' | 'enemyAction'
  | 'extraStart' | 'kill' | 'enemyDeath' | 'allyDeath' | 'death' | 'beforeAction' | 'dotDamage' | 'firstTurn' | 'anyTurnStart' | 'allyCritical' | 'incoming'
export type EffectTarget = 'self' | 'actor' | 'target' | 'allies' | 'enemies' | 'otherAllies'
  | 'strongestAlly' | 'strongestOther' | 'weakestAlly' | 'weakestOther' | 'randomAlly'
  | 'debuffedAlly' | 'randomOtherEnemy' | 'frontAlly' | 'rearAlly'
export type EffectCondition = 'always' | 'targetDebuffed' | 'targetLowHealth' | 'critical' | 'firstActivation' | 'singleTarget'

export type RuleBasis = 'targetHealth' | 'sourceHealth' | 'attack' | 'defense' | 'flat' | 'damage' | 'level'
export type RuleCheck =
  | { kind: 'ownerHp' | 'targetHp' | 'receivedPercent' | 'targetDamagePercent'; compare: 'atLeast' | 'below' | 'above' | 'atMost'; value: number }
  | { kind: 'ownerBuffed' | 'ownerDebuffed' | 'targetBuffed' | 'targetDebuffed' | 'targetBarrier' | 'targetAlive' | 'anyAllyDebuffed'; not?: boolean }
  | { kind: 'area' | 'single' | 'attacking' | 'critical' | 'miss' | 'manual' | 'basic' | 'soul' | 'reaction' | 'ownerIsActor' | 'favorable' | 'otherAlly'; not?: boolean }
  | { kind: 'action'; value: 'counter' | 'dual' | 'extraHit' }
  | { kind: 'attackerHighest' | 'firstBattleActor' | 'eliteTarget' | 'ordinaryTarget' | 'eliteAttacker' | 'hall' | 'ownTurn' | 'offTurn' | 'allyActor' | 'rgbOwner' }
  | { kind: 'ownerArtifact' | 'targetElement' | 'ownerHas'; value: string }

export interface EffectRule {
  id: string
  label: string
  kind: EffectKind
  value: number
  trigger: EffectTrigger
  target: EffectTarget
  chance: number
  turns: number
  condition: EffectCondition
  stacks?: number
  skill?: SkillSlot
  enabled?: boolean
  checks?: RuleCheck[]
  basis?: RuleBasis
  basisPenetration?: number
  limit?: number
  perTurn?: boolean
  ownerCooldown?: number
  every?: number
  unique?: boolean
  onceNextHit?: boolean
  namedBuff?: string
  choices?: Array<Pick<EffectRule, 'kind' | 'value' | 'basis' | 'namedBuff'>>
  hpScaled?: boolean
  usedSkillOnly?: boolean
  resetOnTurn?: boolean
  currentTurnOnly?: boolean
  perTargetDebuff?: number
  chancePerEnemyBuff?: boolean
  defer?: 'turnStart' | 'turnEnd' | 'nextHit'
  sharedCooldown?: string
  reactionSkill?: SkillSlot
  reviveBarrier?: number
}

export interface CustomArtifact {
  name: string
  templateId: string
  effects: EffectRule[]
}

export interface EquipmentSelection {
  index: number
  effectIndex: number
  value: number
}

export interface ExtraLoadout {
  sets?: Record<string, number>
  customArtifact?: CustomArtifact
  effects?: EffectRule[]
  equipment?: EquipmentSelection
  artifactParameters?: Record<string, Record<string, number>>
}

export const SETS = {
  health: { name: '生命套装', pieces: 2, stat: 'health', value: 20 },
  defense: { name: '防御套装', pieces: 2, stat: 'defense', value: 20 },
  attack: { name: '攻击套装', pieces: 4, stat: 'attack', value: 45 },
  speed: { name: '速度套装', pieces: 4, stat: 'speed', value: 25 },
  critical: { name: '暴击套装', pieces: 2, stat: 'criticalRate', value: 12 },
  rage: { name: '愤怒套装', pieces: 4 },
  torrent: { name: '激流套装', pieces: 2, stat: 'health', value: -10 },
  penetration: { name: '穿透套装', pieces: 2 },
  counter: { name: '反击套装', pieces: 4 },
  unity: { name: '夹攻套装', pieces: 2 },
  destruction: { name: '毁灭套装', pieces: 4, stat: 'criticalDamage', value: 60 },
  effectiveness: { name: '命中套装', pieces: 2, stat: 'effectiveness', value: 20 },
  resistance: { name: '抗性套装', pieces: 2, stat: 'resistance', value: 20 },
  immunity: { name: '免疫套装', pieces: 2 },
  lifesteal: { name: '吸血套装', pieces: 4 },
  revenge: { name: '复仇套装', pieces: 4, stat: 'speed', value: 12 },
  injury: { name: '伤口套装', pieces: 4 },
  protection: { name: '守护套装', pieces: 4 },
  reversal: { name: 'Reversal 套装', pieces: 4, stat: 'speed', value: 15 },
  riposte: { name: 'Riposte 套装', pieces: 4 },
  warfare: { name: 'Warfare 套装', pieces: 4, stat: 'health', value: 20 },
  weakening: { name: 'Weakening 套装', pieces: 4, stat: 'speed', value: 15 },
  fervor: { name: 'Fervor 套装', pieces: 2 },
  pursuit: { name: 'Pursuit 套装', pieces: 2 },
} as const

export const EFFECT_NAMES: Record<EffectKind, string> = {
  attack: '攻击变化', defense: '防御变化', health: '最大生命变化', speed: '速度变化',
  critRate: '暴击率变化', critDamage: '暴伤变化', effectiveness: '命中变化', resistance: '抗性变化', damageUp: '增伤', damageDown: '减伤',
  penetration: '防御穿透', share: '伤害分摊', counter: '反击', dual: '夹攻', extraHit: '追加攻击',
  extraTurn: '额外回合', push: '行动条变化', heal: '治疗', barrier: '屏障', stun: '眩晕',
  silence: '沉默', provoke: '挑衅', immunity: '免疫', unhealable: '禁疗', restrict: '限制拉条',
  revive: '复活', cleanse: '解除减益', additionalDamage: '独立追加伤害（来源攻击 %）',
  dispel: '解除强化', steal: '窃取强化', shortenDebuff: '缩短减益', cooldown: '冷却回合变化',
  souls: '灵魂变化', accuracy: '命中变化', evasion: '回避变化', critResist: '暴击抗性变化',
  healingReceived: '受治疗量变化', healOutput: '治疗量变化', vampirism: '攻击吸血',
  regeneration: '持续恢复', stealth: '隐身', invincible: '无敌', skillNullifier: '技能伤害无效',
  buffBlock: '禁止强化', sleep: '睡眠', burn: '烧伤', bleed: '出血', poison: '中毒', blind: '命中降低',
  injury: '伤口', detonate: '持续伤害激爆', counterNow: '触发反击', followUp: '触发额外攻击',
  forceDual: '触发夹攻', reduceShare: '代承减伤', ignoreShare: '无视分摊', frontProtection: '前排保护',
  deferExtraTurn: '延后额外回合', marked: '标靶', bomb: '炸弹', swift: '速攻', vampiricTouch: '吸血之手', sharedHeal: '共享恢复', unresolved: '数值待填写',
}

export const TRIGGER_NAMES: Record<EffectTrigger, string> = {
  opening: '入场／常驻', turnStart: '回合开始', beforeHit: '攻击前',
  afterHit: '攻击后', attacked: '受击后', turnEnd: '回合结束',
  afterAction: '技能结束', enemyTurnEnd: '敌方回合结束', allyTurnEnd: '队友回合结束',
  allyAttacked: '队友受击后', allyAction: '我方技能结束', enemyAction: '敌方技能结束', beforeAction: '技能开始',
  extraStart: '额外回合开始', kill: '消灭目标', enemyDeath: '敌人退场', allyDeath: '队友退场',
  death: '自身退场', dotDamage: '持续伤害结算', firstTurn: '首个回合开始',
  anyTurnStart: '任意角色回合开始', allyCritical: '我方攻击暴击', incoming: '本段承伤前',
}

export const TARGET_NAMES: Record<EffectTarget, string> = {
  self: '效果来源', actor: '当前出手者', target: '当前目标', allies: '来源所在队伍', enemies: '对方队伍',
  otherAllies: '除自身外全体队友', strongestAlly: '攻击最高的我方角色', strongestOther: '攻击最高的其他队友',
  weakestAlly: '生命比例最低的我方角色', weakestOther: '生命比例最低的其他队友',
  randomAlly: '随机队友', debuffedAlly: '处于弱化状态的队友', randomOtherEnemy: '除本次目标外随机敌人',
  frontAlly: '我方前排角色', rearAlly: '我方后排角色',
}

export const CONDITION_NAMES: Record<EffectCondition, string> = {
  always: '始终', targetDebuffed: '目标有减益', targetLowHealth: '目标生命不足一半',
  critical: '本击暴击', firstActivation: '首次满足条件', singleTarget: '本次为单体攻击',
}

export const DEBUFFS: ReadonlySet<EffectKind> = new Set(['stun', 'silence', 'provoke', 'unhealable', 'restrict', 'buffBlock', 'sleep', 'burn', 'bleed', 'poison', 'blind', 'marked', 'bomb', 'vampiricTouch'])

export function createRule(id: string, overrides: Partial<EffectRule> = {}): EffectRule {
  return { id, label: '自定义效果', kind: 'attack', value: 20, trigger: 'opening',
    target: 'actor', chance: 100, turns: 0, condition: 'always', ...overrides }
}

export function gearIsLegal(sets: Record<string, number> = {}): boolean {
  return Object.entries(sets).every(([id, count]) => id in SETS && Number.isInteger(count) && count >= 0)
    && Object.entries(sets).reduce((total, [id, count]) => total + (SETS[id as keyof typeof SETS]?.pieces ?? 0) * count, 0) <= 6
}

export function artifactForBuild(artifact: Artifact | undefined, template: Artifact | undefined, custom?: CustomArtifact): Artifact | undefined {
  return custom && template ? { ...template, id: 'custom', name: custom.name, description: custom.effects.map((rule) => rule.label).join('、') } : artifact
}

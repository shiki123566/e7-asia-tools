import type { Panel, SkillRanks, SkillSlot, TargetInput } from './types'

// 伤害明细与时间轴共享这份无 UI 依赖的结算记录。
export interface DamageStep { label: string; value: number }
export interface DamageResult {
  theoretical: number
  barrierAbsorbed: number
  hpLost: number | null
  overkill: number | null
  steps: DamageStep[]
}

export interface HitRule {
  rate: number
  pow: number
  damageEnhancements: number[]
  targetMaxHealthRate?: number
  healthRate?: number
  defenseRate?: number
  speedRate?: number
  defensePenetration?: number
  fixedBonusRate?: number
  criticalAllowed?: boolean
}

// 社区计算器核过的模型。仅覆盖指定技能的普通直伤，游戏取整仍待对照。
const attackRules: Readonly<Record<string, Partial<Record<SkillSlot, HitRule>>>> = {
  c1018: { s1: { rate: 1, pow: 1.05, damageEnhancements: [.10, 0, 0, .15] } },
  c1062: { s1: { rate: 1, pow: 1, damageEnhancements: [.05, .05, 0, .10, .10] } },
  c3035: { s1: { rate: 1, pow: .9, damageEnhancements: [.05, .05, .10, .10, .10], targetMaxHealthRate: .02 } },
}

// 识别首批已接入的技能，倍率展示不等价于已经实现机制。
export function getHitRule(heroId: string, skill: SkillSlot): HitRule | undefined {
  return attackRules[heroId]?.[skill]
}

// 洛里娜的额外攻击随战斗中的 S2 层数变化，录入面板按零层处理。
export function getBattlePanel(heroId: string, panel: Panel, ranks: SkillRanks, stacks: number) {
  // S2 强化每级提升单层加成，以 0.10 为每层初始倍率。
  const lorinaEnhance = [.005, .005, .01, .01, .02]
  // 仅已录入规则的洛里娜支持 0–5 层。
  const active = heroId === 'c3035' ? Math.min(5, Math.max(0, Math.trunc(stacks))) : 0
  // 战斗面板保留全精度，显示时再格式化。
  const attackIncrease = active * (.10 + lorinaEnhance.slice(0, ranks.s2).reduce((sum, value) => sum + value, 0))
  return { panel: { ...panel, attack: panel.attack * (1 + attackIncrease) }, attackIncrease }
}

export interface HitOptions {
  bonus?: number
  reduction?: number
  penetration?: number
  hitFactor?: number
  enhancement?: number
  fixedBonusRate?: number
}

export function absorbDamage(theoretical: number, health: number | null, barrier: number) {
  const barrierAbsorbed = Math.min(theoretical, barrier)
  const afterBarrier = theoretical - barrierAbsorbed
  const hpLost = health === null ? null : Math.min(health, afterBarrier)
  return { barrierAbsorbed, hpLost, overkill: hpLost === null ? null : afterBarrier - hpLost }
}

// 计算本段理论伤害，再处理屏障与当前生命上限。
export function resolveHit(panel: Panel, rule: HitRule, rank: number, critical: boolean, target: TargetInput, options: HitOptions = {}): DamageResult {
  // 社区模型中的伤害常数和防御系数分别为 1.871、300。
  const damageConstant = 1.871
  const penetration = 1 - (1 - (rule.defensePenetration ?? 0)) * (1 - Math.min(1, Math.max(0, options.penetration ?? 0)))
  const effectiveDefense = target.defense * (1 - penetration)
  const defenseFactor = 300 / (300 + effectiveDefense)
  // 某些强化只改变触发率，规则中对应伤害增量为零。
  const skillFactor = 1 + rule.damageEnhancements.slice(0, rank).reduce((sum, amount) => sum + amount, 0) + (options.enhancement ?? 0)
  // 暴伤按面板百分数换算为倍率。
  const criticalFactor = critical && rule.criticalAllowed !== false ? panel.criticalDamage / 100 : 1
  // 洛里娜 S1 的目标生命缩放属于同一段基础伤害。
  const healthTerm = (target.maxHealth ?? 0) * (rule.targetMaxHealthRate ?? 0)
  const selfTerm = panel.health * (rule.healthRate ?? 0) + panel.defense * (rule.defenseRate ?? 0) + panel.speed * (rule.speedRate ?? 0)
  const artifactTerm = (target.maxHealth ?? 0) * (options.fixedBonusRate ?? 0)
  const bonus = Math.max(0, 1 + (options.bonus ?? 0))
  const reduction = 1 - Math.max(0, Math.min(1, options.reduction ?? 0))
  const beforeDefense = (panel.attack * rule.rate + healthTerm + selfTerm + artifactTerm)
    * damageConstant * rule.pow * skillFactor * criticalFactor * bonus * reduction * (options.hitFactor ?? 1)
  // 整数伤害按社区模型近似取整，游戏误差反映在待核对标记中。
  const theoretical = Math.round(beforeDefense * defenseFactor)
  return {
    theoretical, ...absorbDamage(theoretical, target.health, target.barrier),
    steps: [
      { label: '战斗面板攻击', value: panel.attack },
      { label: '攻击倍率', value: rule.rate },
      ...(rule.targetMaxHealthRate ? [{ label: '目标最大生命缩放', value: healthTerm }] : []),
      ...(selfTerm ? [{ label: '自身属性缩放', value: selfTerm }] : []),
      ...(artifactTerm ? [{ label: '神器生命缩放', value: artifactTerm }] : []),
      ...(penetration ? [{ label: '防御穿透', value: penetration }] : []),
      ...(bonus !== 1 ? [{ label: '增伤系数', value: bonus }] : []),
      ...(reduction !== 1 ? [{ label: '减伤后系数', value: reduction }] : []),
      ...(options.hitFactor ? [{ label: '命中结果系数', value: options.hitFactor }] : []),
      { label: '伤害常数', value: damageConstant }, { label: 'POW', value: rule.pow },
      { label: '技能强化系数', value: skillFactor }, { label: '暴击系数', value: criticalFactor },
      { label: '目标防御', value: target.defense }, { label: '防御系数', value: defenseFactor },
      { label: '取整前伤害', value: beforeDefense * defenseFactor },
    ],
  }
}

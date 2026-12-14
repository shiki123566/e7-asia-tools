import { artifactTextRules } from './artifactEffects'
import { getHitRule, type HitOptions, type HitRule } from './combat'
import { artifactForBuild, createRule, SETS, type EffectRule } from './effects'
import { getEquippedPanel } from './loadout'
import type { BattleSkill, Fighter, Side, UnitCategory } from './battleTypes'
import type { Artifact, Catalog, Hero, Loadout, Panel, SkillInfo, SkillSlot } from './types'

const damageIncrease = /^伤害量提升\s*([\d.]+)%/
const panelKeys: Readonly<Record<string, keyof Panel>> = {
  att_rate: 'attack', def_rate: 'defense', max_hp_rate: 'health', speed: 'speed', cri: 'criticalRate',
  cri_dmg: 'criticalDamage', acc: 'effectiveness', res: 'resistance',
}
const flatGearStats: ReadonlySet<keyof Panel> = new Set(['speed', 'criticalRate', 'criticalDamage', 'effectiveness', 'resistance'])

export function getArtifactForLoadout(loadout: Loadout, artifacts: Artifact[]) {
  return artifactForBuild(
    artifacts.find((item) => item.id === loadout.artifact?.id),
    artifacts.find((item) => item.id === loadout.customArtifact?.templateId),
    loadout.artifact?.id === 'custom' ? loadout.customArtifact : undefined,
  )
}

// 对静态套装用英雄基础值计算百分比；专属装备的百分比来自实例读数。
export function getGearBonus(hero: Hero, loadout: Loadout): Partial<Panel> {
  const bonus: Partial<Panel> = {}
  for (const [key, count] of Object.entries(loadout.sets ?? {})) {
    const set = SETS[key as keyof typeof SETS]
    if (!set || !('stat' in set) || !count) continue
    const stat = set.stat
    const multiplier = stat === 'speed' || !flatGearStats.has(stat) ? hero.stats[stat] / 100 : 1
    bonus[stat] = (bonus[stat] ?? 0) + set.value * count * multiplier
  }
  const selected = loadout.equipment
  const definition = selected && hero.equipment?.[selected.index]?.stat
  const stat = definition && panelKeys[definition.type]
  if (stat && selected && definition) {
    const multiplier = definition.max <= 1 ? (flatGearStats.has(stat) ? 100 : hero.stats[stat]) : 1
    bonus[stat] = (bonus[stat] ?? 0) + selected.value * multiplier
  }
  return bonus
}

function sourceRule(id: string, label: string, kind: EffectRule['kind'], value: number, target: EffectRule['target'],
  trigger: EffectRule['trigger'] = 'afterHit', chance = 100, turns = 0): EffectRule {
  return createRule(id, { label, kind, value, trigger, target, chance, turns })
}

function profileSkill(hero: Hero, info: SkillInfo, loadout: Loadout): BattleSkill {
  const rank = loadout.skillRanks[info.slot]
  const rankText = info.ranks.slice(0, rank)
  const cooldownReduction = rankText.filter((value) => value.includes('冷却时间减少')).length
  const importedHit: HitRule | undefined = info.rate !== undefined && info.pow !== undefined && info.pow > 0
    ? { rate: info.rate, pow: info.pow,
      damageEnhancements: info.ranks.map((value) => Number(damageIncrease.exec(value)?.[1] ?? 0) / 100),
      targetMaxHealthRate: info.scaling?.targetHealth, healthRate: info.scaling?.health,
      defenseRate: info.scaling?.defense, speedRate: info.scaling?.speed, defensePenetration: info.scaling?.penetration,
      criticalAllowed: !info.description.includes('不会触发暴击') }
    : undefined
  if (!importedHit && !info.targeting) return {
    slot: info.slot, name: info.name, targeting: 'self', cooldown: 0, rank, effects: [],
    incomplete: '缺少可执行的技能数据',
  }
  const skill: BattleSkill = {
    slot: info.slot, name: info.name, rank,
    targeting: info.targeting ?? 'enemy',
    cooldown: Math.max(0, (info.cooldown ?? 0) - cooldownReduction),
    hit: getHitRule(hero.id, info.slot) ?? importedHit,
    soulGain: info.soulGain,
    effects: [],
    incomplete: '仅应用已建模的直击、倍率与状态，特殊机制以技能说明和游戏为准',
  }
  const healingBoost = rankText.reduce((sum, text) => sum + Number(/^恢复量提升([\d.]+)%/.exec(text)?.[1] ?? 0), 0)
  const chanceBoost = rankText.reduce((sum, text) => sum + Number(/^效果发生率提升([\d.]+)%/.exec(text)?.[1] ?? 0), 0)
  if (hero.id === 'c1018' && info.slot === 's1') {
    skill.effects = [sourceRule('aitherSlow', '速度降低', 'speed', -30, 'target', 'afterHit', 40 + chanceBoost, 2)]
  }
  if (hero.id === 'c1018' && info.slot === 's2') {
    skill.effects = [
      sourceRule('aitherHeal', '守护治疗', 'heal', 19 * (1 + healingBoost / 100), 'target'),
      sourceRule('aitherCleanse', '解除弱化效果', 'cleanse', 2, 'target'),
      sourceRule('aitherPush', '自身拉条', 'push', 20, 'self'),
    ]
  }
  if (hero.id === 'c1062' && info.slot === 's1') {
    skill.effects = [sourceRule('angelicaStun', '眩晕', 'stun', 1, 'target', 'afterHit', 20 + chanceBoost, 1)]
  }
  if ((hero.id === 'c1018' || hero.id === 'c1062') && info.slot === 's3') {
    const angelica = hero.id === 'c1062'
    skill.effects = [
      sourceRule(angelica ? 'angelicaHeal' : 'aitherGroupHeal', '技能恢复', 'heal', 15 * (1 + healingBoost / 100), 'allies'),
      sourceRule(angelica ? 'angelicaShield' : 'aitherShield', '技能屏障', 'barrier', 15, 'allies', 'afterHit', 100, 2),
      ...(angelica ? [sourceRule('angelicaImmune', '女神的指引', 'immunity', 1, 'allies', 'afterHit', 100, 2)] : []),
    ]
  }
  if (hero.id === 'c1062' && info.slot === 's2') {
    skill.effects = [sourceRule('angelicaPray', '生命的祈愿', 'heal', 20 * (1 + healingBoost / 100), 'target')]
  }
  if (hero.id === 'c1072') {
    const strengths: Record<SkillSlot, [number, number, number[]]> = {
      s1: [1, 1, [.05, 0, .1, 0, .15]], s2: [1.25, 1, [.05, 0, .1, 0, .15]], s3: [1.7, .8, [.1, .1, 0, .15, .15]],
    }
    const [rate, pow, damageEnhancements] = strengths[info.slot]
    skill.hit = { rate, pow, damageEnhancements }
    if (info.slot === 's2') {
      skill.soulCost = 20
      skill.soulEffect = sourceRule('sigretSoul', '灵魂燃烧 · 额外回合', 'extraTurn', 1, 'self')
      skill.effects = [sourceRule('sigretUnhealable', '无法恢复', 'unhealable', 1, 'target', 'afterHit', 85 + chanceBoost, 2)]
    }
  }
  if (hero.id === 'c0002' && info.slot === 's2') {
    skill.effects = [
      sourceRule('mercedesS2Dispel', '次元龟裂 · 解除强化', 'dispel', 1, 'target', 'afterHit', 55 + chanceBoost),
      createRule('mercedesS2Burst', { label: '次元龟裂 · 强化追加', kind: 'followUp', value: 1, target: 'self',
        reactionSkill: 's2', trigger: 'afterHit', checks: [{ kind: 'ownerHas', value: 'attackUp' }], perTurn: true }),
    ]
  }
  if (info.soulCost && info.soulText?.trim() === '获得额外回合。') {
    skill.soulCost = info.soulCost
    skill.soulEffect ??= sourceRule('soulTurn', '灵魂燃烧 · 额外回合', 'extraTurn', 1, 'self')
  }
  if (!skill.hit && !skill.effects.length) skill.incomplete = '这个技能暂无可执行的结算规则'
  return skill
}

function gearRules(loadout: Loadout, artifact: Artifact | undefined): EffectRule[] {
  const rules = [...(loadout.effects ?? []), ...(loadout.artifact?.id === 'custom' ? loadout.customArtifact?.effects ?? [] : [])]
  const sets = loadout.sets ?? {}
  const enhancement = (loadout.artifact?.level ?? 0) / 30
  if (artifact?.id === 'efk03') {
    rules.push(sourceRule('auriusDefense', artifact.name, 'defense', 10, 'allies', 'opening'))
    rules.push(sourceRule('auriusShare', artifact.name, 'share', 10 + enhancement * 10, 'allies', 'opening'))
  }
  if (artifact?.id === 'ef505') rules.push(sourceRule('hornAtk', artifact.name, 'attack', 5 + enhancement * 5, 'allies', 'opening'))
  if (sets.protection) rules.push(sourceRule('protectionSet', '守护套装', 'barrier', 12, 'allies', 'opening', 100, 2))
  if (sets.immunity) rules.push(sourceRule('immunitySet', '免疫套装', 'immunity', 1, 'self', 'opening', 100, 1))
  if (sets.counter) rules.push(sourceRule('counterSet', '反击套装', 'counter', 30, 'self', 'opening'))
  return rules
}

export function makeFighter(
  pack: Catalog, loadout: Loadout, side: Side, position: number,
  initial: { hpPercent?: number; barrier?: number; meter?: number; category?: UnitCategory } = {},
): Fighter | undefined {
  const hero = pack.heroes.find((item) => item.id === loadout.heroId)
  if (!hero) return undefined
  const artifact = getArtifactForLoadout(loadout, pack.artifacts)
  const panel = getEquippedPanel(loadout, artifact, getGearBonus(hero, loadout)).panel
  const artifactLevel = loadout.artifact?.level ?? 0
  const artifactRules = artifactTextRules(artifact, artifactLevel, artifact && loadout.artifactParameters?.[artifact.id + ':' + artifactLevel])
  const unmodeled = artifact && artifactRules.remaining ? [artifact.name + ' · ' + artifactRules.pending] : []
  if (artifact && artifactRules.scope === 'settlement') unmodeled.push(artifact.name + '在关卡结算时生效')
  return {
    id: side + ':' + position, side, position, name: hero.name, portrait: hero.portrait, element: hero.element,
    loadout, panel, category: initial.category ?? 'hero', artifactName: artifact?.name, artifactDescription: artifact?.description,
    characterInfo: { skills: hero.skills, equipment: hero.equipment, monster: hero.monster },
    skills: hero.skills.map((info) => profileSkill(hero, info, loadout)),
    rules: [...gearRules(loadout, artifact), ...artifactRules.rules, ...(pack.heroRules?.[hero.id] ?? []), ...(artifact ? pack.artifactRules?.[artifact.id] ?? [] : [])],
    unmodeled,
    hp: Math.max(1, Math.round(panel.health * (initial.hpPercent ?? 100) / 100)),
    barrier: initial.barrier ?? 0, meter: initial.meter ?? 0,
    statuses: [], cooldowns: { s1: 0, s2: 0, s3: 0 }, activations: [], counters: {},
  }
}

// 套装、常驻增减伤和角色特例集中在双方共用的伤害选项层。
export function getAttackOptions(attacker: Fighter, target: Fighter, skill: BattleSkill, single: boolean,
  targetHealth: number, debuffs: number): HitOptions {
  const sets = attacker.loadout.sets ?? {}
  const artifact = attacker.loadout.artifact
  const level = (artifact?.level ?? 0) / 30
  const aliveRatio = targetHealth > 0 ? target.hp / targetHealth : 0
  let bonus = (sets.torrent ?? 0) * .10
  if (sets.rage && debuffs > 0) bonus += .30
  if (artifact?.id === 'ef403' && aliveRatio >= .5) bonus += .10 + level * .10
  if (artifact?.id === 'ef316' && aliveRatio >= .5) bonus += .08 + level * .08
  let penetration = single && sets.penetration ? .15 : 0
  if (attacker.loadout.heroId === 'c1072' && skill.slot === 's3') {
    penetration = 1 - (1 - penetration) * (1 - Math.min(1, .3 + debuffs * .1))
  }
  const enhancement = attacker.loadout.heroId === 'c1072' && skill.slot === 's1' && attacker.loadout.equipment?.effectIndex === 0 ? .2 : 0
  const proofStartingReduction = .15 + (target.loadout.artifact?.level ?? 0) / 200
  const reduction = target.loadout.artifact?.id === 'ef501' && target.counters.proofEnabled !== 0
    ? Math.max(proofStartingReduction / 2, proofStartingReduction * (1 - (target.counters.proofHits ?? 0) * .1)) : 0
  return { bonus, penetration, enhancement, reduction,
    fixedBonusRate: artifact?.id === 'ef317' ? .015 + .015 * level : 0 }
}

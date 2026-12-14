import { PANEL_FIELDS, SKILL_SLOTS } from './constants'
import type { Artifact, ArtifactChoice, Hero, Loadout, Panel, PanelSnapshot, SkillRanks } from './types'

// 验证用户读数及计算后的面板，空值应在表单层提示。
export function isValidPanel(panel: Panel): boolean {
  return PANEL_FIELDS.every(({ key }) => {
    // 暴伤和生命无法用零作为有意义的游戏读数。
    const value = panel[key]
    return Number.isFinite(value) && value >= 0 && value <= 10_000_000
      && (key !== 'health' || value > 0)
      && (key !== 'criticalDamage' || value > 0)
      && (key !== 'criticalRate' || value <= 100)
  })
}

// 强化由基础属性线性成长，显示值按资料源的成长口径取整。
export function getArtifactBonus(artifact: Artifact | undefined, level: number): PanelSnapshot['artifactBonus'] {
  if (!artifact) return { attack: 0, health: 0 }
  // 强化最低 +0，突破后上限 +30。
  const bounded = Math.min(30, Math.max(0, level))
  return {
    attack: Math.round((artifact.attack[0] + (artifact.attack[1] - artifact.attack[0]) * bounded / 30) * 10) / 10,
    health: Math.round((artifact.health[0] + (artifact.health[1] - artifact.health[0]) * bounded / 30) * 10) / 10,
  }
}

// 亚奇 S2 常驻攻击按资料文字与社区模型计算；具体神器叠加顺序待游戏验证。
export function getInnateAttackRate(heroId: string, ranks: SkillRanks): number {
  // 依次为亚奇 S2 从 +0 到 +5 的攻击提升百分比。
  const rates = [.35, .37, .40, .43, .46, .50]
  return heroId === 'c1179' ? rates[Math.min(5, Math.max(0, ranks.s2))] : 0
}

// 用录入时的被动倍率和神器增量反推配装基准。
export function getBasePanel(snapshot: PanelSnapshot): Panel {
  const panel = { ...snapshot.panel,
    attack: snapshot.panel.attack / (1 + (snapshot.innateAttackRate ?? 0)) - snapshot.artifactBonus.attack,
    health: snapshot.panel.health - snapshot.artifactBonus.health,
  }
  for (const { key } of PANEL_FIELDS) panel[key] -= snapshot.gearBonus?.[key] ?? 0
  return panel
}

// 生成新录入快照，遇到不足以扣除旧神器的读数由表单提示。
export function capturePanel(
  panel: Panel,
  equipped: ArtifactChoice | null,
  artifact: Artifact | undefined,
  skillRanks: SkillRanks,
  dataVersion: string,
  innateAttackRate = 0,
  gearBonus?: Partial<Panel>,
): PanelSnapshot | null {
  if (!isValidPanel(panel) || (equipped && equipped.id !== artifact?.id)) return null
  // 冻结玩家录入时的贡献，换装和后续版本更新均使用同一基准。
  const snapshot: PanelSnapshot = {
    panel: { ...panel },
    artifact: equipped ? { ...equipped } : null,
    artifactBonus: getArtifactBonus(equipped ? artifact : undefined, equipped?.level ?? 0),
    innateAttackRate, gearBonus,
    skillRanks: { ...skillRanks },
    dataVersion,
  }
  return isValidPanel(getBasePanel(snapshot)) ? snapshot : null
}

// 新角色用资料中的六星觉醒读数作为可编辑起点。
export function createLoadout(hero: Hero, dataVersion: string): Loadout {
  // 新预设从各技能 +0 开始。
  const ranks: SkillRanks = { s1: 0, s2: 0, s3: 0 }
  return {
    heroId: hero.id,
    snapshot: {
      panel: { ...hero.stats }, artifact: null, artifactBonus: { attack: 0, health: 0 },
      skillRanks: { ...ranks }, dataVersion,
    },
    artifact: null, skillRanks: ranks, passiveStacks: 0,
  }
}

// 检查适用职业及强化范围，通用神器适用于各职业。
export function canEquip(hero: Hero, artifact: Artifact): boolean {
  return (artifact.id !== 'efm23' || hero.id === 'c0002') && (artifact.job === 'common' || hero.job === artifact.job)
}

// 允许资料只有倍率时保存技能强化，已知等级上限优先使用资料。
export function getRankLimits(hero: Hero): SkillRanks {
  // 部分基线条目缺强化表，使用可编辑的通用上限承接用户预设。
  const limits: SkillRanks = { s1: 7, s2: 7, s3: 7 }
  for (const slot of SKILL_SLOTS) {
    // 具体技能强化表存在时不允许输入超过该技能上限。
    const info = hero.skills.find((skill) => skill.slot === slot)
    if (info?.ranks.length) limits[slot] = info.ranks.length
  }
  return limits
}

// 使用同一份底板计算当前配装，原录入配置命中时优先采用其历史加成。
export function getEquippedPanel(loadout: Loadout, artifact: Artifact | undefined, gearBonus: Partial<Panel> = {}) {
  // 装备静态属性从原始读数还原后单独计算。
  const base = getBasePanel(loadout.snapshot)
  // 记录一致时保留历史读数，新强化等级才按当前成长计算。
  const sameArtifact = loadout.artifact?.id === loadout.snapshot.artifact?.id
    && loadout.artifact?.level === loadout.snapshot.artifact?.level
  // 当前配装对应的实际神器面板贡献。
  const bonus = sameArtifact
    ? loadout.snapshot.artifactBonus
    : getArtifactBonus(artifact, loadout.artifact?.level ?? 0)
  // 原面板的技能贡献只用于还原，本次显示使用当前强化等级。
  const innateAttackRate = getInnateAttackRate(loadout.heroId, loadout.skillRanks)
  const panel = { ...base }
  for (const { key } of PANEL_FIELDS) panel[key] += gearBonus[key] ?? 0
  panel.attack = (panel.attack + bonus.attack) * (1 + innateAttackRate)
  panel.health += bonus.health
  return {
    base, bonus, innateAttackRate, panel,
    missingArtifact: Boolean(loadout.artifact && !artifact),
  }
}

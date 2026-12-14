import type { Panel, SkillSlot, TargetInput } from './types'

// 类别从上游的稳定职业键转换为界面文案。
export const JOB_NAMES: Readonly<Record<string, string>> = {
  warrior: '战士', knight: '骑士', assassin: '盗贼', ranger: '射手',
  mage: '魔导士', manauser: '精灵师', common: '通用',
}

// 元素键沿用资料包的值。
export const ELEMENT_NAMES: Readonly<Record<string, string>> = {
  fire: '火焰', ice: '寒气', wind: '自然', light: '光明', dark: '黑暗', aether: '以太',
}

// 三个技能槽位按游戏顺序排列。
export const SKILL_SLOTS: readonly SkillSlot[] = ['s1', 's2', 's3']

// 面板按游戏常用录入顺序排列，百分比输入沿用读数。
export const PANEL_FIELDS: ReadonlyArray<{ key: keyof Panel; label: string; unit?: string }> = [
  { key: 'attack', label: '攻击' }, { key: 'defense', label: '防御' },
  { key: 'health', label: '生命' }, { key: 'speed', label: '速度' },
  { key: 'criticalRate', label: '暴击率', unit: '%' }, { key: 'criticalDamage', label: '暴伤', unit: '%' },
  { key: 'effectiveness', label: '效果命中', unit: '%' }, { key: 'resistance', label: '效果抗性', unit: '%' },
]

// 初始只指定防御，当前生命和最大生命可按所选技能补充。
export const DEFAULT_TARGET: Readonly<TargetInput> = {
  defense: 1000, health: null, barrier: 0, maxHealth: null,
}

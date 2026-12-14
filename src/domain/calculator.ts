import { calcOneAction, startBattle } from './battle'
import { createRule } from './effects'
import { makeFighter } from './battleProfiles'
import type { Fighter } from './battleTypes'
import type { CalculatorDraft, Catalog } from './types'

// 用只存在于计算器的目标面板复用模拟器的单次动作结算。
function makeTarget(owner: Fighter, draft: CalculatorDraft): Fighter {
  const health = draft.target.maxHealth ?? Math.max(1, draft.target.health ?? 10000000)
  const statuses = draft.target.debuffed ? [{
    id: 'inputDebuff', sourceId: 'target', sourceName: '目标已有减益', kind: 'unhealable' as const, value: 1, turns: -1, appliedTurn: 0,
  }] : []
  return {
    ...owner, id: 'target', name: '计算目标', side: 'enemy', position: 0, skills: [], rules: [],
    loadout: { ...owner.loadout, heroId: 'target', sets: {}, artifact: null, effects: [], passiveStacks: 0 },
    hp: draft.target.health ?? health, barrier: draft.target.barrier,
    panel: { ...owner.panel, attack: 0, health, defense: draft.target.defense, effectiveness: 0, resistance: 0, speed: 1 },
    unmodeled: [], statuses, meter: 0, counters: {}, activations: [],
  }
}

export function calculateDamage(pack: Catalog, draft: CalculatorDraft) {
  const owner = makeFighter(pack, draft.loadout, 'ally', 0)
  if (!owner) return undefined
  const roster = [owner]
  for (const [index, loadout] of (draft.party ?? []).entries()) {
    if (loadout && index !== draft.activeSlot) {
      const teammate = makeFighter(pack, loadout, 'ally', index + 1)
      if (teammate) roster.push(teammate)
    }
  }
  const target = makeTarget(owner, draft)
  const reduction = draft.target.reduction ?? 0
  if (reduction) target.rules.push(createRule('targetReduction', { label: '目标减伤', kind: 'damageDown', value: reduction, target: 'self' }))
  const state = startBattle([...roster, target], pack, 1048576, false, false, owner.id)
  const timeline = calcOneAction(state, owner.id, target.id, draft.skill, draft.hitDecision ?? (draft.critical ? 'critical' : 'normal'))
  const hits = timeline.filter((entry) => entry.damage && entry.targetId === target.id)
  const main = hits[0]?.damage
  if (!main) return undefined
  return {
    main: draft.target.health === null ? { ...main, hpLost: null, overkill: null } : main,
    other: hits.slice(1),
    effects: timeline.filter((entry) => entry.type === 'effect' && !entry.parent).map((entry) => entry.label),
  }
}

import type { ActionSource, BattleSkill, BattleState, Fighter, HitDecision } from './battleTypes'
import type { EffectRule, RuleCheck } from './effects'

// 神器判断以实际动作、作用者和受击者为准，额外回合仍交给手动行动入口。
export interface ArtifactEvent {
  actor: Fighter
  target: Fighter
  critical: boolean
  single: boolean
  parent?: number
  skill?: BattleSkill
  action?: ActionSource
  decision?: HitDecision
  soulBurn?: boolean
  damage?: number
  turnOwnerId?: string
  hitSize?: number
  reactions?: Array<{ actorId: string; targetId: string; kind: 'counter' | 'dual' | 'extraHit'; label: string; skill?: EffectRule['reactionSkill'] }>
}

const negativeKinds = new Set(['stun', 'silence', 'provoke', 'unhealable', 'restrict', 'buffBlock', 'sleep', 'burn', 'bleed', 'poison', 'blind', 'marked', 'bomb', 'vampiricTouch'])
const elementalAdvantage: Readonly<Record<string, string>> = { fire: 'wind', wind: 'ice', ice: 'fire', light: 'dark', dark: 'light' }

export function isAdverse(kind: string, value: number): boolean {
  return negativeKinds.has(kind) || (['speed', 'attack', 'defense', 'critRate', 'critDamage'].includes(kind) && value < 0)
}

export function isActiveBuff(status: Fighter['statuses'][number]): boolean {
  return status.turns > 0 && !isAdverse(status.kind, status.value)
}

export function artifactChecks(checks: RuleCheck[] | undefined, owner: Fighter, context: ArtifactEvent, state?: BattleState): boolean {
  return checks?.every((condition) => passes(condition, owner, context, state)) ?? true
}

function passes(condition: RuleCheck, owner: Fighter, event: ArtifactEvent, state?: BattleState): boolean {
  if (condition.kind === 'ownerHp' || condition.kind === 'targetHp' || condition.kind === 'receivedPercent' || condition.kind === 'targetDamagePercent') {
    const unit = condition.kind === 'targetHp' || condition.kind === 'targetDamagePercent' ? event.target : owner
    const max = Math.max(1, unit.panel.health - (unit.counters.injury ?? 0))
    const percent = (condition.kind === 'receivedPercent' || condition.kind === 'targetDamagePercent' ? event.hitSize ?? event.damage ?? 0 : unit.hp) / max * 100
    if (condition.compare === 'below') return percent < condition.value
    if (condition.compare === 'above') return percent > condition.value
    return condition.compare === 'atLeast' ? percent >= condition.value : percent <= condition.value
  }
  if (condition.kind === 'action') return event.action === condition.value
  if (condition.kind === 'targetElement') return event.target.element === condition.value
  if (condition.kind === 'ownerHas') return owner.statuses.some((status) => status.kind === condition.value || status.namedBuff === condition.value)
  if (condition.kind === 'ownerArtifact') return !!state?.fighters.some((unit) => unit.hp && unit.side === owner.side && unit.loadout.artifact?.id === condition.value)
  if (condition.kind === 'rgbOwner') return ['fire', 'ice', 'wind'].includes(owner.element)
  if (condition.kind === 'allyActor') return event.actor.side === owner.side
  if (condition.kind === 'ordinaryTarget') return event.target.category !== 'elite' && event.target.category !== 'boss'
  if (condition.kind === 'eliteTarget') return event.target.category === 'elite' || event.target.category === 'boss'
  if (condition.kind === 'eliteAttacker') return event.actor.category === 'elite' || event.actor.category === 'boss'
  if (condition.kind === 'hall') return owner.scene === 'hall'
  if (condition.kind === 'ownTurn' || condition.kind === 'offTurn') {
    const own = (event.turnOwnerId ?? state?.turn?.actorId ?? event.actor.id) === owner.id
    return condition.kind === 'ownTurn' ? own : !own
  }
  if (condition.kind === 'firstBattleActor') return state?.turnCount === 1
  if (condition.kind === 'attackerHighest') {
    return !state?.fighters.some((unit) => unit.hp && unit.side === owner.side && unit.panel.attack > event.actor.panel.attack)
  }
  const inverted = 'not' in condition && !!condition.not
  const unit = condition.kind.startsWith('target') ? event.target : owner
  switch (condition.kind) {
    case 'ownerBuffed': case 'targetBuffed': return unit.statuses.some(isActiveBuff) !== inverted
    case 'ownerDebuffed': case 'targetDebuffed': return unit.statuses.some((item) => isAdverse(item.kind, item.value)) !== inverted
    case 'anyAllyDebuffed': return (!!state?.fighters.some((unit) => unit.hp > 0 && unit.side === owner.side && unit.statuses.some((status) => isAdverse(status.kind, status.value)))) !== inverted
    case 'targetBarrier': return (event.target.barrier > 0) !== inverted
    case 'targetAlive': return (event.target.hp > 0) !== inverted
    case 'area': return (!event.single && !!event.skill?.hit) !== inverted
    case 'single': return (event.single && !!event.skill?.hit) !== inverted
    case 'attacking': return !!event.skill?.hit !== inverted
    case 'critical': return event.critical !== inverted
    case 'miss': return (event.decision === 'miss') !== inverted
    case 'manual': return (event.action === 'manual') !== inverted
    case 'basic': return (event.skill?.slot === 's1') !== inverted
    case 'soul': return !!event.soulBurn !== inverted
    case 'reaction': return (!!event.action && event.action !== 'manual') !== inverted
    case 'ownerIsActor': return (event.actor.id === owner.id) !== inverted
    case 'favorable': return (elementalAdvantage[owner.element] === event.target.element) !== inverted
    case 'otherAlly': return (event.actor.id !== owner.id && event.actor.side === owner.side) !== inverted
  }
}

export function canUseArtifactRule(state: BattleState, source: Fighter, rule: EffectRule): boolean {
  if (rule.enabled === false || (!source.hp && rule.trigger !== 'death')) return false
  const count = source.counters['artifactCount:' + rule.id] ?? 0
  const ownerTurns = source.counters.ownerTurns ?? 0
  const last = source.counters['artifactOwnerTurn:' + (rule.sharedCooldown ?? rule.id)]
  if (rule.limit !== undefined && count >= rule.limit) return false
  if (rule.perTurn && source.counters['artifactBattleTurn:' + (rule.sharedCooldown ?? rule.id)] === state.turnCount) return false
  if (rule.ownerCooldown && last !== undefined && ownerTurns - last < rule.ownerCooldown) return false
  if (rule.unique) {
    const contenders = state.fighters.filter((unit) => unit.side === source.side && (unit.hp > 0 || unit.id === source.id)
      && unit.loadout.artifact?.id === source.loadout.artifact?.id)
    contenders.sort((a, b) => (b.loadout.artifact?.level ?? 0) - (a.loadout.artifact?.level ?? 0) || a.position - b.position)
    if (contenders[0]?.id !== source.id) return false
  }
  if (rule.every) {
    const counter = 'artifactEvent:' + rule.id
    source.counters[counter] = (source.counters[counter] ?? 0) + 1
    if (source.counters[counter] % rule.every) return false
  }
  return true
}

export function recordArtifactProc(state: BattleState, source: Fighter, rule: EffectRule) {
  if (rule.limit !== undefined) {
    const counter = 'artifactCount:' + rule.id
    source.counters[counter] = (source.counters[counter] ?? 0) + 1
  }
  if (rule.perTurn) source.counters['artifactBattleTurn:' + (rule.sharedCooldown ?? rule.id)] = state.turnCount
  if (rule.ownerCooldown) source.counters['artifactOwnerTurn:' + (rule.sharedCooldown ?? rule.id)] = source.counters.ownerTurns ?? 0
}

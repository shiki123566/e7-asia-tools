import { absorbDamage, resolveHit, type DamageResult } from './combat'
import { createRule } from './effects'
import { addEvent, applyPeriodicStatuses, applyRule, battlePanel, effectApplies, flushPendingArtifactEffects, roll, statusIsDebuff, statusValue, tickStatuses } from './battleEffects'
import { artifactChecks, type ArtifactEvent } from './artifactRuntime'
import { getAttackOptions } from './battleProfiles'
import type { ActionSource, BattleScene, BattleSkill, BattleState, Fighter, HitDecision, ManualAction, Side } from './battleTypes'

const STARTING_BAR = 100
const MAX_TURNS = 500
const advantage = { fire: 'wind', wind: 'ice', ice: 'fire', light: 'dark', dark: 'light' } as const

function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T }

function copyForAction(state: BattleState): BattleState {
  return { ...state, fighters: clone(state.fighters), queue: [...state.queue], timeline: [...state.timeline],
    inputLog: [...state.inputLog], souls: { ...state.souls } }
}

export function findFighter(state: BattleState, id: string | undefined): Fighter | undefined {
  return state.fighters.find((fighter) => fighter.id === id)
}

export function legalTargets(state: BattleState, actor: Fighter, skill: BattleSkill): Fighter[] {
  if (skill.targeting === 'fallen') return state.fighters.filter((fighter) => fighter.side === actor.side && !fighter.hp)
  if (skill.targeting === 'self') return [actor]
  const allies = skill.targeting === 'ally' || skill.targeting === 'allies'
  const standing = state.fighters.filter((fighter) => fighter.hp > 0 && (fighter.side === actor.side) === allies)
  const visible = !allies && skill.targeting === 'enemy' ? standing.filter((fighter) => !statusValue(fighter, 'stealth')) : standing
  const candidates = visible.length ? visible : standing
  const provoker = actor.statuses.find((status) => status.kind === 'provoke')?.sourceId
  return skill.targeting === 'enemy' && candidates.some((fighter) => fighter.id === provoker)
    ? candidates.filter((fighter) => fighter.id === provoker) : candidates
}

export function skillRestriction(state: BattleState, actor: Fighter, skill: BattleSkill): string {
  if (!skill.hit && !skill.effects.length) return '规则待录入'
  if (skill.slot !== 's1' && statusValue(actor, 'silence')) return '沉默'
  if (skill.slot !== 's1' && statusValue(actor, 'provoke')) return '挑衅只能用 S1'
  if (actor.cooldowns[skill.slot]) return '冷却 ' + actor.cooldowns[skill.slot]
  if (!legalTargets(state, actor, skill).length) return '无合法目标'
  return ''
}

export function estimateAction(
  actor: Fighter, target: Fighter, skill: BattleSkill, decision: HitDecision, _source: ActionSource = 'manual', soulBurn = false, turnOwnerId?: string,
): DamageResult | undefined {
  const hit = soulBurn && skill.soulHit ? skill.soulHit : skill.hit
  if (!hit) return undefined
  const panel = battlePanel(actor)
  const opposing = battlePanel(target)
  const single = skill.targeting !== 'enemies'
  const debuffs = target.statuses.filter(statusIsDebuff).length
  const context = { actor, target, critical: decision === 'critical', single, skill, action: _source, decision, soulBurn, turnOwnerId }
  const options = getAttackOptions(actor, target, skill, single, opposing.health, debuffs)
  const applies = (fighter: Fighter, status: Fighter['statuses'][number]) => (!status.skill || status.skill === skill.slot)
    && effectApplies(createRule(status.id, { condition: status.condition }), fighter, context)
    && artifactChecks(status.checks, fighter, context)
  const match = (fighter: Fighter, kind: 'damageUp' | 'penetration') => statusValue(fighter, kind, (status) => applies(fighter, status))
    + fighter.statuses.filter((status) => status.kind === kind && applies(fighter, status) && status.perTargetDebuff)
      .reduce((sum, status) => sum + status.value * Math.min(status.perTargetDebuff ?? 0, debuffs), 0)
  const strongestReduction = Math.max(statusValue(target, 'invincible') || statusValue(target, 'skillNullifier') ? 100 : (!single && statusValue(target, 'stealth') ? 50 : 0), ...target.statuses.filter((status) => status.kind === 'damageDown' && applies(target, status))
    .map((status) => status.value * (status.stacks ?? 1)))
  return resolveHit(panel, hit, skill.rank, decision === 'critical', {
    defense: opposing.defense, maxHealth: opposing.health, health: target.hp, barrier: target.barrier,
  }, {
    ...options, bonus: (options.bonus ?? 0) + match(actor, 'damageUp') / 100 + (statusValue(target, 'marked') ? .15 : 0),
    reduction: Math.max(options.reduction ?? 0, strongestReduction / 100),
    penetration: 1 - (1 - (options.penetration ?? 0)) * (1 - Math.min(1, match(actor, 'penetration') / 100)),
    hitFactor: decision === 'miss' ? .75 : decision === 'crushing' ? 1.3 : undefined,
  })
}

function checkWinner(state: BattleState): boolean {
  const ally = state.fighters.some((fighter) => fighter.side === 'ally' && fighter.hp > 0)
  const enemy = state.fighters.some((fighter) => fighter.side === 'enemy' && fighter.hp > 0)
  if (ally && enemy && state.turnCount < MAX_TURNS) return false
  state.winner = ally === enemy ? 'draw' : ally ? 'ally' : 'enemy'
  state.turn = null
  addEvent(state, { type: 'end', label: state.winner === 'draw' ? '战斗结束 · 平局' : (state.winner === 'ally' ? '我方' : '敌方') + '胜利' })
  return true
}

function timerValue(fighter: Fighter) { return (STARTING_BAR - fighter.meter) / battlePanel(fighter).speed }

export function estimateTurnOrder(state: BattleState): Fighter[] {
  return state.fighters.filter((fighter) => fighter.hp > 0 && fighter.id !== state.turn?.actorId)
    .sort((a, b) => timerValue(a) - timerValue(b) || battlePanel(b).speed - battlePanel(a).speed || a.id.localeCompare(b.id))
}

function runRules(state: BattleState, owner: Fighter, trigger: Fighter['rules'][number]['trigger'], context: ArtifactEvent) {
  for (const rule of owner.rules) {
    if (rule.trigger === trigger && (!rule.skill || rule.skill === context.skill?.slot)) applyRule(state, owner, rule, context)
  }
}

function resolveDeaths(state: BattleState, context: ArtifactEvent) {
  for (const fighter of state.fighters) {
    if (fighter.hp > 0) { fighter.counters.deathReported = 0; continue }
    if (fighter.counters.deathReported) continue
    fighter.counters.deathReported = 1
    const info = { ...context, target: fighter }
    runRules(state, fighter, 'death', info)
    if (fighter.hp > 0) fighter.counters.deathReported = 0
    if (info.actor.hp > 0 && info.actor.side !== fighter.side) runRules(state, info.actor, 'kill', info)
    for (const witness of state.fighters) if (witness.hp > 0 && witness.id !== fighter.id) {
      runRules(state, witness, witness.side === fighter.side ? 'allyDeath' : 'enemyDeath', info)
    }
  }
}

function applyTurnEnd(state: BattleState, actor: Fighter, parent?: number) {
  const context = { actor, target: actor, critical: false, single: true, parent }
  flushPendingArtifactEffects(state, actor, 'turnEnd', context)
  if (statusValue(actor, 'swift')) {
    actor.statuses = actor.statuses.filter((status) => status.kind !== 'swift')
    applyRule(state, actor, createRule('swiftPush', { label: '速攻', kind: 'push', value: 50, target: 'self' }), context)
  }
  runRules(state, actor, 'turnEnd', context)
  for (const unit of state.fighters) if (unit.id !== actor.id) runRules(state, unit, unit.side === actor.side ? 'allyTurnEnd' : 'enemyTurnEnd', context)
  if (actor.counters.deferredExtraTurn && actor.counters.deferredExtraTurn < state.turnCount && actor.hp) {
    delete actor.counters.deferredExtraTurn
    applyRule(state, actor, createRule('delayedTurn', { label: '神器 · 延后额外回合', kind: 'extraTurn', value: 1, target: 'self' }), context)
  }
  const horn = state.fighters.filter((fighter) => fighter.hp && fighter.side !== actor.side && fighter.loadout.artifact?.id === 'ef505')
    .sort((a, b) => (b.loadout.artifact?.level ?? 0) - (a.loadout.artifact?.level ?? 0))[0]
  for (const holder of horn ? [horn] : []) {
    holder.counters.hornTurns = (holder.counters.hornTurns ?? 0) + 1
    if (holder.counters.hornTurns % 3 === 0) {
      const value = 10 + (holder.loadout.artifact?.level ?? 0) / 3
      applyRule(state, holder, createRule('hornPush', { label: '战争号角', kind: 'push', target: 'self', value }), context)
    }
  }
  tickStatuses(state, actor)
  for (const fighter of state.fighters) fighter.statuses = fighter.statuses.filter((status) => status.expiresAtTurnEnd !== state.turnCount)
}

function advance(state: BattleState) {
  while (!checkWinner(state)) {
    const queued = findFighter(state, state.queue.shift())
    const actor = queued?.hp ? queued : estimateTurnOrder(state)[0]
    if (!actor) return
    const extra = actor === queued
    if (!extra) {
      const time = Math.max(0, timerValue(actor))
      for (const fighter of state.fighters) if (fighter.hp > 0) fighter.meter += time * battlePanel(fighter).speed
      actor.meter = Math.max(0, actor.meter - STARTING_BAR)
    }
    state.turnCount += 1
    actor.counters.ownerTurns = (actor.counters.ownerTurns ?? 0) + 1
    for (const slot of ['s1', 's2', 's3'] as const) actor.cooldowns[slot] = Math.max(0, actor.cooldowns[slot] - 1)
    state.turn = { actorId: actor.id, token: state.turnCount, extra }
    if (extra && actor.loadout.sets?.fervor) applyRule(state, actor,
      createRule('fervorSet', { label: 'Fervor 套装', kind: 'damageUp', value: 20, target: 'self' }),
      { actor, target: actor, critical: false, single: true })
    const parent = addEvent(state, { actorId: actor.id, side: actor.side, type: 'round', label: actor.name + (extra ? ' · 额外回合' : ' · 回合开始') })
    const context = { actor, target: actor, critical: false, single: true, parent }
    actor.statuses = actor.statuses.filter((status) => !status.resetOnTurn)
    flushPendingArtifactEffects(state, actor, 'turnStart', context)
    for (const unit of state.fighters) runRules(state, unit, 'anyTurnStart', context)
    if (state.turnCount === 1) for (const unit of state.fighters) runRules(state, unit, 'firstTurn', context)
    if (extra) runRules(state, actor, 'extraStart', context)
    applyPeriodicStatuses(state, actor, parent)
    resolveDeaths(state, context)
    if (actor.hp > 0) runRules(state, actor, 'turnStart', context)
    if (actor.hp > 0 && !statusValue(actor, 'stun') && !statusValue(actor, 'sleep')) return
    const cause = !actor.hp ? '退场' : statusValue(actor, 'stun') ? '眩晕' : '睡眠'
    addEvent(state, { actorId: actor.id, side: actor.side, parent, type: 'skip', label: actor.name + '因' + cause + '跳过' })
    applyTurnEnd(state, actor, parent)
    state.turn = null
  }
}

export function startBattle(fighters: Fighter[], versions: { dataVersion: string; rulesVersion: string; scene?: BattleScene }, seed: number, openingRandom: boolean, advanceToTurn = true, currentActorId?: string): BattleState {
  const state: BattleState = {
    dataVersion: versions.dataVersion, rulesVersion: versions.rulesVersion, scene: versions.scene ?? 'arena', fighters: clone(fighters), seed: seed >>> 0, random: seed >>> 0, openingRandom,
    turn: null, queue: [], timeline: [], inputLog: [], souls: { ally: 0, enemy: 0 },
    winner: null, sequence: 0, turnCount: 0,
  }
  for (const actor of state.fighters) {
    actor.scene = state.scene
    if (openingRandom) {
      roll(state, 50)
      actor.meter += state.random / 0x100000000 * 5
    }
    for (const rule of actor.rules) {
      if (rule.trigger === 'opening') applyRule(state, actor, rule, { actor: findFighter(state, currentActorId) ?? actor, target: actor, critical: false, single: true })
    }
  }
  for (const side of ['ally', 'enemy'] as const) {
    const proofs = state.fighters.filter((unit) => unit.side === side && unit.loadout.artifact?.id === 'ef501')
      .sort((a, b) => (b.loadout.artifact?.level ?? 0) - (a.loadout.artifact?.level ?? 0))
    for (const [index, holder] of proofs.entries()) holder.counters.proofEnabled = index === 0 ? 1 : 0
  }
  const psyche = state.fighters.find((fighter) => fighter.loadout.heroId === 'c2188' && fighter.hp)
  if (psyche) {
    for (const target of state.fighters) {
      applyRule(state, psyche, createRule('psycheRestrict', { label: '赛姬 · 神之眼', kind: 'restrict', value: 1, target: 'target' }),
        { actor: psyche, target, critical: false, single: true })
    }
  }
  if (advanceToTurn) advance(state)
  return state
}

function applyDamage(state: BattleState, actor: Fighter, target: Fighter, damage: DamageResult, label: string, parent: number, source: ActionSource, single: boolean) {
  const ignoresSharing = statusValue(actor, 'ignoreShare', (status) => !status.checks?.length || artifactChecks(status.checks, actor, { actor, target, critical: false, single }))
  const shares = (ignoresSharing > 0 ? [] : target.statuses).filter((status) => status.kind === 'share' && status.sourceId !== target.id)
    .map((status) => ({ status, holder: findFighter(state, status.sourceId) }))
    .filter((item) => item.holder && item.holder.hp > 0).sort((a, b) => b.status.value - a.status.value)
  const chosen = shares[0]
  const diverted = chosen ? Math.min(damage.theoretical, Math.round(damage.theoretical * chosen.status.value / 100)) : 0
  const outcome = absorbDamage(damage.theoretical - diverted, target.hp, target.barrier)
  const before = target.hp
  const nullifier = target.statuses.find((status) => status.kind === 'skillNullifier')
  if (nullifier) target.statuses = target.statuses.filter((status) => status !== nullifier)
  if (damage.theoretical > 0) target.statuses = target.statuses.filter((status) => status.kind !== 'sleep')
  target.barrier -= outcome.barrierAbsorbed
  target.hp -= outcome.hpLost ?? 0
  if (target.loadout.artifact?.id === 'ef501') target.counters.proofHits = (target.counters.proofHits ?? 0) + 1
  if (!target.hp && target.loadout.heroId === 'c2188') {
    for (const fighter of state.fighters) fighter.statuses = fighter.statuses.filter((status) => status.id !== 'psycheRestrict' || status.sourceId !== target.id)
  }
  addEvent(state, { actorId: actor.id, targetId: target.id, targetName: target.name, side: actor.side, parent, source, type: 'damage', label,
    damage: { ...damage, ...outcome }, damageKind: 'direct', before, after: target.hp, details: diverted ? chosen.status.sourceName + '分摊 ' + diverted : undefined })
  if (chosen?.holder && diverted) {
    const holder = chosen.holder
    const assumed = Math.round(diverted * Math.max(0, 1 - statusValue(holder, 'reduceShare') / 100))
    const redirected = absorbDamage(assumed, holder.hp, holder.barrier)
    const old = holder.hp
    holder.barrier -= redirected.barrierAbsorbed
    holder.hp -= redirected.hpLost ?? 0
    addEvent(state, { actorId: holder.id, targetId: holder.id, targetName: holder.name, side: holder.side, parent, source, type: 'damage',
      label: chosen.status.sourceName + '代承', damage: { theoretical: assumed, ...redirected, steps: [] }, damageKind: 'transfer', before: old, after: holder.hp })
  }
  if (actor.loadout.sets?.injury && target.hp && outcome.hpLost) {
    const oldMax = battlePanel(target).health
    const existing = target.counters.injury ?? 0
    target.counters.injury = Math.min(Math.floor(target.panel.health * .5),
      existing + Math.min(outcome.hpLost, Math.floor(target.panel.health * (single ? .12 : .06))))
    const newMax = battlePanel(target).health
    target.hp = Math.min(target.hp, newMax)
    if (newMax < oldMax) addEvent(state, { type: 'effect', actorId: actor.id, targetId: target.id, targetName: target.name,
      parent, side: actor.side, label: '伤口套装 · 最大生命', before: oldMax, after: newMax })
  }
  if ((actor.loadout.sets?.lifesteal || statusValue(actor, 'vampirism') || statusValue(target, 'vampiricTouch')) && outcome.hpLost) {
    const old = actor.hp
    if (!statusValue(actor, 'unhealable')) actor.hp = Math.min(battlePanel(actor).health, actor.hp + Math.round(outcome.hpLost * ((actor.loadout.sets?.lifesteal ? .2 : 0) + statusValue(actor, 'vampirism') / 100 + (statusValue(target, 'vampiricTouch') ? .1 : 0))))
    addEvent(state, { actorId: actor.id, side: actor.side, parent, type: 'effect', label: '吸血恢复', before: old, after: actor.hp })
  }
}

function decideHit(state: BattleState, actor: Fighter, target: Fighter, skill: BattleSkill, requested: HitDecision): HitDecision {
  if (requested !== 'auto') return requested === 'critical' && skill.hit?.criticalAllowed === false ? 'normal' : requested
  const disadvantaged = advantage[target.element as keyof typeof advantage] === actor.element && !['light', 'dark'].includes(actor.element)
  const missChance = (disadvantaged ? 50 : 0) + (statusValue(actor, 'blind') ? 50 : 0) + statusValue(target, 'evasion') - (statusValue(target, 'marked') ? 15 : 0) - statusValue(actor, 'accuracy')
  if (roll(state, missChance)) return 'miss'
  const affinity = advantage[actor.element as keyof typeof advantage] === target.element
  return skill.hit?.criticalAllowed !== false && roll(state, battlePanel(actor).criticalRate + (affinity ? 15 : 0) - statusValue(target, 'critResist')) ? 'critical' : 'normal'
}

function perform(state: BattleState, actor: Fighter, target: Fighter, skill: BattleSkill,
  source: ActionSource, requested: HitDecision, soulBurn = false, originatingAction?: number, depth = 0) {
  if (!actor.hp) return
  const plural = skill.targeting === 'enemies' || skill.targeting === 'allies'
  const targets = plural ? legalTargets(state, actor, skill) : [target]
  const sourceName: Record<ActionSource, string> = { manual: '手动施放', counter: '反击', dual: '夹攻', extraHit: '追加攻击' }
  const parent = addEvent(state, { type: 'action', actorId: actor.id, targetId: target.id, targetName: plural ? undefined : target.name,
    side: actor.side, parent: originatingAction, source, label: actor.name + ' · ' + sourceName[source] + ' ' + skill.name,
    details: skill.incomplete })
  const reactions: NonNullable<ArtifactEvent['reactions']> = []
  const actionContext: ArtifactEvent = { actor, target, single: !plural, critical: false, skill, action: source, soulBurn, parent, reactions, turnOwnerId: state.turn?.actorId ?? actor.id }
  const toConsume = new Set(actor.statuses.filter((status) => status.onceNextHit))
  if (source === 'manual') runRules(state, actor, 'beforeAction', actionContext)
  for (const [index, recipient] of targets.entries()) {
    const decision = decideHit(state, actor, recipient, skill, requested)
    const context: ArtifactEvent = { ...actionContext, target: recipient, critical: decision === 'critical', decision }
    const apply = (rules: typeof actor.rules, trigger: typeof actor.rules[number]['trigger'], owner: Fighter) => {
      for (const rule of rules) if (rule.trigger === trigger && (!rule.skill || rule.skill === skill.slot) && (index === 0 || rule.target === 'target')) {
        applyRule(state, owner, rule, context)
      }
    }
    if (skill.hit && actor.loadout.heroId === 'c3035') {
      if (index === 0 && actor.loadout.passiveStacks < 5) {
        const before = battlePanel(actor).attack
        actor.loadout.passiveStacks += 1
        addEvent(state, { type: 'effect', actorId: actor.id, side: actor.side, parent, label: '精神武装', details: actor.loadout.passiveStacks + ' 层', before, after: battlePanel(actor).attack })
      }
    }
    const beforeHitStatuses = new Set(actor.statuses)
    for (const teammate of state.fighters.filter((unit) => unit.hp > 0 && unit.id !== actor.id && unit.side === actor.side)) {
      apply(teammate.rules.filter((rule) => rule.target === 'actor'), 'beforeHit', teammate)
    }
    apply(actor.rules, 'beforeHit', actor)
    apply(skill.effects, 'beforeHit', actor)
    for (const status of actor.statuses) if (status.onceNextHit && !beforeHitStatuses.has(status)) toConsume.add(status)
    if (skill.hit) runRules(state, recipient, 'incoming', context)
    const damage = estimateAction(actor, recipient, skill, decision, source, soulBurn, actionContext.turnOwnerId)
    const healthBefore = recipient.hp
    if (damage) applyDamage(state, actor, recipient, damage, decision === 'critical' ? '暴击伤害' : decision === 'miss' ? '未命中伤害' : decision === 'crushing' ? '强击伤害' : '伤害', parent, source, !plural)
    context.damage = Math.max(0, healthBefore - recipient.hp)
    context.hitSize = damage?.theoretical
    if (skill.hit && index === 0) flushPendingArtifactEffects(state, actor, 'nextHit', context)
    if (skill.hit && decision === 'critical') for (const unit of state.fighters) {
      if (unit.side === actor.side) runRules(state, unit, 'allyCritical', context)
    }
    if (skill.hit) recipient.statuses = recipient.statuses.filter((status) => !status.onceNextHit || status.kind !== 'damageDown')
    if (decision !== 'miss' || !skill.hit) apply(skill.effects, 'afterHit', actor)
    if (skill.hit) {
      apply(actor.rules, 'afterHit', actor)
      apply(recipient.rules, 'attacked', recipient)
      for (const unit of state.fighters) if (unit.id !== recipient.id && unit.side === recipient.side) {
        runRules(state, unit, 'allyAttacked', context)
      }
      resolveDeaths(state, context)
    }
    if (source !== 'manual' || !skill.hit || !recipient.hp || !actor.hp) continue
    const followUp = actor.skills.find((item) => item.slot === 's1' && item.hit)
    const threshold = actor.loadout.equipment?.effectIndex === 2 ? .75 : .50
    if (followUp && (roll(state, statusValue(actor, 'extraHit')) || (actor.loadout.heroId === 'c1072' && skill.slot === 's2'
        && recipient.hp / battlePanel(recipient).health <= threshold))) {
      perform(state, actor, recipient, followUp, 'extraHit', 'auto', false, parent)
    }
    if (index === 0 && skill.slot === 's1' && !plural && recipient.hp) {
      const assisting = state.fighters.find((fighter) => fighter.id !== actor.id && fighter.hp > 0 && fighter.side === actor.side
        && fighter.skills.some((item) => item.slot === 's1' && item.hit) && !statusValue(fighter, 'stun')
        && roll(state, 5 + (fighter.loadout.sets?.unity ?? 0) * 8 + statusValue(fighter, 'dual')))
      const assist = assisting?.skills.find((item) => item.slot === 's1' && item.hit)
      if (assisting && assist) perform(state, assisting, recipient, assist, 'dual', 'auto', false, parent)
    }
    const counter = recipient.skills.find((item) => item.slot === 's1' && item.hit)
    if (recipient.hp && actor.hp && counter && !statusValue(recipient, 'stun') && roll(state, Math.max(statusValue(recipient, 'counter'), decision === 'miss' && recipient.loadout.sets?.riposte ? 70 : 0))) {
      perform(state, recipient, actor, counter, 'counter', 'auto', false, parent)
    }
  }
  if (skill.hit) actor.statuses = actor.statuses.filter((status) => !toConsume.has(status) && !status.id.endsWith(':fervorSet'))
  if (source === 'manual') {
    runRules(state, actor, 'afterAction', actionContext)
    for (const unit of state.fighters) runRules(state, unit, unit.side === actor.side ? 'allyAction' : 'enemyAction', actionContext)
  }
  if (depth < 2) for (const reaction of reactions.slice(0, 6)) {
    const next = findFighter(state, reaction.actorId)
    const basic = next?.skills.find((item) => item.slot === (reaction.skill ?? 's1') && item.hit)
    const priorTarget = findFighter(state, reaction.targetId)
    const victim = priorTarget?.hp ? priorTarget : next && basic?.targeting === 'enemies'
      ? legalTargets(state, next, basic)[0] : undefined
    if (next?.hp && victim?.hp && basic && !statusValue(next, 'stun') && !statusValue(next, 'sleep')) {
      addEvent(state, { type: 'effect', actorId: next.id, targetId: victim.id, side: next.side, parent,
        label: reaction.label, details: reaction.kind === 'counter' ? '反击' : reaction.kind === 'dual' ? '夹攻' : '额外攻击' })
      perform(state, next, victim, basic, reaction.kind, 'auto', false, parent, depth + 1)
    }
  }
  if (soulBurn && skill.soulEffect) applyRule(state, actor, skill.soulEffect, { actor, target, critical: false, single: !plural, parent })
  return parent
}

export function previewManualAction(original: BattleState, actorId: string, targetId: string, slot: BattleSkill['slot'],
  hit: HitDecision, soulBurn: boolean) {
  const state = copyForAction(original)
  state.timeline = []
  const actor = findFighter(state, actorId)
  const target = findFighter(state, targetId)
  const skill = actor?.skills.find((item) => item.slot === slot)
  if (!actor || !target || !skill?.hit) return []
  perform(state, actor, target, skill, 'manual', hit, soulBurn)
  return state.timeline.filter((event) => event.damageKind === 'direct' && event.source === 'manual')
}

// 单次计算使用同一个动作处理器，只推进本次动作及其反应。
export function calcOneAction(state: BattleState, actorId: string, targetId: string, slot: BattleSkill['slot'], decision: HitDecision) {
  const actor = findFighter(state, actorId)
  const target = findFighter(state, targetId)
  const skill = actor?.skills.find((item) => item.slot === slot)
  if (!actor || !target || !skill?.hit) return state.timeline
  perform(state, actor, target, skill, 'manual', decision)
  return state.timeline
}

export function performManualAction(original: BattleState, action: ManualAction): BattleState | undefined {
  if (original.winner || original.turn?.token !== action.token || original.turn.actorId !== action.actorId) return undefined
  const state = copyForAction(original)
  const actor = findFighter(state, action.actorId)
  const target = findFighter(state, action.targetId)
  const skill = actor?.skills.find((item) => item.slot === action.skill)
  if (!actor || !target || !skill || skillRestriction(state, actor, skill) || !legalTargets(state, actor, skill).includes(target)) return undefined
  if (action.soulBurn && (!skill.soulCost || state.souls[actor.side] < skill.soulCost)) return undefined
  if (action.soulBurn) state.souls[actor.side] -= skill.soulCost ?? 0
  state.inputLog.push(action)
  actor.cooldowns[skill.slot] = skill.cooldown
  const parent = perform(state, actor, target, skill, 'manual', action.hit, action.soulBurn)
  state.souls[actor.side] += skill.soulGain ?? 0
  applyTurnEnd(state, actor, parent)
  state.turn = null
  advance(state)
  return state
}

export function passTurn(original: BattleState, token: number): BattleState | undefined {
  if (original.winner || original.turn?.token !== token) return undefined
  const state = copyForAction(original)
  const actor = findFighter(state, original.turn.actorId)
  if (!actor) return undefined
  state.inputLog.push({ token, skill: 'pass' })
  const parent = addEvent(state, { actorId: actor.id, side: actor.side, type: 'skip', label: actor.name + ' · 手动跳过' })
  applyTurnEnd(state, actor, parent)
  state.turn = null
  advance(state)
  return state
}

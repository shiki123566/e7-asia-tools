import { EFFECT_NAMES, type EffectRule } from './effects'
import { absorbDamage, getBattlePanel } from './combat'
import { artifactChecks, canUseArtifactRule, isActiveBuff, isAdverse, recordArtifactProc, type ArtifactEvent } from './artifactRuntime'
import type { BattleState, BattleStatus, Fighter, TimelineEntry } from './battleTypes'

export type EffectContext = ArtifactEvent

export function addEvent(state: BattleState, event: Omit<TimelineEntry, 'id' | 'turn'>) {
  state.sequence += 1
  state.timeline.push({ ...event, id: state.sequence, turn: state.turnCount })
  return state.sequence
}

export function roll(state: BattleState, chance: number): boolean {
  if (chance <= 0 || chance >= 100) return chance >= 100
  // 记录随机序列状态，以便相同种子、阵容和输入可复现。
  return nextRandom(state) * 100 < chance
}

function nextRandom(state: BattleState) {
  state.random = (Math.imul(1664525, state.random) + 1013904223) >>> 0
  return state.random / 0x100000000
}

export function statusIsDebuff(status: BattleStatus): boolean {
  return isAdverse(status.kind, status.value)
}

export function battlePanel(fighter: Fighter) {
  const attack = getBattlePanel(fighter.loadout.heroId, fighter.panel, fighter.loadout.skillRanks, fighter.loadout.passiveStacks).panel.attack
  const total = (kind: BattleStatus['kind']) => statusValue(fighter, kind) / 100
  return {
    ...fighter.panel,
    attack: Math.max(0, attack * (1 + total('attack'))),
    defense: Math.max(0, fighter.panel.defense * (1 + total('defense'))),
    health: Math.max(1, Math.round((fighter.panel.health - (fighter.counters.injury ?? 0)) * (1 + total('health')))),
    speed: Math.max(1, fighter.panel.speed * (1 + total('speed') + (fighter.loadout.sets?.revenge ? Math.max(0, 1 - fighter.hp / fighter.panel.health) * .5 : 0))),
    criticalRate: fighter.panel.criticalRate + statusValue(fighter, 'critRate'),
    criticalDamage: fighter.panel.criticalDamage + statusValue(fighter, 'critDamage'),
    effectiveness: fighter.panel.effectiveness + statusValue(fighter, 'effectiveness'),
    resistance: fighter.panel.resistance + statusValue(fighter, 'resistance'),
  }
}

export function statusValue(fighter: Fighter, kind: BattleStatus['kind'], include?: (status: BattleStatus) => boolean): number {
  const values = fighter.statuses.filter((item) => item.kind === kind && (
    include ? include(item) : artifactChecks(item.checks, fighter, { actor: fighter, target: fighter, critical: false, single: true })
  ))
  const missingHealth = Math.min(1, Math.max(0, 1 - fighter.hp / Math.max(1, fighter.panel.health - (fighter.counters.injury ?? 0))))
  return values.reduce((sum, item) => sum + item.value * (item.stacks ?? 1) * (item.hpScaled ? missingHealth : 1), 0)
}

export function effectApplies(rule: EffectRule, owner: Fighter, context: EffectContext): boolean {
  if (rule.condition === 'targetLowHealth') return context.target.hp <= battlePanel(context.target).health / 2
  if (rule.condition === 'targetDebuffed') return context.target.statuses.some(statusIsDebuff)
  if (rule.condition === 'critical') return context.critical
  if (rule.condition === 'singleTarget') return context.single
  if (rule.condition === 'firstActivation') return !owner.activations.includes(rule.id)
  return true
}

function recipients(state: BattleState, source: Fighter, rule: EffectRule, context: EffectContext): Fighter[] {
  if (rule.target === 'self') return [source]
  if (rule.target === 'actor') return [context.actor]
  if (rule.target === 'target') return [context.target]
  const allies = state.fighters.filter((fighter) => fighter.side === source.side && fighter.hp > 0)
  const others = allies.filter((fighter) => fighter.id !== source.id)
  const enemies = state.fighters.filter((fighter) => fighter.side !== source.side && fighter.hp > 0)
  const randomOne = (units: Fighter[]) => units.filter((_, index) => index === Math.floor(units.length * nextRandom(state)))
  switch (rule.target) {
    case 'allies': return allies
    case 'otherAllies': return others
    case 'enemies': return enemies
    case 'randomOtherEnemy': return randomOne(enemies.filter((unit) => unit.id !== context.target.id))
    case 'randomAlly': return randomOne(allies)
    case 'debuffedAlly': return randomOne(allies.filter((unit) => unit.statuses.some(statusIsDebuff)))
    case 'frontAlly': return allies.sort((a, b) => a.position - b.position).slice(0, 1)
    case 'rearAlly': return allies.sort((a, b) => b.position - a.position).slice(0, 1)
    case 'strongestAlly': case 'strongestOther':
      return (rule.target === 'strongestAlly' ? allies : others).sort((a, b) => battlePanel(b).attack - battlePanel(a).attack).slice(0, 1)
    case 'weakestAlly': case 'weakestOther':
      return (rule.target === 'weakestAlly' ? allies : others).sort((a, b) => a.hp / battlePanel(a).health - b.hp / battlePanel(b).health).slice(0, 1)
  }
}

export function applyRule(state: BattleState, source: Fighter, rule: EffectRule, context: EffectContext) {
  const deferredCondition = rule.trigger === 'opening' && rule.turns === 0
    && ['attack', 'defense', 'speed', 'health', 'accuracy', 'evasion', 'critResist', 'critRate', 'critDamage', 'resistance', 'effectiveness', 'damageUp', 'damageDown', 'penetration', 'ignoreShare'].includes(rule.kind)
    && !rule.checks?.some((check) => check.kind === 'ownerArtifact')
  if ((!deferredCondition && (!effectApplies(rule, source, context) || !artifactChecks(rule.checks, source, context, state)))
    || !canUseArtifactRule(state, source, rule)) return
  const buffCount = rule.chancePerEnemyBuff ? state.fighters.filter((unit) => unit.hp && unit.side !== source.side)
    .flatMap((unit) => unit.statuses.filter(isActiveBuff)).length : 1
  const chance = rule.chance * buffCount
  if (rule.defer) {
    if (!roll(state, chance)) return
    source.pendingArtifactEffects ??= []
    source.pendingArtifactEffects.push({ targetId: context.target.id,
      rule: { ...rule, chance: 100, every: undefined, limit: undefined, perTurn: false, ownerCooldown: undefined } })
    recordArtifactProc(state, source, rule)
    return
  }
  if (rule.choices?.length) {
    if (!roll(state, chance)) return
    const option = rule.choices[Math.floor(nextRandom(state) * rule.choices.length)]
    applyRule(state, source, { ...rule, ...option, chance: 100, choices: undefined, every: undefined }, context)
    return
  }
  const eligible = recipients(state, source, rule, context)
    .filter((fighter) => rule.kind === 'revive' ? fighter.hp === 0 : fighter.hp > 0)
  const targets = rule.kind === 'souls' ? eligible.filter((fighter, index) =>
    eligible.findIndex((other) => other.side === fighter.side) === index) : eligible
  let applied = false
  for (const target of targets) {
    const base = { actorId: source.id, targetId: target.id, targetName: target.name, side: source.side, parent: context.parent } as const
    const adverse = isAdverse(rule.kind, rule.value) || ['dispel', 'steal'].includes(rule.kind) || (rule.kind === 'cooldown' && rule.value < 0)
    if (!roll(state, chance + (adverse && source.loadout.sets?.weakening ? 15 : 0))) continue
    if (rule.trigger !== 'opening' && adverse && target.side !== source.side
      && ((isAdverse(rule.kind, rule.value) && statusValue(target, 'immunity') > 0)
        || roll(state, Math.max(15, battlePanel(target).resistance - battlePanel(source).effectiveness)))) {
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: statusValue(target, 'immunity') ? '被免疫阻止' : '目标抵抗' })
      continue
    }
    applied = true
    if (rule.kind === 'push') {
      const blocked = rule.value > 0 && statusValue(target, 'restrict') > 0
      const before = target.meter
      target.meter = blocked ? before : Math.max(0, before + rule.value)
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: blocked ? '已触发；限制拉条，实际 +0%' : '行动条变化', before, after: target.meter })
    } else if (rule.kind === 'heal' || rule.kind === 'barrier' || rule.kind === 'revive') {
      const usesCaster = rule.id.startsWith('angelica') || rule.id === 'protectionSet'
      const receive = rule.kind === 'heal' ? 1 + Math.max(0, ...target.statuses.filter((status) => status.kind === 'healingReceived').map((status) => status.value)) / 100 : 1
      const output = rule.kind === 'heal' ? 1 + statusValue(source, 'healOutput') / 100 : 1
      const value = Math.max(0, Math.round(ruleAmount(rule, source, target, context, usesCaster ? 'sourceHealth' : 'targetHealth') * receive * output))
      const before = rule.kind === 'barrier' ? target.barrier : target.hp
      if (rule.kind === 'barrier' && value >= target.barrier) {
        target.barrier = value
        target.barrierTurns = rule.turns || undefined
        target.barrierAppliedTurn = state.turnCount
      }
      else if (rule.kind !== 'barrier' && (!statusValue(target, 'unhealable') || rule.kind === 'revive')) target.hp = Math.min(battlePanel(target).health, before + value)
      if (rule.kind === 'revive' && rule.reviveBarrier !== undefined && target.hp > 0) {
        applyRule(state, source, { ...rule, kind: 'barrier', value: rule.reviveBarrier, chance: 100,
          limit: undefined, turns: 1, basis: 'sourceHealth' }, { ...context, target })
      }
      if (rule.kind === 'revive' && target.loadout.sets?.reversal && target.hp) {
        const oldMeter = target.meter
        if (!statusValue(target, 'restrict')) target.meter += 50
        addEvent(state, { ...base, type: 'effect', label: 'Reversal 套装', before: oldMeter, after: target.meter })
      }
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: rule.kind === 'heal' && target.hp === before && statusValue(target, 'unhealable') ? '禁疗，实际恢复 0' : EFFECT_NAMES[rule.kind], before, after: rule.kind === 'barrier' ? target.barrier : target.hp })
    } else if (rule.kind === 'cleanse') {
      const before = target.statuses.filter(statusIsDebuff).length
      let limit = Math.max(0, Math.trunc(rule.value))
      target.statuses = target.statuses.filter((status) => !statusIsDebuff(status) || limit-- <= 0)
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: '解除减益', before, after: target.statuses.filter(statusIsDebuff).length })
    } else if (rule.kind === 'unresolved') {
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: '本次触发的效果缺少数值，请在配装中填写实测值' })
    } else if (rule.kind === 'sharedHeal') {
      const other = recipients(state, source, { ...rule, target: 'weakestOther' }, context)[0]
      const amount = Math.max(0, Math.round(ruleAmount(rule, source, target, context, 'flat') / (other ? 2 : 1)))
      for (const unit of other ? [target, other] : [target]) {
        const before = unit.hp
        if (!statusValue(unit, 'unhealable')) unit.hp = Math.min(battlePanel(unit).health, before + amount)
        addEvent(state, { ...base, targetId: unit.id, targetName: unit.name, type: 'effect', label: rule.label,
          details: '共享恢复 · 等分估算', before, after: unit.hp })
      }
    } else if (rule.kind === 'cooldown') {
      const before = Object.values(target.cooldowns).reduce((sum, value) => sum + value, 0)
      for (const slot of ['s1', 's2', 's3'] as const) {
        const skill = target.skills.find((item) => item.slot === slot)
        if (skill?.cooldown && (!rule.usedSkillOnly || context.skill?.slot === slot)) target.cooldowns[slot] = Math.max(0, target.cooldowns[slot] - rule.value)
      }
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: '冷却回合总数', before,
        after: Object.values(target.cooldowns).reduce((sum, value) => sum + value, 0) })
    } else if (rule.kind === 'souls') {
      const before = state.souls[target.side]
      state.souls[target.side] = Math.max(0, before + Math.round(rule.value))
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: '灵魂', before, after: state.souls[target.side] })
    } else if (rule.kind === 'steal' || rule.kind === 'dispel' || rule.kind === 'shortenDebuff') {
      const shortening = rule.kind === 'shortenDebuff'
      const statuses = target.statuses.filter((status) => shortening ? status.turns > 0 && statusIsDebuff(status) : isActiveBuff(status))
        .slice(0, shortening ? undefined : Math.ceil(rule.value))
      for (const status of statuses) {
        if (shortening && status.turns > rule.value) status.turns -= rule.value
        else target.statuses = target.statuses.filter((other) => other !== status)
        if (rule.kind === 'steal' && !statusValue(source, 'buffBlock')) {
          source.statuses = source.statuses.filter((other) => other.namedBuff !== status.namedBuff || !other.namedBuff)
          source.statuses.push({ ...status, id: source.id + ':stolen:' + status.id, appliedTurn: state.turnCount })
        }
      }
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: EFFECT_NAMES[rule.kind] + ' ' + statuses.length + ' 项' })
    } else if (rule.kind === 'counterNow' || rule.kind === 'followUp' || rule.kind === 'forceDual') {
      const opponent = rule.kind === 'counterNow' ? context.actor : context.target
      if (target.hp > 0 && opponent.hp > 0 && target.side !== opponent.side && context.reactions) {
        context.reactions.push({ actorId: target.id, targetId: opponent.id, kind: rule.kind === 'counterNow' ? 'counter' : rule.kind === 'followUp' ? 'extraHit' : 'dual', label: rule.label, skill: rule.reactionSkill })
      }
    } else if (rule.kind === 'deferExtraTurn') {
      target.counters.deferredExtraTurn = state.turnCount
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: '下个自身回合结束时获得额外回合' })
    } else if (rule.kind === 'injury') {
      const before = battlePanel(target).health
      const damage = context.damage ?? 0
      target.counters.injury = Math.min(Math.floor(target.panel.health / 2),
        (target.counters.injury ?? 0) + Math.min(damage, Math.floor(target.panel.health * rule.value / 100)))
      const after = battlePanel(target).health
      target.hp = Math.min(after, target.hp)
      if (before !== after) addEvent(state, { ...base, type: 'effect', label: rule.label, details: '伤口 · 最大生命', before, after })
    } else if (rule.kind === 'detonate') {
      const dots = target.statuses.filter((status) => status.kind === 'burn' || status.kind === 'bleed' || status.kind === 'poison')
      const amount = dots.reduce((sum, status) => sum + dotAmount(status, target) * status.turns, 0)
      if (amount > 0) {
        target.statuses = target.statuses.filter((status) => !dots.includes(status))
        dealArtifactDamage(state, target, amount, rule.label + ' · 激爆', base)
      }
    } else if (rule.kind === 'additionalDamage') {
      const pursuit = source.loadout.sets?.pursuit ? 1.2 : 1
      const defenseFactor = rule.basisPenetration === undefined ? 1 : 300 / (300 + battlePanel(target).defense * (1 - rule.basisPenetration))
      const theoretical = Math.max(0, Math.round(ruleAmount(rule, source, target, context, 'attack') * pursuit * defenseFactor))
      const outcome = absorbDamage(theoretical, target.hp, target.barrier)
      const before = target.hp
      target.hp -= outcome.hpLost ?? 0
      target.barrier -= outcome.barrierAbsorbed
      addEvent(state, { ...base, type: 'damage', source: 'extraHit', damageKind: 'additional', label: rule.label + ' · 追加伤害',
        damage: { theoretical, ...outcome, steps: [{ label: '攻击缩放', value: rule.value / 100 }, { label: 'Pursuit 系数', value: pursuit }] },
        before, after: target.hp })
    } else if (rule.kind === 'extraTurn') {
      if (!state.queue.includes(target.id)) state.queue.push(target.id)
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: '排入可手动操作的额外回合' })
    } else {
      if (!adverse && rule.turns > 0 && statusValue(target, 'buffBlock') > 0) continue
      const group = rule.namedBuff ? target.id + ':buff:' + rule.namedBuff
        : (rule.unique || ['auriusDefense', 'hornAtk', 'psycheRestrict'].includes(rule.id)) ? rule.id : source.id + ':' + rule.id
      const previous = target.statuses.find((status) => status.id === group)
      if (previous && group === rule.id && previous.value >= rule.value && !rule.stacks) continue
      const before = battlePanel(target)
      target.statuses = target.statuses.filter((status) => status.id !== group)
      const stacks = Math.min(rule.stacks ?? 1, (previous?.stacks ?? 0) + 1)
      target.statuses.push({
        id: group, sourceId: source.id, sourceName: rule.label, kind: rule.kind, value: rule.value,
        turns: rule.turns || -1, appliedTurn: state.turnCount, condition: rule.trigger === 'opening' ? rule.condition : 'always',
        maxStacks: rule.stacks, stacks, skill: rule.skill,
        checks: deferredCondition ? rule.checks : undefined, hpScaled: rule.hpScaled, namedBuff: rule.namedBuff,
        resetOnTurn: rule.resetOnTurn, perTargetDebuff: rule.perTargetDebuff,
        expiresAtTurnEnd: rule.currentTurnOnly ? state.turnCount : undefined,
        onceNextHit: rule.onceNextHit, tickAttack: adverse ? battlePanel(source).attack : undefined,
      })
      const after = battlePanel(target)
      if (before.health !== after.health) {
        target.hp = Math.max(1, Math.min(after.health, Math.round(target.hp / before.health * after.health)))
      }
      const field = rule.kind === 'attack' || rule.kind === 'speed' || rule.kind === 'defense' || rule.kind === 'health' ? rule.kind : undefined
      addEvent(state, { ...base, type: 'effect', label: rule.label, details: EFFECT_NAMES[rule.kind] + ' · ' + (rule.turns ? rule.turns + ' 回合' : '常驻'),
        before: field ? before[field] : previous?.value, after: field ? after[field] : rule.value * stacks })
    }
  }
  if (applied) {
    if (rule.condition === 'firstActivation') source.activations.push(rule.id)
    recordArtifactProc(state, source, rule)
  }
}

// 来源攻击或生命值缩放在实际触发时取战斗面板，不写回配置底板。
function ruleAmount(rule: EffectRule, source: Fighter, target: Fighter, event: EffectContext, fallback: NonNullable<EffectRule['basis']>) {
  switch (rule.basis ?? fallback) {
    case 'flat': return rule.value
    case 'level': return rule.value * 60
    case 'attack': return battlePanel(source).attack * rule.value / 100
    case 'defense': return battlePanel(source).defense * rule.value / 100
    case 'damage': return (event.damage ?? 0) * rule.value / 100
    case 'sourceHealth': return battlePanel(source).health * rule.value / 100
    case 'targetHealth': return battlePanel(target).health * rule.value / 100
  }
}

// 持续伤害倍率采用社区模型；伤害在受影响角色的回合开始时结算。
function dotAmount(status: BattleStatus, target: Fighter): number {
  const stacks = status.stacks ?? 1
  if (status.kind === 'poison') return battlePanel(target).health * .05 * stacks
  const defenseFactor = 300 / (300 + battlePanel(target).defense * .3)
  const rate = status.kind === 'burn' ? .7 : status.kind === 'bomb' ? 1.5 : .4
  return (status.tickAttack ?? 0) * rate * 1.871 * defenseFactor * stacks
}

function dealArtifactDamage(state: BattleState, target: Fighter, damage: number, label: string, event: Pick<TimelineEntry, 'actorId' | 'targetId' | 'targetName' | 'side' | 'parent'>) {
  const theoretical = Math.round(Math.max(0, damage))
  const result = absorbDamage(theoretical, target.hp, target.barrier)
  const before = target.hp
  target.hp -= result.hpLost ?? 0
  target.barrier -= result.barrierAbsorbed
  addEvent(state, { ...event, label, before, after: target.hp, type: 'damage', damageKind: 'additional',
    damage: { theoretical, ...result, steps: [] } })
  return before - target.hp
}

export function flushPendingArtifactEffects(state: BattleState, fighter: Fighter, timing: NonNullable<EffectRule['defer']>, context: EffectContext) {
  const pending = fighter.pendingArtifactEffects ?? []
  const ready = pending.filter((item) => item.rule.defer === timing)
  fighter.pendingArtifactEffects = pending.filter((item) => item.rule.defer !== timing)
  for (const item of ready) {
    const target = timing === 'nextHit' ? context.target : state.fighters.find((unit) => unit.id === item.targetId) ?? context.target
    applyRule(state, fighter, { ...item.rule, defer: undefined, checks: undefined }, { ...context, target })
  }
}

export function applyPeriodicStatuses(state: BattleState, fighter: Fighter, parent?: number) {
  for (const status of fighter.statuses) {
    if (!fighter.hp) break
    if (status.kind === 'regeneration' && !statusValue(fighter, 'unhealable')) {
      const before = fighter.hp
      fighter.hp = Math.min(battlePanel(fighter).health, fighter.hp + Math.round(battlePanel(fighter).health * status.value / 100))
      addEvent(state, { actorId: status.sourceId, targetId: fighter.id, targetName: fighter.name, side: fighter.side, parent, type: 'effect',
        label: status.sourceName + ' · 持续恢复', before, after: fighter.hp })
    } else if (status.kind === 'burn' || status.kind === 'bleed' || status.kind === 'poison' || (status.kind === 'bomb' && status.turns === 1)) {
      if (status.kind === 'bomb') fighter.statuses.push({ ...status, id: status.id + ':stun', kind: 'stun', value: 1, turns: 1, appliedTurn: state.turnCount - 1 })
      const source = state.fighters.find((unit) => unit.id === status.sourceId)
      const damage = dealArtifactDamage(state, fighter, dotAmount(status, fighter), status.sourceName + ' · ' + EFFECT_NAMES[status.kind],
        { actorId: status.sourceId, targetId: fighter.id, targetName: fighter.name, parent, side: source?.side })
      if (source?.hp) for (const rule of source.rules) {
        if (rule.trigger === 'dotDamage') applyRule(state, source, rule, { actor: source, target: fighter, single: true, critical: false, damage, parent })
      }
    }
  }
}

export function tickStatuses(state: BattleState, fighter: Fighter) {
  const next: BattleStatus[] = []
  for (const status of fighter.statuses) {
    if (status.turns < 0 || status.appliedTurn === state.turnCount) next.push(status)
    else if (status.turns > 1) next.push({ ...status, turns: status.turns - 1 })
    else addEvent(state, { type: 'effect', actorId: fighter.id, side: fighter.side, label: status.sourceName, details: '持续时间结束' })
  }
  fighter.statuses = next
  if (fighter.barrierTurns && fighter.barrierAppliedTurn !== state.turnCount) {
    fighter.barrierTurns -= 1
    if (!fighter.barrierTurns && fighter.barrier) {
      addEvent(state, { type: 'effect', actorId: fighter.id, side: fighter.side, label: '屏障到期', before: fighter.barrier, after: 0 })
      fighter.barrier = 0
    }
  }
}

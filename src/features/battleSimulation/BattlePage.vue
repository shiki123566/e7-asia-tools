<!-- 使用范围：亚服离线战斗模拟路由。功能：敌我编队、逐回合选择技能、预览和回看理论伤害。 -->
<template>
  <div v-if="data">
    <div class="page-title"><h1>战斗模拟</h1><p>{{ shownVersion }} · 双方手动操作</p></div>
    <p v-if="message" class="form-error" role="alert">{{ message }}</p>
    <template v-if="!battle">
      <div class="battle-layout setup-layout">
        <section v-for="side in SIDES" :key="side" class="surface content-pad lineup">
          <h2>{{ LABELS[side] }}</h2>
          <article v-for="(slot, index) in lineup[side]" :key="index" class="lineup-slot">
            <button type="button" class="unit-button" :aria-label="LABELS[side] + ' ' + (index + 1) + ' 号位'" @click="edit(side, index)">
              <span class="slot-number">{{ index + 1 }}</span>
              <span>{{ labelFor(slot.loadout) || '添加角色' }}</span><span class="muted">›</span>
            </button>
            <div v-if="slot.loadout" class="setup-fields">
              <label class="input-label">初始生命 %<input v-model.number="slot.hpPercent" type="number" min="1" max="100"></label>
              <label class="input-label">初始屏障<input v-model.number="slot.barrier" type="number" min="0" max="10000000"></label>
              <label class="input-label">初始行动条 %<input v-model.number="slot.meter" type="number" min="0" max="100"></label>
              <label v-if="scene !== 'arena'" class="input-label">单位类型
                <select v-model="slot.category"><option value="hero">普通单位</option><option value="elite">精英怪物</option><option value="boss">首领怪物</option></select>
              </label>
            </div>
          </article>
        </section>
      </div>
      <section class="surface content-pad start-rules">
        <label class="input-label">战斗场景
          <select v-model="scene" aria-label="战斗场景"><option value="arena">竞技场</option><option value="adventure">关卡</option><option value="hall">考验殿堂</option></select>
        </label>
        <label class="check-row"><input v-model="openingRandom" type="checkbox">开场行动条随机（0–5%）</label>
        <label class="input-label seed">随机种子<input v-model.number="seed" type="number" min="0" max="4294967295"></label>
        <button class="button-primary" type="button" :disabled="!data || !setupReady" @click="start">开始战斗</button>
      </section>
    </template>
    <template v-else>
      <div class="battle-layout">
        <section v-for="side in SIDES" :key="side" class="surface content-pad lineup">
          <h2>{{ LABELS[side] }} <small>灵魂 {{ battle.souls[side] }}</small></h2>
          <article v-for="fighter in battle.fighters.filter((item) => item.side === side)" :key="fighter.id" class="battle-unit"
            :class="{ current: fighter.id === actor?.id, fallen: !fighter.hp }">
            <GamePortrait class="fighter-avatar" :name="fighter.name" :file-name="fighter.portrait" />
            <div>
              <strong>{{ fighter.name }}</strong><small>{{ fighter.hp ? '速度 ' + format(battlePanel(fighter).speed) : '已退场' }} · 行动条 {{ format(fighter.meter) }}%</small>
              <progress :value="fighter.hp" :max="battlePanel(fighter).health" :aria-label="fighter.name + '生命'"></progress>
              <small>生命 {{ format(fighter.hp) }} / {{ format(battlePanel(fighter).health) }} <span v-if="fighter.barrier"> · 屏障 {{ format(fighter.barrier) }}</span></small>
              <p v-if="fighter.statuses.length" class="status-list">{{ fighter.statuses.map((status) => EFFECT_NAMES[status.kind] + (status.turns > 0 ? ' ' + status.turns + ' 回合' : '')).join('、') }}</p>
              <small v-for="item in fighter.unmodeled" :key="item">{{ item }}</small>
              <button type="button" class="info-link" :aria-label="LABELS[fighter.side] + ' · ' + fighter.name + '角色信息'" @click="infoId = fighter.id">角色信息</button>
            </div>
          </article>
        </section>
      </div>
      <aside v-if="actor && battle.turn" class="surface content-pad controls">
        <h2>{{ LABELS[actor.side] }} · {{ actor.name }}{{ battle.turn.extra ? ' · 额外回合' : ' · 当前回合' }}</h2>
        <p v-if="nextUnits.length" class="muted">预计随后：{{ nextUnits.map((fighter) => LABELS[fighter.side] + fighter.name).join(' → ') }}</p>
        <div class="skill-buttons" aria-label="技能">
          <button v-for="skill in actor.skills" :key="skill.slot" type="button" class="button-secondary" :aria-pressed="selectedSlot === skill.slot" :disabled="!!skillRestriction(battle, actor, skill)" @click="selectSkill(skill)">
            {{ skill.slot.toUpperCase() }} {{ skill.name }}<small v-if="skillRestriction(battle, actor, skill)">{{ skillRestriction(battle, actor, skill) }}</small>
          </button>
        </div>
        <div v-if="chosenSkill" class="action-settings">
          <p v-if="selectedSkillDescription" class="muted skill-preview-text">{{ selectedSkillDescription }}</p>
          <label v-if="isGroup" class="muted">作用范围 · {{ targets.map((target) => target.name).join('、') }}</label>
          <label v-else class="input-label">选择合法目标
            <select v-model="targetId" aria-label="选择合法目标"><option value="">选择目标</option><option v-for="target in targets" :key="target.id" :value="target.id">{{ LABELS[target.side] }} · {{ target.name }}</option></select>
          </label>
          <label v-if="chosenSkill.hit" class="input-label">命中判定<select v-model="hit" aria-label="命中判定"><option value="auto">按战斗判定</option><option value="normal">普通命中</option><option value="critical" :disabled="chosenSkill.hit?.criticalAllowed === false">暴击</option><option value="crushing">强击</option><option value="miss">未命中</option></select></label>
          <label v-if="chosenSkill.soulCost" class="check-row"><input v-model="soulBurn" type="checkbox" :disabled="battle.souls[actor.side] < chosenSkill.soulCost">灵魂燃烧（{{ chosenSkill.soulCost }}）</label>
        </div>
        <div v-if="previews.length" class="preview">
          <strong>本次理论伤害预览</strong>
          <div v-for="item in previews" :key="item.id"><span>{{ item.name }}</span><span>{{ item.values.join(' · ') }}</span></div>
        </div>
        <div class="control-row">
          <button class="button-primary" type="button" :disabled="!chosenSkill || !targetId" @click="act">确认释放</button>
          <button class="button-secondary" type="button" @click="skip">跳过当前回合</button>
        </div>
      </aside>
      <section v-else class="surface content-pad controls">
        <h2>{{ battle.winner === 'draw' ? '战斗结束 · 平局' : '战斗结束 · ' + LABELS[battle.winner ?? 'ally'] + '胜利' }}</h2>
      </section>
      <section class="battle-actions">
        <button type="button" class="button-secondary" @click="repeat">重放本场操作</button>
        <button type="button" class="button-secondary" @click="returnToSetup">返回编队</button>
      </section>
      <BattleTimeline :entries="battle.timeline" />
    </template>
    <van-popup :show="!!viewedFighter" position="bottom" round class="battle-sheet" @update:show="closeInfo">
      <div v-if="viewedFighter" class="sheet-contents">
        <div class="sheet-header"><h2>{{ LABELS[viewedFighter.side] }}角色信息</h2><button type="button" @click="infoId = ''">关闭</button></div>
        <CharacterInfo :name="viewedFighter.name" :portrait="viewedFighter.portrait" :profile="viewedProfile"
          :ranks="viewedFighter.loadout.skillRanks" :artifact="viewedFighter.artifactName"
          :artifact-level="viewedFighter.loadout.artifact?.level" :artifact-description="viewedFighter.artifactDescription" />
      </div>
    </van-popup>
    <van-popup :show="!!editing" position="bottom" round class="battle-sheet" @update:show="setEditor">
      <div v-if="editing" class="sheet-contents">
        <div class="sheet-header"><h2>{{ LABELS[editing.side] }} {{ editing.index + 1 }} 号位</h2><button type="button" @click="editing = null">关闭</button></div>
        <BuildEditor :pack="data" :presets="presets.presets" :initial="lineup[editing.side][editing.index].loadout" @apply="applyBuild" />
      </div>
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { Popup as VanPopup } from 'vant'
import { EFFECT_NAMES } from '../../domain/effects'
import { battlePanel } from '../../domain/battleEffects'
import { previewManualAction, estimateTurnOrder, findFighter, legalTargets, passTurn, performManualAction, skillRestriction, startBattle } from '../../domain/battle'
import { makeFighter } from '../../domain/battleProfiles'
import type { BattleScene, BattleSkill, BattleState, Fighter, HitDecision, Side, UnitCategory } from '../../domain/battleTypes'
import type { Loadout, SkillSlot } from '../../domain/types'
import { readRecord, writeRecord } from '../../storage/database'
import { useCatalog } from '../catalog/catalogStore'
import { usePresets } from '../presets/presetStore'
import BuildEditor from '../presets/BuildEditor.vue'
import GamePortrait from '../catalog/GamePortrait.vue'
import BattleTimeline from './BattleTimeline.vue'
import CharacterInfo from '../catalog/CharacterInfo.vue'

interface Slot { loadout: Loadout | null; hpPercent: number; barrier: number; meter: number; category?: UnitCategory }
interface Start { fighters: Fighter[]; dataVersion: string; rulesVersion: string; seed: number; openingRandom: boolean; scene?: BattleScene }
interface BattleRecord { lineup: Record<Side, Slot[]>; battle: BattleState | null; original: Start | null; seed: number; openingRandom: boolean; scene?: BattleScene }

const SIDES = ['ally', 'enemy'] as const
const LABELS: Record<Side, string> = { ally: '我方', enemy: '敌方' }
const { data } = storeToRefs(useCatalog())
const presets = usePresets()
const emptyLine = () => Array.from({ length: 4 }, (): Slot => ({ loadout: null, hpPercent: 100, barrier: 0, meter: 0, category: 'hero' }))
const lineup = ref<Record<Side, Slot[]>>({ ally: emptyLine(), enemy: emptyLine() })
const battle = shallowRef<BattleState | null>(null)
const original = shallowRef<Start | null>(null)
const message = ref('')
const seed = ref(12345)
const openingRandom = ref(false)
const scene = ref<BattleScene>('arena')
const setupReady = ref(false)
const editing = ref<{ side: Side; index: number } | null>(null)
// 查询信息不会改变当前技能或行动。
const infoId = ref('')
const viewedFighter = computed(() => battle.value ? findFighter(battle.value, infoId.value) : undefined)
const viewedProfile = computed(() => viewedFighter.value?.characterInfo ?? (
  data.value?.dataVersion === battle.value?.dataVersion && data.value?.rulesVersion === battle.value?.rulesVersion
    ? data.value?.heroes.find((hero) => hero.id === viewedFighter.value?.loadout.heroId) : undefined
))
const selectedSlot = ref<SkillSlot | null>(null)
const targetId = ref('')
const hit = ref<HitDecision>('auto')
const soulBurn = ref(false)
const formatter = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })
const shownVersion = computed(() => (battle.value ?? data.value)?.rulesVersion)
const actor = computed(() => battle.value ? findFighter(battle.value, battle.value.turn?.actorId) : undefined)
const chosenSkill = computed(() => actor.value?.skills.find((skill) => skill.slot === selectedSlot.value))
const selectedSkillDescription = computed(() => actor.value?.characterInfo?.skills.find((skill) => skill.slot === selectedSlot.value)?.description)
const targets = computed(() => battle.value && actor.value && chosenSkill.value ? legalTargets(battle.value, actor.value, chosenSkill.value) : [])
const isGroup = computed(() => chosenSkill.value?.targeting === 'enemies' || chosenSkill.value?.targeting === 'allies')
const nextUnits = computed(() => battle.value ? estimateTurnOrder(battle.value).slice(0, 3) : [])
const previews = computed(() => {
  const current = actor.value, skill = chosenSkill.value
  const state = battle.value
  if (!state || !current || !skill?.hit || !targetId.value) return []
  const results = isGroup.value ? targets.value : targets.value.filter((item) => item.id === targetId.value)
  const decisions: Array<[HitDecision, string]> = hit.value === 'auto'
    ? [['normal', '命中 '], ...(skill.hit.criticalAllowed === false ? [] : [['critical', '暴击 '] as [HitDecision, string]])]
    : [[hit.value, '']]
  const simulated = decisions.map(([decision, label]) => ({
    label, entries: previewManualAction(state, current.id, targetId.value, skill.slot, decision, soulBurn.value),
  }))
  return results.map((target) => ({
    id: target.id, name: target.name,
    values: simulated.map(({ label, entries }) => label + format(entries.find((entry) => entry.targetId === target.id)?.damage?.theoretical ?? 0)),
  }))
})

onMounted(async () => {
  await presets.restore()
  try {
    const previous = await readRecord<BattleRecord>('battle')
    if (previous) {
      lineup.value = previous.lineup
      battle.value = previous.battle
      original.value = previous.original
      seed.value = previous.seed
      openingRandom.value = previous.openingRandom
      scene.value = previous.scene ?? 'arena'
    }
  } catch {
    message.value = '无法恢复上次战斗。'
  }
  setupReady.value = true
})
watch([battle, lineup, seed, openingRandom, scene], () => {
  if (!setupReady.value) return
  writeRecord<BattleRecord>('battle', { lineup: lineup.value, battle: battle.value, original: original.value, seed: seed.value, openingRandom: openingRandom.value, scene: scene.value })
    .catch(() => { message.value = '战斗记录暂时无法保存，当前页面仍可继续。' })
}, { deep: true })

function format(value: number) { return formatter.format(value) }
function labelFor(loadout: Loadout | null) { return data.value?.heroes.find((hero) => hero.id === loadout?.heroId)?.name }
function edit(side: Side, index: number) { editing.value = { side, index } }
function closeInfo(show: boolean) { if (!show) infoId.value = '' }
function setEditor(show: boolean) { if (!show) editing.value = null }
function applyBuild(loadout: Loadout | null) {
  if (!editing.value) return
  lineup.value[editing.value.side][editing.value.index].loadout = loadout
  editing.value = null
}
function clearAction() { selectedSlot.value = null; targetId.value = ''; hit.value = 'auto'; soulBurn.value = false }
function selectSkill(skill: BattleSkill) {
  selectedSlot.value = skill.slot
  soulBurn.value = false
  targetId.value = skill.targeting === 'self' || isGroup.value ? targets.value[0]?.id ?? '' : ''
}
function start() {
  const pack = data.value
  if (!pack) return
  const fighters: Fighter[] = []
  for (const side of SIDES) {
    for (const [index, slot] of lineup.value[side].entries()) {
      if (!slot.loadout) continue
      if (![slot.hpPercent, slot.barrier, slot.meter].every(Number.isInteger) || slot.hpPercent < 1 || slot.hpPercent > 100
        || slot.meter < 0 || slot.meter > 100 || slot.barrier < 0 || slot.barrier > 10000000) { message.value = '请检查开场生命、屏障和行动条。'; return }
      const fighter = makeFighter(pack, slot.loadout, side, index, { ...slot, category: scene.value === 'arena' ? 'hero' : slot.category })
      if (fighter) fighters.push(fighter)
    }
  }
  if (SIDES.some((side) => !fighters.some((fighter) => fighter.side === side))) { message.value = '双方各至少需要一名角色。'; return }
  if (!Number.isInteger(seed.value) || seed.value < 0 || seed.value > 0xffffffff) { message.value = '随机种子必须是无符号整数。'; return }
  message.value = ''
  original.value = { fighters, dataVersion: pack.dataVersion, rulesVersion: pack.rulesVersion, seed: seed.value, openingRandom: openingRandom.value, scene: scene.value }
  battle.value = startBattle(fighters, original.value, seed.value, openingRandom.value)
  clearAction()
}
function act() {
  const current = battle.value
  if (!current?.turn || !chosenSkill.value || !targetId.value) return
  const action = { token: current.turn.token, actorId: current.turn.actorId, skill: chosenSkill.value.slot, targetId: targetId.value, hit: hit.value, soulBurn: soulBurn.value }
  const next = performManualAction(current, action)
  if (!next) { message.value = '行动或目标已失效，请重新选择。'; return }
  clearAction()
  battle.value = next
}
function skip() {
  if (!battle.value?.turn) return
  const next = passTurn(battle.value, battle.value.turn.token)
  if (next) { clearAction(); battle.value = next }
}
function repeat() {
  if (!original.value || !battle.value) return
  const setup = original.value
  let next = startBattle(setup.fighters, setup, setup.seed, setup.openingRandom)
  for (const action of battle.value.inputLog) {
    const continued = action.skill === 'pass' ? passTurn(next, action.token) : performManualAction(next, action)
    if (!continued) { message.value = '这个战斗记录无法完整重放。'; return }
    next = continued
  }
  battle.value = next
  clearAction()
  message.value = '已按本场种子和操作重放。'
}
function returnToSetup() { battle.value = null; message.value = ''; clearAction() }
</script>

<style scoped>
.battle-layout { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 12px; }
.lineup h2, .controls h2 { margin: 0 0 8px; font-size: 17px; }
.lineup h2 small { color: var(--muted); font-weight: 500; font-size: 12px; }
.lineup-slot { margin-top: 7px; }
.unit-button, .battle-unit { display: flex; width: 100%; align-items: center; text-align: left; gap: 8px; padding: 8px; background: var(--surface-soft); border: 1px solid transparent; border-radius: 9px; }
.unit-button { cursor: pointer; }
.unit-button span:last-child { margin-left: auto; }
.slot-number { border-radius: 6px; background: white; min-width: 24px; padding: 3px; text-align: center; color: var(--accent); }
.setup-fields { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 5px; margin: 5px 0; }
.start-rules, .controls, .battle-actions { margin: 12px 0; }
.start-rules { display: flex; align-items: end; gap: 10px; flex-wrap: wrap; }
.seed { max-width: 165px; }
.battle-unit { margin-top: 7px; align-items: start; }
.battle-unit.current { outline: 2px solid var(--accent); }
.battle-unit.fallen { opacity: .55; }
.fighter-avatar { width: 36px; height: 36px; border-radius: 7px; }
.battle-unit div { display: grid; gap: 3px; width: 100%; }
.battle-unit small, .status-list { font-size: 12px; color: var(--muted); }
.status-list { margin: 0; }
.battle-unit progress { width: 100%; height: 9px; accent-color: #268872; }
.skill-buttons, .control-row, .battle-actions { display: flex; gap: 7px; flex-wrap: wrap; }
.skill-buttons button small { display: block; font-size: 12px; }
.skill-buttons button[aria-pressed=true] { border-color: var(--accent); background: var(--surface-soft); }
.action-settings, .preview { display: grid; gap: 7px; margin: 8px 0; }
.preview { padding: 10px; border-radius: 10px; background: var(--surface-soft); font-size: 14px; }
.preview div { display: flex; justify-content: space-between; gap: 6px; }
.control-row { margin-top: 8px; }
.info-link { width: fit-content; border: 0; background: transparent; color: var(--accent); padding: 2px 0; cursor: pointer; font-size: 13px; }
.skill-preview-text { white-space: pre-line; margin: 0; }
.battle-sheet { max-width: 620px; left: 50%; transform: translateX(-50%); max-height: 86vh; }
@media (max-width: 560px) { .setup-layout { grid-template-columns: 1fr; } .battle-unit { flex-wrap: wrap; } }
</style>

<!-- 使用范围：第一阶段伤害计算路由。功能：离线载入角色预设、换神器、改技能等级并查看单次伤害。 -->
<template>
  <div class="damage-page">
    <div class="page-title">
      <h1>伤害计算</h1>
      <p>亚服 · 离线单次伤害</p>
    </div>
    <p v-if="!store.ready" class="page-message" aria-live="polite">正在恢复上次配装…</p>
    <template v-else-if="draft && hero && equipment && battle">
      <div class="work-area">
        <div class="edit-area">
          <section class="surface content-pad">
            <div class="section-title"><h2>出手角色</h2><button type="button" class="button-secondary" @click="dialog = 'hero'">更换英雄</button></div>
            <div class="hero-card">
              <GamePortrait class="hero-avatar" :name="hero.name" :file-name="hero.portrait" eager />
              <div>
                <strong>{{ hero.name }}</strong>
                <span>{{ JOB_NAMES[hero.job] }} · {{ ELEMENT_NAMES[hero.element] ?? hero.element }} · {{ hero.rarity }} 星</span>
              </div>
              <button type="button" class="button-secondary hero-info-button" @click="dialog = 'info'">角色信息</button>
            </div>
            <div class="preset-row">
              <label class="input-label">
                载入预设
                <select aria-label="载入预设" :value="''" @change="selectPreset">
                  <option value="">{{ currentPresetName ? '当前：' + currentPresetName : (heroPresets.length ? '选择要载入的预设' : '暂无已保存预设') }}</option>
                  <option v-for="preset in heroPresets" :key="preset.id" :value="preset.id">{{ preset.name }}</option>
                </select>
              </label>
              <button type="button" class="button-secondary" @click="openSave(false)">另存预设</button>
              <button v-if="draft.presetId" type="button" class="button-secondary" @click="openSave(true)">覆盖保存</button>
            </div>
            <p v-if="store.error" class="form-error" role="alert">{{ store.error }}</p>
            <div class="team-strip" aria-label="队伍角色位">
              <div v-for="item in teamSlots" :key="item.index" class="team-slot" :class="{ active: item.active }">
                <button :aria-label="(item.label || '空位') + ' · 编辑队伍 ' + (item.index + 1) + ' 号位'" type="button" class="team-edit" @click="openTeam(item.index)">
                  <GamePortrait class="team-avatar" :name="item.label ?? (item.active ? '出' : '+')" :file-name="item.portrait" />
                  <span>{{ item.label || '添加队友' }}</span>
                </button>
                <button v-if="item.loadout && !item.active" type="button" class="button-secondary turn-button" @click="changeActor(item.index)">设为出手</button>
              </div>
            </div>
          </section>

          <section class="surface content-pad">
            <div class="section-title"><h2>配装与面板</h2><div class="quick-actions">
              <button type="button" class="button-secondary" @click="openTeam(draft.activeSlot ?? 0)">效果与装备</button>
              <button type="button" class="button-secondary" @click="dialog = 'panel'">录入游戏面板</button>
            </div></div>
            <div class="equipment-row">
              <div class="input-label">
                神器
                <button type="button" class="button-secondary artifact-button" aria-haspopup="dialog" @click="dialog = 'artifact'">{{ artifact?.name ?? '选择神器' }}</button>
              </div>
              <label v-if="artifact" class="input-label">
                强化
                <select aria-label="强化" :value="draft.loadout.artifact?.level ?? 0" @change="changeArtifactLevel">
                  <option v-for="step in 31" :key="step" :value="step - 1">+{{ step - 1 }}</option>
                </select>
              </label>
              <button v-if="artifact || equipment.missingArtifact" type="button" class="button-secondary" @click="equipArtifact(null)">卸下</button>
            </div>
            <p v-if="equipment.missingArtifact" class="form-error">当前资料找不到这件神器。请换装或卸下。</p>
            <p class="stat-note">无神器基准 · 攻击 {{ format(equipment.base.attack) }} / 生命 {{ format(equipment.base.health) }}</p>
            <p v-if="artifact" class="stat-note">神器加成 · 攻击 +{{ format(equipment.bonus.attack) }} / 生命 +{{ format(equipment.bonus.health) }}</p>
            <p v-if="equipment.innateAttackRate" class="stat-note">S2 常驻攻击 +{{ format(equipment.innateAttackRate * 100) }}% · 叠加口径待游戏对照</p>
            <div class="stat-grid">
              <div v-for="field in PANEL_FIELDS" :key="field.key">
                <span>{{ field.label }}</span><strong>{{ format(equipment.panel[field.key]) }}{{ field.unit }}</strong>
              </div>
            </div>
            <p v-if="draft.loadout.snapshot.artifact || draft.loadout.snapshot.innateAttackRate" class="snapshot-note">
              原录入 · 攻击 {{ format(draft.loadout.snapshot.panel.attack) }} / 生命 {{ format(draft.loadout.snapshot.panel.health) }} · {{ draft.loadout.snapshot.dataVersion }}
            </p>
            <div v-if="hero.id === 'c3035'" class="passive-box">
              <label class="input-label">
                萝里娜 S2 精神武装层数
                <select aria-label="萝里娜 S2 精神武装层数" :value="draft.loadout.passiveStacks" @change="changeStacks">
                  <option v-for="stack in 6" :key="stack" :value="stack - 1">{{ stack - 1 }} 层</option>
                </select>
              </label>
              <p>战斗攻击 <strong>{{ format(battle.panel.attack) }}</strong><br><span class="muted">S2 加成 +{{ format(battle.attackIncrease * 100) }}%</span></p>
            </div>
          </section>

          <section class="surface content-pad">
            <div class="section-title"><h2>技能与强化</h2></div>
            <div class="skill-grid">
              <label v-for="slot in SKILL_SLOTS" :key="slot" class="input-label">
                {{ slot.toUpperCase() }}
                <select :aria-label="slot.toUpperCase() + ' 强化'" :value="draft.loadout.skillRanks[slot]" @change="changeRank(slot, $event)">
                  <option v-for="rank in getRankLimits(hero)[slot] + 1" :key="rank" :value="rank - 1">+{{ rank - 1 }}</option>
                </select>
              </label>
            </div>
            <label class="input-label attack-select">
              本次技能
              <select aria-label="本次技能" :value="draft.skill" @change="changeSkill">
                <option v-for="skill in hero.skills" :key="skill.slot" :value="skill.slot">
                  {{ skill.slot.toUpperCase() }} · {{ skill.name }}{{ skillInfo(skill.slot)?.hit ? '' : '（结算待录入）' }}
                </option>
              </select>
            </label>
            <p v-if="selectedRankDescription" class="stat-note">{{ selectedRankDescription }}</p>
            <p v-if="skillInfo(draft.skill)?.incomplete" class="stat-note">{{ skillInfo(draft.skill)?.incomplete }}</p>
            <label class="input-label attack-select">命中结果
              <select aria-label="计算器命中结果" :value="draft.hitDecision ?? (draft.critical ? 'critical' : 'normal')" @change="changeHit">
                <option value="normal">普通命中</option><option value="critical" :disabled="rule?.criticalAllowed === false">暴击</option>
                <option value="crushing">强击</option><option value="miss">未命中</option>
              </select>
            </label>
          </section>
        </div>

        <div class="result-area">
          <section class="surface content-pad">
            <div class="section-title"><h2>目标条件</h2></div>
            <div class="target-grid">
              <label class="input-label">防御<input :value="draft.target.defense >= 0 ? draft.target.defense : ''" type="number" min="0" step="1" @input="changeTarget('defense', $event)"></label>
              <label class="input-label">屏障<input :value="draft.target.barrier >= 0 ? draft.target.barrier : ''" type="number" min="0" step="1" @input="changeTarget('barrier', $event)"></label>
              <label class="input-label">当前生命<input :value="draft.target.health ?? ''" placeholder="选填" type="number" min="0" step="1" @input="changeTarget('health', $event)"></label>
              <label class="input-label">最大生命<input :value="draft.target.maxHealth ?? ''" :placeholder="rule?.targetMaxHealthRate ? '技能需要' : '选填'" type="number" min="1" step="1" @input="changeTarget('maxHealth', $event)"></label>
              <label class="input-label">额外减伤 %<input :value="draft.target.reduction ?? 0" type="number" min="0" max="100" step="1" @input="changeTarget('reduction', $event)"></label>
            </div>
            <label class="check-row"><input type="checkbox" :checked="draft.target.debuffed" @change="changeDebuff">目标已有减益</label>
          </section>
          <DamageResultCard :result="result" :message="resultMessage" />
          <section v-if="calculation?.effects.length || calculation?.other.length" class="surface content-pad">
            <h2 class="small-heading">生效来源与追加伤害</h2>
            <p v-if="calculation?.effects.length" class="muted">{{ [...new Set(calculation.effects)].join('、') }}</p>
            <div v-for="part in calculation?.other" :key="part.id" class="stat-note">{{ part.label }} · 理论 {{ format(part.damage?.theoretical ?? 0) }}</div>
          </section>
        </div>
      </div>

      <van-popup :show="!!dialog" position="bottom" round safe-area-inset-bottom class="calculator-sheet" @update:show="closeSheet">
        <div v-if="dialog" class="sheet-contents">
          <div class="sheet-header"><h2>{{ dialogTitles[dialog] }}</h2><button type="button" :disabled="saving" @click="dialog = null">关闭</button></div>
          <CharacterInfo v-if="dialog === 'info'" :name="hero.name" :portrait="hero.portrait" :profile="hero"
            :ranks="draft.loadout.skillRanks" :artifact="artifact?.name" :artifact-level="draft.loadout.artifact?.level" :artifact-description="artifact?.description" />
          <EntityList v-else-if="data && dialog === 'hero'"  :items="data.heroes" @select="selectHero" />
          <EntityList v-else-if="data && dialog === 'artifact'" :items="data.artifacts" artifacts :fixed-job="hero.job" @select="equipArtifact" />
          <PanelEditor v-else-if="data && dialog === 'panel'" :loadout="draft.loadout" :panel="equipment.panel" :artifact="artifact" :gear-bonus="gearBonus" :data-version="data.dataVersion" @apply="applyPanel" />
          <BuildEditor v-else-if="data && dialog === 'build'" :pack="data" :presets="store.presets" :initial="teamSlots[editSlot]?.loadout ?? null" :allow-empty="editSlot !== (draft.activeSlot ?? 0)" @apply="applyBuild" />
          <form v-else-if="dialog === 'save'" class="save-form" @submit.prevent="savePreset">
            <label class="input-label">预设名称<input v-model="presetName" maxlength="40" required></label>
            <p v-if="saveError" class="form-error" role="alert">{{ saveError }}</p>
            <button class="button-primary" type="submit" :disabled="saving">{{ saving ? '正在保存…' : '保存预设' }}</button>
          </form>
        </div>
      </van-popup>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { Popup as VanPopup, showToast } from 'vant'
import { ELEMENT_NAMES, JOB_NAMES, DEFAULT_TARGET, SKILL_SLOTS, PANEL_FIELDS } from '../../domain/constants'
import { canEquip, createLoadout, getEquippedPanel, getRankLimits } from '../../domain/loadout'
import { getBattlePanel } from '../../domain/combat'
import { getArtifactForLoadout, getGearBonus, makeFighter } from '../../domain/battleProfiles'
import { calculateDamage } from '../../domain/calculator'
import type { CalculatorDraft, Loadout, PanelSnapshot, SkillSlot, TargetInput } from '../../domain/types'
import { useCatalog } from '../catalog/catalogStore'
import { usePresets } from '../presets/presetStore'
import EntityList from '../catalog/EntityList.vue'
import GamePortrait from '../catalog/GamePortrait.vue'
import CharacterInfo from '../catalog/CharacterInfo.vue'
import PanelEditor from '../presets/PanelEditor.vue'
import BuildEditor from '../presets/BuildEditor.vue'
import DamageResultCard from './DamageResultCard.vue'

type Dialog = 'hero' | 'artifact' | 'panel' | 'save' | 'build' | 'info'

// 资料只读，当前会话由预设 store 持久化。
const { data } = storeToRefs(useCatalog())
const store = usePresets()
const { draft } = storeToRefs(store)
const dialog = ref<Dialog | null>(null)
const dialogTitles: Record<Dialog, string> = { hero: '选择英雄', artifact: '搜索神器', panel: '录入游戏面板', save: '保存角色预设', build: '角色配装', info: '角色信息' }
const hero = computed(() => data.value?.heroes.find((item) => item.id === draft.value?.loadout.heroId))
const artifact = computed(() => data.value && draft.value ? getArtifactForLoadout(draft.value.loadout, data.value.artifacts) : undefined)
const heroPresets = computed(() => store.presets.filter((preset) => preset.loadout.heroId === hero.value?.id))
const currentPresetName = computed(() => heroPresets.value.find((preset) => preset.id === draft.value?.presetId)?.name)
const fighter = computed(() => data.value && draft.value ? makeFighter(data.value, draft.value.loadout, 'ally', 0) : undefined)
const skillInfo = (slot: SkillSlot) => fighter.value?.skills.find((item) => item.slot === slot)
const rule = computed(() => draft.value && skillInfo(draft.value.skill)?.hit)
const gearBonus = computed(() => draft.value && hero.value ? getGearBonus(hero.value, draft.value.loadout) : undefined)
const equipment = computed(() => draft.value ? getEquippedPanel(draft.value.loadout, artifact.value, gearBonus.value) : undefined)
const editSlot = ref(0)
const teamSlots = computed(() => Array.from({ length: 4 }, (_, index) => {
  const active = index === (draft.value?.activeSlot ?? 0)
  const loadout = active ? draft.value?.loadout ?? null : draft.value?.party?.[index] ?? null
  const unit = data.value?.heroes.find((item) => item.id === loadout?.heroId)
  return { index, loadout, active, label: unit?.name, portrait: unit?.portrait }
}))
const battle = computed(() => draft.value && equipment.value
  ? getBattlePanel(draft.value.loadout.heroId, equipment.value.panel, draft.value.loadout.skillRanks, draft.value.loadout.passiveStacks)
  : undefined)
const selectedRankDescription = computed(() => {
  const current = draft.value
  if (!current) return ''
  const skill = hero.value?.skills.find((item) => item.slot === current.skill)
  const rank = current.loadout.skillRanks[current.skill]
  return rank && skill?.ranks[rank - 1] ? `+${rank} ${skill.ranks[rank - 1]}` : ''
})
const presetName = ref('')
const editPresetId = ref<string>()
const saving = ref(false)
const saveError = ref('')
const numbers = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })

// 输入范围独立校验，避免空防御或非法生命读数参与计算。
const resultMessage = computed(() => {
  if (!rule.value) return '这项技能暂无可用的直击结算规则。'
  if (equipment.value?.missingArtifact) return '当前神器资料缺失，请换装后再计算。'
  const target = draft.value?.target
  if (!target || target.defense === -1 || target.barrier === -1) return '请输入目标防御和屏障。'
  if ([target.defense, target.barrier, target.health, target.maxHealth].some((value) => value !== null && (!Number.isInteger(value) || value < 0 || value > 10_000_000)) || (target.reduction ?? 0) < 0 || (target.reduction ?? 0) > 100) return '请使用有效的非负整数目标读数。'
  if ((rule.value.targetMaxHealthRate || artifact.value?.id === 'ef317') && !target.maxHealth) return '该技能需要目标最大生命。'
  if (target.maxHealth !== null && target.health !== null && target.health > target.maxHealth) return '当前生命不能超过最大生命。'
  return ''
})
const calculation = computed(() => draft.value && data.value && !resultMessage.value ? calculateDamage(data.value, draft.value) : undefined)
const result = computed(() => calculation.value?.main ?? null)

// 首次启用可直接看到示例，之后优先恢复原来的会话。
onMounted(async () => {
  await store.restore()
  if (!hero.value) {
    const initial = data.value?.heroes.find((item) => item.id === 'c1018') ?? data.value?.heroes[0]
    if (initial) selectHero(initial.id)
  }
})

function format(value: number) { return numbers.format(value) }

// 统一复制当前会话后提交，避免修改已保存预设的对象。
function setDraft(changes: Partial<CalculatorDraft>) {
  if (draft.value) store.setDraft({ ...draft.value, ...changes })
}

function closeSheet(show: boolean) { if (!show && !saving.value) dialog.value = null }

// 选择英雄时开始该英雄的独立配装。
function selectHero(id: string) {
  const pack = data.value
  const selected = pack?.heroes.find((item) => item.id === id)
  if (!pack || !selected) return
  if (id !== hero.value?.id) {
    store.setDraft({
      loadout: createLoadout(selected, pack.dataVersion), presetId: null, skill: 's1',
      critical: draft.value?.critical ?? false, hitDecision: draft.value?.hitDecision, target: draft.value?.target ?? { ...DEFAULT_TARGET },
      party: draft.value?.party, activeSlot: draft.value?.activeSlot,
    })
  }
  dialog.value = null
}

// 同时验证职业与选项 ID，防止手动替换或恢复不兼容的神器。
function equipArtifact(id: string | null) {
  if (!draft.value || !hero.value) return
  const selected = data.value?.artifacts.find((item) => item.id === id)
  if (id && (!selected || !canEquip(hero.value, selected))) return
  if (id !== draft.value.loadout.artifact?.id) {
    setDraft({ loadout: { ...draft.value.loadout, artifact: id ? { id, level: 0 } : null } })
  }
  dialog.value = null
}

function fieldValue(event: Event): string { return (event.target as HTMLInputElement | HTMLSelectElement).value }

// 保留装备选择，强化等级上限为 +30。
function changeArtifactLevel(event: Event) {
  if (!draft.value?.loadout.artifact) return
  const level = Number(fieldValue(event))
  setDraft({ loadout: { ...draft.value.loadout, artifact: { ...draft.value.loadout.artifact, level } } })
}

function selectPreset(event: Event) {
  const select = event.target as HTMLSelectElement
  const selected = heroPresets.value.find((preset) => preset.id === select.value)
  if (selected) setDraft({ loadout: selected.loadout, presetId: selected.id })
  select.value = ''
}

function applyPanel(snapshot: PanelSnapshot) {
  if (!draft.value) return
  setDraft({ loadout: { ...draft.value.loadout, snapshot } })
  dialog.value = null
}

function changeRank(slot: SkillSlot, event: Event) {
  if (!draft.value) return
  const skillRanks = { ...draft.value.loadout.skillRanks, [slot]: Number(fieldValue(event)) }
  setDraft({ loadout: { ...draft.value.loadout, skillRanks } })
}

function changeStacks(event: Event) {
  if (draft.value) setDraft({ loadout: { ...draft.value.loadout, passiveStacks: Number(fieldValue(event)) } })
}

function changeSkill(event: Event) {
  const slot = SKILL_SLOTS.find((item) => item === fieldValue(event))
  if (slot) setDraft({ skill: slot })
}

function changeHit(event: Event) {
  const value = fieldValue(event)
  if (value === 'normal' || value === 'critical' || value === 'crushing' || value === 'miss') {
    setDraft({ hitDecision: value, critical: value === 'critical' })
  }
}

// 空白必填项使用 -1 表示未完成录入，便于 JSON 持久化。
function changeTarget(key: Exclude<keyof TargetInput, 'debuffed'>, event: Event) {
  if (!draft.value) return
  const text = fieldValue(event)
  const value = text === '' ? (key === 'defense' || key === 'barrier' ? -1 : key === 'reduction' ? 0 : null) : Number(text)
  setDraft({ target: { ...draft.value.target, [key]: value } })
}

function changeDebuff(event: Event) {
  if (draft.value) setDraft({ target: { ...draft.value.target, debuffed: (event.target as HTMLInputElement).checked } })
}
function openTeam(index: number) { editSlot.value = index; dialog.value = 'build' }
function applyBuild(loadout: Loadout | null) {
  if (!draft.value) return
  if (editSlot.value === (draft.value.activeSlot ?? 0)) {
    if (loadout) setDraft({ loadout, presetId: loadout.heroId === draft.value.loadout.heroId ? draft.value.presetId : null })
  } else {
    const party = teamSlots.value.map((item) => item.active ? null : item.loadout)
    party[editSlot.value] = loadout
    setDraft({ party })
  }
  dialog.value = null
}
function changeActor(index: number) {
  if (!draft.value) return
  const next = teamSlots.value[index]?.loadout
  if (!next || index === (draft.value.activeSlot ?? 0)) return
  const party = teamSlots.value.map((item) => item.loadout)
  party[index] = null
  setDraft({ party, activeSlot: index, loadout: next, presetId: null, skill: 's1' })
}

function openSave(overwrite: boolean) {
  const current = heroPresets.value.find((item) => item.id === draft.value?.presetId)
  editPresetId.value = overwrite ? current?.id : undefined
  presetName.value = overwrite ? current?.name ?? '' : ''
  saveError.value = ''
  dialog.value = 'save'
}

// 用户可另存不同配装，重复的名称交由用户修改。
async function savePreset() {
  if (saving.value) return
  const name = presetName.value.trim()
  if (!name) return
  if (heroPresets.value.some((item) => item.id !== editPresetId.value && item.name === name)) {
    saveError.value = '该英雄已使用这个预设名称。'
    return
  }
  saving.value = true
  try {
    await store.savePreset(name, editPresetId.value)
    dialog.value = null
    showToast('已保存预设')
  } catch {
    saveError.value = '暂时无法写入预设，请重试。'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>.quick-actions { display: flex; gap: 5px; flex-wrap: wrap; justify-content: end; }
.team-strip { margin-top: 10px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
.team-slot { display: grid; align-content: start; gap: 4px; border: 1px solid var(--line); border-radius: 9px; padding: 4px; }
.team-slot.active { border-color: var(--accent); }
.team-edit { min-width: 0; display: grid; gap: 3px; place-items: center; border: 0; background: white; cursor: pointer; font-size: 12px; padding: 4px 1px; overflow-wrap: anywhere; }
.team-avatar { width: 32px; height: 32px; border-radius: 6px; }
.turn-button { font-size: 11px; padding: 1px 3px; min-height: 30px; }
.small-heading { font-size: 15px; margin: 0; }
.work-area { display: grid; grid-template-columns: minmax(0, 1.48fr) minmax(275px, 1fr); gap: 17px; align-items: start; }
.edit-area, .result-area { display: grid; min-width: 0; gap: 12px; }
.section-title { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; }
.section-title h2 { margin: 0; font-size: 17px; }
.hero-card { background: #eef1fa; border-radius: 12px; padding: 10px; display: flex; align-items: center; gap: 12px; }
.hero-info-button { margin-left: auto; padding-inline: 7px; font-size: 13px; }
.hero-avatar { width: 52px; height: 52px; border-radius: 9px; }
.hero-card div { display: grid; gap: 3px; }
.hero-card strong { font-size: 18px; }
.hero-card span { color: var(--muted); font-size: 13px; }
.preset-row, .equipment-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
.preset-row { margin-top: 11px; }
.preset-row .input-label, .equipment-row .input-label:first-child { flex: 1 1 135px; }
.artifact-button { white-space: normal; text-align: left; }
.target-grid, .skill-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.skill-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 10px; }
.stat-note, .snapshot-note { color: var(--muted); font-size: 13px; margin: 8px 0; }
.snapshot-note { margin-bottom: 0; }
.passive-box { display: flex; align-items: end; gap: 14px; margin-top: 10px; padding: 9px; border-radius: 10px; background: var(--surface-soft); }
.passive-box p { font-size: 13px; margin: 0; }
.calculator-sheet { max-width: 620px; left: 50%; transform: translateX(-50%); max-height: 84vh; }
.save-form { display: grid; gap: 12px; }
@media (max-width: 750px) {
  .work-area { display: block; }
  .result-area { margin-top: 12px; }
}
</style>

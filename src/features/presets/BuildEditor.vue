<!-- 使用范围：战斗阵容及计算器队伍。功能：复用预设、录入游戏面板及保存自定义装备与效果。 -->
<template>
  <div class="build-edit">
    <div class="build-header">
      <strong>{{ hero?.name ?? '空角色位' }}</strong>
      <button type="button" class="button-secondary" @click="picker = picker === 'hero' ? '' : 'hero'">选英雄</button>
    </div>
    <EntityList v-if="picker === 'hero'" :items="pack.heroes" @select="chooseHero" />
      <label v-if="presets.length" class="input-label">
        载入命名预设
        <select aria-label="载入命名预设" @change="loadPreset">
          <option value="">选择预设</option><option v-for="item in presets" :key="item.id" :value="item.id">{{ item.name }} · {{ pack.heroes.find((character) => character.id === item.loadout.heroId)?.name }}</option>
        </select>
      </label>
    <template v-if="hero && model && equipment">
      <div class="equip-row">
        <button type="button" class="button-secondary" @click="picker = picker === 'artifact' ? '' : 'artifact'">{{ artifact?.name ?? '选择神器' }}</button>
        <label v-if="artifact" class="input-label">强化<select aria-label="神器强化等级" :value="model.artifact?.level ?? 0" @change="changeLevel"><option v-for="level in 31" :key="level" :value="level - 1">+{{ level - 1 }}</option></select></label>
        <button v-if="model.artifact" type="button" class="button-secondary" @click="chooseArtifact(null)">卸下</button>
      </div>
      <EntityList v-if="picker === 'artifact'" :items="pack.artifacts" artifacts :fixed-job="hero.job" @select="chooseArtifact" />
      <details v-if="artifact && artifactCoverage.parameters?.length">
        <summary>神器结算参数</summary>
        <p class="muted">下列资料缺少明确数值。有实测数据时可填入当前强化等级的参数。</p>
        <label v-for="parameter in artifactCoverage.parameters" :key="parameter.key" class="input-label">
          {{ parameter.label }}
          <input :value="artifactMeasurements[parameter.key] ?? ''" type="number" min="0" :max="parameter.max"
            step="any" placeholder="暂无实测" @change="setArtifactParameter(parameter.key, $event)">
        </label>
      </details>
      <div class="stat-grid">
        <div v-for="field in PANEL_FIELDS" :key="field.key"><span>{{ field.label }}</span><strong>{{ format(equipment.panel[field.key]) }}{{ field.unit }}</strong></div>
      </div>
      <details>
        <summary>角色信息与技能</summary>
        <HeroSkillDetails :hero="hero" :ranks="model.skillRanks" />
      </details>
      <details>
        <summary>录入游戏面板</summary>
        <PanelEditor :key="panelVersion" :loadout="model" :artifact="artifact" :panel="equipment.panel" :gear-bonus="gearBonus" :data-version="pack.dataVersion" @apply="capture" />
      </details>
      <div class="equip-row">
        <label v-for="slot in SKILL_SLOTS" :key="slot" class="input-label">
          {{ slot.toUpperCase() }} 强化
          <select :aria-label="slot.toUpperCase() + '强化'" :value="model.skillRanks[slot]" @change="setRank(slot, $event)">
            <option v-for="level in getRankLimits(hero)[slot] + 1" :key="level" :value="level - 1">+{{ level - 1 }}</option>
          </select>
        </label>
      </div>
      <details>
        <summary>套装与专属装备</summary>
        <div class="set-list">
          <label v-for="(set, id) in SETS" :key="id" class="input-label">
            {{ set.name }}（{{ set.pieces }} 件）
            <select :value="model.sets?.[id] ?? 0" @change="setGear(id, $event)"><option v-for="count in (set.pieces === 2 ? 4 : 2)" :key="count" :value="count - 1">{{ count - 1 }} 套</option></select>
          </label>
        </div>
        <template v-if="hero.equipment?.length">
          <label class="input-label">专属装备
            <select :value="model.equipment?.index ?? -1" @change="chooseExclusive">
              <option :value="-1">未装备</option><option v-for="(entry, index) in hero.equipment" :key="entry.name" :value="index">{{ entry.name }}</option>
            </select>
          </label>
          <template v-if="exclusive && model.equipment">
            <label v-if="exclusive.stat" class="input-label">专属装备实测属性{{ exclusiveScale > 1 ? ' %' : '' }}
              <input :value="model.equipment.value * exclusiveScale" type="number" step="any" :min="exclusive.stat.min * exclusiveScale" :max="exclusive.stat.max * exclusiveScale" @change="changeExclusive('value', Number(input($event)) / exclusiveScale)">
            </label>
            <label class="input-label">词条<select :value="model.equipment.effectIndex" @change="changeExclusive('effectIndex', Number(input($event)))">
              <option v-for="(effect, index) in exclusive.effects" :key="effect" :value="index">{{ effect }}</option>
            </select></label>
          </template>
        </template>
      </details>
      <details>
        <summary>自定义 Buff</summary>
        <EffectEditor :rules="model.effects ?? []" @change="change('effects', $event)" />
      </details>
      <details>
        <summary>自定义神器</summary>
        <label class="input-label">神器名称<input :value="model.customArtifact?.name ?? ''" maxlength="40" @change="changeCustom('name', input($event))"></label>
        <label class="input-label">成长模板<select aria-label="成长模板" :value="model.customArtifact?.templateId ?? ''" @change="changeCustom('templateId', input($event))">
          <option value="">选择模板</option><option v-for="item in templates" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select></label>
        <EffectEditor :rules="model.customArtifact?.effects ?? []" default-trigger="afterHit" default-target="self" @change="changeCustom('effects', $event)" />
        <button class="button-secondary" type="button" :disabled="!model.customArtifact?.name.trim() || !model.customArtifact.templateId" @click="chooseArtifact('custom')">装备自定义神器</button>
      </details>
    </template>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <div class="equip-row">
      <button class="button-primary" type="button" :disabled="!model" @click="commit">应用配装</button>
      <button v-if="allowEmpty && model" class="button-secondary" type="button" @click="emit('apply', null)">清空角色位</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { PANEL_FIELDS, SKILL_SLOTS } from '../../domain/constants'
import { canEquip, createLoadout, getEquippedPanel, getRankLimits } from '../../domain/loadout'
import { artifactTextRules } from '../../domain/artifactEffects'
import { getArtifactForLoadout, getGearBonus } from '../../domain/battleProfiles'
import { gearIsLegal, SETS, type CustomArtifact, type EquipmentSelection } from '../../domain/effects'
import type { Catalog, Loadout, PanelSnapshot, Preset, SkillSlot } from '../../domain/types'
import EntityList from '../catalog/EntityList.vue'
import HeroSkillDetails from '../catalog/HeroSkillDetails.vue'
import PanelEditor from './PanelEditor.vue'
import EffectEditor from './EffectEditor.vue'

interface Props { pack: Catalog; initial: Loadout | null; presets: Preset[]; allowEmpty?: boolean }
const { pack, initial, presets, allowEmpty = true } = defineProps<Props>()
const emit = defineEmits<{ apply: [loadout: Loadout | null] }>()
const model = shallowRef<Loadout | null>(initial ? JSON.parse(JSON.stringify(initial)) : null)
const hero = computed(() => pack.heroes.find((item) => item.id === model.value?.heroId))
const artifact = computed(() => model.value ? getArtifactForLoadout(model.value, pack.artifacts) : undefined)
const artifactLevelKey = computed(() => model.value?.artifact ? model.value.artifact.id + ':' + model.value.artifact.level : '')
const artifactMeasurements = computed(() => model.value?.artifactParameters?.[artifactLevelKey.value] ?? {})
const artifactCoverage = computed(() => artifactTextRules(artifact.value, model.value?.artifact?.level ?? 0, artifactMeasurements.value))
const templates = computed(() => hero.value ? pack.artifacts.filter((item) => canEquip(hero.value as NonNullable<typeof hero.value>, item)) : [])
const gearBonus = computed(() => hero.value && model.value ? getGearBonus(hero.value, model.value) : undefined)
const equipment = computed(() => model.value ? getEquippedPanel(model.value, artifact.value, gearBonus.value) : undefined)
const exclusive = computed(() => hero.value?.equipment?.[model.value?.equipment?.index ?? -1])
const exclusiveScale = computed(() => exclusive.value?.stat && exclusive.value.stat.max <= 1 ? 100 : 1)
const picker = ref<'hero' | 'artifact' | ''>(initial ? '' : 'hero')
const panelVersion = ref(0)
const error = ref('')
const formatter = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })

function input(event: Event) { return (event.target as HTMLInputElement).value }
function format(value: number) { return formatter.format(value) }
function change<K extends keyof Loadout>(key: K, value: Loadout[K]) {
  if (model.value) model.value = { ...model.value, [key]: value }
  error.value = ''
}
function chooseHero(id: string) {
  const selected = pack.heroes.find((item) => item.id === id)
  if (selected && model.value?.heroId !== id) model.value = createLoadout(selected, pack.dataVersion)
  panelVersion.value += 1
  picker.value = ''
}
function loadPreset(event: Event) {
  const preset = presets.find((item) => item.id === input(event))
  if (preset) {
    model.value = JSON.parse(JSON.stringify(preset.loadout))
    panelVersion.value += 1
    picker.value = ''
  }
}
function chooseArtifact(id: string | null) {
  change('artifact', id ? { id, level: id === model.value?.artifact?.id ? model.value.artifact.level : 0 } : null)
  panelVersion.value += 1
  picker.value = ''
}
function changeLevel(event: Event) {
  if (model.value?.artifact) change('artifact', { ...model.value.artifact, level: Number(input(event)) })
  panelVersion.value += 1
}
function setArtifactParameter(key: string, event: Event) {
  const field = input(event)
  const value = Number(field)
  const max = artifactCoverage.value.parameters?.find((item) => item.key === key)?.max ?? 0
  const next = { ...artifactMeasurements.value }
  if (!field) delete next[key]
  else if (!Number.isFinite(value) || value < 0 || value > max) { error.value = '神器结算参数超出范围。'; return }
  else next[key] = value
  change('artifactParameters', { ...model.value?.artifactParameters, [artifactLevelKey.value]: next })
}
function capture(snapshot: PanelSnapshot) { change('snapshot', snapshot); panelVersion.value += 1 }
function setRank(slot: SkillSlot, event: Event) {
  if (model.value) change('skillRanks', { ...model.value.skillRanks, [slot]: Number(input(event)) })
  panelVersion.value += 1
}
function setGear(id: string, event: Event) {
  change('sets', { ...model.value?.sets, [id]: Number(input(event)) })
  panelVersion.value += 1
}
function chooseExclusive(event: Event) {
  const index = Number(input(event))
  change('equipment', index < 0 ? undefined : { index, effectIndex: 0, value: hero.value?.equipment?.[index]?.stat?.min ?? 0 })
  panelVersion.value += 1
}
function changeExclusive(key: keyof EquipmentSelection, value: number) {
  if (!model.value?.equipment) return
  change('equipment', { ...model.value.equipment, [key]: value })
  panelVersion.value += 1
}
function changeCustom<K extends keyof CustomArtifact>(key: K, value: CustomArtifact[K]) {
  const current = model.value?.customArtifact ?? { name: '', templateId: '', effects: [] }
  change('customArtifact', { ...current, [key]: value })
  panelVersion.value += 1
}
function commit() {
  if (!model.value) return
  if (!gearIsLegal(model.value.sets)) { error.value = '生效套装的总件数不能超过 6。'; return }
  const stat = exclusive.value?.stat
  const equippedValue = model.value.equipment?.value
  if (stat && (equippedValue === undefined || !Number.isFinite(equippedValue) || equippedValue < stat.min || equippedValue > stat.max)) {
    error.value = '专属装备属性超出资料范围。'
    return
  }
  if (model.value.artifact?.id === 'custom' && (!model.value.customArtifact?.name.trim() || !artifact.value)) {
    error.value = '请选择自定义神器模板并填写名称。'
    return
  }
  emit('apply', model.value)
}
</script>

<style scoped>
.build-edit { display: grid; gap: 10px; }
.build-header, .equip-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: end; }
.build-header { align-items: center; justify-content: space-between; }
.build-edit details > summary { cursor: pointer; padding: 8px 0; }
.build-edit details > :not(summary) { margin-top: 7px; }
.set-list { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; max-height: 310px; overflow: auto; }
</style>

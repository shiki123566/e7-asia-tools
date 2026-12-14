<!-- 使用范围：伤害计算的面板录入弹层。功能：编辑游戏读数，并标记录入时已装备的神器。 -->
<template>
  <form class="panel-editor" @submit.prevent="apply">
    <div class="panel-inputs">
      <label v-for="field in PANEL_FIELDS" :key="field.key" class="input-label">
        {{ field.label }}{{ field.unit ? ' %' : '' }}
        <input v-model="values[field.key]" type="number" min="0" :max="field.key === 'criticalRate' ? 100 : 10000000" step="any" required>
      </label>
    </div>
    <label v-if="artifact" class="check-row">
      <input v-model="includesArtifact" type="checkbox">
      <span>读数已包含 {{ artifact.name }} +{{ level }}</span>
    </label>
    <label v-if="innateRate" class="check-row">
      <input v-model="includesInnate" type="checkbox">
      <span>读数已包含当前 S2 常驻攻击加成</span>
    </label>
    <label v-if="gearBonus && Object.keys(gearBonus).length" class="check-row">
      <input v-model="includesGear" type="checkbox">
      <span>读数已包含当前套装和专属装备属性</span>
    </label>
    <p v-if="artifact || innateRate || gearBonus" class="muted">已计入的加成会在还原底板时扣回，再按当前配装重算。</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <button class="button-primary" type="submit">应用面板</button>
  </form>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { PANEL_FIELDS } from '../../domain/constants'
import { capturePanel, getInnateAttackRate, isValidPanel } from '../../domain/loadout'
import type { Artifact, Loadout, Panel, PanelSnapshot } from '../../domain/types'

interface Props { loadout: Loadout; panel: Panel; artifact?: Artifact; dataVersion: string; gearBonus?: Partial<Panel> }

// 录入弹层独立保存字段，取消时丢弃本次录入。
const { loadout, panel, artifact, dataVersion, gearBonus } = defineProps<Props>()
const emit = defineEmits<{ apply: [snapshot: PanelSnapshot] }>()
const values = ref<Panel>({ ...panel })
const level = loadout.artifact?.level ?? 0
const includesArtifact = ref(Boolean(artifact))
const innateRate = getInnateAttackRate(loadout.heroId, loadout.skillRanks)
const includesInnate = ref(Boolean(innateRate))
const includesGear = ref(Boolean(gearBonus))
const error = ref('')

// 提交前保证可以从读数中扣出录入时的神器属性。
function apply() {
  if (!isValidPanel(values.value)) {
    error.value = '请填写有效的游戏面板数值'
    return
  }
  const snapshot = capturePanel(
    values.value, includesArtifact.value ? loadout.artifact : null,
    artifact, loadout.skillRanks, dataVersion, includesInnate.value ? innateRate : 0, includesGear.value ? gearBonus : undefined,
  )
  if (!snapshot) {
    error.value = '扣除已包含的属性后，攻击或生命读数无效。请检查录入值和已勾选的加成。'
    return
  }
  emit('apply', snapshot)
}
</script>

<style scoped>
.panel-editor { display: grid; gap: 14px; }
.panel-inputs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.panel-editor p { margin: 0; font-size: 13px; line-height: 1.5; }
</style>

<!-- 使用范围：伤害计算和战斗模拟配装。功能：设置自定义 Buff 与神器触发规则。 -->
<template>
  <div class="effect-list">
    <details v-for="(rule, index) in rules" :key="rule.id" :open="index === rules.length - 1">
      <summary>{{ rule.label }} · {{ EFFECT_NAMES[rule.kind] }}</summary>
      <label class="check-row"><input type="checkbox" :checked="rule.enabled !== false" @change="change(index, 'enabled', ($event.target as HTMLInputElement).checked)">启用效果</label>
      <div class="effect-fields">
        <label class="input-label">效果名称<input :value="rule.label" maxlength="40" @input="change(index, 'label', input($event))"></label>
        <label class="input-label">效果<select :value="rule.kind" @change="change(index, 'kind', input($event) as EffectRule['kind'])"><option v-for="(label, key) in EFFECT_NAMES" :key="key" :value="key">{{ label }}</option></select></label>
        <label class="input-label">数值或百分比<input :value="rule.value" type="number" step="any" min="-100" max="1000" @change="change(index, 'value', number($event, -100, 1000))"></label>
        <label class="input-label">触发时点<select :value="rule.trigger" @change="change(index, 'trigger', input($event) as EffectRule['trigger'])"><option v-for="(label, key) in TRIGGER_NAMES" :key="key" :value="key">{{ label }}</option></select></label>
        <label class="input-label">受益对象<select :value="rule.target" @change="change(index, 'target', input($event) as EffectRule['target'])"><option v-for="(label, key) in TARGET_NAMES" :key="key" :value="key">{{ label }}</option></select></label>
        <label class="input-label">触发条件<select :value="rule.condition" @change="change(index, 'condition', input($event) as EffectRule['condition'])"><option v-for="(label, key) in CONDITION_NAMES" :key="key" :value="key">{{ label }}</option></select></label>
        <label class="input-label">触发率 %<input :value="rule.chance" type="number" min="0" max="100" @change="change(index, 'chance', number($event, 0, 100))"></label>
        <label class="input-label">持续回合（0 为常驻）<input :value="rule.turns" type="number" min="0" max="99" @change="change(index, 'turns', Math.trunc(number($event, 0, 99)))"></label>
        <label class="input-label">最大叠层<input :value="rule.stacks ?? 1" type="number" min="1" max="20" @change="change(index, 'stacks', Math.trunc(number($event, 1, 20)))"></label>
        <label class="input-label">限定技能<select :value="rule.skill ?? ''" @change="changeSkill(index, $event)"><option value="">任意</option><option value="s1">S1</option><option value="s2">S2</option><option value="s3">S3</option></select></label>
      </div>
      <button class="button-secondary" type="button" @click="emit('change', rules.filter((_, position) => position !== index))">移除此规则</button>
    </details>
    <button class="button-secondary" type="button" @click="add">添加效果</button>
  </div>
</template>

<script setup lang="ts">
import { CONDITION_NAMES, EFFECT_NAMES, TARGET_NAMES, TRIGGER_NAMES, createRule, type EffectRule } from '../../domain/effects'
import { SKILL_SLOTS } from '../../domain/constants'

interface Props { rules: EffectRule[]; defaultTrigger?: EffectRule['trigger']; defaultTarget?: EffectRule['target'] }
const { rules, defaultTrigger = 'opening', defaultTarget = 'actor' } = defineProps<Props>()
const emit = defineEmits<{ change: [rules: EffectRule[]] }>()

function input(event: Event) { return (event.target as HTMLInputElement).value }
function number(event: Event, min: number, max: number) { return Math.max(min, Math.min(max, Number(input(event)) || 0)) }
function change<K extends keyof EffectRule>(index: number, key: K, value: EffectRule[K]) {
  emit('change', rules.map((rule, position) => position === index ? { ...rule, [key]: value } : rule))
}
function changeSkill(index: number, event: Event) {
  change(index, 'skill', SKILL_SLOTS.find((slot) => slot === input(event)))
}
function add() {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-')
  emit('change', [...rules, createRule(id, { trigger: defaultTrigger, target: defaultTarget })])
}
</script>

<style scoped>
.effect-list { display: grid; gap: 8px; }
.effect-list details { border: 1px solid var(--line); padding: 9px; border-radius: 9px; }
.effect-list summary { cursor: pointer; }
.effect-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 8px 0; }
</style>

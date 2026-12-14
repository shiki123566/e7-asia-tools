<!-- 使用范围：战斗模拟中及结束后的时间轴。功能：显示关联动作、属性变化和每段伤害。 -->
<template>
  <section class="surface content-pad history">
    <div class="section-title"><h2>战斗时间轴</h2><span>{{ entries.length }} 条</span></div>
    <button v-if="entries.length > limit" class="button-secondary" type="button" @click="limit += 60">显示更早记录</button>
    <ol>
      <li v-for="entry in entries.slice(-limit)" :key="entry.id" :class="[entry.type, entry.side]">
        <div class="entry-label">
          <span class="entry-index">{{ entry.turn }}.{{ entry.id }}</span>
          <span v-if="entry.side" class="side-label">{{ entry.side === 'ally' ? '我方' : '敌方' }}</span>
          <strong>{{ entry.label }}</strong><span v-if="entry.targetName"> → {{ entry.targetName }}</span>
          <span v-if="entry.damage" class="entry-total">理论 {{ format(entry.damage.theoretical) }}</span>
        </div>
        <p v-if="entry.details">{{ entry.details }}</p>
        <p v-if="entry.before !== undefined && entry.after !== undefined">{{ entry.damage ? '生命 ' : '' }}{{ format(entry.before) }} → {{ format(entry.after) }}</p>
        <details v-if="entry.damage">
          <summary>计算明细 · 屏障 {{ format(entry.damage.barrierAbsorbed) }} / 扣血 {{ format(entry.damage.hpLost ?? 0) }}</summary>
          <dl>
            <div v-if="entry.parent"><dt>关联动作</dt><dd>#{{ entry.parent }}</dd></div>
            <div v-for="(step, index) in entry.damage.steps" :key="index"><dt>{{ step.label }}</dt><dd>{{ format(step.value) }}</dd></div>
          </dl>
        </details>
        <small v-else-if="entry.parent">关联动作 #{{ entry.parent }}</small>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { TimelineEntry } from '../../domain/battleTypes'

const { entries } = defineProps<{ entries: TimelineEntry[] }>()
const limit = ref(60)
const formatter = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 })
function format(value: number) { return formatter.format(value) }
</script>

<style scoped>
.section-title { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.section-title h2 { font-size: 17px; margin: 0 0 6px; }
.section-title span { color: var(--muted); font-size: 13px; }
.history ol { list-style: none; margin: 10px 0 0; padding: 0; }
.history li { border-top: 1px solid var(--line); padding: 8px 3px; }
.history li.round { background: var(--surface-soft); padding-inline: 8px; }
.entry-label { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; font-size: 14px; }
.entry-index, .side-label, .history li p, .history li small, .history dt { color: var(--muted); font-size: 12px; }
.ally .side-label { color: #2458a2; } .enemy .side-label { color: #a1394e; }
.entry-total { font-weight: 750; margin-left: auto; color: var(--accent); }
.history li p { margin: 4px 0 0; }
.history details { margin-top: 5px; font-size: 13px; }
.history dl { margin: 6px 0 0; }
.history dl div { display: flex; justify-content: space-between; gap: 8px; }
.history dd { margin: 0; font-weight: 650; }
</style>

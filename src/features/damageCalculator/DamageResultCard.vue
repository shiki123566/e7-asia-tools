<!-- 使用范围：单次伤害结算。功能：显示理论伤害、屏障与扣血，并展开结算明细。 -->
<template>
  <section class="result-card" aria-live="polite">
    <h2>理论伤害</h2>
    <template v-if="result">
      <p class="damage-number">{{ format(result.theoretical) }}</p>
      <p class="result-disclaimer">社区公式估算 · 待游戏对照</p>
      <dl class="result-breakdown">
        <div><dt>屏障吸收</dt><dd>{{ format(result.barrierAbsorbed) }}</dd></div>
        <div><dt>实际扣血</dt><dd>{{ result.hpLost === null ? '待填当前生命' : format(result.hpLost) }}</dd></div>
        <div v-if="result.overkill"><dt>超出当前生命</dt><dd>{{ format(result.overkill) }}</dd></div>
      </dl>
      <details class="damage-details">
        <summary>展开伤害明细</summary>
        <dl>
          <div v-for="step in result.steps" :key="step.label"><dt>{{ step.label }}</dt><dd>{{ format(step.value) }}</dd></div>
        </dl>
      </details>
      <p class="coverage">按当前已录入规则估算，特殊机制与实战数值仍以游戏对照为准。</p>
    </template>
    <p v-else class="result-empty">{{ message }}</p>
  </section>
</template>

<script setup lang="ts">
import type { DamageResult } from '../../domain/combat'

interface Props { result: DamageResult | null; message: string }

// 结果由结算模块提供，组件只处理数字格式和展开状态。
const { result, message } = defineProps<Props>()
const numbers = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 4 })

// 保留明细小数，同时让最终伤害便于比较。
function format(value: number) {
  return numbers.format(value)
}
</script>

<style scoped>
.result-card { background: linear-gradient(155deg, #26355b, #192441); color: #fff; padding: 22px; border-radius: 18px; min-width: 0; }
.result-card h2 { margin: 0; font-size: 15px; font-weight: 550; color: #d9e1f3; }
.damage-number { margin: 6px 0 2px; font-size: clamp(42px, 8vw, 60px); font-weight: 750; letter-spacing: -.055em; line-height: 1.05; font-variant-numeric: tabular-nums; }
.result-disclaimer, .coverage, .result-empty { font-size: 13px; color: #d4ddf3; line-height: 1.5; }
.result-disclaimer { margin: 8px 0 16px; }
.result-card dl { margin: 0; }
.result-card dl div { display: flex; justify-content: space-between; gap: 9px; padding: 7px 0; }
.result-card dd { margin: 0; white-space: nowrap; font-weight: 650; font-variant-numeric: tabular-nums; }
.result-card dt { color: #e2e9fa; }
.result-breakdown { border-top: 1px solid #ffffff30; border-bottom: 1px solid #ffffff30; font-size: 13px; }
.damage-details { margin-top: 12px; font-size: 13px; }
.damage-details summary { width: fit-content; cursor: pointer; }
.damage-details dl { margin-top: 7px; }
.coverage { margin-bottom: 0; }
</style>

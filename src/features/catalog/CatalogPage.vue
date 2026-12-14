<!-- 使用范围：离线图鉴路由。功能：搜索英雄、神器并查看对应的面板、技能和成长资料。 -->
<template>
  <div v-if="data">
    <div class="page-title">
      <h1>图鉴</h1>
      <p>离线资料 · {{ data.dataVersion }}</p>
    </div>
    <div class="catalog-layout">
      <section class="surface">
        <div class="catalog-toggle" aria-label="资料类型">
          <button type="button" :aria-pressed="mode === 'hero'" @click="setMode('hero')">英雄</button>
          <button type="button" :aria-pressed="mode === 'artifact'" @click="setMode('artifact')">神器</button>
        </div>
        <EntityList :key="mode" :items="mode === 'hero' ? data.heroes : data.artifacts" :artifacts="mode === 'artifact'" @select="openDetails" />
      </section>
      <section v-if="hero || artifact" class="surface content-pad catalog-detail">
        <div class="detail-header">
          <GamePortrait class="detail-portrait" :name="hero?.name ?? artifact?.name ?? ''"
            :file-name="hero?.portrait ?? artifact?.portrait" :kind="mode" eager />
          <div>
            <h2>{{ hero?.name ?? artifact?.name }}</h2>
            <p class="muted">{{ JOB_NAMES[hero?.job ?? artifact?.job ?? 'common'] }} · {{ hero?.rarity ?? artifact?.rarity }} 星</p>
          </div>
        </div>
        <LazyArtwork v-if="hero?.artwork || artifact?.artwork" :key="hero?.id ?? artifact?.id"
          :url="hero?.artwork ?? artifact?.artwork ?? ''" :name="hero?.name ?? artifact?.name ?? ''" />
        <template v-if="hero">
          <div class="stat-grid">
            <div v-for="field in PANEL_FIELDS" :key="field.key"><span>{{ field.label }}</span><strong>{{ hero.stats[field.key] }}{{ field.unit }}</strong></div>
          </div>
          <HeroSkillDetails :hero="hero" />
        </template>
        <template v-else-if="artifact">
          <label class="input-label">
            强化等级
            <select v-model.number="level" aria-label="强化等级"><option v-for="step in 31" :key="step" :value="step - 1">+{{ step - 1 }}</option></select>
          </label>
          <div v-if="bonus" class="stat-grid"><div><span>攻击</span><strong>+{{ bonus.attack }}</strong></div><div><span>生命</span><strong>+{{ bonus.health }}</strong></div></div>
          <article class="detail-block"><h3>神器技能</h3><p>{{ artifact.description || '技能说明待核对' }}</p>
            <p v-if="artifactCoverage.scope === 'settlement'" class="muted">关卡结算效果 · 适用于经验或亲密度奖励。</p>
            <p v-else-if="artifactCoverage.pending" class="muted">待核对 · {{ artifactCoverage.pending }}</p>
            <p v-else-if="artifactCoverage.scope === 'battle'" class="muted">已接入模拟 · 数值与时序待游戏对照</p>
            <details v-if="artifactCoverage.rules.length">
              <summary>查看当前等级的结算规则</summary>
              <ul>
                <li v-for="rule in artifactCoverage.rules" :key="rule.id">
                  {{ TRIGGER_NAMES[rule.trigger] }} · {{ TARGET_NAMES[rule.target] }} · {{ EFFECT_NAMES[rule.kind] }}
                  {{ rule.chance < 100 ? ' · 触发率 ' + rule.chance + '%' : '' }}
                </li>
              </ul>
            </details>
          </article>
        </template>
      </section>
      <p v-else class="surface content-pad muted selection-empty">选择{{ mode === 'hero' ? '英雄' : '神器' }}查看详情。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { JOB_NAMES, PANEL_FIELDS } from '../../domain/constants'
import { getArtifactBonus } from '../../domain/loadout'
import { artifactTextRules } from '../../domain/artifactEffects'
import { EFFECT_NAMES, TARGET_NAMES, TRIGGER_NAMES } from '../../domain/effects'
import { useCatalog } from './catalogStore'
import EntityList from './EntityList.vue'
import GamePortrait from './GamePortrait.vue'
import HeroSkillDetails from './HeroSkillDetails.vue'
import LazyArtwork from './LazyArtwork.vue'

// 图鉴在两种对象之间切换时重置选择。
const { data, bundledData } = storeToRefs(useCatalog())
const mode = ref<'hero' | 'artifact'>('hero')
const selectedId = ref('')
const level = ref(0)
// 较旧的活动包仍保留自己的结算数据，这里只补齐图鉴的空字段。
const hero = computed(() => {
  if (mode.value !== 'hero') return undefined
  const current = data.value?.heroes.find((item) => item.id === selectedId.value)
  const bundled = bundledData.value?.heroes.find((item) => item.id === selectedId.value)
  if (!current || !bundled || current === bundled) return current
  return {
    ...current, portrait: current.portrait ?? bundled.portrait, artwork: current.artwork ?? bundled.artwork,
    monster: current.monster ?? bundled.monster, equipment: current.equipment ?? bundled.equipment,
    skills: current.skills.some((skill) => skill.description)
      ? current.skills.map((skill) => skill.description ? skill : bundled.skills.find((entry) => entry.slot === skill.slot) ?? skill)
      : bundled.skills.length ? bundled.skills : current.skills,
  }
})
const artifact = computed(() => {
  if (mode.value !== 'artifact') return undefined
  const current = data.value?.artifacts.find((item) => item.id === selectedId.value)
  const bundled = bundledData.value?.artifacts.find((item) => item.id === selectedId.value)
  return current && bundled && current !== bundled ? {
    ...current, portrait: current.portrait ?? bundled.portrait, artwork: current.artwork ?? bundled.artwork,
    description: current.description || bundled.description,
  } : current
})
const artifactCoverage = computed(() => artifactTextRules(artifact.value, level.value))
const bonus = computed(() => artifact.value ? getArtifactBonus(artifact.value, level.value) : null)

// 关闭旧对象详情并返回当前类别的筛选区域。
function setMode(next: 'hero' | 'artifact') {
  if (mode.value === next) return
  mode.value = next
  selectedId.value = ''
}

// 窄屏选中条目后跳到实际显示的详情。
async function openDetails(id: string) {
  selectedId.value = id
  level.value = 0
  await nextTick()
  if (window.matchMedia('(max-width: 750px)').matches) document.querySelector('.catalog-detail')?.scrollIntoView({ block: 'start' })
}
</script>

<style scoped>
.catalog-layout { display: grid; grid-template-columns: minmax(265px, 360px) minmax(0, 1fr); align-items: start; gap: 18px; }
.catalog-toggle { display: flex; gap: 8px; padding: 12px 14px 0; }
.catalog-toggle button { flex: 1; min-height: 40px; border-radius: 9px; border: 1px solid var(--line); background: white; cursor: pointer; }
.catalog-toggle button[aria-pressed=true] { border-color: var(--accent); background: var(--surface-soft); color: var(--accent); font-weight: 700; }
.catalog-detail { scroll-margin-top: 20px; }
.detail-header { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
.detail-header h2, .detail-header p { margin: 0; }
.detail-portrait { width: 64px; height: 64px; border-radius: 12px; }
.selection-empty { margin: 0; }
.detail-block { padding-top: 12px; margin-top: 14px; border-top: 1px solid var(--line); }
.detail-block p { white-space: pre-line; line-height: 1.6; }
.detail-block h3 { margin: 0 0 6px; font-size: 15px; }
.detail-block ul { padding-left: 18px; margin: 8px 0; color: var(--muted); }
@media (max-width: 750px) { .catalog-layout { display: grid; grid-template-columns: 1fr; } }
</style>

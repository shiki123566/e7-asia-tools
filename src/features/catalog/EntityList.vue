<!-- 使用范围：资料页和角色、神器选择弹层。功能：按名称、别名和职业筛选本地目录。 -->
<template>
  <div class="entity-list">
    <van-search v-model="query" shape="round" placeholder="搜索正式名或别名" />
    <div class="filters">
      <label v-if="!fixedJob" class="filter-select">
        <span>职业</span>
        <select v-model="job">
          <option value="">全部职业</option>
          <option v-for="(label, key) in jobNames" :key="key" :value="key">{{ label }}</option>
        </select>
      </label>
      <span v-else>{{ JOB_NAMES[fixedJob] }}{{ artifacts ? ' · 含通用' : '' }}</span>
      <span>{{ matches.length }} 条</span>
    </div>
    <p v-if="!matches.length" class="list-empty">没有匹配结果</p>
    <div v-else class="items">
      <button v-for="item in matches.slice(0, limit)" :key="item.id" class="entity-row" type="button" @click="emit('select', item.id)">
        <GamePortrait :name="item.name" :kind="artifacts ? 'artifact' : 'hero'" :file-name="item.portrait ?? bundledPortraits.get(item.id)" />
        <span class="entity-copy">
          <strong>{{ item.name }}</strong>
          <small>{{ JOB_NAMES[item.job] ?? item.job }} · {{ item.rarity }} 星<span v-if="'element' in item"> · {{ ELEMENT_NAMES[item.element] ?? item.element }}</span></small>
        </span>
        <span aria-hidden="true" class="entity-arrow">›</span>
      </button>
      <button v-if="matches.length > limit" class="button-secondary more" type="button" @click="limit += 40">显示更多</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Search as VanSearch } from 'vant'
import { ELEMENT_NAMES, JOB_NAMES } from '../../domain/constants'
import type { Artifact, Hero } from '../../domain/types'
import { searchEntries, useCatalog } from './catalogStore'
import GamePortrait from './GamePortrait.vue'

interface Props { items: Array<Hero | Artifact>; artifacts?: boolean; fixedJob?: string }

// 计算页锁定神器职业，图鉴允许查看所有职业。
const { items, artifacts = false, fixedJob = '' } = defineProps<Props>()
const emit = defineEmits<{ select: [id: string] }>()
const query = ref('')
const job = ref('')
// 每次最多追加 40 个条目，避免一次渲染整个目录。
const limit = ref(40)
// 英雄列表隐藏通用职业，神器列表保留该选项。
const jobNames = computed(() => Object.fromEntries(Object.entries(JOB_NAMES).filter(([key]) => artifacts || key !== 'common')))
// 安装的旧资料包可能还没有小图字段，使用随应用分发的同 ID 文件。
const catalog = useCatalog()
const bundledPortraits = computed(() => new Map(
  (artifacts ? catalog.bundledData?.artifacts : catalog.bundledData?.heroes)?.map((item) => [item.id, item.portrait]),
))
const matches = computed(() => searchEntries(items, query.value, fixedJob || job.value, artifacts))
watch([query, job], () => { limit.value = 40 })
</script>

<style scoped>
.filters { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 0 14px 8px; color: var(--muted); font-size: 13px; }
.filter-select { display: flex; align-items: center; gap: 8px; }
.filter-select select { color: var(--ink); background: var(--surface-soft); border: 1px solid var(--line); border-radius: 8px; padding: 4px 8px; }
.entity-list { min-width: 0; }
.items { padding: 0 10px 10px; }
.entity-row { display: flex; width: 100%; text-align: left; align-items: center; gap: 12px; padding: 8px; border: 0; background: transparent; border-radius: 10px; cursor: pointer; }
.entity-row + .entity-row { margin-top: 2px; }
.entity-row:hover { background: var(--surface-soft); }
.entity-copy { display: grid; min-width: 0; gap: 3px; }
.entity-copy small, .entity-arrow, .list-empty { color: var(--muted); }
.entity-arrow { margin-left: auto; font-size: 20px; }
.list-empty { padding: 16px; text-align: center; }
.more { display: block; margin: 8px auto 0; }
</style>

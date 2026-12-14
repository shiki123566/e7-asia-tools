<!-- 使用范围：Android 与浏览器内的应用外壳。功能：在计算器和离线资料之间导航。 -->
<template>
  <header class="app-header">
    <div class="app-header-inner">
      <RouterLink class="brand" :to="{ name: 'damage' }">
        <span class="brand-mark">E7</span>
        <span>亚服工具</span>
      </RouterLink>
      <nav aria-label="主要导航" class="app-nav">
        <RouterLink :to="{ name: 'damage' }">伤害计算</RouterLink>
        <RouterLink :to="{ name: 'battle' }">模拟</RouterLink>
        <RouterLink :to="{ name: 'catalog' }">图鉴</RouterLink>
        <RouterLink :to="{ name: 'redeem' }">兑换</RouterLink>
        <RouterLink :to="{ name: 'data' }">数据</RouterLink>
      </nav>
    </div>
  </header>
  <main class="app-content">
    <RouterView v-if="catalog.status === 'ready'" />
    <section v-else class="page-message" aria-live="polite">
      <template v-if="catalog.status === 'error'">
        <p>内置资料读取失败</p>
        <button class="button-primary" type="button" @click="catalog.load()">重试</button>
      </template>
      <p v-else>正在读取英雄和神器资料…</p>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { useCatalog } from './features/catalog/catalogStore'

// 先完成资料加载，再挂载需要稳定 ID 的业务页面。
const catalog = useCatalog()
onMounted(() => catalog.load())
</script>

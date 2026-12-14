<!-- 使用范围：图鉴、选择器和角色卡。功能：显示随应用分发的小图，缺图或加载失败时保留名称标识。 -->
<template>
  <span class="game-portrait" :class="{ 'is-artifact': kind === 'artifact' }" aria-hidden="true">
    <img v-if="source && failedSource !== source" :key="source" :src="source" alt="" :loading="eager ? 'eager' : 'lazy'" @error="failedSource = source">
    <span v-else class="portrait-fallback" :title="name ? name + '的小图暂时不可用' : undefined">{{ name.slice(0, 1) }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { gameDataUrl } from './catalogStore'

interface Props { name: string; fileName?: string; kind?: 'hero' | 'artifact'; eager?: boolean }

// 图片只从本地资料资源目录读取，切换条目后能尝试新的文件。
const { name, fileName, kind = 'hero', eager = false } = defineProps<Props>()
const source = computed(() => fileName ? gameDataUrl + 'portraits/' + fileName : '')
const failedSource = ref('')
</script>

<style scoped>
.game-portrait { display: grid; place-items: center; width: 44px; height: 44px; flex: 0 0 auto; overflow: hidden; border-radius: 9px; background: var(--surface-soft); color: var(--accent); }
.game-portrait img { width: 100%; height: 100%; object-fit: cover; }
.game-portrait.is-artifact img { object-fit: contain; }
.portrait-fallback { font-weight: 700; }
</style>

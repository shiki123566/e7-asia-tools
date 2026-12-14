<!-- 使用范围：英雄与神器图鉴详情。功能：点按加载大图并复用独立图片缓存。 -->
<template>
  <div class="artwork">
    <button type="button" class="button-secondary" :disabled="loading" @click="open">{{ loading ? '正在加载…' : image ? '收起大图' : '查看大图' }}</button>
    <img v-if="image" :src="image" :alt="name">
    <p v-if="error" class="form-error" role="status">{{ error }}</p>
  </div>
</template>
<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { loadArtwork } from '../../storage/artwork'

const { url, name } = defineProps<{ url: string; name: string }>()
const image = ref('')
const loading = ref(false)
const error = ref('')
let controller: AbortController | undefined
function release() { if (image.value) { URL.revokeObjectURL(image.value); image.value = '' } }
async function open() {
  if (image.value) { release(); return }
  controller = new AbortController()
  loading.value = true; error.value = ''
  try {
    const blob = await loadArtwork(url, controller.signal)
    if (!controller.signal.aborted) image.value = URL.createObjectURL(blob)
  } catch {
    if (!controller.signal.aborted) error.value = '大图暂时不可用，可继续查看本地资料。'
  } finally { loading.value = false }
}
onUnmounted(() => { controller?.abort(); release() })
</script>
<style scoped>
.artwork { display: grid; gap: 8px; margin: 10px 0; justify-items: start; }
.artwork img { max-width: 100%; max-height: 400px; object-fit: contain; }
</style>

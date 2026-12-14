<!-- 使用范围：数据版本设置。功能：校验并安装已审核的数据包、回滚和清理图片缓存。 -->
<template>
  <div class="data-page">
    <div class="page-title"><h1>数据版本</h1><p>本地资料与结算规则</p></div>
    <section class="surface content-pad">
      <h2>当前版本</h2>
      <dl>
        <div><dt>资料</dt><dd>{{ catalog.data?.dataVersion }}</dd></div>
        <div><dt>规则</dt><dd>{{ catalog.data?.rulesVersion }}</dd></div>
        <div><dt>可回滚版本</dt><dd>{{ catalog.previous?.dataVersion ?? '暂无' }}</dd></div>
      </dl>
      <p class="muted">已开始的战斗会继续使用开场时固定的数据规则。</p>
      <div class="actions">
        <button class="button-secondary" type="button" :disabled="busy || !catalog.previous" @click="rollback">回滚到上一版</button>
        <button class="button-secondary" type="button" :disabled="busy" @click="clearImages">清理大图缓存</button>
      </div>
    </section>
    <section class="surface content-pad">
      <h2>安装已审核的数据包</h2>
      <form class="update-form" @submit.prevent="updateOnline">
        <label class="input-label">HTTPS 版本清单地址<input v-model.trim="url" type="url" placeholder="https://…/manifest.json" required></label>
        <button class="button-primary" type="submit" :disabled="busy || !url">下载并安装</button>
      </form>
      <details>
        <summary>从本地文件安装</summary>
        <div class="update-form">
          <label class="input-label">版本清单 JSON<input type="file" accept=".json,application/json" @change="manifestFile = getFile($event)"></label>
          <label class="input-label">数据包 JSON<input type="file" accept=".json,application/json" @change="packageFile = getFile($event)"></label>
          <button class="button-secondary" type="button" :disabled="busy || !manifestFile || !packageFile" @click="updateLocal">校验并安装</button>
        </div>
      </details>
      <p v-if="status" :class="failed ? 'form-error' : 'muted'" role="status">{{ status }}</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { useCatalog } from './catalogStore'
import { downloadPackage, readManifest, verifyPackage } from './catalogUpdate'
import { clearArtwork } from '../../storage/artwork'

const catalog = useCatalog()
const url = ref(catalog.manifestUrl)
const busy = ref(false)
const status = ref('')
const failed = ref(false)
const manifestFile = shallowRef<File>()
const packageFile = shallowRef<File>()

function getFile(event: Event) { return (event.target as HTMLInputElement).files?.[0] }
async function run(operation: () => Promise<string>) {
  if (busy.value) return
  busy.value = true; failed.value = false; status.value = '处理中…'
  try { status.value = await operation() }
  catch (error) { failed.value = true; status.value = error instanceof Error ? error.message : '操作失败，继续使用当前资料' }
  finally { busy.value = false }
}
function updateOnline() {
  return run(async () => {
    const pack = await downloadPackage(url.value)
    await catalog.install(pack, url.value)
    return '已校验并安装 ' + pack.dataVersion
  })
}
function updateLocal() {
  return run(async () => {
    const manifest = manifestFile.value, pack = packageFile.value
    if (!manifest || !pack || manifest.size > 65536 || pack.size > 12 * 1024 * 1024) throw new Error('请选择有效大小的清单与数据包')
    const installed = await verifyPackage(await pack.arrayBuffer(), await readManifest(new Response(await manifest.text())))
    await catalog.install(installed)
    return '已校验并安装 ' + installed.dataVersion
  })
}
function rollback() { return run(async () => { await catalog.rollback(); return '已恢复 ' + catalog.data?.dataVersion }) }
function clearImages() { return run(async () => { await clearArtwork(); return '已清理大图缓存' }) }
</script>

<style scoped>
.data-page { max-width: 730px; }
.data-page section { margin-bottom: 12px; }
.data-page h2 { margin: 0 0 8px; font-size: 17px; }
.data-page dl div { display: flex; justify-content: space-between; gap: 12px; margin: 6px 0; }
.data-page dd { margin: 0; overflow-wrap: anywhere; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; }
.update-form { display: grid; gap: 9px; margin: 9px 0; }
</style>

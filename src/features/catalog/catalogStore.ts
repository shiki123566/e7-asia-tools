import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { Artifact, Catalog, Hero } from '../../domain/types'
import { readRecord, writeRecord } from '../../storage/database'
import { validateCatalog, type SavedCatalogs } from './catalogUpdate'

// 内置 JSON 与图片在 Vite 和 Capacitor 中使用同一个相对目录。
export const gameDataUrl = import.meta.env.BASE_URL + 'gameData/'

// 资料列表和计算页共用当前已加载的数据版本。
export const useCatalog = defineStore('catalog', () => {
  // 整个版本一次加载，资料只读。
  const data = shallowRef<Catalog>()
  const bundledData = shallowRef<Catalog>()
  const previous = shallowRef<Catalog>()
  const manifestUrl = ref('')
  // 记录启动状态，失败时保持可重试。
  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')

  // 读取应用内置数据，避免重复加载同一版本。
  async function load() {
    if (status.value === 'loading' || status.value === 'ready') return
    status.value = 'loading'
    try {
      const [stored, bundled] = await Promise.all([
        readRecord<SavedCatalogs>('catalogVersions').catch(() => undefined),
        fetch(gameDataUrl + 'catalog.json').then(async (response) => response.ok ? response.json() : undefined).catch(() => undefined),
      ])
      if (validateCatalog(bundled)) bundledData.value = bundled
      if (stored && validateCatalog(stored.current)) {
        data.value = stored.current
        previous.value = validateCatalog(stored.previous) ? stored.previous : undefined
        manifestUrl.value = stored.manifestUrl ?? ''
        status.value = 'ready'
        return
      }
      // 保留内置资料作为缺失展示字段的补充来源。
      if (!bundledData.value) throw new Error('资料包格式无效')
      data.value = bundledData.value
      status.value = 'ready'
    } catch {
      status.value = 'error'
    }
  }

  // 先持久化当前和上一版，再切换界面的版本。
  async function install(next: Catalog, address = manifestUrl.value) {
    const current = data.value
    if (!current) throw new Error('没有可用版本，暂时无法切换')
    if (current.dataVersion === next.dataVersion && current.rulesVersion === next.rulesVersion) {
      throw new Error('这个版本已在使用，请发布不同版本号的数据包')
    }
    await writeRecord<SavedCatalogs>('catalogVersions', { current: next, previous: current, manifestUrl: address })
    previous.value = current
    data.value = next
    manifestUrl.value = address
  }
  async function rollback() {
    const prior = previous.value
    if (!prior) throw new Error('暂无可回滚版本')
    await install(prior)
  }
  return { data, bundledData, previous, manifestUrl, status, load, install, rollback }
})

// 将大小写、全角文字和常见分隔符归一，保留原名作为显示值。
function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/[\s'’·,，._\-]+/g, '')
}

// 搜索正式名和别名，完全匹配候选置顶。
export function searchEntries<T extends Hero | Artifact>(items: T[], query: string, job: string, includeCommon: boolean): T[] {
  // 空搜索仅套用职业过滤。
  const keyword = normalize(query.trim())
  const exact: T[] = []
  const partial: T[] = []
  for (const item of items) {
    if (job && item.job !== job && !(includeCommon && item.job === 'common')) continue
    if (!keyword) {
      partial.push(item)
      continue
    }
    // 多个对象共用别名时保留所有候选。
    const names = [item.name, ...item.aliases].map(normalize)
    if (names.includes(keyword)) exact.push(item)
    else if (names.some((name) => name.includes(keyword))) partial.push(item)
  }
  return [...exact, ...partial]
}

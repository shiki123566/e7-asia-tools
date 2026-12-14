import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { CalculatorDraft, Preset } from '../../domain/types'
import { readLocalState, writeLocalState } from '../../storage/database'

// 页面切换保留当前草稿，命名预设仅在主动保存时更新。
export const usePresets = defineStore('presets', () => {
  const presets = shallowRef<Preset[]>([])
  const draft = shallowRef<CalculatorDraft | null>(null)
  const ready = ref(false)
  const error = ref('')
  // 连续换装按操作顺序写入，避免慢写覆盖新状态。
  let writes: Promise<void> = Promise.resolve()

  // 初始化失败时暂存数据仍可操作，主动保存会重试。
  async function restore() {
    if (ready.value) return
    try {
      const state = await readLocalState()
      presets.value = state.presets
      draft.value = state.draft
    } catch {
      error.value = '暂时无法恢复本地预设'
    } finally {
      ready.value = true
    }
  }

  // 草稿与预设是纯数据，快照必须在加入异步队列前复制。
  function enqueue(nextPresets: Preset[], nextDraft: CalculatorDraft): Promise<void> {
    const record: import('../../storage/database').LocalState = JSON.parse(JSON.stringify({ presets: nextPresets, draft: nextDraft }))
    const task = writes.then(() => writeLocalState(record))
    writes = task.catch(() => { error.value = '本地保存失败，修改仍在当前页面' })
    return task
  }

  // 更新会话并保存最近状态，保留命名预设。
  function setDraft(next: CalculatorDraft) {
    draft.value = next
    enqueue(presets.value, next).then(() => { error.value = '' }, () => {})
  }

  // 新建或覆盖指定预设，成功后才更新当前预设标识。
  async function savePreset(name: string, existingId?: string) {
    if (!draft.value) return
    const id = existingId ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join('')
    const saved: Preset = { id, name, loadout: JSON.parse(JSON.stringify(draft.value.loadout)) }
    const updated = [...presets.value.filter((item) => item.id !== id), saved]
    const next = { ...draft.value, presetId: id }
    await enqueue(updated, next)
    presets.value = updated
    draft.value = next
    error.value = ''
  }

  return { presets, draft, ready, error, restore, setDraft, savePreset }
})

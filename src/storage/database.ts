import type { CalculatorDraft, Preset } from '../domain/types'

// 一个事务保存预设与最近会话状态，避免只保存一半。
export interface LocalState {
  presets: Preset[]
  draft: CalculatorDraft | null
}

// 复用同一 WebView 源下的 IndexedDB 连接。
let connection: Promise<IDBDatabase> | undefined

// 首次启动创建存储，打开失败后允许重试。
function openDatabase(): Promise<IDBDatabase> {
  if (connection) return connection
  connection = new Promise<IDBDatabase>((resolve, reject) => {
    // 结构版本独立于游戏资料版本。
    const request = indexedDB.open('e7AsiaTools', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('localState')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        connection = undefined
      }
      resolve(request.result)
    }
  }).catch((error: unknown) => {
    connection = undefined
    throw error
  })
  return connection
}

// 读取应用上次成功提交的状态。
export async function readLocalState(): Promise<LocalState> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction('localState').objectStore('localState').get('calculator')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result ?? { presets: [], draft: null })
  })
}

// 确认 IndexedDB 事务完成后才向 UI 报告保存成功。
export async function writeLocalState(state: LocalState): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('localState', 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
    transaction.objectStore('localState').put(state, 'calculator')
  })
}

// 从本地数据库读取业务记录，业务数据以各自键隔离。
export async function readRecord<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction('localState').objectStore('localState').get(key)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result as T | undefined)
  })
}

// 快照转为普通对象，避免 IndexedDB 遇到 Vue 响应式代理。
export async function writeRecord<T>(key: string, data: T): Promise<void> {
  const snapshot: T = JSON.parse(JSON.stringify(data))
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('localState', 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
    transaction.objectStore('localState').put(snapshot, key)
  })
}

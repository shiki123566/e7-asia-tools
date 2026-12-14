// 大图使用独立缓存，清理时不涉及预设、对战或数据版本。
const CACHE_KEY = 'e7Artwork-v1'

export async function loadArtwork(url: string, signal: AbortSignal): Promise<Blob> {
  const address = new URL(url)
  if (address.protocol !== 'https:' || address.hostname !== 'raw.githubusercontent.com'
    || !/^\/(RexQian\/Fribbels-Epic-7-Optimizer|dandancow874\/epic7-calc-mobile)\//.test(address.pathname)) {
    throw new Error('无法识别图片来源')
  }
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE_KEY).catch(() => null)
  const existing = await cache?.match(address.toString())
  if (existing) return existing.blob()
  const response = await fetch(address, { signal, credentials: 'omit', redirect: 'error' })
  if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/')) throw new Error('大图暂时无法载入')
  if (cache) await cache.put(address.toString(), response.clone()).catch(() => false)
  return response.blob()
}

export async function clearArtwork() {
  if (typeof caches !== 'undefined') await caches.delete(CACHE_KEY)
}

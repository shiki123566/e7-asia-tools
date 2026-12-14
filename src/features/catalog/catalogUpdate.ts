import type { Catalog } from '../../domain/types'
import { EFFECT_NAMES, TARGET_NAMES, TRIGGER_NAMES, CONDITION_NAMES } from '../../domain/effects'

const MAX_PACK_BYTES = 12 * 1024 * 1024

export interface PackManifest {
  schemaVersion: 1
  dataVersion: string
  rulesVersion: string
  sha256: string
  package: string
}

export interface SavedCatalogs {
  current: Catalog
  previous?: Catalog
  manifestUrl?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function number(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) }

function checkVersion(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(value)
}

function validPortrait(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && /^[\w-]+\.png$/.test(value))
}

function namedRecord(value: unknown): value is Record<string, unknown> & { id: string; aliases: string[]; name: string } {
  return isRecord(value) && typeof value.id === 'string' && /^[\w-]{1,80}$/.test(value.id)
    && typeof value.name === 'string' && value.name.length > 0 && validPortrait(value.portrait) && Array.isArray(value.aliases)
    && value.aliases.every((alias) => typeof alias === 'string')
}

function validRoster(list: unknown, validator: (record: Record<string, unknown>) => boolean): boolean {
  if (!Array.isArray(list) || !list.length || list.length > 4000) return false
  const ids = new Set<string>()
  for (const item of list) {
    if (!namedRecord(item) || ids.has(item.id) || !validator(item)) return false
    ids.add(item.id)
  }
  return true
}

function owns(object: object, key: string): boolean { return Object.prototype.hasOwnProperty.call(object, key) }

function combatRules(value: unknown): boolean {
  if (value === undefined) return true
  if (!isRecord(value)) return false
  return Object.values(value).every((list) => Array.isArray(list) && list.length <= 60 && list.every((rule) =>
    isRecord(rule) && typeof rule.id === 'string' && typeof rule.label === 'string'
    && typeof rule.kind === 'string' && owns(EFFECT_NAMES, rule.kind)
    && typeof rule.target === 'string' && owns(TARGET_NAMES, rule.target)
    && typeof rule.trigger === 'string' && owns(TRIGGER_NAMES, rule.trigger)
    && typeof rule.condition === 'string' && owns(CONDITION_NAMES, rule.condition)
    && number(rule.value) && rule.value >= -100 && rule.value <= 1000
    && number(rule.chance) && rule.chance >= 0 && rule.chance <= 100
    && number(rule.turns) && Number.isInteger(rule.turns) && rule.turns >= 0 && rule.turns <= 99))
}

export function validateCatalog(value: unknown): value is Catalog {
  if (!isRecord(value) || value.schemaVersion !== 1 || !checkVersion(value.dataVersion) || !checkVersion(value.rulesVersion)
    || !Array.isArray(value.sources) || !value.sources.every((item) => typeof item === 'string')
    || !combatRules(value.heroRules) || !combatRules(value.artifactRules)) return false
  return validRoster(value.heroes, (item) => {
    if (!isRecord(item.stats) || typeof item.job !== 'string' || typeof item.element !== 'string' || !number(item.rarity)) return false
    const stats = item.stats
    if (!['attack', 'health', 'defense', 'speed', 'criticalRate', 'criticalDamage', 'effectiveness', 'resistance']
      .every((key) => number(stats[key]) && Number(stats[key]) >= 0)) return false
    return Array.isArray(item.skills) && item.skills.length <= 3 && item.skills.every((skill) => isRecord(skill)
      && typeof skill.slot === 'string' && ['s1', 's2', 's3'].includes(skill.slot)
      && typeof skill.name === 'string' && typeof skill.description === 'string' && Array.isArray(skill.ranks)
      && skill.ranks.every((rank) => typeof rank === 'string')
      && [skill.rate, skill.pow, skill.cooldown, skill.soulCost, skill.soulGain].every((amount) => amount === undefined || (number(amount) && amount >= 0))
      && (skill.targeting === undefined || ['enemy', 'enemies', 'self', 'ally', 'allies', 'fallen'].includes(String(skill.targeting))))
  }) && validRoster(value.artifacts, (item) =>
    typeof item.job === 'string' && number(item.rarity) && [item.attack, item.health].every((stats) => Array.isArray(stats)
      && stats.length === 2 && stats.every((stat) => number(stat) && stat >= 0)))
}

export async function readManifest(response: Response): Promise<PackManifest> {
  if (!response.ok) throw new Error('版本清单下载失败')
  const manifest: unknown = await response.json()
  if (!isRecord(manifest) || manifest.schemaVersion !== 1 || !checkVersion(manifest.dataVersion)
    || !checkVersion(manifest.rulesVersion) || typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(manifest.sha256)
    || typeof manifest.package !== 'string') throw new Error('版本清单无效')
  return manifest as unknown as PackManifest
}

export async function verifyPackage(bytes: ArrayBuffer, manifest: PackManifest): Promise<Catalog> {
  if (!bytes.byteLength || bytes.byteLength > MAX_PACK_BYTES) throw new Error('数据包大小不符合要求')
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hash = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('')
  if (hash !== manifest.sha256.toLowerCase()) throw new Error('数据包校验失败，当前版本继续使用')
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes))
  if (!validateCatalog(value) || value.dataVersion !== manifest.dataVersion || value.rulesVersion !== manifest.rulesVersion) {
    throw new Error('数据包结构或版本不符合要求')
  }
  return value
}

export async function readPackage(url: URL, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' })
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_PACK_BYTES) throw new Error('数据包下载失败或超过大小限制')
  const reader = response.body?.getReader()
  if (!reader) return response.arrayBuffer()
  const blocks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_PACK_BYTES) { await reader.cancel(); throw new Error('数据包超过大小限制') }
      blocks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(total)
  let start = 0
  for (const block of blocks) { bytes.set(block, start); start += block.length }
  return bytes.buffer
}

export async function downloadPackage(input: string): Promise<Catalog> {
  const url = new URL(input)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('请输入 HTTPS 版本清单地址')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 25000)
  try {
    const manifest = await readManifest(await fetch(url, { signal: controller.signal, credentials: 'omit', redirect: 'error', cache: 'no-store' }))
    const packageUrl = new URL(manifest.package, url)
    if (packageUrl.origin !== url.origin) throw new Error('清单和数据包须来自同一 HTTPS 来源')
    return await verifyPackage(await readPackage(packageUrl, controller.signal), manifest)
  } catch (error) {
    if (controller.signal.aborted) throw new Error('下载超时，当前版本继续使用')
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

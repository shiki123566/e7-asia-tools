<!-- 使用范围：亚服兑换入口。功能：在本机保存角色与待兑换码，并交接到 STOVE 官方兑换。 -->
<template>
  <div class="redeem-page">
    <div class="page-title"><h1>亚服兑换</h1><p>STOVE 官方兑换入口</p></div>
    <section class="surface content-pad">
      <h2>本机兑换角色</h2>
      <p v-if="profile" class="profile-line">亚服 · {{ profile.character || '已记住会员编号' }} <span class="muted">{{ profile.member }}</span></p>
      <form class="redeem-form" @submit.prevent="saveProfile">
        <label class="input-label">会员编号<input v-model.trim="member" inputmode="numeric" pattern="[0-9]{1,40}" required></label>
        <label class="input-label">角色备注<input v-model.trim="character" maxlength="40" placeholder="选填"></label>
        <button class="button-secondary" type="submit" :disabled="saving">保存角色到本机</button>
      </form>
      <p class="muted">角色编号的可用范围和授权复用仍需在亚服实测。</p>
    </section>
    <section class="surface content-pad">
      <h2>准备兑换</h2>
      <form class="redeem-form" @submit.prevent="prepare">
        <label class="input-label">兑换码<input v-model.trim="code" maxlength="120" autocomplete="off" required></label>
        <div class="actions">
          <button class="button-primary" type="submit" :disabled="!code || saving">复制兑换码</button>
          <a class="button-secondary" :href="official" target="_blank" rel="noopener noreferrer">在 STOVE 兑换</a>
        </div>
      </form>
      <p v-if="notice" role="status" :class="failed ? 'form-error' : 'muted'">{{ notice }}</p>
      <p class="muted">请在官方页面确认亚服角色和结果。这里的记录由你手动更新。</p>
    </section>
    <section v-if="records.length" class="surface content-pad">
      <h2>本机兑换记录</h2>
      <ul class="records">
        <li v-for="entry in records" :key="entry.id">
          <div><strong>{{ entry.code }}</strong><small>{{ entry.character || '亚服' }} · {{ new Date(entry.time).toLocaleDateString() }}</small></div>
          <select :value="entry.status" :aria-label="entry.code + ' 兑换状态'" @change="mark(entry.id, $event)">
            <option>待确认</option><option>兑换成功</option><option>已领取</option><option>已失效</option><option>角色不符</option><option>授权失效</option><option>提交失败</option>
          </select>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { readRecord, writeRecord } from '../../storage/database'

interface Profile { member: string; character: string }
const states = ['待确认', '兑换成功', '已领取', '已失效', '角色不符', '授权失效', '提交失败'] as const
interface Entry { id: string; code: string; member: string; character: string; status: typeof states[number]; time: number }
interface Saved { profile: Profile | null; records: Entry[] }
const official = 'https://epic7.onstove.com/en/coupon'
const profile = shallowRef<Profile | null>(null)
const records = shallowRef<Entry[]>([])
const member = ref('')
const character = ref('')
const code = ref('')
const notice = ref('')
const failed = ref(false)
const saving = ref(false)
onMounted(async () => {
  try {
    const saved = await readRecord<Saved>('redeem')
    if (saved) {
      profile.value = saved.profile
      records.value = saved.records
      member.value = saved.profile?.member ?? ''
      character.value = saved.profile?.character ?? ''
    }
  } catch { notice.value = '暂时无法读取本机兑换记录。' }
})
async function save(nextProfile: Profile | null, nextRecords: Entry[], label: string) {
  if (saving.value) return
  failed.value = false; saving.value = true
  try {
    await writeRecord<Saved>('redeem', { profile: nextProfile, records: nextRecords })
    profile.value = nextProfile; records.value = nextRecords; notice.value = label
  } catch { failed.value = true; notice.value = '本机记录保存失败。' }
  finally { saving.value = false }
}
function saveProfile() {
  if (!/^\d{1,40}$/.test(member.value)) return
  return save({ member: member.value, character: character.value }, records.value, '已记住亚服角色。')
}
async function prepare() {
  if (!code.value || saving.value) return
  const coupon = code.value
  const owner = profile.value?.member ?? ''
  const existing = records.value.find((item) => item.code.toUpperCase() === coupon.toUpperCase() && item.member === owner)
  if (existing) { notice.value = '已有此角色的同码记录：' + existing.status; return }
  try {
    await navigator.clipboard.writeText(coupon)
  } catch {
    failed.value = true; notice.value = '剪贴板不可用，请手动复制。'; return
  }
  await save(profile.value, [{ id: Date.now() + ':' + coupon, code: coupon, member: owner,
    character: profile.value?.character ?? '', time: Date.now(), status: '待确认' as const }, ...records.value].slice(0, 100), '已复制。请在 STOVE 官方页面兑换。')
}
function mark(id: string, event: Event) {
  const status = states.find((item) => item === (event.target as HTMLSelectElement).value)
  if (status) return save(profile.value, records.value.map((entry) => entry.id === id ? { ...entry, status } : entry), '已记录结果。')
}
</script>

<style scoped>
.redeem-page { max-width: 700px; }
.redeem-page section { margin-bottom: 12px; }
.redeem-page h2 { margin: 0 0 8px; font-size: 17px; }
.redeem-form { display: grid; gap: 8px; }
.profile-line { background: var(--surface-soft); border-radius: 8px; padding: 8px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.actions a { text-decoration: none; display: inline-flex; align-items: center; }
.records { list-style: none; padding: 0; margin: 0; }
.records li { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid var(--line); padding: 8px 0; }
.records li div { min-width: 0; overflow-wrap: anywhere; }
.records small { display: block; color: var(--muted); }
.records select { min-height: 36px; }
</style>

<!-- 使用范围：图鉴、战斗和配装中的角色信息。功能：显示技能原文、强化说明、倍率和专属装备。 -->
<template>
  <div class="hero-skill-details">
    <p v-if="hero.monster" class="muted">怪物技能因关卡而异，以下为怪物图鉴记录。</p>
    <article v-for="skill in hero.skills" :key="skill.slot" class="skill-detail">
      <h3>
        {{ hero.monster ? skill.name : skill.slot.toUpperCase() + ' · ' + skill.name }}
        <span v-if="ranks && !hero.monster">+{{ ranks[skill.slot] }}</span>
      </h3>
      <p v-if="skill.description">{{ skill.description }}</p>
      <p v-else class="muted">技能说明待核对。</p>
      <p v-if="skill.rate !== undefined || skill.pow !== undefined" class="muted">倍率 {{ skill.rate ?? '待核对' }} · POW {{ skill.pow ?? '待核对' }}</p>
      <p v-if="skill.soulCost && skill.soulText" class="muted">灵魂燃烧（{{ skill.soulCost }}） · {{ skill.soulText }}</p>
      <details v-if="skill.ranks.length">
        <summary>技能强化</summary>
        <ol>
          <li v-for="(line, index) in skill.ranks" :key="index" :class="{ active: ranks && index < ranks[skill.slot] }">
            +{{ index + 1 }} {{ line }}
          </li>
        </ol>
      </details>
    </article>
    <article v-if="hero.equipment?.length" class="skill-detail">
      <h3>专属装备</h3>
      <div v-for="item in hero.equipment" :key="item.name" class="item">
        <strong>{{ item.name }}</strong>
        <p v-if="item.description">{{ item.description }}</p>
        <ul v-if="item.effects.length"><li v-for="effect in item.effects" :key="effect">{{ effect }}</li></ul>
      </div>
    </article>
  </div>
</template>
<script setup lang="ts">
import type { Hero, SkillRanks } from '../../domain/types'

interface Props { hero: Pick<Hero, 'skills' | 'equipment' | 'monster'>; ranks?: SkillRanks }

// 战斗中传入已锁定的技能强化，图鉴显示各级可选效果。
const { hero, ranks } = defineProps<Props>()
</script>
<style scoped>
.skill-detail { border-top: 1px solid var(--line); margin-top: 10px; padding-top: 10px; }
.skill-detail h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 15px; margin: 0 0 6px; }
.skill-detail h3 span { color: var(--accent); font-size: 13px; white-space: nowrap; }
.skill-detail p { white-space: pre-line; margin: 6px 0; line-height: 1.55; }
.skill-detail summary { color: var(--accent); cursor: pointer; }
.skill-detail ol, .skill-detail ul { padding-left: 16px; margin: 5px 0; color: var(--muted); }
.skill-detail ol { list-style: none; }
.skill-detail li.active { color: var(--ink); font-weight: 650; }
.item + .item { margin-top: 10px; }
</style>

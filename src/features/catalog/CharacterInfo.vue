<!-- 使用范围：战斗和伤害计算的角色信息弹层。功能：查看当前角色装备、技能说明与技能强化。 -->
<template>
  <section class="character-info">
    <header>
      <GamePortrait :name="name" :file-name="portrait" eager />
      <div><strong>{{ name }}</strong><p v-if="artifact" class="muted">{{ artifact }}<span v-if="artifactLevel != null"> · +{{ artifactLevel }}</span></p></div>
    </header>
    <p v-if="artifactDescription" class="artifact-effect-text muted">{{ artifactDescription }}</p>
    <HeroSkillDetails v-if="profile" :hero="profile" :ranks="ranks" />
    <p v-else class="muted">这场旧战斗尚未保存技能说明。</p>
  </section>
</template>
<script setup lang="ts">
import type { Hero, SkillRanks } from '../../domain/types'
import GamePortrait from './GamePortrait.vue'
import HeroSkillDetails from './HeroSkillDetails.vue'

interface Props {
  name: string
  portrait?: string
  artifact?: string
  artifactLevel?: number | null
  artifactDescription?: string
  profile?: Pick<Hero, 'skills' | 'equipment' | 'monster'>
  ranks?: SkillRanks
}

// 角色技能采用打开信息时所属的编队或战斗版本。
const { name, portrait, artifact, artifactLevel, artifactDescription, profile, ranks } = defineProps<Props>()
</script>
<style scoped>
.character-info header { display: flex; align-items: center; gap: 10px; }
.character-info header strong { font-size: 17px; }
.artifact-effect-text { font-size: 13px; white-space: pre-line; line-height: 1.5; }
.character-info header p { margin: 3px 0; font-size: 13px; }
</style>

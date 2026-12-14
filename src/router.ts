import { createRouter, createWebHashHistory } from 'vue-router'

// Hash 路由便于 Android 内置资源直接进入应用。
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'damage', component: () => import('./features/damageCalculator/DamagePage.vue') },
    { path: '/battle', name: 'battle', component: () => import('./features/battleSimulation/BattlePage.vue') },
    { path: '/redeem', name: 'redeem', component: () => import('./features/redeem/RedeemPage.vue') },
    { path: '/data', name: 'data', component: () => import('./features/catalog/DataSettingsPage.vue') },
    { path: '/catalog', name: 'catalog', component: () => import('./features/catalog/CatalogPage.vue') },
  ],
})

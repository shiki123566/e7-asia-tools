import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import 'vant/lib/index.css'
import './styles.css'

// 初始化路由和本地会话，共用当前数据版本。
createApp(App).use(createPinia()).use(router).mount('#app')

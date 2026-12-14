import type { CapacitorConfig } from '@capacitor/cli'

// Android 使用内置 Web 资源，固定 WebView 源以便升级时继续读取原来的预设。
const config: CapacitorConfig = {
  appId: 'app.e7.asia.tool',
  appName: 'E7 亚服工具',
  webDir: 'dist',
  server: { hostname: 'localhost', androidScheme: 'https' },
}

export default config

import { defineConfig, mergeConfig } from 'vitest/config'
import { testWorkers } from '../../scripts/test-workers.ts'
import viteConfig from './vite.config.ts'

// 화면의 vite 설정 그대로에, 앱 안 대화가 돌리는 시험의 일꾼 수만 더한다 (scripts/test-workers.ts)
export default defineConfig(async () => mergeConfig(viteConfig, { test: { ...(await testWorkers()) } }))

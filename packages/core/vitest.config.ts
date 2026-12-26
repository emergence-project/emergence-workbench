import { defineConfig } from 'vitest/config'
import { testWorkers } from '../../scripts/test-workers.ts'

// 앱 안 대화가 돌리는 시험만 일꾼 수를 줄인다 (scripts/test-workers.ts)
export default defineConfig(async () => ({ test: { ...(await testWorkers()) } }))

import { expect, it } from 'vitest'
import { gitRun } from './git.js'

it('git이 입력을 읽기 전에 끝나도 처리하지 않은 오류(EPIPE)가 아니라 git의 오류로 끝난다', async () => {
  await expect(gitRun(['hash-object', '--no-such-option', '--stdin'], { input: 'x'.repeat(4 * 1024 * 1024) })).rejects.toThrow(/no-such-option/)
})

// pnpm claude:update (scripts/update-claude-sdk.mjs): 앱에 든 Claude Code의 버전과 해시만 바꾸는지. 지금 저장소의 잠금 파일로 본다
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
// @ts-expect-error 타입이 없는 스크립트
import { bump } from '../../../scripts/update-claude-sdk.mjs'

const root = path.join(import.meta.dirname, '../../..')
const NAME = '@anthropic-ai/claude-agent-sdk'
const pkg = fs.readFileSync(path.join(root, 'apps/server/package.json'), 'utf8'), lock = fs.readFileSync(path.join(root, 'pnpm-lock.yaml'), 'utf8')
const from: string = JSON.parse(pkg).dependencies[NAME]
const parts = [...new Set([...lock.matchAll(/'(@anthropic-ai\/claude-agent-sdk-[a-z0-9-]+)@/g)].map((m) => m[1]!))]
const info = (version: string) => ({ version, peerDependencies: { zod: '^4.0.0' }, optionalDependencies: Object.fromEntries(parts.map((n) => [n, version])) })
const integrity = Object.fromEntries([NAME, ...parts].map((n) => [n, `sha512-new-${n.split('/')[1]}==`]))

it('SDK의 줄만 새 버전과 새 해시로 바뀐다', () => {
  const got = bump({ pkg, lock, before: info(from), after: info('9.9.9'), integrity })
  expect(JSON.parse(got.pkg).dependencies[NAME]).toBe('9.9.9')
  for (const n of [NAME, ...parts]) expect(got.lock).toContain(`  '${n}@9.9.9':\n    resolution: {integrity: ${integrity[n]}}`)
  const was = lock.split('\n'), now: string[] = got.lock.split('\n')
  expect(now).toHaveLength(was.length)
  expect(now.filter((l, i) => l !== was[i] && !/9\.9\.9|sha512-new-/.test(l))).toEqual([])
  expect(got.lock).not.toMatch(new RegExp(`claude-agent-sdk[a-z0-9-]*'?[@:] ?'?${from.replaceAll('.', '\\.')}`))
})

it('딸린 패키지가 달라졌거나 해시가 빠지면 던진다', () => {
  expect(() => bump({ pkg, lock, before: info(from), after: { ...info('9.9.9'), peerDependencies: { zod: '^5.0.0' } }, integrity })).toThrow('딸린 패키지')
  expect(() => bump({ pkg, lock, before: info(from), after: info('9.9.9'), integrity: { [NAME]: 'x' } })).toThrow('해시')
})

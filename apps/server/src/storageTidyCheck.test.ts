// 기계 검증이 도는 동안 저장 공간 정리가 그 폴더를 지우지 않는다 (명세 93 C4): 받기 · 검사 · 지우기를 실제로 돌린다. Lean은 띄우지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, expect, it, vi } from 'vitest'
import { inUse } from './inUse.js'
import { approveCheck, checkStatus, fetchLibrary, removeLibrary, runCheck, type CheckAt } from './plugins/verification/check.js'
import type { Box } from './plugins/verification/checkBox.js'
import { Registry } from './registry.js'
import { StorageTidy } from './storageTidy.js'
import { makeRepo, tmp, useSampleApp } from './testkit.js'
import { ConflictError } from './workbench.js'

useSampleApp()
let n = 0, at: CheckAt, tidy: StorageTidy, go: string, begun: string
const put = (file: string, text: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text) }
/** 시작했다고 적고, go 파일이 생길 때까지 기다린 뒤 끝낸다. 시험이 먼저 죽어도 20초 뒤에는 끝난다 */
const wait = (then: string) => `touch '${begun}'; i=0; while [ ! -e '${go}' ] && [ $i -lt 400 ]; do sleep 0.05; i=$((i+1)); done; ${then}`
/** lake · elan 대신 이 셸 글을 돌린다 */
const box = (lake: string): Box => () => ({ file: '/bin/sh', args: ['-c', `case "$*" in *"lake "*|*"elan "*) ${lake};; *) exec "$@";; esac`, 'box'] })
const GET = 'mkdir -p .lake/packages/mathlib; echo clean > .lake/packages/mathlib/lib'
const get = (lake = GET) => fetchLibrary(at, { box: box(lake), blocked: undefined })
const check = () => runCheck(at, { box: box('true'), blocked: undefined })
const tool = (text: string) => { put(path.join(at.repo, 'tools/check.sh'), `${text}\n`); approveCheck(at, checkStatus(at, undefined).print!) }
const REPORT = 'echo \'{"version":1,"items":[]}\' > "$RW_CHECK_OUT"'
const list = async () => (await tidy.list('verification-work'))[0]!

beforeEach(() => {
  const name = `tidy-check-${++n}`, configDir = path.join(tmp, `config-${name}`)
  at = { rid: name, repo: makeRepo(name), configDir }; go = path.join(tmp, `${name}.go`); begun = path.join(tmp, `${name}.begun`)
  for (const [rel, text] of Object.entries({
    'workbench/verification.yaml': 'check: [sh, tools/check.sh]\ntools: [tools]\nlean: lean\n', 'lean/lean-toolchain': 'leanprover/lean4:v4.36.0\n', 'lean/A.lean': 'x',
    'lean/lake-manifest.json': JSON.stringify({ version: '1.1.0', packagesDir: '.lake/packages', packages: [{ name: 'mathlib', type: 'git', url: 'https://github.com/leanprover-community/mathlib4', rev: 'a'.repeat(40), inputRev: 'v4.36.0' }] }),
  })) put(path.join(at.repo, rel), text)
  tool(REPORT)
  const registry = new Registry(configDir)
  tidy = new StorageTidy(() => ({ configDir, workbenches: [], records: [], registry }), { configDir })
})

/** 도는 동안 목록에 없고 앞서 본 목록으로도 지우지 못한다. 끝나면 다시 나온다 */
async function heldWhile(start: () => Promise<void>): Promise<void> {
  const seen = await list()
  expect(seen.items.length).toBeGreaterThan(0)
  const job = start()
  try {
    await vi.waitFor(() => expect(fs.existsSync(begun)).toBe(true), { timeout: 10_000 })
    expect((await list()).items).toEqual([])
    await expect(tidy.tidy({ kind: 'verification-work', ids: seen.items.map((i) => i.id), baseHash: seen.hash })).rejects.toThrow(ConflictError)
  } finally { put(go, ''); await job }
  expect((await list()).items.length).toBeGreaterThan(0)
}
const status = () => checkStatus(at, undefined)

it.each([['끝나면', REPORT, false], ['실패해도', 'exit 3', true]])('검사가 도는 동안은 라이브러리와 작업 폴더가 목록에 없고, %s 풀린다', async (_name, then, fails) => {
  await get(); tool(wait(then))
  await heldWhile(check)
  expect(!!status().last?.error).toBe(fails)
  expect(status().library).toMatchObject({ state: 'ready' })
})

it.each([['끝나면', GET, 'ready'], ['실패해도', 'exit 3', 'missing']])('라이브러리를 받는 동안은 목록에 없고, %s 풀린다', async (_name, then, state) => {
  put(path.join(at.configDir, 'verification/work/old/lake/f'), 'f') // 전에 지은 것
  await heldWhile(() => get(wait(then)))
  expect(status().library).toMatchObject({ state })
})

it('라이브러리를 지우는 동안도 잡고, 끝나면 푼다', async () => {
  tool(`${REPORT}; echo x > lean/.lake/built`); await get(); await check()
  const place = path.join(at.configDir, 'verification/work'), job = removeLibrary(at)
  expect(inUse(place)).toBe(true)
  await job
  expect(inUse(place)).toBe(false)
  expect((await list()).items.length).toBeGreaterThan(0)
})

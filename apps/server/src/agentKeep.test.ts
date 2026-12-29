import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { changeOf, shapeOf } from './agentKeep.js'
import type { SandboxPlan } from './agentSandbox.js'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'keep-')))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const plan = (o: { denyRead?: string[]; denyWrite?: string[]; allowWrite?: string[]; denied?: string[]; more?: object } = {}) => ({
  enabled: true, filesystem: { denyRead: o.denyRead ?? ['/secret'], denyWrite: o.denyWrite ?? ['/lock'], allowWrite: o.allowWrite ?? [tmp] },
  network: { deniedDomains: o.denied ?? ['localhost'], allowedDomains: [] }, ...o.more,
}) as unknown as SandboxPlan
const of = (p: SandboxPlan | undefined, disallowed: string[] = ['Read(//a)'], soon: unknown = 'g1') => shapeOf({ sandbox: p, disallowed, soon })
const change = (a: ReturnType<typeof of>, b: ReturnType<typeof of>, at = Date.now()) => changeOf(a, b, at)

describe('새 버전이 에이전트 쪽을 얼마나 바꿨나 (명세 162)', () => {
  it('같으면 아무것도 하지 않고, 지침 · 도구만 다르면 차례를 마친 뒤 새로 연다', () => {
    expect(change(of(plan()), of(plan()))).toBeUndefined()
    expect(change(of(plan()), of(plan(), undefined, 'g2'))).toBe('soon')
  })
  it('막는 자리 · 막는 도구가 늘거나, 여는 자리가 줄거나, 격리의 다른 설정이 바뀌면 곧 새로 연다', () => {
    expect(change(of(plan()), of(plan({ denyRead: ['/secret', '/no-such-new'] })))).toBe('now')
    expect(change(of(plan()), of(plan({ denyWrite: ['/lock', '/no-such-new'] })))).toBe('now')
    expect(change(of(plan()), of(plan({ denied: ['localhost', 'evil.example'] })))).toBe('now')
    expect(change(of(plan()), of(plan(), ['Read(//a)', 'Read(//b)']))).toBe('now')
    expect(change(of(plan()), of(plan({ allowWrite: [] })))).toBe('now')
    expect(change(of(plan()), of(plan({ more: { failIfUnavailable: true } })))).toBe('now')
    expect(change(of(undefined), of(plan()))).toBe('now')
    expect(change(of(plan()), { ...of(plan()), rules: 2 })).toBe('now')
  })
  it('막는 자리가 줄거나 여는 자리가 늘기만 했으면 그대로 둔다', () => {
    expect(change(of(plan({ denyRead: ['/secret', '/b'] })), of(plan()))).toBeUndefined()
    expect(change(of(plan({ allowWrite: [] })), of(plan()))).toBeUndefined()
  })
  it('그사이 생긴 파일을 막는 것은 새 규칙이 아니다. 전부터 있던 파일이면 새 규칙이다', () => {
    const f = path.join(tmp, 'born'); fs.writeFileSync(f, '')
    const born = fs.lstatSync(f).birthtimeMs
    expect(change(of(plan()), of(plan({ denyRead: ['/secret', f] })), born - 1000)).toBeUndefined()
    expect(change(of(plan()), of(plan({ denyRead: ['/secret', f] })), born + 1000)).toBe('now')
    expect(change(of(plan()), of(plan({ denyRead: ['/secret', `${tmp}/*.key`] })), 0)).toBe('now')
  })
  it('이 컴퓨터의 주소가 바뀐 것은 견주지 않고, 지워진 폴더를 더 열지 않는 것도 좁아진 것이 아니다', () => {
    expect(change(of(plan({ denied: ['localhost', '10.0.0.5'] })), of(plan({ denied: ['localhost', '10.0.0.9'] })))).toBeUndefined()
    expect(change(of(plan({ allowWrite: [tmp, '/no-such-dir'] })), of(plan()))).toBeUndefined()
  })
})

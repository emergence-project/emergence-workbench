// 검사 설정과 Lean 증명 칸 (명세 123 C5 · C7): 허락 전에 볼 것을 모두 보이고, 결과의 단계를 그대로 말한다
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CheckStatus, VerificationBlock } from '../../api/verification'
import { CheckSettings, offText, pairText } from './CheckSettings'
import { LeanFacts } from './LeanProof'

const ready: CheckStatus = { config: 'ready', command: ['sh', 'v/check.sh'], lean: 'v/lean', files: ['v/check.sh', 'v/report.lean'], print: 'p', approval: 'none' }
const settings = (x: Partial<CheckStatus>) => renderToStaticMarkup(<CheckSettings rid="r" s={{ ...ready, ...x }} busy={false} act={() => {}} />)
const button = (h: string, ui: string) => new RegExp(`<button[^>]*data-ui="${ui}"[^>]*>`).exec(h)?.[0]
type Lean = NonNullable<VerificationBlock['lean']>
const lean = (x: Partial<Lean>) => renderToStaticMarkup(<LeanFacts rid="r" lean={{ name: 'a', file: 'v/A.lean', line: 3, statement: 'theorem a : True', stage: 'proved', assumes: [], axioms: [], at: '2026-12-23T00:00:00Z', ...x }} />)

describe('검사 설정', () => {
  it('라이브러리는 받기 전에 크기를 보이고, 받기 전에는 검사하지 못한다', () => {
    const library = { packages: ['Cli v4.36.0', 'mathlib v4.36.0'], lean: 'leanprover/lean4:v4.36.0', mathlib: true, state: 'missing' as const }
    const html = settings({ approval: 'ok', library })
    expect(html).toContain('mathlib v4.36.0 외 1개')
    expect(html).toContain('약 8GB')
    expect(html).toMatch(/<button[^>]*disabled[^>]*data-ui="검사하기"|<button[^>]*data-ui="검사하기"[^>]*disabled/)
    expect(settings({ approval: 'ok', library: { ...library, state: 'ready', bytes: 7.4e9 } })).toContain('7.4GB')
    expect(settings({})).not.toContain('Lean 라이브러리')
  })
  it('수정 권한은 켜기 전에 열릴 폴더를 보인다', () => {
    const edit = { on: false, dirs: ['verification/lean', 'verification/tools'] }
    expect(settings({ edit })).toContain('workbench/verification.yaml, verification/lean, verification/tools')
    expect(settings({ edit })).toContain('켜면')
    expect(settings({ edit: { ...edit, on: true } })).not.toContain('켜면')
  })
  it('허락 전에는 명령과 그 파일을 모두 보이고 검사를 막는다', () => {
    const h = settings({})
    for (const x of ['sh v/check.sh', 'v/check.sh', 'v/report.lean']) expect(h).toContain(x)
    expect(button(h, '검사 명령 허락하기')).not.toContain('disabled')
    expect(button(h, '검사하기')).toContain('disabled')
  })
  it('허락한 뒤 바뀌었으면 무엇이 바뀌었는지 보이고, 지운 파일도 빠뜨리지 않는다', () => {
    const h = settings({ approval: 'changed', changed: ['command', 'v/gone.sh'] })
    expect(h).toContain('다시 허락 필요')
    expect(h).toContain('v/gone.sh')
    expect(button(h, '검사하기')).toContain('disabled')
  })
  it('도는 동안은 멈추기만 두고, 돌릴 수 없는 컴퓨터에서는 까닭을 말한다', () => {
    const on = settings({ approval: 'ok', running: { at: '2026-12-23T00:00:00Z' } })
    expect([button(on, '검사 멈추기'), button(on, '검사하기')]).toEqual([expect.any(String), undefined])
    const off = settings({ approval: 'ok', blocked: '맥에만 있습니다' })
    expect(off).toContain('맥에만 있습니다')
    expect(button(off, '검사하기')).toContain('disabled')
  })
  it('꺼진 「검사」 · 「받기」는 까닭 하나를 툴팁에 보이고, 켜진 단추에는 없다', () => {
    const library = { packages: ['mathlib v4.36.0'], lean: 'leanprover/lean4:v4.36.0', mathlib: true, state: 'missing' as const }
    // 까닭이 여럿이면 이 컴퓨터 → 허락 → 라이브러리 → 도는 일의 차례로 하나만 고른다
    expect(button(settings({ blocked: '맥에만 있습니다', library }), '검사하기')).toContain('data-tip="이 컴퓨터에서는 돌릴 수 없습니다"')
    expect(button(settings({ library }), '검사하기')).toContain('data-tip="먼저 검사 명령을 허락해야 합니다"')
    expect(button(settings({ library }), '라이브러리 받기')).toContain('data-tip="먼저 검사 명령을 허락해야 합니다"')
    expect(button(settings({ approval: 'changed', library }), '검사하기')).toContain('다시 허락해야 합니다')
    const missing = settings({ approval: 'ok', library })
    expect(button(missing, '검사하기')).toContain('data-tip="먼저 Lean 라이브러리를 받아야 합니다"')
    expect(button(missing, '라이브러리 받기')).not.toMatch(/data-tip|disabled/)
    const s = { ...ready, approval: 'ok' as const }
    expect(offText({ ...s, library: { ...library, state: 'getting' } }, false, 'run')).toBe('Lean 라이브러리를 받는 중입니다')
    expect(offText({ ...s, library, running: { at: '2026-12-23T00:00:00Z' } }, false, 'library')).toBe('검사가 도는 동안은 받지 못합니다')
    expect(offText(s, true, 'run')).toBe('앞의 요청을 처리하는 중입니다')
    expect(offText(s, false, 'run')).toBeUndefined()
    expect(button(settings({ approval: 'ok' }), '검사하기')).not.toMatch(/data-tip|disabled/)
  })
  it('실패한 검사의 오류와, 앱이 적지 않은 결과 파일을 알린다', () => {
    expect(settings({ last: { at: '2026-12-23T00:00:00Z', seconds: 3, error: 'type mismatch' } })).toContain('type mismatch')
    expect(settings({ result: { at: '2026-12-23T00:00:00Z', trusted: false, stale: false, items: 1, problems: [] } })).toContain('다시 검사할 때까지')
  })
})

it('라이브러리 코드와의 버전: 같음 · Lean이 다름 · mathlib의 커밋만 다름을 나누어 말한다', () => {
  const p = { project: 'Lean', lean: 'v4.36.0', theirs: 'v4.36.0' }
  expect(pairText({ ...p, same: true })).toBe('Lean · 같음 (Lean v4.36.0)')
  expect(pairText({ ...p, same: false, theirs: 'v4.35.0' })).toContain('여기는 Lean v4.36.0, 그쪽은 v4.35.0')
  expect(pairText({ ...p, same: false, mathlib: true })).toContain('mathlib의 커밋이 다름')
})

describe('Lean 증명', () => {
  it('단계와 가정을 말하고, 코드가 바뀐 증명됨은 다시 확인을 붙인다', () => {
    expect(lean({})).toContain('증명됨')
    expect(lean({})).not.toContain('Lean 다시 확인')
    expect(lean({ stage: 'conditional', assumes: ['Gap'] })).toMatch(/조건부[\s\S]*Gap/)
    const stale = lean({ stale: true })
    expect(stale).toContain('Lean 다시 확인')
    expect(stale).not.toContain('문장이 참입니다')
  })
})

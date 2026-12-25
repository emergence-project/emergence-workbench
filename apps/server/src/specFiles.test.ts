// 저장소의 모든 명세 · 목표의 머리말이 맞는지 본다 (명세 133). 규칙은 .agents/specs/README.md
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { aboutAreas, parseAboutIndex } from '@rw/core/contract/aboutIndex'
import { frontMatter, NO_GOAL, readSpecDoc, specFrontMatter, specJudgments, WRITTEN_STATES, type SpecDoc } from '@rw/core'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const docs = ['specs', 'specs/archive', 'goals', 'goals/archive'].flatMap((d) => fs.readdirSync(`${root}.agents/${d}`).filter((f) => f.endsWith('.md') && f !== 'README.md').map((f) => `.agents/${d}/${f}`))
const read = (f: string) => fs.readFileSync(root + f, 'utf8')
const goals = new Set(docs.filter((f) => f.startsWith('.agents/goals/')).map((f) => f.replace(/^.*\//, '').replace(/\.md$/, '')))
/** 영역 이름의 정본 (docs/about/index.yaml) */
const AREAS = aboutAreas(parseAboutIndex(YAML.parse(read('docs/about/index.yaml')))).map((a) => a.name.ko)
/** 명세가 먼저 합쳐진 상위 목표. 목표 글이 합쳐지면 여기서 지운다 (아래 시험이 알린다) */
const COMING: string[] = []

describe('명세와 목표의 머리말', () => {
  it.each(docs)('%s', (file) => {
    const text = read(file), goal = file.startsWith('.agents/goals/')
    const front = frontMatter(text)
    expect(front, '맨 위에 머리말(---)이 없습니다').not.toBeNull()
    const y = YAML.parse(front!.yaml) as Record<string, unknown>
    const { fields } = specFrontMatter(text)
    // 앱의 작은 읽기와 YAML이 같은 값을 읽는다
    expect(fields).toEqual(Object.fromEntries(Object.entries(y).map(([k, v]) => [k, k === 'area' ? fields[k] : v ?? ''])))
    const area = readSpecDoc(text, { file }).area
    expect(area, 'area').toEqual([y.area ?? []].flat())
    const allowed = ['status', 'title', 'area', 'goal', 'summary', ...(goal ? ['short'] : [])]
    expect(Object.keys(y).filter((k) => !allowed.includes(k)), '모르는 칸').toEqual([])
    expect(area.filter((a) => !AREAS.includes(a)), 'docs/about/index.yaml에 없는 영역').toEqual([])
    expect(area.length, '영역은 셋까지').toBeLessThanOrEqual(3)
    if (!goal) expect(area.length, 'area').toBeGreaterThan(0)
    expect('area' in y).toBe(true)
    expect([...goals, ...COMING, NO_GOAL]).toContain(y.goal)
    expect(String(y.summary ?? '').length, 'summary').toBeGreaterThan(0)
    if (goal) expect(String(y.short ?? '').length, 'short').toBeGreaterThan(0)
    if (y.status !== undefined) {
      expect(WRITTEN_STATES).toContain(y.status)
      expect(readSpecDoc(text, { file }).approved, '승인한 글에는 status를 두지 않는다').toBe(false)
    }
  })
  it('합쳐지기를 기다리는 목표가 이미 있으면 목록에서 지운다', () => expect(COMING.filter((g) => goals.has(g))).toEqual([]))
})

/** 근거 가운데 저장소 안 글의 링크. 바깥 주소와, 저장소 밖이나 이 글의 한 자리(#…)를 가리키는 것은 앱 문서의 근거가 아니다 */
const groundFiles = (f: string, grounds: { to: string }[]) => grounds.filter((g) => !/^(?:[a-z][a-z\d+.-]*:|#|\/)/i.test(g.to)).map((g) => path.join(root, path.dirname(f), g.to.replace(/#.*$/, ''))).filter((p) => !path.relative(root, p).startsWith('..'))

describe('판단 (C16)', () => {
  it('바깥 주소만 적은 근거는 저장소 안 글의 링크가 아니다', () => {
    const of = (...to: string[]) => groundFiles('.agents/specs/1-x.md', to.map((x) => ({ to: x }))).map((p) => path.relative(root, p))
    expect(of('https://example.com/a.md', '#목표', '../../../x.md')).toEqual([])
    expect(of('https://example.com/a.md', '../decisions.md#d1')).toEqual([path.join('.agents', 'decisions.md')])
  })
  it('에이전트의 판단마다 번호가 하나이고, 정한 것과 있는 글의 링크가 있다', () => {
    for (const f of docs) {
      const all = specJudgments(read(f))
      expect(new Set(all.map((j) => j.id)).size, `${f}: 같은 번호`).toBe(all.length)
      for (const j of all) {
        expect(j.decided, `${f} ${j.id}: 「판단:」`).not.toBeNull()
        const files = groundFiles(f, j.grounds)
        expect(files.length, `${f} ${j.id}: 「근거:」에 저장소 안 글의 링크`).toBeGreaterThan(0)
        expect(files.filter((x) => !fs.existsSync(x)), `${f} ${j.id}: 없는 글`).toEqual([])
      }
    }
  })
})

describe('옛 명세를 옮긴 것', () => {
  const live = new Map<string, SpecDoc>(docs.filter((f) => /^\.agents\/specs\/[^/]+$/.test(f)).map((f) => [f, readSpecDoc(read(f), { file: f })]))
  it('옮긴 명세는 있는 조건을 가리키고, 사용자가 확인하기 전까지 확인 기다림이다', () => {
    for (const [f, d] of live) {
      if (!d.moved) continue
      const ids = d.conditions.list.map((c) => c.id)
      expect(d.moved.left.length, f).toBeGreaterThan(0)
      for (const id of d.moved.left) expect(ids, f).toContain(id)
      if (d.checks.length && !d.conditions.list.some((c) => c.rejected)) expect(d.state, f).toBe('확인 기다림')
    }
  })
  it('「옮김:」 줄이 있는 명세는 모두 옮긴 명세로 읽힌다 (spec-doc.mjs MOVED)', () => {
    expect([...live].filter(([f, d]) => /^옮김:/m.test(read(f)) && !d.moved).map(([f]) => f)).toEqual([])
  })
  it('승인한 명세는 모두 완료 조건을 셀 수 있다', () => {
    for (const [f, d] of live) if (d.approved && !d.design) expect(d.conditions, f).toMatchObject({ countable: true, total: expect.any(Number) })
    expect([...live].filter(([, d]) => d.approved && !d.design && !d.conditions.total).map(([f]) => f)).toEqual([])
  })
})

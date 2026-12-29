// 저장소의 모든 명세 · 목표의 머리말이 맞는지 본다 (명세 133). 규칙은 .agents/specs/README.md
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { aboutAreas, parseAboutIndex } from '@rw/core/contract/aboutIndex'
import { frontMatter, GOAL_CONDITIONS, GOAL_PARTS_FROM, goalConditions, goalEndGaps, goalGaps, goalParts, NO_GOAL, readSpecDoc, specFrontMatter, specJudgments, WRITTEN_STATES, type SpecDoc } from '@rw/core'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const docs = ['specs', 'specs/archive', 'goals', 'goals/archive'].flatMap((d) => fs.readdirSync(`${root}.agents/${d}`).filter((f) => f.endsWith('.md') && f !== 'README.md').map((f) => `.agents/${d}/${f}`))
const read = (f: string) => fs.readFileSync(root + f, 'utf8')
const goals = new Set(docs.filter((f) => f.startsWith('.agents/goals/')).map((f) => f.replace(/^.*\//, '').replace(/\.md$/, '')))
/** 영역 이름의 정본 (docs/about/index.yaml) */
const AREAS = aboutAreas(parseAboutIndex(YAML.parse(read('docs/about/index.yaml')))).map((a) => a.name.ko)
const conditionIds = (f: string) => goalConditions(goalParts(specFrontMatter(read(f)).body).parts[GOAL_CONDITIONS]).list.map((c) => c.id)
/** 배경과 이유의 칸을 두기 전에 정한 목표 (2026-12-29 사용자 결정: 없는 배경을 지어내지 않는다). 늘리지 않는다: 새 목표의 파일 이름에 앞선 날짜를 적어 비켜 가지 못하게 */
const OLD_GOALS = ['2026-12-04-guide-harness', '2026-12-05-grid-home', '2026-12-05-parts-look', '2026-12-05-ui-parts', '2026-12-09-agents-boundary', '2026-12-10-guide-harness', '2026-12-13-knowledge-gardener', '2026-12-13-knowledge-retrieval', '2026-12-13-product-identity',
  '2026-12-13-trust-and-ecosystem', '2026-12-13-unexpected-uses-and-reach', '2026-12-13-verification-and-grounds', '2026-12-16-confirmed-canon', '2026-12-16-conversation-structure', '2026-12-16-flow-reports', '2026-12-16-research-harness', '2026-12-24-agent-environments', '2026-12-24-vision']
/** 그 가운데 이유를 적지 않고 이미 끝낸 목표 */
const OLD_ENDED = ['2026-12-04-guide-harness', '2026-12-05-grid-home', '2026-12-05-parts-look', '2026-12-05-ui-parts', '2026-12-10-guide-harness']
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
    const allowed = ['status', 'title', 'area', 'goal', 'summary', ...(goal ? ['short'] : ['meets'])]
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
  it('명세가 채운다고 적은 조건은 상위 목표에 있다 (명세 143)', () => {
    for (const f of docs) {
      const d = readSpecDoc(read(f), { file: f })
      if (!d.meets.length) continue
      const at = docs.find((x) => x.startsWith('.agents/goals/') && x.endsWith(`/${d.goal}.md`)), ids = at ? conditionIds(at) : []
      expect(d.meets.filter((id) => !ids.includes(id)), `${f}: 목표 ${d.goal}에 없는 조건`).toEqual([])
    }
  })
  it('새로 정한 목표에는 배경과 이유가, 바꾸거나 그만둔 목표에는 그 이유와 배운 것이 있다 (명세 143 C13)', () => {
    for (const f of docs.filter((x) => x.startsWith('.agents/goals/'))) {
      const text = read(f), name = path.basename(f, '.md'), d = readSpecDoc(text, { file: f }), ids = conditionIds(f)
      expect(OLD_GOALS.includes(name) || name.slice(0, 11) >= `${GOAL_PARTS_FROM}-`, `${f}: 파일 이름은 정한 날짜로 시작하고, 새 목표는 ${GOAL_PARTS_FROM}보다 이를 수 없다`).toBe(true)
      expect(name).toMatch(/^\d{4}-\d{2}-\d{2}-/)
      expect(new Set(ids).size, `${f}: 같은 번호의 조건`).toBe(ids.length)
      if (d.approved || d.archived) expect(goalGaps(text, name), `${f}: 빈 칸`).toEqual([])
      const ends = text.split('\n').filter((l) => l.startsWith('끝:'))
      if (!d.archived && !ends.length) continue
      expect(d.archived, `${f}: 끝낸 목표는 archive/로 옮긴다`).toBe(true)
      const word = /^끝: \d{4}-\d{2}-\d{2} · (이룸|바뀜|그만둠)(?: ·|$)/.exec(ends[0] ?? '')?.[1]
      expect([ends.length, !!word], `${f}: 「끝: 날짜 · 이룸이나 바뀜이나 그만둠 · 링크」 한 줄`).toEqual([1, true])
      if (word !== '이룸' && !OLD_ENDED.includes(name)) expect(goalEndGaps(text), `${f}: 끝낸 이유에 빈 칸`).toEqual([])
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

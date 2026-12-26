import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// 화면 파일을 읽어 오면 지식 그래프(sigma)도 딸려 온다: WebGL이 없는 테스트에서는 빈 것으로
vi.mock('sigma', () => ({ default: class {} }))
vi.mock('@sigma/node-image', () => ({ createNodeImageProgram: () => class {} }))
import { tabOn } from './AboutPage'
import { readOpened } from './conceptRecent'
import { readHidden } from './elsewhereNews'
import { readFeedbackDrafts } from './feedbackDraft'
import { read as readHome } from './HomePage'
import { readPick } from './Library'
import { focusOf } from './MapPage'
import { readGroup } from './network/Authors'
import { readList } from './network/Suggestions'
import { historyOn } from './NoteHistory'
import { readAuthors, readSaved } from './NoteExport'
import { foldedAtStart } from './PictureGallery'
import { storedView } from './Problems'
import { readRecordOpen } from './recordFold'
import { readDragHeight } from './dragHeight'
import { store } from './store'
import { cachedUi } from './ui'
import { readRecordFilter } from './workRecords'
import { load, restoreLayout } from './workspaceLayout'
import { KIND_FILTERS, PROJECT_STATES } from './projectProfile'

/*
 * 명세 52 PR 2: localStorage를 직접 부르던 곳을 store로 옮긴 키의 표.
 * 옛 코드가 남긴 원문을 그대로 넣고 새 코드로 읽으면 옛 코드가 읽던 값과 같아야 한다(사용자가 가진 값을 잃지 않는다).
 */
const saved = new Map<string, string>()
const memory = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) }
beforeEach(() => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memory }))
afterEach(() => saved.clear())

const layout = { panes: [{ tabs: [{ k: 'part', id: 'n1' }], active: null }, { tabs: [], active: null }], focus: 1, split: true, ctx: true, frac: 0.4, ctxWidth: 300, v: 2 }
const draft = { id: 'd1', text: '적던 글', kind: '질문', path: '사이드바', snippet: '', route: '#/', at: '2026-12-01T00:00:00.000Z' }

// [키, 옛 원문, 새 코드로 읽기, 기대 값]
const rows: [string, string, () => unknown, unknown][] = [
  ['rw-records-filter', '할 일', readRecordFilter, '할 일'],
  ['rw-records-filter', '전체', readRecordFilter, '전체'],
  ['rw-about-side-tab', 'history', tabOn, 'history'],
  ['rw-about-side-tab', 'fix', tabOn, 'fix'],
  ['rw-about-side-tab', 'info', tabOn, 'info'],
  ['rw-export-authors-p1', '["가","나"]', () => readAuthors('p1'), ['가', '나']],
  ['rw-export-settings-p1', '{"template":"revtex","paper":{"withAuthors":false}}', () => readSaved('p1'), { template: 'revtex', paper: { withAuthors: false } }],
  ['rw-pdf-template:note/n1', 'revtex', () => readPick('note', 'n1'), 'revtex'],
  ['rw-pdf-template:note/n1', '2024', () => readPick('note', 'n1'), '2024'],
  ['rw-ws-p1', JSON.stringify(layout), () => load('p1'), restoreLayout(JSON.parse(JSON.stringify(layout)))],
  ['rw-feedback-drafts', JSON.stringify([draft]), readFeedbackDrafts, [draft]],
  ['rw-feedback-draft', JSON.stringify({ ...draft, id: undefined }), readFeedbackDrafts, [{ ...draft, id: draft.at }]],
  ['rw-gallery-folded', '1', foldedAtStart, true],
  ['rw-gallery-folded', '0', foldedAtStart, false],
  ['rw-ui', '{"theme":"dark","fontSize":"large"}', () => [cachedUi().theme, cachedUi().fontSize], ['dark', 'large']],
  ['rw-theme', '"dark"', () => cachedUi().theme, 'dark'],
  ['rw-concepts-recent', '["c1","c2"]', readOpened, [{ id: 'c1' }, { id: 'c2' }]],
  ['rw-concepts-opened', '[{"id":"c3","at":5}]', readOpened, [{ id: 'c3', at: 5 }]],
  ['rw-elsewhere-hidden', 'git@github.com:a/b.git\n/Users/x/c', readHidden, 'git@github.com:a/b.git\n/Users/x/c'],
  ['rw-elsewhere-hidden', '12', readHidden, '12'],
  ['rw-note-history', '1', historyOn, true],
  ['rw-note-history', '0', historyOn, false],
  ['rw-record-open', '["p:t:1","p:t:2"]', readRecordOpen, ['p:t:1', 'p:t:2']],
  ['rw-cited-height', '240', () => readDragHeight('rw-cited-height', 160, 60, 600), 240],
  ['rw-flow-view', 'list', storedView, 'list'],
  ['rw-flow-view', 'chart', storedView, 'chart'],
  ['rw-map-p1', '{"k":"statement","id":"s1"}', () => store.get('rw-map-p1', null, focusOf), { k: 'statement', id: 's1' }],
  ['rw-home-view', 'card', () => readHome('rw-home-view', ['list', 'card'], 'list'), 'card'],
  ['rw-home-kind', 'research', () => readHome('rw-home-kind', KIND_FILTERS, 'all'), 'research'],
  ['rw-home-state', 'paused', () => readHome('rw-home-state', PROJECT_STATES, 'active'), 'paused'],
  ['rw-network-hidden-suggestions', '["홍길동"]', () => readList('rw-network-hidden-suggestions'), ['홍길동']],
  ['rw-network-seen-suggestions', '["홍길동","김철수"]', () => readList('rw-network-seen-suggestions'), ['홍길동', '김철수']],
  ['rw-network-group', '기관별', readGroup, '기관별'],
]

describe('옮긴 키: 옛 원문을 새 코드로 읽어도 같은 값 (명세 52)', () => {
  it.each(rows)('%s = %j', (key, raw, read, want) => {
    saved.set(key, raw)
    expect(read()).toEqual(want)
  })
  it('새로 쓴 값(JSON)도 같은 값으로 읽는다 (원시값인 줄)', () => {
    for (const [key, , read, want] of rows) {
      if (typeof want !== 'string' && typeof want !== 'boolean' && typeof want !== 'number') continue
      saved.clear()
      store.set(key, want)
      expect(read(), key).toEqual(want)
    }
  })
})

/** 직접 호출 금지: store.ts와 허용 목록 밖에서 localStorage · sessionStorage를 부르지 않는다 (주석 · 테스트 빼고) */
const SRC = path.dirname(fileURLToPath(import.meta.url))
const ALLOWED = new Set(['store.ts', 'lazyPages.tsx', 'ServerLink.tsx', 'tutorialGuide.tsx'])
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? files(p) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : []
})
/** 주석을 뺀 코드 (글 속의 // 는 남긴다) */
const withoutComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\/|(^|[^:'"`\\])\/\/.*$/gm, '$1')

describe('브라우저 저장소 직접 호출 금지 (명세 52)', () => {
  it('store.ts와 허용 목록 밖에는 없다', () => {
    const found = files(SRC).filter((f) => !ALLOWED.has(path.relative(SRC, f))).filter((f) => /\b(localStorage|sessionStorage)\b/.test(withoutComments(fs.readFileSync(f, 'utf8'))))
    expect(found.map((f) => path.relative(SRC, f))).toEqual([])
  })
  it('주석은 빼고 코드는 잡는다', () => {
    expect(/localStorage/.test(withoutComments('/* localStorage */\n// localStorage\nconst a = 1'))).toBe(false)
    expect(/localStorage/.test(withoutComments("const u = 'http://x' // 주소\nlocalStorage.getItem('a')"))).toBe(true)
  })
})

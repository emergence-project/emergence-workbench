// 작업물 탭 (12/22): 주소 ↔ 탭, 머리줄, 형식마다의 본문, 가둔 틀, 표의 끝, 여는 길
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OutputRow } from './api'
import { OutputBody, TableSheet, viewOf } from './OutputBody'
import { pageWidth } from './WebPage'
import { OutputDetail } from './OutputInfo'
import { canLook } from './OutputBody'
import { OutputSheet, OutputTab } from './OutputTab'
import { OutputGallery } from './OutputViewer'
import { watchKept, writeKept } from './viewSpots'
import { handedBy, openedBy } from './outputComments'
import { DEFAULT_UI } from '@rw/core'
import { outputChipHtml } from './outputMention'
import { outputBarMenu, outputMenu, outputPress, type useOutputActions } from './outputActions'
import { dropSecondPress, keepOutputOrder, keptState, outputName, outputOrder } from './outputsView'
import { numberCols, parseTable, setCell, TABLE_ROWS } from './outputTable'
import { qk } from './queries'
import { href, parseRoute } from './router'
import { isSection, routeOfTab, tabKey, tabOfRoute } from './workspaceTabs'

const row = (x: Partial<OutputRow> = {}): OutputRow => ({
  id: '2026-12-22-damping', folder: 'workbench/outputs/2026-12-22-damping/', name: '감쇠.svg', kind: 'figure', group: 'file', ext: 'svg', state: 'waiting', stored: 'waiting', size: 10, total: 10, outsideGit: false,
  versions: [{ n: 1, at: '2026-12-22T10:00', by: 'user', size: 10, kept: true }, { n: 2, at: '2026-12-22T15:48', by: 'user', size: 10, kept: true }], uses: [], created: '2026-12-22T10:00', updated: '2026-12-22T15:48', preview: 'image', hash: 'h', ...x,
})
const html = (node: ReactNode, set?: (c: QueryClient) => void) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  set?.(client)
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
}
const body = (x: Partial<OutputRow>, text?: string) => html(<OutputBody rid="p" o={row(x)} />, (c) => { if (text !== undefined) c.setQueryData(qk.outputText('p', row(x).id, '2026-12-22T15:48.2'), text) })

describe('작업물 탭의 주소', () => {
  it('주소 · 화면 · 탭이 서로 바뀌고, 갈래 화면이 아니라 열어 두는 탭이다', () => {
    const r = { page: 'output', rid: 'p', id: '2026-12-22-damping' } as const
    expect(href(r)).toBe('#/r/p/outputs/2026-12-22-damping')
    expect(parseRoute(href(r))).toEqual(r)
    expect(parseRoute('#/r/p/outputs')).toEqual({ page: 'outputs', rid: 'p' })
    const tab = tabOfRoute(r)!
    expect(tab).toEqual({ k: 'output', id: r.id })
    expect(routeOfTab('p', tab)).toEqual(r)
    expect(isSection(tab.k)).toBe(false)
    expect(tabKey(tab)).not.toBe(tabKey({ k: 'outputs' }))
  })
  it('이름을 읽기 전에는 폴더 이름', () => expect(outputName('p', 'x')).toBe('x'))
})

describe('작업물 탭', () => {
  it('머리줄: 기다림 점 · 이름 · 상태 · 판 · 확인함으로. 확인한 것에는 점과 단추가 없다', () => {
    const w = html(<OutputSheet rid="p" o={row()} focused />)
    for (const s of ['kcard-turn', '감쇠.svg', '기다림', '판 2', '확인함으로', '다른 앱으로 열기', '막대 메뉴']) expect(w).toContain(s)
    expect(w).not.toContain('바깥 연결 막음')
    const c = html(<OutputSheet rid="p" o={row({ state: 'checked' })} focused />)
    expect(c).not.toContain('kcard-turn')
    expect(c).not.toContain('확인함으로')
    expect(html(<OutputSheet rid="p" o={row({ ext: 'html', name: 'a.html' })} focused />)).toContain('바깥 연결 막음')
  })
  it('앞뒤 작업물: 둘 이상이면 차례와 ← →가 있고, 하나뿐이거나 보관한 것이면 없다', () => {
    const w = (o: OutputRow, ...rest: OutputRow[]) => html(<OutputSheet rid="nav" o={o} focused />, (c) => c.setQueryData(qk.outputs('nav'), { outputs: [o, ...rest] }))
    const two = w(row(), row({ id: 'b', state: 'checked' }))
    expect(two).toContain('>1/2<')
    expect(two.match(/aria-label="(이전|다음) 작업물"/g)).toHaveLength(2)
    expect(w(row({ id: 'only' }))).not.toContain('다음 작업물')
    expect(w(row({ id: 'old', state: 'archived' }), row(), row({ id: 'b' }))).not.toContain('다음 작업물')
  })
  it('넘기는 차례: 작업물 화면의 차례를 따르고, 확인함으로 바꿔도 그대로다. 그 차례에 없는 것이면 기본 차례로', () => {
    const a = row({ id: 'a', updated: '2026-12-03' }), b = row({ id: 'b', updated: '2026-12-02' }), c = row({ id: 'c', state: 'checked', updated: '2026-12-04' })
    expect(outputOrder('r', [c, b, a], 'a')).toEqual(['a', 'b', 'c'])
    expect(outputOrder('r', [c, b, { ...a, state: 'checked' }], 'a')).toEqual(['a', 'b', 'c'])
    keepOutputOrder('r', ['c', 'b'])
    expect(outputOrder('r', [a, b, c], 'b')).toEqual(['c', 'b'])
    expect(outputOrder('r', [a, b], 'b')).toEqual(['b'])
    expect(outputOrder('r', [a, b, c], 'a')).toEqual(['a', 'b', 'c'])
    expect(outputOrder('r', [{ ...a, state: 'archived' }, b, c], 'a')).toEqual([])
  })
  it('형식마다 막대: 그림 · 표 · 글 · 웹 쪽에는 댓글과 확대가 있고, 못 그리는 형식 · 없는 파일에는 ⋯만 있다', () => {
    const bar = (x: Partial<OutputRow>) => { const w = html(<OutputSheet rid="p" o={row(x)} focused />); return [w.includes('data-ui="댓글"'), w.includes('data-ui="확대"')] }
    for (const ext of ['svg', 'png', 'csv', 'md', 'tex', 'py', 'html']) expect(bar({ ext, name: `a.${ext}` })).toEqual([true, true])
    for (const x of [{ ext: 'docx' }, { missing: true as const }, { ext: 'csv', size: 30 * 1024 * 1024 }]) {
      expect(canLook(row(x))).toBe(false)
      expect(bar(x)).toEqual([false, false])
      expect(html(<OutputSheet rid="p" o={row(x)} focused />)).toContain('막대 메뉴')
    }
  })
  it('보기/편집: 고칠 수 있는 형식에만 있고, 늘 「보기」로 열린다', () => {
    const w = (x: Partial<OutputRow>) => html(<OutputSheet rid="p" o={row(x)} focused />)
    for (const ext of ['svg', 'csv', 'tsv', 'md', 'tex', 'txt']) {
      expect(w({ ext, name: `a.${ext}` })).toMatch(/aria-pressed="true" data-ui="작업물 보기"/)
      expect(w({ ext, name: `a.${ext}` })).not.toContain('작업물 저장')
    }
    // html은 글마다 주소가 있는 슬라이드만 (12/27). 도구는 「수정」에서만 나온다
    expect(w({ ext: 'html', name: 'a.html', preview: 'html', slides: true })).toMatch(/aria-pressed="true" data-ui="작업물 보기"/)
    expect(w({ ext: 'html', name: 'a.html', preview: 'html', slides: true })).not.toContain('슬라이드 글')
    for (const x of [{ ext: 'png' }, { ext: 'py' }, { ext: 'html' }, { ext: 'csv', outsideGit: true as const }]) expect(w(x)).not.toContain('작업물 편집')
  })
  it('막대 ⋯: 노트에 넣기 · 판 · 카드와 같은 일. 사본이 없는 앞 판은 고르지 못한다', () => {
    const pick = vi.fn(), menu = (o: OutputRow) => outputBarMenu(o, {} as ReturnType<typeof useOutputActions>, { onVersion: pick, onNote: () => undefined })
    expect(menu(row()).map((x) => x.label)).toEqual(['노트에 넣기', '판', '확인함으로 표시', '보관', '폴더에서 보기', '다른 앱으로 열기', '삭제'])
    const v = menu(row())[1]!.select!
    expect(v.options.map((x) => x.value)).toEqual(['2', '1'])
    v.onChange('1'); v.onChange('2')
    expect(pick.mock.calls).toEqual([[1], [undefined]])
    const one = row(); one.versions = one.versions.map((x) => ({ ...x, kept: x.n === 2 }))
    expect(menu(one).map((x) => x.label)).not.toContain('판')
  })
  it('댓글은 마지막 판을 건넨 대화로. 없거나 보관했으면 처음 건넨 대화, 그것도 없으면 없음(새 대화)', () => {
    const v = (n: number, by: string) => ({ n, by, at: '', size: 1, kept: true })
    const chats = (...xs: [string, boolean?][]) => xs.map(([id, archived = false]) => ({ id, archived }))
    const o = { chat: 'c1', versions: [v(1, 'c1'), v(2, 'c2'), v(3, 'me')] }
    expect(handedBy(o, chats(['c1'], ['c2']))?.id).toBe('c2')
    expect(handedBy(o, chats(['c1'], ['c2', true]))?.id).toBe('c1')
    expect(handedBy(o, chats(['c9']))).toBeUndefined()
  })
  it('PDF의 댓글은 오른쪽에 열린 대화로. 보관했거나 입력란이 없는 대화면 새 대화', () => {
    const c = (id: string, x: object = {}) => ({ id, archived: false, ...x })
    expect(openedBy('c1', [c('c1'), c('c2')])?.id).toBe('c1')
    for (const x of [{ archived: true }, { machine: 'mac' }, { oldMain: true }]) expect(openedBy('c1', [c('c1', x)])).toBeUndefined()
    expect(openedBy(null, [c('c1')])).toBeUndefined()
  })
  it('지웠거나 없는 작업물은 그렇다고 적는다', () => {
    const w = html(<OutputTab rid="p" id="2026-01-01-gone" focused />, (c) => c.setQueryData(qk.outputs('p'), { outputs: [row()] }))
    expect(w).toContain('이 작업물이 없습니다')
    expect(body({ missing: true })).toContain('파일이 작업물 폴더에 없습니다')
  })
  it('정보 칸은 앞에 있는 탭의 작업물이면 작은 미리보기를 뺀다', () => {
    expect(html(<OutputDetail rid="p" o={row()} />)).toContain('out-info-pv')
    expect(html(<OutputDetail rid="p" o={row()} inTab />)).not.toContain('out-info-pv')
  })
  it('정보 칸의 「크게 보기」 창에도 탭과 같은 「댓글」이 있다: 그림 · 표 · 글 · 웹 쪽 (12/28 피드백)', () => {
    for (const ext of ['svg', 'png', 'csv', 'md', 'html']) expect(html(<OutputGallery rid="p" o={row({ ext, name: `a.${ext}` })} onClose={() => {}} />)).toContain('data-ui="댓글"')
  })
  it('모은 댓글은 탭과 크게 보기 창이 함께 안다: 한쪽에서 보내면 다른 쪽에서도 빠진다', () => {
    const got: [string, number][] = [], stop = watchKept((k, list) => got.push([k, list.length]))
    writeKept('output:p/a', [{ n: 1, note: '글자를 크게' }]); writeKept('output:p/a', [])
    stop(); writeKept('output:p/a', [])
    expect(got).toEqual([['output:p/a', 1], ['output:p/a', 0]])
  })
  it('앞 판의 「보기」:웹 쪽은 가둔 틀로(스크립트가 돈다), 나머지는 파일 그대로', () => {
    expect(html(<OutputDetail rid="p" o={row({ ext: 'html' })} />)).toContain('/file?view=frame&amp;v=1&amp;')
    const svg = html(<OutputDetail rid="p" o={row()} />)
    expect(svg).toContain('/file?v=1')
    expect(svg).not.toContain('view=frame')
  })
})

describe('작업물 본문', () => {
  it('형식마다 그리는 법', () => {
    expect(['svg', 'pdf', 'csv', 'md', 'html', 'py', 'docx', ''].map(viewOf)).toEqual(['image', 'pdf', 'table', 'markdown', 'html', 'text', 'none', 'none'])
    expect(body({})).toMatch(/class="ob-media" style="width:100%"><img [^>]*alt="감쇠.svg"/)
    expect(body({ ext: 'md', name: 'a.md' }, '# 큰 제목')).toContain('큰 제목')
    const none = body({ ext: 'docx', name: 'a.docx' })
    expect(none).toContain('미리 보지 못합니다')
    expect(none).toContain('다른 앱으로 열기')
    expect(body({ ext: 'csv', size: 30 * 1024 * 1024 })).toContain('파일이 커서')
  })
  it('웹 쪽의 틀은 allow-scripts 하나만 풀고, 가둔 주소를 연다', () => {
    const w = body({ ext: 'html', name: 'a.html' })
    expect(w.match(/sandbox="[^"]*"/g)).toEqual(['sandbox="allow-scripts"'])
    expect(w).toMatch(/src="[^"]*\/outputs\/2026-12-22-damping\/file\?view=frame&amp;/)
  })
  it('웹 쪽을 그리는 폭: 70% 아래로 줄이지 않고, 좁으면 그 폭 그대로', () => {
    expect([375, 700, 1100, 1600].map(pageWidth)).toEqual([375, 1000, 1440, 1600])
  })
})

describe('작업물 앞 판', () => {
  it('앞 판의 파일을 그린다', () => {
    expect(html(<OutputBody rid="p" o={row()} v={1} />)).toContain('/file?v=1&amp;')
    expect(html(<OutputBody rid="p" o={row({ ext: 'html', name: 'a.html' })} v={1} />)).toContain('v=1')
  })
})

describe('표 칸 고치기', () => {
  it('고친 칸만 바뀌고 나머지 글자(따옴표 · 빈칸 · 줄바꿈 · BOM)는 그대로다', () => {
    const csv = '\uFEFFa,b , "c,d"\r\n\r\n1, 2 ,"x ""y"""\r\n3'
    expect(setCell(csv, 'csv', 1, 1, '5')).toBe(csv.replace(' 2 ', ' 5 '))
    expect(setCell(csv, 'csv', 1, 2, 'z')).toBe(csv.replace('"x ""y"""', '"z"'))
    expect(setCell(csv, 'csv', 2, 0, '4')).toBe(csv.replace(/3$/, '4'))
    expect(setCell(csv, 'csv', 1, 1, '2')).toBe(csv)
  })
  it('쉼표 · 따옴표 · 줄바꿈이 든 값은 따옴표로 감싼다. 짧은 줄은 칸을 채운다', () => {
    expect(setCell('a,b\n1,2\n', 'csv', 1, 0, 'x, "y"')).toBe('a,b\n"x, ""y""",2\n')
    expect(setCell('a,b,c\n1\n2,3,4\n', 'csv', 1, 2, '9')).toBe('a,b,c\n1,,9\n2,3,4\n')
    expect(setCell('a,b,c\n1\n', 'csv', 1, 2, '')).toBe('a,b,c\n1\n')
    expect(setCell('a\tb\n1\t2\n', 'tsv', 1, 1, 'x\ty, "z"')).toBe('a\tb\n1\tx y, "z"\n')
    expect(setCell('a,b\n1,2\n', 'csv', 1, 0, '')).toBe('a,b\n,2\n')
  })
  it('고친 뒤 다시 읽으면 그 값이다', () => {
    for (const v of ['-1.5', 'a"b', 'x,y', '줄\n바꿈', '']) expect(parseTable(setCell('h,i\n"1,5",2\n', 'csv', 1, 0, v), 'csv').rows[1]).toEqual([v, '2'])
  })
})

describe('작업물 표', () => {
  it('따옴표 안의 쉼표 · 줄바꿈 · 겹따옴표를 읽는다', () => {
    expect(parseTable('\uFEFFa,b\r\n"1,5","x\ny ""z"""\r\n\r\n2,', 'csv')).toEqual({ rows: [['a', 'b'], ['1,5', 'x\ny "z"'], ['2', '']], total: 3, cols: 2 })
    expect(parseTable('a\t"b\n1\t2', 'tsv').rows).toEqual([['a', '"b'], ['1', '2']])
  })
  it('수만 있는 칸은 오른쪽에 맞춘다', () => {
    expect(numberCols([['n', 'v', 's', 'e'], ['1', '\u22120.9', 'a', ''], ['2', '1.5e-3', '3', '']], 4)).toEqual([true, true, false, false])
  })
  it('줄 · 열 수를 적고, 끝을 넘은 줄은 뺀 수를 적는다', () => {
    expect(renderToStaticMarkup(<TableSheet text={'a,b\n1,2\n3,4'} ext="csv" />)).toMatch(/2줄 · 2열\s*<\/p>/)
    const long = `a,b\n${'1,2\n'.repeat(TABLE_ROWS + 5)}`
    const w = renderToStaticMarkup(<TableSheet text={long} ext="csv" />)
    expect(w).toContain('앞 1,999줄만 보이고 6줄은 뺐습니다')
    expect(w.match(/<tr>/g)).toHaveLength(TABLE_ROWS)
  })
})

describe('작업물 탭을 여는 길', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('카드를 한 번 누르면 가운데 탭, ⋯의 맨 앞은 「정보 보기」. 폰은 거꾸로다', () => {
    const place = { hash: '' }
    vi.stubGlobal('location', place)
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location: place }))
    const open = vi.fn(), a = { open } as unknown as ReturnType<typeof useOutputActions>
    const o = row({ id: 'x', ext: 'csv', name: 'x.csv' })
    const desk = outputPress('p', o, false, a)
    expect(outputMenu(row(), a, desk.others).map((x) => x.label)).toEqual(['정보 보기', '확인함으로 표시', '보관', '폴더에서 보기', '다른 앱으로 열기', '삭제'])
    desk.others[0]!.onClick()
    expect(place.hash).toBe('')
    desk.press()
    expect(place.hash).toBe('#/r/p/outputs/x')
    place.hash = ''
    const phone = outputPress('p', o, true, a)
    phone.press()
    expect(place.hash).toBe('')
    expect(phone.others.map((x) => x.label)).toEqual(['탭으로 열기'])
    phone.others[0]!.onClick()
    expect(place.hash).toBe('#/r/p/outputs/x')
    expect(open).not.toHaveBeenCalled()
  })
  it('다른 앱으로 열기로 한 형식은 누르면 그 앱으로 열고 탭은 열지 않는다. 폰 · 다른 기기 · 다른 형식은 앱에서 연다 (명세 163)', () => {
    const place = { hash: '', hostname: 'localhost' }
    vi.stubGlobal('location', place)
    vi.stubGlobal('window', Object.assign(new EventTarget(), { location: place }))
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' })
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'rw-ui' ? JSON.stringify({ ...DEFAULT_UI, openTable: 'system' }) : null), setItem: () => undefined, removeItem: () => undefined })
    const open = vi.fn(), a = { open } as unknown as ReturnType<typeof useOutputActions>
    const csv = row({ id: 'x', ext: 'csv', name: 'x.csv' })
    const press = (o: OutputRow, phone = false) => { place.hash = ''; open.mockClear(); outputPress('p', o, phone, a).press(); return { opened: open.mock.calls.length, hash: place.hash } }
    expect(press(csv)).toEqual({ opened: 1, hash: '' })
    // ⋯에서는 앱의 탭으로 연다
    const { others } = outputPress('p', csv, false, a)
    expect(others.map((x) => x.label)).toEqual(['정보 보기', '탭으로 열기'])
    others[1]!.onClick()
    expect(place.hash).toBe('#/r/p/outputs/x')
    // 노트의 칩도 같은 말을 한다
    const chip = (name: string) => outputChipHtml({ from: 0, to: 1, id: 'x', name, source: 'x' })
    expect(chip('x.csv')).toContain('다른 앱으로 엽니다')
    expect(chip('x.md')).toContain('가운데 탭으로 엽니다')
    const tab = { opened: 0, hash: '#/r/p/outputs/x' }
    expect(press({ ...csv, ext: 'md', name: 'x.md' })).toEqual(tab)
    expect(press({ ...csv, ext: 'py', name: 'x.py' })).toEqual(tab)
    expect(press({ ...csv, missing: true })).toEqual(tab)
    expect(press(csv, true)).toEqual({ opened: 0, hash: '' })
    place.hostname = 'studio.example.ts.net'
    expect(press(csv)).toEqual(tab)
    place.hostname = 'localhost'
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' })
    expect(press(csv)).toEqual(tab)
  })
  it('다른 앱으로도 열지 못하는 형식의 탭에는 「폴더에서 보기」가 있다 (명세 163)', () => {
    expect(body({ ext: 'h5', name: 'a.h5' })).toContain('다른 앱으로 열기')
    const none = body({ ext: 'pkl', name: 'a.pkl' })
    expect(none).toContain('폴더에서 보기')
    expect(none).not.toContain('다른 앱으로 열기')
  })
  it('같은 자리를 곧바로 한 번 더 누른 것은 거둔다. 늦거나 다른 자리면 그대로 둔다', () => {
    const dropped = (dx: number, dt: number) => {
      const doc = new EventTarget()
      vi.stubGlobal('document', doc)
      dropSecondPress({ clientX: 10, clientY: 10, timeStamp: 0 })
      const e = Object.defineProperties(new Event('click', { cancelable: true }), { clientX: { value: 10 + dx }, clientY: { value: 10 }, timeStamp: { value: dt } })
      doc.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(dropped(1, 200)).toBe(true)
    expect(dropped(40, 200)).toBe(false)
    expect(dropped(0, 900)).toBe(false)
  })
  it('목록에서 고른 보기는 화면을 떠났다 돌아와도 남고, 열쇠마다 따로다', () => {
    const useOpen = keptState<boolean>(false)
    let set: (next: (x: boolean) => boolean) => void = () => undefined
    const Probe = ({ k }: { k: string }) => { const [v, s] = useOpen(k); set = s; return <i>{String(v)}</i> }
    expect(renderToStaticMarkup(<Probe k="p" />)).toBe('<i>false</i>')
    set((x) => !x)
    expect(renderToStaticMarkup(<Probe k="p" />)).toBe('<i>true</i>')
    expect(renderToStaticMarkup(<Probe k="q" />)).toBe('<i>false</i>')
  })
})

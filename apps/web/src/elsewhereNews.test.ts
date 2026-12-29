import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { partOf } from './SettingsPage'
import { elsewhereNews, markElsewhereRead, newElsewhere, readHidden, type ElsewhereItem } from './elsewhereNews'
import { allLabel, summary } from './ElsewhereProjects'
import { needCount, noticesOf, unread, type Notice } from './NoticeBell'
import { href, parseRoute } from './router'

const item = (title: string, o: Partial<ElsewhereItem> = {}): ElsewhereItem => ({ machine: 'Studio', title, remote: `https://github.com/example/${title}.git`, folder: title, tags: [], local: null, ...o })
const nameOf = (m: string) => (m === 'Studio' ? '맥 스튜디오' : m)

describe('다른 컴퓨터의 새 프로젝트 소식 (12/23)', () => {
  beforeEach(() => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) }, removeItem: (k: string) => { kept.delete(k) } })
    vi.stubGlobal('window', new EventTarget())
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('GitHub 주소가 없는 것은 알리지 않고, 주소가 생기면 그때 알린다', () => {
    expect(newElsewhere([item('a', { remote: null })], [])).toEqual([])
    // 예전 홈 카드를 닫으면 주소가 없는 것은 폴더 이름으로 적혔다: 주소가 생기면 새 소식이다
    expect(newElsewhere([item('a')], ['a']).map((p) => p.title)).toEqual(['a'])
  })
  it('읽은 것은 다시 나오지 않고, 그 뒤에 생긴 것만 나온다', () => {
    markElsewhereRead([item('a').remote!])
    markElsewhereRead([item('b').remote!])
    const read = readHidden().split('\n')
    expect(newElsewhere([item('a'), item('b'), item('c')], read).map((p) => p.title)).toEqual(['c'])
  })
  it('하나면 컴퓨터와 프로젝트 이름, 받아 둔 폴더가 있으면 등록만, 여럿이면 한 줄로', () => {
    expect(elsewhereNews([], nameOf)).toBeNull()
    expect(elsewhereNews([item('a')], nameOf)).toMatchObject({ text: '맥 스튜디오에 새 프로젝트 「a」', sub: '이 컴퓨터로 받을 수 있음' })
    expect(elsewhereNews([item('a', { local: '/x/a' })], nameOf)?.sub).toBe('받아 둔 폴더가 있어 등록만 하면 됨')
    expect(elsewhereNews([item('a'), item('b')], nameOf)).toMatchObject({ text: '다른 컴퓨터에 새 프로젝트 2개', sub: 'a · b' })
  })
  it('소식이라 종의 수에 들지 않고, 수가 같아도 다른 프로젝트면 새 소식', () => {
    const row = (title: string): Omit<Notice, 'key'> => ({ kind: 'elsewhere', need: false, n: 1, ...elsewhereNews([item(title)], nameOf)! })
    const [a] = noticesOf({ counts: [row('a')] })
    const second = noticesOf({ counts: [row('b')] })
    expect(needCount([a!])).toBe(0)
    expect(unread([a!], [a!.key])).toEqual([])
    expect(unread(second, [a!.key])).toHaveLength(1)
  })
  it('소식이 여는 주소는 설정 › 여러 기기로 쓰기의 그 절이고, 옛 계정 주소도 그리로 간다', () => {
    const at = { page: 'settings' as const, part: 'elsewhere' }
    expect(href(at)).toBe('#/settings/elsewhere')
    expect(parseRoute('#/settings/elsewhere')).toEqual(at)
    expect(parseRoute('#/account/elsewhere')).toEqual(at)
    expect(partOf(at.part)).toBe('devices')
  })
})

describe('다른 컴퓨터의 프로젝트 절', () => {
  it('받을 것이 없으면 모두 받기 단추도, 마침표만 남은 글도 없다', () => {
    const none = [item('a', { remote: null })]
    expect(allLabel(none)).toBeNull()
    expect(summary(none)).toBe('')
  })
  it('섞여 있으면 받을 수 있는 것만 센다', () => {
    const mixed = [item('a', { remote: null }), item('b'), item('c', { local: '/x/c' })]
    expect(allLabel(mixed)).toBe('모두 등록 · 받기 (2)')
    expect(summary([item('a', { remote: null }), item('b')])).toBe('1개는 받아야 합니다.')
  })
})

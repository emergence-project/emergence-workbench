import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import table from './uiNames.en.json'
import oldTable from './uiNames.old.en.json'
import { koName } from './uiNames'

const SRC = path.dirname(new URL(import.meta.url).pathname)
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? files(path.join(dir, d.name)) : /\.tsx$/.test(d.name) ? [path.join(dir, d.name)] : []))

/** 붙는 말 없이 data-ui가 되는 ui 속성을 받는 부품 (받은 이름을 그대로 넘긴다) */
const PASSES_UI = ['MoreMenu', 'AskFrame', 'LinkGroup', 'LinkChips', 'PopButton', 'TitledText', 'Clamp']

/**
 * 화면 코드 한 파일에서 ui 속성 · 객체의 ui 칸으로 넘겨 data-ui가 되는 이름들.
 * Dialog는 받은 이름에 「 창」을 붙인다 (parts/Dialog.tsx). 속성이 어느 부품의 것인지는 그 앞의 가장 가까운 여는 태그로 안다 (속성 값 안의 `=>` 때문에 `[^>]*`로는 못 잇는다).
 */
function passedNames(src: string): string[] {
  const out: string[] = []
  const tagAt = (i: number) => /<([A-Z]\w*)\b[^<]*$/.exec(src.slice(Math.max(0, i - 2000), i))?.[1]
  for (const m of src.matchAll(/\s(ui|menuUi)=(?:"([^"{]+)"|\{([^}\n]*)\})/g)) {
    const tag = tagAt(m.index)
    const given = m[2] !== undefined ? [m[2]] : [...m[3]!.matchAll(/'([가-힣][^']*)'/g)].map((x) => x[1]!)
    if (tag === 'Dialog' && m[1] === 'ui') out.push(...given.map((n) => `${n} 창`))
    else if (tag && PASSES_UI.includes(tag)) out.push(...given)
  }
  // 객체의 ui 칸 (메뉴 항목 · 카드의 선택지 · 보기 버튼). 그 칸을 틀에 끼워 넣는 파일(data-ui={`권한 ${r.ui}`})의 값은 이름의 조각이라 뺀다
  if (!/data-ui=\{`[^`]*\$\{\w+\.ui\}[^`]*`\}/.test(src)) for (const m of src.matchAll(/\bui: '([^']+)'/g)) out.push(m[1]!)
  return out
}

describe('English names for screen parts (data-ui)', () => {
  const en: Record<string, string> = table
  it('has an English name for every fixed data-ui in the screen code', () => {
    const missing = new Set<string>()
    for (const f of files(SRC)) {
      const src = fs.readFileSync(f, 'utf8')
      // 고정 문자열 data-ui="…"과, 조건식 안의 문자열 리터럴 data-ui={a ? '…' : '…'} 둘 다 본다
      const names = [...src.matchAll(/data-ui="([^"{]+)"/g)]
      for (const m of src.matchAll(/data-ui=\{([^}\n]*)\}/g)) for (const lit of m[1]!.matchAll(/'([가-힣][^']*)'/g)) names.push(lit)
      // 설정 줄 · 스위치 부품은 data-ui를 ui 속성으로 받는다 (SetRow.tsx의 SetRow · Switch, SetupChecklist.tsx의 Row): <SetRow ui="…"> 같은 것도 본다
      for (const m of src.matchAll(/<(?:SetRow|Row|Switch)\b[^>]*?\sui="([^"{]+)"/g)) names.push(m)
      for (const m of names) {
        if (/[가-힣]/.test(m[1]!) && !(m[1]! in en)) missing.add(`${path.basename(f)}: ${m[1]}`)
      }
      for (const name of passedNames(src)) if (/[가-힣]/.test(name) && !(name in en)) missing.add(`${path.basename(f)}: ${name}`)
    }
    expect([...missing]).toEqual([])
  })
  // 12/23: 「블록 맡기기 창 창」. Dialog는 받은 이름에 「 창」을 붙이는데 부르는 쪽이 이미 붙여 넘겼고, 위 시험은 ui 속성으로 넘긴 이름을 보지 않아 영어 이름이 없는 것도 몰랐다
  it('reads the names passed through a ui prop, and Dialog adds 「창」 itself', () => {
    expect(passedNames(`<Dialog title={t('가', 'a')} onClose={() => close()} ui="블록 맡기기" footer={<>`)).toEqual(['블록 맡기기 창'])
    expect(passedNames(`<Dialog wide ui={main ? '주 대화 새로 시작' : '중앙 새로 시작'} title={x}>`)).toEqual(['주 대화 새로 시작 창', '중앙 새로 시작 창'])
    expect(passedNames(`<MoreMenu small items={items} ui="작업물 메뉴" menuUi="작업물 메뉴 항목" />`)).toEqual(['작업물 메뉴', '작업물 메뉴 항목'])
    expect(passedNames(`<AskFrame dock={dock} kind="permit" done ui="프로젝트 제안 카드">`)).toEqual(['프로젝트 제안 카드'])
    expect(passedNames(`[{ label: t('삭제', 'Delete'), ui: '작업물 삭제', danger: true }]`)).toEqual(['작업물 삭제'])
    // 틀에 끼워 넣는 말은 이름이 아니다: 그 틀의 이름은 아래 「keeps only names…」 시험과 data-ui 틀이 본다
    expect(passedNames("const ROWS = [{ ui: '읽기' }]\nconst x = <div data-ui={`권한 ${r.ui}`} />")).toEqual([])
  })
  it('no caller hands Dialog a name that already ends in 「창」', () => {
    const doubled = files(SRC).flatMap((f) => passedNames(fs.readFileSync(f, 'utf8')).filter((n) => / 창 창$/.test(n)).map((n) => `${path.basename(f)}: ${n}`))
    expect(doubled).toEqual([])
  })
  it('English names carry no Korean', () => {
    expect(Object.entries(en).filter(([, v]) => /[가-힣]/.test(v))).toEqual([])
    expect(Object.entries(oldTable).filter(([, v]) => /[가-힣]/.test(v))).toEqual([])
  })
  // 11/26 "영어 부위 이름 표의 옛 항목": 화면에서 없어진 부위의 이름은 지우지 않고 uiNames.old.en.json으로 옮긴다 (옛 피드백 기록이 그 이름을 영어로 보인다).
  // 지금 표에는 화면 코드에 있는 이름만 둔다: 글자 그대로 있거나, data-ui={`${ui} 창`} 같은 틀에 끼워 넣는 말이 코드에 있거나
  it('keeps only names the screen code still has (move a removed part to uiNames.old.en.json)', () => {
    const all = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
      .flatMap((d) => (d.isDirectory() ? all(path.join(dir, d.name)) : /\.tsx?$/.test(d.name) && !/\.test\./.test(d.name) ? [path.join(dir, d.name)] : []))
    const src = all(SRC).map((f) => fs.readFileSync(f, 'utf8')).join('\n')
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const templates = [...new Set([...src.matchAll(/data-ui=\{`([^`]*)`\}/g)].map((m) => m[1]!).filter((t) => /[가-힣]/.test(t)))]
    const dynamic = templates.map((t) => new RegExp(`^${t.split(/\$\{[^}]*\}/).map(esc).join('(.+)')}$`))
    const literal = (s: string) => src.includes(`'${s}'`) || src.includes(`"${s}"`) || src.includes(`\`${s}\``)
    const live = (name: string) => src.includes(name) || dynamic.some((re) => { const m = re.exec(name); return !!m && m.slice(1).every(literal) })
    expect(Object.keys(en).filter((name) => !live(name))).toEqual([])
  }, 30_000) // 화면 파일을 모두 읽고 이름마다 찾는다: 컴퓨터가 바쁘면 5초를 넘는다 (12/23 전체 시험에서 6초)
  it('an old name is not also a current one', () => {
    expect(Object.keys(oldTable).filter((name) => name in en)).toEqual([])
  })
})

describe('Korean names for screen parts follow the term table', () => {
  it('shows the new name for an old one, and leaves other names alone', () => {
    expect(koName('왼쪽 띠')).toBe('레일')
    expect(koName('확인이 필요한 보조 노트')).toBe('확인이 필요한 노트')
    expect(koName('형광펜 단추')).toBe('하이라이트 버튼')
    expect(koName('작업 화면')).toBe('작업 화면')
    expect(koName('맥락 칸')).toBe('오른쪽 사이드바')
    // 작업 화면의 옛 패널 이름은 사이드바가 아니라 패널 (11/23 15:21 피드백)
    expect(koName('작업 화면 › 왼쪽 칸 › 고침 검토')).toBe('작업 화면 › 왼쪽 패널 › 고침 검토')
    expect(koName('오른쪽 칸')).toBe('오른쪽 패널')
    // 12/7 용어: 화면 부분은 패널, 글을 넣는 곳은 입력란. 표 · 격자 · 파일 형식의 칸은 그대로
    expect(koName('찾기 칸')).toBe('찾기 입력란')
    expect(koName('기록 화면 › 적기 칸')).toBe('기록 화면 › 적기 입력란')
    expect(koName('제안 검토 칸')).toBe('제안 검토 패널')
    expect(koName('작업 현황 칸 버튼')).toBe('작업 현황 패널 버튼')
    expect(koName('두 칸 켜고 끄기')).toBe('두 패널 켜고 끄기')
    expect(koName('주 칸')).toBe('주 칸')
    expect(koName('고친 칸 충돌')).toBe('고친 칸 충돌')
    // 11/30 「머리줄로 통일하자」: 가운데 화면 맨 위 줄의 옛 이름 툴바 · 도구 막대 · 노트 도구 줄은 머리줄로. 에이전트 기록의 도구 줄(도구 호출)은 그대로
    expect(koName('노트 화면 › 툴바')).toBe('노트 화면 › 머리줄')
    expect(koName('PDF 도구 막대')).toBe('PDF 머리줄')
    expect(koName('노트 도구 줄')).toBe('노트 머리줄')
    expect(koName('사이드바 머리줄')).toBe('사이드바 머리줄')
    expect(koName('도구 줄')).toBe('도구 줄')
    // 12/1: 「툴바」가 남은 마지막 두 부위의 옛 이름은 새 이름으로 보인다
    expect(koName('지식 지도 툴바')).toBe('지식 지도 머리줄 행동')
    expect(koName('에이전트 › 대화 고르기 툴바')).toBe('에이전트 › 대화 고르기 머리줄')
  })
})


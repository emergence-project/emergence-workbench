import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { DocReview } from './api'
import { ReviewMark, ReviewState } from './noteInfoParts'

/**
 * 명세 70 ④ 같은 수준 시험: 개념노트와 프로젝트 마크다운 노트의 머리줄 도구 · ⋯ 메뉴 · 정보 칸 공통 절이 같은가.
 * 한쪽에만 도구나 절을 더하면 아래 「한쪽만 가진 것」 목록에 까닭과 함께 적어야 이 시험이 지나간다.
 * 그 목록은 명세 70 「하지 않을 것」의 종류 고유 기능뿐이어야 한다(개념노트 컴파일은 명세 77, .tex 노트는 다루지 않음).
 * 미리보기 · 읽기 · 이력이 같은 길로 그리는지는 noteEditParity.test.ts가 본다.
 */

const read = (file: string) => readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')
const CONCEPT = read('ConceptNotes.tsx')
const CONCEPT_SIDE = read('ConceptNoteSide.tsx')
const MANUSCRIPT = read('Manuscript.tsx')
const SIDEBAR = read('RightSidebar.tsx')

/** 맨 위 자리의 함수 하나 (선언부터 첫 줄 맨 앞의 `}`까지) */
function fn(src: string, name: string): string {
  const at = src.search(new RegExp(`^(export )?function ${name}\\b`, 'm'))
  if (at < 0) throw new Error(`no function ${name}`)
  const end = src.indexOf('\n}\n', at)
  return src.slice(at, end < 0 ? undefined : end + 2)
}

/** `toolbar={{ … }}` 객체의 맨 위 칸 이름 (값 안의 JSX · 함수 · 주석은 건너뛴다) */
function toolbarKeys(src: string): string[] {
  const start = src.indexOf('toolbar={{')
  if (start < 0) throw new Error('no toolbar')
  const keys: string[] = []
  let depth = 0
  let expectKey = true
  for (let i = start + 'toolbar={{'.length; i < src.length; i++) {
    const c = src[i]!
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); expectKey = depth === 0 ? expectKey : false; continue }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue }
    if (c === "'" || c === '"' || c === '`') {
      // 줄 안의 글. 템플릿 글의 ${…}는 다시 같은 글자를 쓰지 않는다고 본다
      const close = src.indexOf(c, i + 1)
      i = close; expectKey = false; continue
    }
    if (c === '{' || c === '(' || c === '[') { depth++; expectKey = false; continue }
    if (c === '}' || c === ')' || c === ']') {
      if (depth === 0) return keys
      depth--; continue
    }
    if (depth > 0) continue
    if (c === ',') { expectKey = true; continue }
    if (expectKey && /[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*/.exec(src.slice(i))!
      const after = src.slice(i + m[0].length).trimStart()[0]
      if (after === ':' || after === ',' || after === '}') keys.push(m[0])
      i += m[0].length - 1
      expectKey = false
      continue
    }
    if (!/\s/.test(c)) expectKey = false
  }
  return keys
}

/** 코드 조각의 data-ui 이름 (`ui="…"` · `data-ui="…"` · `ui: '…'`) */
const uiNames = (code: string) => new Set([...code.matchAll(/\b(?:data-)?ui(?:=|: )["']([^"']+)["']/g)].map((m) => m[1]!))
const minus = (a: Iterable<string>, b: Iterable<string>) => { const out = new Set(a); for (const x of b) out.delete(x); return [...out].sort() }

/** 머리줄: 두 노트가 같이 가진 칸 */
const TOOLBAR = ['title', 'status', 'save', 'savedAt', 'editing', 'saveAction', 'view', 'onView', 'onEdit', 'editDisabled', 'onDone', 'menu']
/** 머리줄: 한쪽만 가진 칸과 까닭 */
const TOOLBAR_ONLY: Record<'concept' | 'project', Record<string, string>> = {
  concept: {},
  project: {
    pdfNote: '지난 컴파일 결과 (개념노트 컴파일은 명세 77)',
    onCompile: '▶ 컴파일 (명세 77)', compiling: '컴파일 중 (명세 77)', compileDisabled: '컴파일 단추 (명세 77)', compileTip: '컴파일 단추 (명세 77)', compileUi: '컴파일 단추 (명세 77)',
    anchors: '컴파일 서식 · 내보내기 창 (명세 77)',
  },
}
/** ⋯ 메뉴: 프로젝트 노트만의 항목 (컴파일 · PDF · LaTeX 내보내기, 명세 77). Finder · 지우기는 .tex 노트(문서 도구가 없을 때)의 옛 항목 */
const MENU_ONLY_PROJECT = ['컴파일 설정', 'PDF 보기', '노트 내보내기']
const MENU_TEX_FALLBACK = ['Finder에서 보기', '노트 지우기']

/** 정보 칸: 두 노트가 같이 가진 절 · 칸의 이름 (기본정보 · 정보 고치기 · 확인 상태는 아래 부품 검사가 본다) */
const INFO = ['노트 정보', '확장 정보 절']
/** 정보 칸: 한쪽만 가진 절과 까닭 (명세 70 「하지 않을 것」의 종류 고유 기능) */
const INFO_ONLY: Record<'concept' | 'project', Record<string, string>> = {
  concept: { '개념노트 절': '분류 · 다른 이름 · 공부', '개념 연결': '사용처', '개념 연결 끊기': '사용처' },
  project: {
    '노트 절': '성격 · 주제', '주제 이름표': '주제',
    '증명하는 진술': '증명한 명제',
    '쓰는 개념노트': '.tex 노트의 링크 절 (.tex 노트는 다루지 않음)', '이 노트를 인용한 노트': '.tex 노트의 링크 절 (.tex 노트는 다루지 않음)',
  },
}

describe('concept and project notes have the same tools (spec 70 ④)', () => {
  it('shows the same toolbar items, apart from compiling', () => {
    const concept = toolbarKeys(fn(CONCEPT, 'ConceptNoteView'))
    const project = toolbarKeys(fn(MANUSCRIPT, 'MarkdownPartTab'))
    expect(minus(concept, Object.keys(TOOLBAR_ONLY.concept))).toEqual([...TOOLBAR].sort())
    expect(minus(project, Object.keys(TOOLBAR_ONLY.project))).toEqual([...TOOLBAR].sort())
    // 한쪽만 가진 것으로 적었는데 실제로 없어진 칸이 목록에 남지 않게
    for (const k of Object.keys(TOOLBAR_ONLY.project)) expect(project).toContain(k)
  })

  it('builds the ⋯ menu from the same items', () => {
    const view = fn(CONCEPT, 'ConceptNoteView')
    const menu = /menu: (\[[^\n]*\]),\n/.exec(view)?.[1] ?? ''
    // toStudy(「공부 주제로 만들기」, 명세 181)는 개념노트에만 있다: 공부의 정리는 개념노트로 쌓는다
    // 폰의 「이름 수정」은 두 화면에 다 있다 (2027-01-02)
    expect(menu).toMatch(/^\[reloadMenuItem\(discardAndReload\), toStudy, \.\.\.tools\.menu, phone && tools\.doc && renameMenuItem\(/)
    expect(fn(MANUSCRIPT, 'MarkdownPartTab')).toContain('phone && tools.doc && renameMenuItem(')
    const part = fn(MANUSCRIPT, 'partMenu')
    expect(part).toContain('reloadMenuItem(reload)')
    expect(part).toContain('...(docMenu ?? [])')
    expect(fn(MANUSCRIPT, 'MarkdownPartTab')).toMatch(/docMenu: row\?\.file === file \? tools\.menu/)
    expect(minus(uiNames(part), [...MENU_ONLY_PROJECT, ...MENU_TEX_FALLBACK])).toEqual([])
  })

  it('saves the new name and locks again when the user finishes, presses Enter in the name field, or leaves while editing', () => {
    for (const view of [fn(CONCEPT, 'ConceptNoteView'), fn(MANUSCRIPT, 'MarkdownPartTab')]) {
      expect(view).toMatch(/onLeft: \(draft\) => afterEdit\(draft\)/)
      expect(view).toMatch(/const finish = \(\) => edit\.finish\(.*afterEdit/)
      expect(view).toMatch(/<NoteTitleInput [^\n]*onDone=\{\(\) => void finish\(\)\}/)
      expect(view).toMatch(/afterEdit = async [^]*?(rename|renameTo)\(draft\)[^]*?tools\.endEdit\(\)/)
    }
    // 이름과 본문이 한 파일인 개념노트: 방금 저장한 본문의 hash로 이름을 바꾼다
    expect(fn(read('docTools.tsx'), 'useDocTools')).toMatch(/const rename = async [^]*?await reload\(\)[^]*?head\(\{ title: name \}, now/)
  })

  it('gives the toolbar the file time on opening, so both show the saved time', () => {
    expect(CONCEPT).toMatch(/useNoteEdit\(`concept\/\$\{id\}`, \{\s*mtime: note\?\.mtime,/)
    expect(MANUSCRIPT).toMatch(/mtime: row\?\.mtime/)
  })

  it('shows the review mark and the lock in the toolbar status', () => {
    const concept = /const status = (<>[^\n]*<\/>)/.exec(fn(CONCEPT, 'ConceptNoteView'))?.[1] ?? ''
    const project = /status: (<>[^\n]*<\/>),/.exec(fn(MANUSCRIPT, 'MarkdownPartTab'))?.[1] ?? ''
    for (const s of [concept, project]) {
      expect(s).toContain('<ReviewMark review=')
      expect(s).toContain('{tools.lockTag}')
    }
  })

  it('builds the info panel from the same common sections', () => {
    const concept = ['ConceptDocInfo', 'ConceptSidePanel', 'useConceptUses'].map((n) => fn(CONCEPT_SIDE, n)).join('\n')
    const project = fn(SIDEBAR, 'NoteInfoBody')
    for (const code of [concept, project]) {
      // 기본정보(종류 · 확인 상태와 잠금 · 요약 · 파일) · 확장 정보
      for (const part of ['useSummaryField(', '<InfoEditButton', '<PluginInfoSections']) expect(code, part).toContain(part)
    }
    // 문헌노트도 같은 기본정보 · 「고친 때」(버전 기록) · 링크 칸 (12/28 사용자 결정 「노트들의 레일과 오른쪽 사이드바를 같게」)
    for (const code of [concept, project, fn(read('PaperNoteSide.tsx'), 'PaperNoteSide')]) {
      for (const part of ['<BasicInfo', '<ReviewState', 'changedLink(', '<InfoViews', '<LinkPane']) expect(code, part).toContain(part)
    }
    const c = uiNames(concept)
    const p = uiNames(project)
    expect(minus(c, INFO)).toEqual(Object.keys(INFO_ONLY.concept).sort())
    expect(minus(p, INFO)).toEqual(Object.keys(INFO_ONLY.project).sort())
    for (const k of INFO) {
      expect(c, k).toContain(k)
      expect(p, k).toContain(k)
    }
  })

  it('lists the same cited papers part in every note', () => {
    for (const file of ['Manuscript.tsx', 'PaperNoteMd.tsx']) expect(read(file), file).toContain('<NoteCitedPapers ')
    expect(fn(CONCEPT_SIDE, 'ConceptCites')).toContain('<NoteCites ')
    expect(read('Materials.tsx')).toMatch(/export function NoteCitedPapers[\s\S]*?<NoteCites /)
  })
})

describe('the reading place carries into the editor and the outline', () => {
  it('opens the editor where the user was reading, in both notes', () => {
    expect(fn(CONCEPT, 'ConceptNoteView')).toMatch(/readingAt\([\s\S]*<ConceptEditor [^>]*\bat=\{at\}/)
    expect(read('MarkdownNote.tsx')).toMatch(/readingAt\([\s\S]*<ConceptEditor [^>]*\bat=\{at\}/)
    expect(MANUSCRIPT).toMatch(/reading\.current\(\)[\s\S]*reading=\{reading\} at=\{at\}/)
  })
  // 정보 칸을 열면 개념노트는 바깥 .scroll이 아니라 본문 칸이 스크롤한다: 목차가 바깥 칸만 재면 눌러도 움직이지 않는다
  it('measures the box that really scrolls', () => {
    const sections = fn(read('MarkdownNote.tsx'), 'useNoteSections')
    expect(sections).toContain('scrollParent(')
    expect(sections).not.toMatch(/\bel\.(scrollTo|scrollTop|clientHeight)\b/)
  })
  it('gives the outline of the knowledge sidebar a height', () => {
    expect(read('styles/concepts.css')).toMatch(/^\.cn-side \{[^}]*min-height: 100%/m)
  })
})

describe('an outside change while the editor is open', () => {
  // 저장하지 않은 고침이 없는데도 「저장 멈춤」이 되어, Esc로 나갈 수도 없었다. 고침이 있을 때의 멈춤은 autosave.test.ts가 본다
  it('goes into the open editor in both notes instead of stopping the save', () => {
    for (const src of [fn(CONCEPT, 'ConceptNoteView'), fn(MANUSCRIPT, 'MarkdownPartTab')]) {
      expect(src).toContain('replace.current?.(')
      expect(src).toContain('replace={replace}')
      expect(src).not.toContain('saver.conflict()')
    }
    expect(fn(read('ConceptEditor.tsx'), 'ConceptEditor')).toContain('replaceSpec(v.state, body, true)')
  })
})

describe('the shared review parts draw the same for both kinds', () => {
  // 개념노트의 확인(checked: none · ok · changed)과 노트 문서의 review(+ todo)를 같은 예제로 그린다
  const cases: DocReview[] = ['none', 'todo', 'ok', 'changed']
  it('marks the toolbar', () => {
    const html = Object.fromEntries(cases.map((r) => [r, renderToStaticMarkup(<ReviewMark review={r} />)]))
    expect(html.ok).toContain('확인함')
    expect(html.none).toContain('확인 전')
    expect(html.todo).toBe(html.none)
    expect(html.changed).toContain('확인 뒤 고침')
  })
  it('shows the state, date and lock in the info panel', () => {
    const state = (review: DocReview, locked: boolean) => renderToStaticMarkup(<ReviewState review={review} at="2026-12-13" locked={locked} busy={false} onReview={() => {}} onLock={() => {}} />)
    expect(state('ok', false)).toContain('2026-12-13')
    expect(state('none', false)).not.toContain('2026-12-13')
    expect(state('changed', true)).toContain('확인 뒤 고침')
    expect(state('changed', true)).toContain('잠김')
    expect(state('ok', false)).not.toContain('잠김')
  })
})

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// 글을 적는 여러 줄 입력란은 ListArea다 (12/23 사용자 결정 「기본 설정으로」): 목록 쓰기(「- 」가 •로, Enter · Tab)와 @ · [[ 참조가 늘 된다.
// <textarea>나 <SendArea>를 바로 쓰면 실패한다. 빼야 하는 곳만 이유와 함께 적는다. 수는 그 파일에 있는 입력란의 수다.
const EXEMPT: Record<string, { n: number; why: string }> = {
  'ChatComposer.tsx': { n: 1, why: '대화 입력란: 같은 목록 쓰기에 / 명령 · @ 붙이기를 제 메뉴로 한다' },
  'CommonRulesSettings.tsx': { n: 1, why: '공통 규칙 파일의 원문' },
  'MyGuides.tsx': { n: 1, why: '앱 지침을 바꾼 내 글의 원문' },
  'ConceptInfoDiff.tsx': { n: 1, why: '개념노트의 정보(다른 이름 · 출처 등)를 한 줄에 하나' },
  'AgentGuideCard.tsx': { n: 1, why: '지침 파일에 들어갈 원문: 보이는 글자 그대로 넣는다' },
  'ProjectEditDialog.tsx': { n: 1, why: '고유 폴더를 한 줄에 하나' },
  'GuideFile.tsx': { n: 1, why: '저장소 지침 파일의 원문' },
  'LatexSetupPage.tsx': { n: 1, why: 'LaTeX 원문' },
  'LatexMacros.tsx': { n: 1, why: 'LaTeX 원문' },
  'InlineEdits.tsx': { n: 1, why: '에이전트가 고친 노트의 원문: 글자 그대로 견준다' },
  'ReviewItemRow.tsx': { n: 1, why: '에이전트가 고친 노트의 원문: 글자 그대로 견준다' },
  'AboutFix.tsx': { n: 1, why: '앱 소개의 원문: 글자 그대로 견준다' },
  'network/PersonEditDialog.tsx': { n: 1, why: '이메일 주소를 한 줄에 하나' },
  'TaskTitle.tsx': { n: 1, why: '작업의 제목: 한 줄인 글이 칸 폭에서 줄만 바뀐다. Enter는 저장이고 목록과 @ 링크가 없다' },
  'StudyDialogs.tsx': { n: 1, why: '목차를 한 줄에 장 하나' },
  'FeedbackSend.tsx': { n: 1, why: '공개 이슈의 본문: 내 노트 · 파일의 이름과 경로를 넣지 않는다' },
  'FeedbackSpecRows.tsx': { n: 1, why: '보고서의 제목 · 완료 조건 · 범위: 한 줄에 하나' },
  'noteInfoParts.tsx': { n: 1, why: '노트의 요약: 링크를 그리지 않으므로 목록 쓰기(useListText)만 한다' },
}

const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? files(p) : /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
})
export const rawAreas = (source: string): number => [...source.matchAll(/<(?:textarea|SendArea)[\s>/]/g)].length

describe('글을 적는 여러 줄 입력란은 ListArea', () => {
  it('바로 쓴 입력란을 센다', () => {
    expect(rawAreas('<textarea rows={2} /><SendArea\n onSend={x} /><ListArea /><SendBox>')).toBe(2)
  })
  it('바로 쓴 입력란은 이유를 적은 곳뿐이다', () => {
    const found: Record<string, number> = {}
    for (const f of files(SRC)) {
      const name = path.relative(SRC, f), n = rawAreas(fs.readFileSync(f, 'utf8'))
      if (n && name !== 'parts/ListArea.tsx' && name !== 'parts/SendArea.tsx') found[name] = n
    }
    const allowed = Object.fromEntries(Object.entries(EXEMPT).map(([k, v]) => [k, v.n]))
    expect(found, '새 입력란은 parts/ListArea.tsx의 ListArea로 만든다. 꼭 빼야 하면 EXEMPT에 이유를 적는다').toEqual(allowed)
  })
  // ListArea opens its own @ · [[ menu (RefMenu) and takes ↑ ↓ Enter Tab first. A wrapper that draws a menu of its own shows two menus, and the keys move only ListArea's
  it('ListArea를 쓰는 곳은 제 @ 메뉴(CaretMenu)를 그리지 않는다', () => {
    const both = files(SRC).filter((f) => { const s = fs.readFileSync(f, 'utf8'); return /<ListArea[\s>/]/.test(s) && /CaretMenu/.test(s) })
    expect(both.map((f) => path.relative(SRC, f))).toEqual([])
  })
})

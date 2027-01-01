// 지식 점검의 「영어가 아닌 제목」 (12/25 사용자 결정 「알리기만」): 막거나 이름을 바꾸지 않고 노트만 짚는다.
// 제목의 언어는 라이브러리 README의 개념노트 절이 정한다. 앱의 기본 규칙(templates/shared-library/README.md)은 정하지 않는다(명세 136).
// 그 절이 제목을 영어로 정했을 때만 점검한다. README는 사람이 읽는 글이라, 제목 바로 뒤에 적은 언어만 읽는다
import type { ConceptBrief } from '@rw/core/contract/concepts'
import { z } from 'zod'
import { conceptRules } from './agentRules.js'
import { KNOWN, type ConceptIndex } from './conceptIndex.js'

const ENGLISH = '영어|영문|English'
const OTHER = '한국어|한글|국문|우리말|일본어|중국어|독일어|프랑스어|스페인어|러시아어|Korean|Japanese|Chinese|German|French|Spanish|Russian|(?:원문|원어|다른|아무|어느|any|other|original)\\s*(?:언어|language)|원어'
// 「한글 이름은 별칭」의 한글은 제목의 언어가 아니다
const LANG = `(?:${ENGLISH}|${OTHER})(?!\\s*(?:이름|별칭|names?\\b|alias))`
/** 「제목은 영어」, 「제목은 영어나 한국어」: 제목 뒤에 처음 나온 언어와, 바로 이어 적은 언어 */
const TITLE_IN = new RegExp(`(?:제목|\\btitles?\\b).*?(${LANG}(?:\\s*(?:이나|나|또는|혹은|과|와|·|,|/|or|and)\\s*${LANG})*)`, 'i')
/** 절 제목은 노트의 제목이 아니다 */
const SECTION_TITLE = /(?:절|소)\s*제목|\b(?:sub)?section titles?\b/gi

/** 「(예: …)」는 규칙이 아니라 적는 법의 보기다 */
const EXAMPLE = /\((?:예\s*:|e\.g\.)[^)]*\)/gi

/** 개념노트 규칙 글이 제목을 영어로 정했나. 제목의 언어를 정하지 않았으면 영어로 정한 것이 아니다. 괄호 안의 보기는 규칙으로 읽지 않는다 */
export function titlesInEnglish(rules: string): boolean {
  for (const sentence of rules.replace(EXAMPLE, '').replace(SECTION_TITLE, '').split(/\n|[.!?](?=\s)/)) {
    const named = TITLE_IN.exec(sentence)?.[1]
    if (named) return !new RegExp(OTHER, 'i').test(named)
  }
  return false
}

/** 영어 제목에 나오지 않는 글자(한글 · 한자 · 가나 · 키릴 등)가 있나. 로마자(é · ö도) · 그리스 문자 · 수학 기호는 영어 제목에도 쓰므로 세지 않는다 */
export const notEnglish = (title: string): boolean => /[^\P{L}\p{Script=Latin}\p{Script=Greek}\p{Script=Common}]/u.test(title)

const TitleRow = z.object({ id: z.string(), title: z.string() })

/** 영어가 아닌 제목의 노트. 라이브러리가 제목을 영어로 정하지 않았으면 null */
export function nonEnglishTitles(index: ConceptIndex, lib: string): ConceptBrief['check']['nonEnglishTitles'] {
  if (!titlesInEnglish(conceptRules(lib)?.text ?? '')) return null
  index.refresh()
  const ids = z.array(TitleRow).parse(index.db.prepare(`SELECT id, title FROM notes n WHERE ${KNOWN} ORDER BY title COLLATE NOCASE, id`).all()).filter((n) => notEnglish(n.title)).map((n) => n.id)
  return { count: ids.length, ids }
}

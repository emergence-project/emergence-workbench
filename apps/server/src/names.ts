/**
 * 이름 사전 (docs/names.yaml, STATUS 할 일 16 · 12/8 사용자 결정): 읽고 모양을 본다.
 * 소개 › 참조 › 이름 사전(routes/names.ts)이 쓰고, MCP about(routes/about.ts)과 pnpm agent:about(scripts/agent-about.mjs)은 절 reference/names에 이름을 붙인다(withNames).
 * 읽는 자리는 소개 절과 같은 앱 폴더(appFile('')): 내려받은 앱에는 bundle-app.mjs가 docs/names.yaml을 복사한다.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { NameDictionary } from '@rw/core/contract/names'

export const NAMES_FILE = 'docs/names.yaml'

/** 글을 읽고 모양을 본다 (틀리거나 이름이 겹치면 던진다: 고친 사람이 바로 알게) */
export function parseNames(text: string): NameDictionary {
  const r = NameDictionary.safeParse(YAML.parse(text))
  if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join('.') || '(전체)'}: ${i.message}`).join('; '))
  return r.data
}

/** 앱 저장소의 사전 (내려받은 앱처럼 파일이 없으면 undefined) */
export function readNames(root: string): NameDictionary | undefined {
  const file = path.join(root, NAMES_FILE)
  return fs.existsSync(file) ? parseNames(fs.readFileSync(file, 'utf8')) : undefined
}

/** 소개 절 「이름 사전」(reference/names)의 키: MCP about이 그 절을 줄 때 이 사전을 붙인다 */
export const NAMES_SECTION = 'reference/names'

/** 에이전트가 읽는 글 (MCP about): 이름마다 한 줄, 그 뒤에 풀어 쓴 말마다 한 줄 */
export function namesText(d: NameDictionary, lang: 'ko' | 'en' = 'ko'): string {
  const ko = lang === 'ko'
  const wording = d.wording?.length ? [ko ? '### 풀어 쓴 말 (피할 말 → 쓸 말)' : '### Spelled-out words (avoid → use)', ...d.wording.map((w) => `- ${w.avoid} → ${w.use}`)] : []
  return [`### ${ko ? `이름 (${NAMES_FILE})` : `Names (${NAMES_FILE})`}`, ...d.names.map((n) => {
    const avoid = [...n.avoid.ko, ...n.avoid.en]
    return `- ${n.name} (${n.en}): ${n.meaning[lang]}${avoid.length ? ` ${ko ? '쓰지 않을 말' : 'Avoid'}: ${avoid.join(', ')}.` : ''}${n.code ? ` ${ko ? '코드' : 'Code'}: ${n.code}.` : ''}`
  }), ...wording].join('\n')
}

/** 소개 › 화면 요소 이름 절(docs/about/symbols/screen-names.md)의 본문: kind: screen 이름마다 한 줄. pnpm names:about이 쓰고, 시험이 같은지 본다 */
export const SCREEN_NAMES_FILE = 'docs/about/symbols/screen-names.md'
export function screenNamesBody(d: NameDictionary): string {
  const screen = d.names.filter((n) => n.kind === 'screen')
  return ['<!-- ko -->', ...screen.map((n) => `- **${n.name}**: ${n.meaning.ko}`), '<!-- en -->', ...screen.map((n) => `- **${n.en}**: ${n.meaning.en}`)].join('\n') + '\n'
}

/** 소개 절 글에 이름을 붙인다 (그 절이 아니면 그대로). 사전을 읽지 못하면 절 글은 두고 error에 까닭을 준다 */
export function withNames(root: string, key: string, text: string, lang: 'ko' | 'en' = 'ko'): { text: string; error?: string } {
  if (key !== NAMES_SECTION) return { text }
  try {
    const d = readNames(root)
    return { text: d ? `${text}\n\n${namesText(d, lang)}` : text }
  } catch (e) {
    return { text, error: `${NAMES_FILE}: ${e instanceof Error ? e.message : String(e)}` }
  }
}

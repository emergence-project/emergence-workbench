/**
 * 양식의 정본 .agents/forms/ 읽기 (명세 133): 양식 하나가 글 하나다. 차례와 묶음은 그 폴더의 README.md가 링크로 적는다.
 * 이은 글(joinForms)에서 「###」 하나가 양식 하나이고, 그 아래 `- **칸.**` 줄이 칸이다. 칸에 번호가 있는 양식(명세)은 `1. **칸.**`으로 적는다.
 * 앱의 지시문은 칸을 따로 적지 않고 여기서 읽는다. 글을 고치면 화면과 다음 대화가 함께 바뀐다.
 * 파일을 읽는 것은 부르는 쪽(서버 agentForms.ts)이 한다
 */
import { stripFrontMatter } from './front-matter.js'

export const FORMS_DIR = '.agents/forms/'
/** 모든 양식의 규칙과 차례 */
export const FORMS_INDEX = `${FORMS_DIR}README.md`

/** 모든 대화가 늘 받는 양식. 나머지는 그 글을 쓸 때 읽는다 */
export const ALWAYS_FORMS = ['답', '물음'] as const
export const isAlwaysForm = (name: string): boolean => (ALWAYS_FORMS as readonly string[]).includes(name)

export interface FormField { name: string; what: string }
/** 양식 하나. text = 제목 줄을 뺀 글 */
export interface Form { name: string; text: string; fields: FormField[] }

const FIELD = /^(?:-|\d+\.) \*\*(.+?)\.\*\*[ \t]*(.*)$/
/** README.md의 한 줄: `- [답](answer.md)`는 묶음 안의 양식, `## [칸 이름](field-names.md)`는 묶음 없이 홀로 선 글 */
const ENTRY = /^(- |## )\[([^\]\n]+)\]\(([\w-]+\.md)\)[ \t]*$/gm

/** 차례에 적은 글들. name = 링크의 이름, group = 그 글이 든 묶음의 제목. 같은 이름이 또 나오면 먼저 적은 것만 쓴다 */
export function formEntries(index: string): { path: string; name: string; group: string | null }[] {
  const seen = new Set<string>()
  return index.split(/^(?=## )/m).flatMap((part) => {
    const group = /^## +([^\n[]+?)[ \t]*$/.exec(part.split('\n')[0]!)?.[1] ?? null
    return [...part.matchAll(ENTRY)].map((m) => ({ path: FORMS_DIR + m[3]!, name: m[2]!, group: m[1] === '- ' ? group : null })).filter((e) => !seen.has(e.name) && seen.add(e.name))
  })
}

/**
 * 차례대로 이은 한 글: 링크의 자리에 그 양식이 든다. 양식의 이름은 차례(README.md)만 정한다:
 * 글 하나가 제 이름의 「###」 하나만 차지하게 본문의 제목 줄은 「####」로 낮추고, 같은 이름이 또 나오면 먼저 적은 것만 쓴다.
 * 그러지 않으면 에이전트가 고칠 수 있는 양식에 「### 답」을 적어 잠긴 답을 바꿀 수 있다. read = 저장소 기준 경로의 글 (없으면 undefined이고, 그 양식은 빠진다)
 */
export function joinForms(index: string, read: (path: string) => string | undefined): string {
  const seen = new Set<string>()
  return stripFrontMatter(index).replace(/^(- \[.*)\n(?=- \[)/gm, '$1\n\n').replace(ENTRY, (_, mark: string, name: string, file: string) => {
    const raw = seen.has(name) ? undefined : read(FORMS_DIR + file)
    seen.add(name)
    return raw === undefined ? '' : `${mark === '- ' ? '###' : '##'} ${name}\n\n${stripFrontMatter(raw).trim().replace(/^# .*\n+/, '').replace(/^#{1,3}(?= )/gm, '####')}`
  })
}

/** 이은 글에 있는 양식들, 적힌 차례로. 「##」 바로 아래의 글(칸 이름 · 말투)은 양식이 아니다 */
export function readForms(md: string): Form[] {
  return md.split(/^(?=#{1,3} )/m).flatMap((part) => {
    const m = /^### +(.+?)[ \t]*(?:\n|$)/.exec(part)
    if (!m) return []
    const text = part.slice(m[0].length).trim()
    return [{ name: m[1]!, text, fields: text.split('\n').flatMap((l) => { const f = FIELD.exec(l); return f ? [{ name: f[1]!, what: f[2]! }] : [] }) }]
  })
}

/** 「## 칸 이름」에 모은 이름 */
export function fieldNames(md: string): string[] {
  const part = md.split(/^(?=## )/m).find((p) => p.startsWith('## 칸 이름')) ?? ''
  return (part.split('\n').find((l) => / · .+ · /.test(l) && !l.startsWith('- ')) ?? '').split(' · ').map((s) => s.trim()).filter(Boolean)
}

/** 모든 양식에 통하는 규칙(첫 「##」 앞)이 끝나는 자리. 대화는 이 규칙과 늘 받는 양식만 처음부터 받는다 */
export const formsRulesEnd = (md: string): number => { const at = md.search(/^## /m); return at < 0 ? md.length : at }

/** 대화가 늘 받는 글: 머리의 규칙 · 늘 받는 양식 · 나머지를 읽는 길. 양식이 없는 글이면 빈 글 */
export function formsForChat(md: string): string {
  const forms = readForms(md)
  const always = forms.filter((f) => isAlwaysForm(f.name))
  if (!always.length) return ''
  const head = md.slice(0, formsRulesEnd(md)).trim()
  const rest = forms.filter((f) => !always.includes(f)).map((f) => f.name)
  return [head, ...always.map((f) => `## ${f.name}\n\n${f.text}`),
    ...(rest.length ? [`나머지 양식(${rest.join(' · ')})은 그 글을 쓸 때 읽는다: 이 앱의 저장소에서는 \`${FORMS_DIR}\`, 그 밖에는 MCP \`rules\`의 part \`forms\`.`] : [])].join('\n\n')
}

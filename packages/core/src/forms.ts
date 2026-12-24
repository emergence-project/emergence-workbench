/**
 * 양식의 정본 .agents/forms.md 읽기 (명세 133 PR 6c): 「###」 하나가 양식 하나이고, 그 아래 `- **칸.**` 줄이 칸이다.
 * 앱의 지시문은 칸을 따로 적지 않고 여기서 읽는다. 글을 고치면 화면과 다음 대화가 함께 바뀐다.
 * 파일을 읽는 것은 부르는 쪽(서버 agentForms.ts)이 한다
 */
export const FORMS_FILE = '.agents/forms.md'

/** 모든 대화가 늘 받는 양식. 나머지는 그 글을 쓸 때 읽는다 */
export const ALWAYS_FORMS = ['답', '물음'] as const

export interface FormField { name: string; what: string }
/** 양식 하나. text = 제목 줄을 뺀 글 */
export interface Form { name: string; text: string; fields: FormField[] }

const FIELD = /^- \*\*(.+?)\.\*\*[ \t]*(.*)$/

/** 글에 있는 양식들, 적힌 차례로. 「##」 바로 아래의 글(칸 이름 · 말투)은 양식이 아니다 */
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

/** 대화가 늘 받는 글: 머리의 규칙 · 늘 받는 양식 · 나머지를 읽는 길. 양식이 없는 글이면 빈 글 */
export function formsForChat(md: string): string {
  const forms = readForms(md)
  const always = forms.filter((f) => (ALWAYS_FORMS as readonly string[]).includes(f.name))
  if (!always.length) return ''
  const head = md.split(/^## /m)[0]!.trim()
  const rest = forms.filter((f) => !always.includes(f)).map((f) => f.name)
  return [head, ...always.map((f) => `## ${f.name}\n\n${f.text}`),
    ...(rest.length ? [`나머지 양식(${rest.join(' · ')})은 그 글을 쓸 때 읽는다: 이 앱(Emergence Workbench) 저장소에서 일하면 \`${FORMS_FILE}\`, 아니면 MCP \`rules\`의 part \`forms\`.`] : [])].join('\n\n')
}

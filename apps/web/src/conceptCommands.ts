import { autocompletion, type Completion, type CompletionContext, type CompletionResult, snippet, startCompletion } from '@codemirror/autocomplete'
import type { EditorView } from '@codemirror/view'
import { BLOCK_KINDS, blockKindName, blockRefTo, conceptSnippet, CONCEPT_TEMPLATE, wikiLinkInner } from '@rw/core'
import { conceptsApi, docsApi } from './api'
import { slashQuery } from './conceptLiveParse'
import { flash } from './flash'
import { t } from './i18n'

/**
 * 개념노트 편집기의 명령 메뉴: 줄 머리나 빈칸 뒤에서 "/"를 치거나 ⌘K.
 * 본문 틀(Definition → Properties와 Proof → Examples), 수식, 개념 링크, 출처 인용을 넣는다.
 * `[[`를 치면 개념노트 이름을, `[@`를 치면 references.bib 항목을 찾아 준다.
 */
export interface Command { label: string; detail: string; tpl: string; then?: 'link' | 'cite' | 'block' }
/** 「개념노트 틀」 명령: 곁의 글은 틀의 절 이름 */
export function templateCommand(text: string): Command {
  const heads = [...text.matchAll(/^#{1,6}[ \t]+(.+)$/gm)].map((m) => m[1]!.trim())
  return { label: t('개념노트 틀', 'Concept note template'), detail: heads.join(' · '), tpl: conceptSnippet(text) }
}

const COMMANDS: Command[] = [
  // 기본 양식 (10/4 17:09): ## Definition 필수, Remarks는 쓸 때만. 정본은 core CONCEPT_TEMPLATE (명세 55, 서버의 새 개념노트와 같은 글).
  // 라이브러리에 제 틀이 있으면 명령을 열 때 그 글로 바꾼다 (명세 171, ownTemplate)
  templateCommand(CONCEPT_TEMPLATE),
  { label: t('정의', 'Definition'), detail: '## Definition', tpl: '## Definition\n\n${}' },
  { label: t('성질', 'Properties'), detail: '## Properties', tpl: '## Properties\n\n1. ${}' },
  { label: t('증명', 'Proof'), detail: t('**Proof.** … ∎ (접힘)', '**Proof.** … ∎ (folds)'), tpl: '**Proof.** ${} ∎' },
  { label: t('예', 'Examples'), detail: '## Examples', tpl: '## Examples\n\n${}' },
  { label: t('참고', 'Remarks'), detail: '## Remarks', tpl: '## Remarks\n\n${}' },
  { label: t('제목', 'Heading'), detail: t('## 제목', '## Heading'), tpl: '## ${}' },
  { label: t('작은 제목', 'Subheading'), detail: t('### 제목', '### Heading'), tpl: '### ${}' },
  // 노트 블록 (명세 123). 종류의 이름은 어느 화면 언어에서나 영어다
  ...BLOCK_KINDS.map((k) => ({ label: blockKindName(k), detail: `> [!${k}]`, tpl: `> [!${k}] \${${t('제목', 'title')}}\n> \${}` })),
  { label: t('수식 블록', 'Display math'), detail: '$$ … $$', tpl: '$$\n${}\n$$' },
  { label: t('줄 안 수식', 'Inline math'), detail: '$ … $', tpl: '$${}$' },
  { label: t('개념 링크', 'Concept link'), detail: t('[[이름]]', '[[name]]'), tpl: '[[${}]]', then: 'link' },
  { label: t('출처 인용', 'Cite source'), detail: t('[@키]', '[@key]'), tpl: '[@${}]', then: 'cite' },
  { label: t('목록', 'List'), detail: '- ', tpl: '- ${}' },
  { label: t('번호 목록', 'Numbered list'), detail: '1. ', tpl: '1. ${}' },
  { label: t('굵게', 'Bold'), detail: t('**글**', '**text**'), tpl: '**${}**' },
  { label: t('기울임', 'Italic'), detail: t('*글*', '*text*'), tpl: '*${}*' },
  { label: t('인용문', 'Quote'), detail: '> ', tpl: '> ${}' },
  { label: t('코드', 'Code'), detail: '``` … ```', tpl: '```\n${}\n```' },
  { label: t('표', 'Table'), detail: '| | |', tpl: '| ${} |  |\n| --- | --- |\n|  |  |' },
]

/** 개념노트 틀이 아닌 공통 명령 (제목, 수식, 링크, 인용 …): 연구노트·보조 노트도 쓴다 */
export const COMMON_COMMANDS = COMMANDS.slice(COMMANDS.findIndex((c) => c.tpl === '## ${}'))

/** slash: "/"까지 지운다 (찾는 말은 "/" 뒤부터 거른다) */
function commandOptions(slash: boolean, list: Command[]): Completion[] {
  return list.map((c, i) => ({
    label: c.label,
    detail: c.detail,
    boost: -i, // 본문 틀 순서대로
    apply: (view: EditorView, comp: Completion, from: number, to: number) => {
      snippet(c.tpl)(view, comp, slash ? from - 1 : from, to)
      if (c.then) setTimeout(() => startCompletion(view), 0)
    },
  }))
}

/** 개념노트의 명령 목록: 맨 앞의 틀은 라이브러리의 것. 읽지 못하면 기본 틀 */
const ownTemplate = (): Promise<Command[]> => conceptsApi.template().then((r) => [templateCommand(r.text), ...COMMANDS.slice(1)], () => COMMANDS)

const commandSource = (given?: Command[]) => async (ctx: CompletionContext): Promise<CompletionResult | null> => {
  const line = ctx.state.doc.lineAt(ctx.pos)
  const q = slashQuery(line.text.slice(0, ctx.pos - line.from))
  // ⌘K(또는 Ctrl+Space): 커서 자리에서 바로
  if (q === null && !(ctx.explicit && !ctx.matchBefore(/\[\[[^\]\n]*|\[@[^\]\n]*/))) return null
  const list = given ?? await ownTemplate()
  if (ctx.aborted) return null
  return q !== null ? { from: ctx.pos - q.length, options: commandOptions(true, list), validFor: /^[^\s/]*$/ } : { from: ctx.pos, options: commandOptions(false, list) }
}

async function linkSource(ctx: CompletionContext): Promise<CompletionResult | null> {
  const m = ctx.matchBefore(/\[\[[^\]\n|#]*/)
  if (!m) return null
  const q = m.text.slice(2)
  const items = await conceptsApi.list({ q: q || undefined, limit: 20, showEmpty: true }).then((r) => r.items).catch(() => [])
  if (ctx.aborted) return null
  const close = ctx.state.sliceDoc(ctx.pos, ctx.pos + 2) === ']]' ? '' : ']]'
  return {
    from: m.from + 2,
    filter: false,
    options: items.map((r) => ({ label: r.title, detail: r.subject || undefined, info: r.aliases.length ? t(`다른 이름: ${r.aliases.join(', ')}`, `Also called: ${r.aliases.join(', ')}`) : undefined, apply: wikiLinkInner(r.link ?? r.title, r.title) + close })),
  }
}

/** rid: 프로젝트 노트 편집기면 그 프로젝트 bib의 키도 함께 (명세 70 10번) */
export const citeSource = (rid?: string) => async (ctx: CompletionContext): Promise<CompletionResult | null> => {
  // 띄어쓰기도 받는다: "[@sample kempe 2020"처럼 저자·제목·연도 낱말로 찾고, 고르면 키로 바뀐다
  const m = ctx.matchBefore(/@[^\]\n;,]*/)
  if (!m || !/\[[^\]\n]*$/.test(ctx.state.sliceDoc(ctx.state.doc.lineAt(m.from).from, m.from))) return null
  const q = m.text.slice(1)
  const items = await (rid ? conceptsApi.bib(q, rid) : conceptsApi.bib(q)).catch(() => [])
  if (ctx.aborted) return null
  const close = /^[\];]/.test(ctx.state.sliceDoc(ctx.pos, ctx.pos + 1)) ? '' : ']'
  return {
    from: m.from + 1,
    filter: false,
    options: items.map((e) => ({ label: e.key, section: t('키·저자·제목·연도 낱말로 찾기', 'Search by key, author, title or year'), detail: [[e.author?.split(/ and /)[0], e.year].filter(Boolean).join(', '), e.title].filter(Boolean).join(' · ') || undefined, info: e.title, apply: e.key + close })),
  }
}

/** 연구노트에서 ![[ 뒤는 블록을 찾는 자리라 개념노트를 섞지 않는다 */
const notEmbed = (ctx: CompletionContext) => (ctx.matchBefore(/!\[\[[^\]\n]*/) ? null : linkSource(ctx))

/**
 * 끼워 넣은 블록은 한 줄에 혼자 있을 때만 그 글을 보인다. 문장 가운데에서 골랐으면 앞뒤 글과 문단을 나눈다.
 * before · after = 그 줄에서 `![[`의 앞과 찾던 말의 뒤. 목록 · 인용 표시만 있는 앞은 그대로 둔다. cut · skip = 앞 · 뒤에서 지울 빈칸의 수
 */
export function embedAlone(before: string, after: string): { lead: string; cut: number; tail: string; skip: number } {
  const text = !/^\s*(?:[-*+>]\s*|\d+[.)]\s+)*$/.test(before), rest = after.trim() !== ''
  return { lead: text ? '\n\n' : '', cut: text ? before.length - before.trimEnd().length : 0, tail: rest ? '\n\n' : '', skip: after.length - (rest ? after.trimStart().length : 0) }
}

/** ![[ 뒤: 같은 프로젝트의 다른 노트에 있는 블록. 이름표가 없으면 고를 때 그 노트에 붙인다 */
const blockSource = (rid: string, doc: string) => async (ctx: CompletionContext): Promise<CompletionResult | null> => {
  const m = ctx.matchBefore(/!\[\[[^\]\n]*/)
  if (!m) return null
  const q = m.text.slice(3).trim().toLowerCase()
  const items = (await docsApi(rid).blocks().catch(() => [])).filter((b) => b.doc !== doc && (b.label || !b.locked) && `${b.title} ${b.note} ${b.kind}`.toLowerCase().includes(q))
  if (ctx.aborted) return null
  return {
    from: m.from + 3,
    filter: false,
    options: items.slice(0, 20).map((b) => ({
      label: b.title || blockKindName(b.kind), detail: `${blockKindName(b.kind)} · ${b.note}`,
      apply: (view: EditorView, _c: Completion, from: number, to: number) => {
        const typed = view.state.sliceDoc(from - 3, to)
        void (async () => {
          const label = b.label ?? await docsApi(rid).labelBlock(b)
          // 이름표를 받는 사이 그 자리의 글이 바뀌었으면 넣지 않는다
          if (view.state.sliceDoc(from - 3, to) !== typed) return
          const close = view.state.sliceDoc(to, to + 2) === ']]' ? 2 : 0
          const ref = blockRefTo({ ...b, label }, doc)
const start = from - 3, end = to + close, line = view.state.doc.lineAt(from)
          const alone = embedAlone(view.state.sliceDoc(line.from, start), view.state.sliceDoc(end, line.to))
          const put = `${alone.lead}![[${ref}]]`
          view.dispatch({ changes: { from: start - alone.cut, to: end + alone.skip, insert: put + alone.tail }, selection: { anchor: start - alone.cut + put.length } })
        })().catch((e: Error) => flash(e.message, undefined, { error: true }))
      },
    })),
  }
}

/** commands: 명령 목록 (빼면 개념노트 틀과 공통 명령) — 연구노트·보조 노트는 자기 틀 + COMMON_COMMANDS */
export function conceptCommands(commands?: Command[], rid?: string, doc?: string) {
  return autocompletion({ override: [commandSource(commands), ...(rid && doc ? [blockSource(rid, doc), notEmbed] : [linkSource]), citeSource(rid)], icons: false, closeOnBlur: true })
}

// 작업 로그 (11/20 사용자 "이러한 작업대화가 대화창에서 나오는 것보다 사이드바에서 로그처럼 업데이트되는게 나을것 같아"):
// 에이전트의 생각 · 도구 묶음은 대화 본문에서 빼서 오른쪽 세부 패널의 「작업 로그」에 시간순으로 쌓는다.
// 대화에는 그 자리에 작은 「과정 n」 한 줄만 남고, 누르면 로그의 그 줄로 간다(세부 패널이 없는 좁은 자리에서는 그 자리에서 펼친다).
// 로그 줄의 번호를 누르면 대화의 그 자리로 돌아간다
import { useState } from 'react'
import { isReadTool, toolCode } from '@rw/core'
import type { ChatItem } from './api'
import { t } from './i18n'
import { ToolName } from './ToolName'
import { MemoText } from './memo'
import { Tag } from './parts/Tag'
import { TextButton } from './parts/Button'

export type Step = Extract<ChatItem, { kind: 'step' }>
type Think = Extract<ChatItem, { kind: 'think' }>
export type TextItem = Extract<ChatItem, { kind: 'text' }>
export type ResultItem = Extract<ChatItem, { kind: 'result' }>
/**
 * 로그 한 줄: 이어진 도구 묶음 하나(until = 다음 줄의 시각, 얼마나 일했는지), 생각 하나, 또는 앞 줄이 없는 중간 보고 하나. n은 1부터.
 * notes = 그 줄 뒤에 온 중간 보고 (끝난 차례에서 마지막 도구 앞의 에이전트 글, 12/2 시안 E 「말풍선 하나」)
 */
export type LogEntry = { n: number; at: string; notes?: TextItem[] } & ({ kind: 'steps'; items: Step[]; until?: string } | { kind: 'think'; item: Think; /** 아직 답하지 않은 문제가 나온 차례부터의 생각: 정답이 들어 있을 수 있어 답한 뒤에 보인다 (명세 176) */ held?: true } | { kind: 'note' })
/** 부품으로 조립한 카드 (명세 176): 끝난 차례에서는 그 차례의 답 말풍선 안에 든다 */
export type ScreenItem = Extract<ChatItem, { kind: 'screen' }>
export type EditItem = Extract<ChatItem, { kind: 'edit' }>
/** 한 차례에 고친 파일 하나 (여러 번 고쳤으면 합친 것) */
export type TurnEdit = { file: string; added: number; removed: number }
/** 한 차례에 고친 노트 하나 (12/28 피드백 「ㄴ 노트 n」). rid가 없으면 그 대화의 프로젝트 */
export type TurnNote = { kind: 'note'; file: string; rid?: string } | { kind: 'concept'; id: string }
/** 한 차례가 고친 것: 앱 고치기 대화는 파일(edits), 그 밖의 대화는 노트(notes) */
type TurnWork = { edits?: TurnEdit[]; notes?: TurnNote[] }
/** 대화 본문의 줄: 과정(로그 from..to 번), 끝난 차례의 답 말풍선(마지막 도구 뒤의 글 모두 + 차례 끝 줄 + 고친 것), 답 없이 끝난 차례의 고친 것, 끊긴 차례의 안내 말풍선(stopped: 끊기기 전 과정 + 안내 + 고친 파일), 그 밖의 한 줄 */
export type Block = { kind: 'proc'; from: number; to: number }
  | { kind: 'answer'; item: TextItem; texts: TextItem[]; screens?: ScreenItem[]; result?: ResultItem } & TurnWork
  | { kind: 'edits' } & TurnWork
  | { kind: 'stopped'; notices: Notice[]; proc?: { from: number; to: number }; edits?: TurnEdit[] }
  | { kind: 'one'; item: Exclude<ChatItem, { kind: 'step' | 'think' }> }
/** 차례를 끊은 안내: 멈춤 · 재시작 · 오류의 글과, 그때 끊긴 명령 */
export type Notice = Extract<ChatItem, { kind: 'error' | 'interrupted' }>

/**
 * 끝난 차례(차례 끝 줄 result로 닫힌 차례)의 에이전트 글을 나눈다 (12/2 사용자 결정 시안 E 안 A):
 * 마지막 도구 · 생각(과 마지막 지시) 뒤의 글은 답(answer), 그 앞의 글과 하위 에이전트 글은 중간 보고(note).
 * 아직 도는 차례(뒤에 result가 없음)의 글은 지금처럼 본문에 둔다: 도는 중에 말풍선이 생겼다 접혔다 하지 않게
 */
function textRoles(items: ChatItem[]): Map<ChatItem, 'note' | 'answer'> {
  const roles = new Map<ChatItem, 'note' | 'answer'>()
  let start = 0
  items.forEach((it, end) => {
    if (it.kind !== 'result') return
    let pivot = -1
    for (let i = start; i < end; i++) {
      const x = items[i]!
      if (x.kind === 'step' || x.kind === 'think' || (x.kind === 'user' && !x.queued)) pivot = i
    }
    for (let i = start; i < end; i++) {
      const x = items[i]!
      if (x.kind === 'text') roles.set(x, x.sub || i < pivot ? 'note' : 'answer')
    }
    start = end + 1
  })
  return roles
}

/** 고친 줄을 파일마다 하나로 (처음 고친 차례대로, +n −n은 합) */
function byFile(edits: EditItem[]): TurnEdit[] {
  const files = new Map<string, TurnEdit>()
  for (const e of edits) {
    const f = files.get(e.file)
    if (f) { f.added += e.added; f.removed += e.removed } else files.set(e.file, { file: e.file, added: e.added, removed: e.removed })
  }
  return [...files.values()]
}

/** 대화 줄로 남길 고침: 작은 실수(명세 136)와 명령으로 고친 파일은 모으지 않는다 */
const isNoteEdit = (it: ChatItem): it is EditItem => it.kind === 'edit' && !it.small && !it.via

/**
 * 한 차례에 고친 노트를 하나씩 (처음 고친 차례대로). 개념노트의 고침은 고친 줄이 없어 도구 줄(concept_edit)에서 찾고,
 * 다른 프로젝트의 노트는 도구 줄의 「<프로젝트> · <파일>」에서 프로젝트를 찾는다 (서버 agentPolicy.ts의 describeStep)
 */
function notesOf(turn: ChatItem[], refused: ReadonlySet<string>): TurnNote[] {
  const out = new Map<string, TurnNote>()
  const homes = new Map<string, string>()
  for (const it of turn) {
    if (it.kind !== 'step' || toolCode(it.tool) !== 'note_edit') continue
    const at = it.summary.indexOf(' · ')
    if (at > 0 && !it.summary.slice(0, at).includes('/')) homes.set(it.summary.slice(at + 3), it.summary.slice(0, at))
  }
  for (const it of turn) {
    if (isNoteEdit(it)) { const rid = homes.get(it.file); out.set(`n:${it.file}`, { kind: 'note', file: it.file, ...(rid && { rid }) }) }
    else if (it.kind === 'step' && toolCode(it.tool) === 'concept_edit' && it.summary && !(it.call && refused.has(it.call))) out.set(`c:${it.summary}`, { kind: 'concept', id: it.summary })
  }
  return [...out.values()]
}

/**
 * 차례 끝 줄(result) 없이 끊긴 차례의 끝 자리(그 바로 뒤 줄의 번호)와 끊은 안내 (12/27 피드백: 끊긴 차례의 고침이 다음 차례의 답에 붙었다).
 * 끊겼다고 보는 때: 다음 차례의 말 바로 앞에 안내가 있거나, 그 말이 차례를 연 말(point)일 때, 그리고 쉬는 대화(live 아님)의 끝.
 * 줄 섰던 말은 읽힌 뒤 표시 없이 앞 차례 가운데에 남는다: 사용자 말만 보고 차례를 나누지 않는다
 */
function stoppedTurns(items: ChatItem[], live: boolean): Map<number, Notice[]> {
  const stops = new Map<number, Notice[]>()
  let start = 0
  for (let end = 0; end <= items.length; end++) {
    const it = items[end]
    if (it?.kind === 'result') { start = end + 1; continue }
    if (it ? it.kind !== 'user' || it.queued || it.mid : live) continue
    const turn = items.slice(start, end).filter((x) => x.kind !== 'todos' && x.kind !== 'edit' && !(x.kind === 'user' && x.queued))
    const notices: Notice[] = []
    for (let x = turn.pop(); x?.kind === 'error' || x?.kind === 'interrupted'; x = turn.pop()) notices.unshift(x)
    if (it?.kind === 'user' && !it.point && !notices.length) continue
    // 끝난 차례 뒤에 홀로 온 오류 줄은 끊긴 차례가 아니다
    if (items.slice(start, end).some((x) => x.kind !== 'error' && x.kind !== 'interrupted' && x.kind !== 'todos')) stops.set(end, notices)
    start = end
  }
  return stops
}

/**
 * 답하지 않은 문제가 나온 차례부터 그 뒤의 생각 모두 (명세 176 C4): 다음 차례에 힌트를 물어도 그 생각에 정답이 적힐 수 있다.
 * 차례의 처음은 카드보다 먼저 끝난 마지막 차례의 끝 줄 뒤다. 사용자 말로는 나누지 않는다: 줄 섰다 읽힌 말은 차례 가운데에 표시 없이 남는다.
 * 긴 대화에서 앞줄이 잘리면 카드만 뒤로 밀려 남으므로(agentChatsBase.ts write), 카드보다 늦은 끝 줄은 시각으로 건너뛴다
 */
function heldThoughts(items: ChatItem[]): Set<ChatItem> {
  let from = items.length
  for (const [i, x] of items.entries()) {
    if (x.kind !== 'screen' || !x.pages.some((p) => p.quiz && p.quiz.mine === undefined)) continue
    const before = items.slice(0, i).map((y) => y.kind === 'result' && y.at <= x.at)
    from = Math.min(from, before.lastIndexOf(true) + 1)
  }
  return new Set(items.slice(from).filter((x) => x.kind === 'think'))
}

/**
 * 대화 줄을 본문(blocks)과 작업 로그(log)로 나눈다. 할 일 줄 · 기다리는 지시는 입력란 위에 따로 보이므로 둘 다에서 뺀다.
 * foldEdits(앱 고치기 대화, 12/26 사용자 결정): 끝난 차례의 고친 파일 줄을 본문에서 빼어 그 차례의 답 아래 「ㄴ 변경사항 n」 하나로 모은다.
 * 끊긴 차례는 끊기기 전 과정 · 안내 · 고친 파일을 안내 말풍선 하나로 묶는다 (12/27 사용자 결정).
 * 그 밖의 대화는 끝난 차례의 노트 고침 줄을 그 차례의 답 아래 「ㄴ 노트 n」 하나로 모은다 (12/28 피드백, 검토는 노트에서).
 * 도는 차례(live)의 줄은 그대로 둔다
 */
export function chatLog(items: ChatItem[], foldEdits = false, live = true): { blocks: Block[]; log: LogEntry[] } {
  const blocks: Block[] = []
  const log: LogEntry[] = []
  const roles = textRoles(items)
  // 끊긴 차례를 말풍선 하나로 묶는 것은 앱 고치기 대화만. 그 밖의 대화는 안내를 줄로 두고 고친 노트만 모은다
  const stops = new Map([...stoppedTurns(items, live)].map(([end, notices]) => [end, foldEdits ? notices : []] as const))
  const cut = new Set<ChatItem>([...stops.values()].flat())
  const lastEnd = Math.max(items.map((x) => x.kind).lastIndexOf('result'), ...stops.keys())
  const refused = new Set(items.flatMap((x) => (x.kind === 'blocked' && x.call ? [x.call] : [])))
  const held = heldThoughts(items)
  let edits: EditItem[] = []
  let from = 0
  /** items[from, end)의 차례가 고친 것을 꺼낸다 */
  const take = (end: number): TurnWork | undefined => {
    const files = byFile(edits), notes = foldEdits ? [] : notesOf(items.slice(from, end), refused)
    edits = []; from = end
    return files.length ? { edits: files } : notes.length ? { notes } : undefined
  }
  let answer: Extract<Block, { kind: 'answer' }> | null = null
  // 답 앞에 놓인 카드는 답이 나올 때까지 제자리에 두었다가, 답이 나오면 그 말풍선으로 옮긴다
  let screens: Extract<Block, { kind: 'one' }>[] = []
  const close = (at: string) => { const last = log[log.length - 1]; if (last?.kind === 'steps' && !last.until) last.until = at }
  const stop = (end: number) => {
    const notices = stops.get(end)
    if (!notices) return
    const work = take(end)
    if (notices[0]) {
      close(notices[0].at)
      const last = blocks[blocks.length - 1]
      if (last?.kind === 'proc') blocks.pop()
      blocks.push({ kind: 'stopped', notices, ...(last?.kind === 'proc' && { proc: { from: last.from, to: last.to } }), ...(work?.edits && { edits: work.edits }) })
    } else if (work) blocks.push({ kind: 'edits', ...work })
  }
  for (const [i, it] of items.entries()) {
    stop(i)
    if (it.kind === 'todos' || cut.has(it) || (it.kind === 'user' && it.queued)) continue
    if (it.kind === 'edit' && i < lastEnd && foldEdits) { edits.push(it); continue }
    if (isNoteEdit(it) && i < lastEnd) continue
    const lastBlock = blocks[blocks.length - 1], lastLog = log[log.length - 1]
    const role = roles.get(it)
    if (it.kind === 'step' || it.kind === 'think' || role === 'note') {
      const inProc = lastBlock?.kind === 'proc'
      // 중간 보고는 앞 로그 줄에 붙는다. 그 뒤 도구는 새 줄 (시간 차례가 그대로 보이게)
      if (it.kind === 'text') {
        close(it.at)
        if (inProc && lastLog) { (lastLog.notes ??= []).push(it); continue }
      } else if (it.kind === 'step' && inProc && lastLog?.kind === 'steps' && !lastLog.notes?.length) { lastLog.items.push(it); continue }
      else close(it.at)
      const n = log.length + 1
      log.push(it.kind === 'step' ? { n, at: it.at, kind: 'steps', items: [it] } : it.kind === 'think' ? { n, at: it.at, kind: 'think', item: it, ...(held.has(it) && { held: true as const }) } : it.kind === 'text' ? { n, at: it.at, kind: 'note', notes: [it] } : { n, at: it.at, kind: 'note' })
      if (inProc) lastBlock.to = n
      else blocks.push({ kind: 'proc', from: n, to: n })
      continue
    }
    close(it.at)
    if (it.kind === 'text' && role === 'answer') {
      if (answer) answer.texts.push(it)
      else {
        const inside = screens.flatMap((b) => (b.item.kind === 'screen' ? [b.item] : []))
        for (const b of screens) blocks.splice(blocks.indexOf(b), 1)
        screens = []
        answer = { kind: 'answer', item: it, texts: [it], ...(inside.length && { screens: inside }) }
        blocks.push(answer)
      }
      continue
    }
    // 차례 끝 줄은 그 차례의 답 말풍선 아래 한 줄로 합친다 (답이 없는 차례는 지금처럼 따로)
    const work = it.kind === 'result' ? take(i) : undefined
    if (it.kind === 'result' && answer) { answer.result = it; Object.assign(answer, work); answer = null; continue }
    if (it.kind === 'result' || (it.kind === 'user' && !it.auto)) { answer = null; screens = [] }
    if (it.kind === 'screen' && answer) { (answer.screens ??= []).push(it); continue }
    const one: Extract<Block, { kind: 'one' }> = { kind: 'one', item: it }
    if (it.kind === 'screen') screens.push(one)
    blocks.push(one)
    if (work) blocks.push({ kind: 'edits', ...work })
  }
  stop(items.length)
  return { blocks, log }
}

/** 그 줄이 시작한 때. 고친 파일 줄은 제 시각이 없다 */
export const blockAt = (b: Block, log: LogEntry[]): string | undefined => (b.kind === 'proc' ? log[b.from - 1]?.at : b.kind === 'stopped' ? b.notices[0]?.at : b.kind === 'edits' ? undefined : b.item.at)

/**
 * 줄마다 바뀌지 않는 이름(React key). 순서 번호를 쓰면 앞줄이 잘리거나 묶일 때 요소가 다른 줄의 글로 바뀌어, 보던 줄을 지키지 못한다 (12/28, chatPlace.ts)
 */
export function blockKeys(blocks: Block[], log: LogEntry[]): string[] {
  const used = new Map<string, number>()
  let last = ''
  return blocks.map((b) => {
    const at = b.kind === 'edits' ? last : blockAt(b, log)
    const name = `${b.kind === 'one' ? b.item.kind : b.kind} ${at ?? ''}`
    const n = used.get(name) ?? 0
    used.set(name, n + 1)
    return (last = n ? `${name} ${n}` : name)
  })
}

/** 답 말풍선의 원문 Markdown (복사 단추가 옮기는 글) */
export const answerText = (b: Extract<Block, { kind: 'answer' }>) => b.texts.map((x) => x.text.trim()).join('\n\n')

export const isAgentStep = (s: Step) => s.tool === 'Task' || s.tool === 'Agent'
const isReadStep = (s: Step) => isReadTool(s.tool)

export const secondsName = (s: number) => (s < 60 ? t(`${s}초`, `${s}s`) : t(`${Math.round(s / 60)}분`, `${Math.round(s / 60)} min`))

/** 도구 묶음의 요약: n초 동안 일함 · 읽기 n번 · 도구 n번 · 하위 에이전트 n (범위 밖 n) */
export function stepsSummary(items: Step[], until?: string): string {
  const agents = items.filter(isAgentStep).length
  const reads = items.filter(isReadStep).length
  const outside = items.filter((s) => s.outside).length
  const tools = items.length - agents - reads
  const from = Date.parse(items[0]?.at ?? '')
  const to = Date.parse(until ?? items[items.length - 1]?.at ?? '')
  const secs = Number.isFinite(from) && Number.isFinite(to) ? Math.round((to - from) / 1000) : 0
  return [
    secs >= 1 ? t(`${secondsName(secs)} 동안 일함`, `Worked for ${secondsName(secs)}`) : '',
    reads ? t(`읽기 ${reads}번`, `${reads} read${reads > 1 ? 's' : ''}`) : '',
    tools ? t(`도구 ${tools}번`, `${tools} tool call${tools > 1 ? 's' : ''}`) : '',
    agents ? t(`하위 에이전트 ${agents}`, `${agents} subagent${agents > 1 ? 's' : ''}`) : '',
    outside ? t(`범위 밖 ${outside}`, `${outside} outside scope`) : '',
  ].filter(Boolean).join(' · ')
}

/** 대화의 「과정 n」 줄에 붙는 짧은 말: 걸린 시간 · 도구 수 (생각만이면 「생각」) · 중간 보고 수 */
export function procSummary(entries: LogEntry[]): string {
  const steps = entries.flatMap((e) => (e.kind === 'steps' ? e.items : []))
  const notes = entries.reduce((n, e) => n + (e.notes?.filter((x) => !x.sub).length ?? 0), 0)
  const noted = notes ? t(`중간 보고 ${notes}`, `${notes} interim report${notes > 1 ? 's' : ''}`) : ''
  const last = entries[entries.length - 1]
  const until = last?.kind === 'steps' ? last.until : last?.at
  const work = steps.length ? stepsSummary([{ ...steps[0]!, at: entries[0]!.at }, ...steps.slice(1)], until) : entries.some((e) => e.kind === 'think') ? t('생각', 'Thinking') : ''
  return [work, noted].filter(Boolean).join(' · ') || t('생각', 'Thinking')
}

export const procName = (from: number, to: number) => t(`과정 ${from}${to > from ? `–${to}` : ''}`, `Steps ${from}${to > from ? `–${to}` : ''}`)

function StepLine({ s }: { s: Step }) {
  const [open, setOpen] = useState(false)
  // 격리 안에서 묻지 않고 돈 명령: 전체 글과 결과 (명세 134)
  const log = [s.command, s.output].filter(Boolean).join('\n\n')
  const line = (
    <div className={`ac-step${s.sub ? ' sub' : ''}`} data-ui="도구 줄">
      <ToolName tool={s.tool} />
      <span className="ac-sum" title={s.summary}>{s.summary}</span>
      {s.outside && <Tag data-ui="범위 밖 태그" title={t('이 대화의 범위 밖을 읽었습니다', 'Read outside this conversation\'s scope')}>{t('범위 밖', 'Outside scope')}</Tag>}
      {log && <TextButton sm className="ac-step-more" data-ui="명령 기록 펼치기" aria-expanded={open} onClick={() => setOpen(!open)}>{s.failed ? t('실패', 'Failed') : t('결과', 'Result')} {open ? '▾' : '›'}</TextButton>}
    </div>
  )
  return open ? <>{line}<pre className="ac-step-log mono">{log}</pre></> : line
}

const clock = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}` }
const firstLine = (s: string) => s.split('\n').find((l) => l.trim())?.trim() ?? ''

/** 중간 보고 한 줄 (하위 에이전트 글은 「하위 에이전트」): 로그 줄 아래에 늘 보인다 */
function NoteLine({ it }: { it: TextItem }) {
  return (
    <div className="ac-log-note" data-ui="중간 보고">
      <span className="ac-log-note-k">{it.sub ? t('하위 에이전트', 'Subagent') : t('중간 보고', 'Interim report')}</span>
      <MemoText text={it.text} />
    </div>
  )
}

const HELD = () => t('문제에 답하면 보입니다', 'Shown after you answer the questions')

/** 로그 한 줄: 시각 · 번호(누르면 대화의 그 자리로) · 요약(누르면 펼침). 접힌 도구 묶음은 마지막 도구를 옅게 한 줄, 그 뒤 중간 보고 */
export function LogLine({ e, open, onToggle, hit, onBack }: { e: LogEntry; open: boolean; onToggle(): void; hit?: boolean; onBack?(): void }) {
  const last = e.kind === 'steps' ? e.items[e.items.length - 1] : undefined
  return (
    <li className={`ac-log-line${hit ? ' hit' : ''}`} data-log-n={e.n}>
      <div className="ac-log-row">
        <span className="ac-log-at mono">{clock(e.at)}</span>
        {onBack
          ? <TextButton className="ac-log-n" data-ui="과정에서 대화로" data-tip={t('대화의 이 자리로', 'Go to this point in the conversation')} onClick={onBack}>{e.n}</TextButton>
          : <span className="ac-log-n muted">{e.n}</span>}
        {e.kind === 'steps'
          ? <TextButton sm className="ac-steps-toggle" data-ui="도구 줄 펼치기" aria-expanded={open} onClick={onToggle}>{stepsSummary(e.items, e.until) || t('도구', 'Tools')} {open ? '▾' : '›'}</TextButton>
          : e.kind === 'think' ? <TextButton sm className="ac-steps-toggle" data-ui="에이전트 생각" aria-expanded={open} onClick={onToggle}>{t('생각', 'Thinking')} {open ? '▾' : '›'}</TextButton> : null}
      </div>
      {!open && last && <div className="ac-log-hint"><ToolName tool={last.tool} /><span className="ac-sum" title={last.summary}>{last.summary}</span></div>}
      {!open && e.kind === 'think' && <div className="ac-log-hint"><span className="ac-sum">{e.held ? HELD() : firstLine(e.item.text)}</span></div>}
      {open && (e.kind === 'steps' ? <div className="ac-log-body">{e.items.map((s, i) => <StepLine key={i} s={s} />)}</div> : e.kind === 'think' ? <div className="ac-think ac-log-body"><MemoText text={e.held ? HELD() : e.item.text} /></div> : null)}
      {e.notes?.map((x, i) => <NoteLine key={i} it={x} />)}
    </li>
  )
}

// ---------- 대화 안의 과정 줄 ----------

/**
 * 대화 본문의 「과정 n–m · 요약 ›」 한 줄. 누르면 그 자리에서 로그 줄을 펼친다 (11/20 16:05 진행: 세부 패널의 작업 로그를 없애고
 * 보통 에이전트처럼 대화 안에 접어 둔다). 지금 쓰는 도구는 입력란 위의 「작업 중」 줄이 보인다 (ChatWorking.tsx)
 */
export function ProcLine(p: { from: number; to: number; steps: LogEntry[] }) {
  return <li className="ac-proc" data-from={p.from} data-to={p.to}><ProcSteps {...p} /></li>
}

/** 과정 줄의 속: 대화 본문의 줄과 끊긴 차례의 안내 말풍선(AgentStopped.tsx)이 함께 쓴다. steps = 로그의 from..to번 줄 */
export function ProcSteps({ from, to, steps: entries }: { from: number; to: number; steps: LogEntry[] }) {
  const [inline, setInline] = useState(false)
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  return (
    <>
      <TextButton sm muted className="ac-proc-toggle" data-ui="과정 표시" aria-expanded={inline} onClick={() => setInline(!inline)}>
        {procName(from, to)} · {procSummary(entries)} {inline ? '▾' : '›'}
      </TextButton>
      {inline && <ol className="ac-log-list inline">{entries.map((e) => <LogLine key={e.n} e={e} open={open.has(e.n)} onToggle={() => setOpen((o) => { const s = new Set(o); if (s.has(e.n)) s.delete(e.n); else s.add(e.n); return s })} />)}</ol>}
    </>
  )
}

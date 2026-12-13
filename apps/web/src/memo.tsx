import { JOURNAL_LABEL, parseInline, parseMemo, RESEARCH_TARGET, type Inline, type JournalEntry, type MemoBlock } from '@rw/core'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { CodeBlock } from './CodeBlock'
import { journalWhen } from './format'
import { go } from './router'
import { ListArea } from './parts/ListArea'
import { SendBox } from './parts/SendArea'
import { Icon } from './icons'
import { askConfirm } from './askText'
import { journalDeletePrompt, journalEntryActions } from './journalActions'
import { isNoteTarget, journalTargetRoute, type NoteOf } from './journalTargets'
import { shown, t } from './i18n'
import { journalTextLabel } from './recordLabels'
import { looksLikeRepoPath, RepoPathContext } from './repoPaths'
import { textLinks } from './textLinks'
import { AppLinkCode, AppLinkText, MdLink } from './AppLinkText'
import { draftMap } from './unsent'
import { EmptyBox } from './parts/Empty'
import { IconButton, TextButton } from './parts/Button'
export { isNoteTarget } from './journalTargets'
export { AppLinkProvider } from './AppLinkText'

/** 글 속 주소(https://…)는 새 창으로 여는 링크로, 나머지는 그대로 (앱 안 링크 포함). 메모 본문 밖의 한 줄 글도 이것을 쓴다 */
export function LinkText({ text }: { text: string }) {
  return <>{textLinks(text).map((x, j) => x.kind === 'url'
    ? <TextButton key={j} className="memo-link" href={x.text} target="_blank" rel="noreferrer noopener">{x.text}</TextButton>
    : <AppLinkText key={j} text={x.text} />)}</>
}

function InlineText({ parts }: { parts: Inline[] }) {
  return <>{parts.map((p, i) => {
    switch (p.kind) {
      case 'math': return <span key={i} className={p.display ? 'memo-math-block' : undefined} dangerouslySetInnerHTML={{ __html: katex.renderToString(p.tex, { throwOnError: false, displayMode: !!p.display }) }} />
      case 'bold': return <strong key={i}>{p.text}</strong>
      case 'code': return <AppLinkCode key={i} text={p.text} />
      // 앱 안 링크 · 저장소 경로 링크의 이름은 코드 글씨로 그리지 않는다 (기호 + 밑줄 글로 코드와 가름, 12/2 피드백 19:13)
      case 'link': { const name = p.text.replace(/`/g, ''); return <MdLink key={i} to={p.href} name={name}>{p.href.startsWith('#/') || looksLikeRepoPath(p.href) ? name : <InlineText parts={parseInline(p.text)} />}</MdLink> }
      default: return <span key={i}><LinkText text={p.text} /></span>
    }
  })}</>
}

/** 같은 이름의 줄 단추를 가려 부르게 이름 뒤에 붙이는 글 (도구·화면 읽기 프로그램용) */
const short = (t: string) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > 40 ? `${x.slice(0, 40)}…` : x }

/** 칸이 이만큼 넘는 표는 칸 안에서 줄을 바꾸지 않고 옆으로 넘긴다 (한 칸이 몇 글자 폭이 되지 않게) */
const MANY_COLUMNS = 6

function MemoBlockView({ b }: { b: MemoBlock }) {
  switch (b.kind) {
    case 'math': return <div className="memo-math-block" dangerouslySetInnerHTML={{ __html: katex.renderToString(b.tex, { throwOnError: false, displayMode: true }) }} />
    case 'pre': return <CodeBlock lang={b.lang} text={b.text} />
    // 짧은 글 속 제목이라 h1은 쓰지 않고 h3부터 (# · ## → h3, ### → h4, 그 밑은 h5)
    case 'heading': { const H = b.level <= 2 ? 'h3' : b.level === 3 ? 'h4' : 'h5'; return <H className="memo-h"><InlineText parts={b.inline} /></H> }
    case 'para': return <p>{b.lines.map((line, j) => <span key={j}>{j > 0 && <br />}<InlineText parts={line} /></span>)}</p>
    // 인용 (12/2 피드백): 노트 화면(.ob-md blockquote)과 같은 왼쪽 선
    case 'quote': return <blockquote className="memo-quote">{b.blocks.map((x, j) => <MemoBlockView key={j} b={x} />)}</blockquote>
    // 넓은 표는 칸 안에서 줄을 바꿔 폭 안에 넣는다 (12/2 피드백). 칸이 아주 많은 표만 옆으로 넘긴다
    case 'table': return (
      <div className="memo-table-wrap"><table className={`memo-table${b.head.length > MANY_COLUMNS ? ' many' : ''}`}>
        <thead><tr>{b.head.map((cell, j) => <th key={j} style={{ textAlign: b.align[j] ?? undefined }}><InlineText parts={cell} /></th>)}</tr></thead>
        <tbody>{b.rows.map((row, r) => <tr key={r}>{row.map((cell, j) => <td key={j} style={{ textAlign: b.align[j] ?? undefined }}><InlineText parts={cell} /></td>)}</tr>)}</tbody>
      </table></div>
    )
    case 'list': {
      // 번호는 항목마다 value로 준다 (하위 항목이 섞여도, 첫 번호가 1이 아니어도 적은 차례대로)
      const Tag = b.items.some((it) => it.ordered) ? 'ol' : 'ul'
      return <Tag>{b.items.map((it, j) => <li key={j} value={it.num} style={{ marginLeft: `calc(var(--sp-4) * ${it.depth})`, listStyleType: it.ordered ? undefined : it.depth === 0 ? 'disc' : it.depth === 1 ? 'circle' : 'square' }}><InlineText parts={it.inline} /></li>)}</Tag>
    }
  }
}

/** 메모 본문: 제목(#)·목록(-, *, 1.)·굵게·코드·코드 블록·수식·표·인용(>)·링크를 그린다 */
export function MemoText({ text }: { text: string }) {
  const blocks = useMemo(() => parseMemo(text), [text])
  return <div className="memo-text">{blocks.map((b, i) => <MemoBlockView key={i} b={b} />)}</div>
}

/** 메모 입력칸. 빠른 메모 창과 메모 탭이 함께 쓴다 */
/** 빠른 메모를 Esc · 바깥 누르기로 닫아도 적던 글이 남게: 붙는 곳마다 하나, 저장하면 지운다 (화면을 새로 열면 없어진다) */
const quickDrafts = draftMap<string>()

export function MemoComposer({ target, targetLabel, autoFocus, compact, keepDraft, onSave, onEscape }: {
  target: string
  targetLabel: string
  autoFocus?: boolean
  compact?: boolean
  /** 닫았다 다시 열어도 적던 글을 되살린다 (빠른 메모) */
  keepDraft?: boolean
  onSave(kind: 'memo' | 'todo', text: string, target: string): Promise<void>
  onEscape?(): void
}) {
  const [text, setText] = useState(() => (keepDraft ? quickDrafts.get(target) ?? '' : ''))
  useEffect(() => { if (!keepDraft) return; if (text.trim()) quickDrafts.set(target, text); else quickDrafts.delete(target) }, [keepDraft, target, text])
  const [todo, setTodo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (!autoFocus || !ta.current) return; ta.current.focus(); const n = ta.current.value.length; ta.current.setSelectionRange(n, n) }, [autoFocus])

  const save = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    try {
      await onSave(todo ? 'todo' : 'memo', text.trim(), target)
      // 저장하면 창이 먼저 닫혀(QuickMemo) 아래 setText가 닿지 않는다: 적던 글을 여기서 지운다
      if (keepDraft) quickDrafts.delete(target)
      setText(''); setTodo(false); setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const has = text.trim() !== ''
  return (
    <SendBox className={`memo${compact ? ' compact' : ''}${has ? ' has-text' : ''}`} data-ui="메모 입력" onSend={() => void save()} onKeyDown={(e) => {
      // ⌘↵ · Esc는 칸 전체에서: 할 일로 단추로 옮겨 간 뒤에도 (11/19 피드백 09:04)
      if (e.key === 'Escape' && !e.nativeEvent.isComposing) onEscape?.()
    }}>
      <ListArea ref={ta} rows={compact ? 1 : 3} value={text} aria-label={t('메모', 'Memo')}
        placeholder={compact ? t(`${targetLabel}에 메모 — 생각, 의문, 다음 할 일 (- 목록, $수식$)`, `Memo on ${targetLabel}: thoughts, doubts, next steps (- list, $math$)`) : t('떠오른 생각을 적고 ⌘↵ — Esc로 닫기. - 로 목록, $…$로 수식', 'Write a thought and press ⌘↵. Esc closes. - for a list, $…$ for math')}
        onText={setText} />
      <div className="memo-bar">
        <span className="memo-chip" data-ui="붙는 곳" title={t('이 메모가 붙는 곳', 'Where this memo is attached')}>↳ {targetLabel}</span>
        <button data-ui="할 일로 버튼" className={`memo-chip${todo ? ' on' : ''}`} onClick={() => setTodo((v) => !v)} aria-pressed={todo}>{t('할 일로', 'As to-do')}</button>
        {error && <span className="error-text">{error}</span>}
        <span className="sp" />
        <span className="memo-hint">{t('오늘 일지에 저장 · ⌘↵', "Saves to today's journal · ⌘↵")}</span>
        <button className="ac-send memo-send" data-ui="저장 버튼" aria-label={t('메모 저장', 'Save memo')} disabled={!has || busy} onClick={() => void save()}>
          <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </div>
    </SendBox>
  )
}

/**
 * 메모·할 일이 붙은 곳: 옛 블록 노트 id(같은 이름의 노트), 연구 전체(RESEARCH_TARGET), 또는 TeX·Markdown 노트 파일.
 */
export const targetTitle = (target: string, noteOf: NoteOf) => isNoteTarget(target) ? target.split('/').pop()! : noteOf(target)?.title ?? target
export const openTarget = (rid: string, target: string, noteOf: NoteOf) => go(journalTargetRoute(rid, target, noteOf))

/** 화면 아래쪽에 뜨는 빠른 메모 창 */
export function QuickMemo({ target, targetLabel, onClose, onSave }: {
  target: string; targetLabel: string; onClose(): void; onSave(kind: 'memo' | 'todo', text: string, target: string): Promise<void>
}) {
  return (
    <div className="quick" data-ui="빠른 메모" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="quick-box">
        <span className="quick-label">{t('빠른 메모', 'Quick memo')}</span>
        <MemoComposer autoFocus keepDraft target={target} targetLabel={targetLabel} onEscape={onClose}
          onSave={async (k, t, g) => { await onSave(k, t, g); onClose() }} />
      </div>
    </div>
  )
}

/** 일지를 날짜별로. 메모·할 일은 고치기·지우기, 완료 기록은 지우기만 한다. */
export function MemoList({ entries, rid, noteOf, onToggle, onEdit, onDelete, hideTodoKind = false, empty }: {
  entries: JournalEntry[]
  rid: string
  noteOf: NoteOf
  onToggle(e: JournalEntry): void
  onEdit?(e: JournalEntry, text: string): Promise<void>
  onDelete?(e: JournalEntry): void
  hideTodoKind?: boolean
  empty: string
}) {
  if (entries.length === 0) return <EmptyBox center className="memo-empty">{empty}</EmptyBox>
  const links = new Map<string, number>()
  for (const entry of entries) if (entry.link) links.set(entry.link, (links.get(entry.link) ?? 0) + 1)
  let day = ''
  // 일지 메모 글 속 저장소 경로도 링크로 (10/19). 기록이 아니라 "경로 고치기"는 없다
  return (
    <RepoPathContext.Provider value={{ rid }}>
      {entries.map((e) => {
        const head = e.date !== day ? (day = e.date, <div key={`d-${e.date}`} className="memo-day" data-ui="날짜">{journalWhen(e.date, '').trim() || e.date}</div>) : null
        const key = e.link && links.get(e.link) === 1 ? `linked:${e.link}` : `position:${e.date}:${e.index}`
        return <Fragment key={key}>{head}<MemoItem key="entry" e={e} rid={rid} noteOf={noteOf} onToggle={onToggle} onEdit={onEdit} onDelete={onDelete} hideTodoKind={hideTodoKind} /></Fragment>
      })}
    </RepoPathContext.Provider>
  )
}

function MemoItem({ e, rid, noteOf, onToggle, onEdit, onDelete, hideTodoKind }: {
  e: JournalEntry; rid: string; noteOf: NoteOf; onToggle(e: JournalEntry): void
  onEdit?(e: JournalEntry, text: string): Promise<void>; onDelete?(e: JournalEntry): void
  hideTodoKind: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const { editable, deletable } = journalEntryActions(e.kind)
  const save = () => {
    if (draft === null || !onEdit) return
    if (!draft.trim() || draft.trim() === e.text) return setDraft(null)
    onEdit(e, draft).then(() => setDraft(null)).catch(() => undefined)
  }
  return (
    <div className={`memo-item${e.done ? ' is-done' : ''}`} data-ui="메모 항목" data-todo-key={e.kind === 'todo' ? `${e.date}-${e.index}` : undefined}>
      {e.kind === 'todo'
        ? <button className={`mi-icon todo${e.done ? ' done' : ''}`} aria-label={`${e.done ? t('할 일 되돌리기', 'Mark to-do undone') : t('할 일 완료', 'Complete to-do')}: ${short(e.text)}`} onClick={() => onToggle(e)}>{e.done && Icon.check}</button>
        : <span className={`mi-icon ${e.kind === 'status' ? 'status' : 'note'}`} />}
      <SendBox onSend={() => { if (draft !== null) save() }} onKeyDown={(ev) => { if (draft !== null && ev.key === 'Escape') setDraft(null) }}>
        {draft !== null
          ? <ListArea className="mi-edit" autoFocus value={draft} rows={Math.min(8, draft.split('\n').length + 1)} onText={setDraft} />
          : <div className="mi-text"><MemoText text={journalTextLabel(e.text)} /></div>}
        <div className="mi-meta" data-ui="시각·붙은 곳">
          <span>
            {e.time} · {e.target === RESEARCH_TARGET ? t('이 프로젝트', 'This project') : <TextButton type="button" onClick={() => openTarget(rid, e.target, noteOf)}>{targetTitle(e.target, noteOf)}</TextButton>}
            {e.kind !== 'memo' && !(e.kind === 'todo' && hideTodoKind) && ` · ${shown(JOURNAL_LABEL[e.kind])}`}
          </span>
          {draft !== null && editable && onEdit
            ? <span className="mi-actions"><TextButton inherit onClick={save}>{t('저장', 'Save')}</TextButton><TextButton inherit onClick={() => setDraft(null)}>{t('취소', 'Cancel')}</TextButton></span>
            : ((editable && onEdit) || (deletable && onDelete)) && <span className="mi-actions icons" data-ui="고치기·지우기">
                {editable && onEdit && <IconButton sm muted data-tip={t('수정', 'Edit')} aria-label={`${t('수정', 'Edit')}: ${short(e.text)}`} onClick={() => setDraft(e.text)}>{Icon.pencil}</IconButton>}
                {deletable && onDelete && <IconButton sm muted data-tip={t('삭제', 'Delete')} aria-label={`${t('삭제', 'Delete')}: ${short(e.text)}`} onClick={() => void askConfirm(journalDeletePrompt(e)).then((y) => { if (y) onDelete(e) })}>{Icon.trash}</IconButton>}
              </span>}
        </div>
      </SendBox>
    </div>
  )
}

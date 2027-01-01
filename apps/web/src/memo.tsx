import { parseInline, parseMemo, type Inline, type MemoBlock } from '@rw/core'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CodeBlock } from './CodeBlock'
import { VoiceArea } from './parts/VoiceArea'
import { SendBox } from './parts/SendArea'
import { t } from './i18n'
import { splitLine } from './fileIcons'
import { ChipHold, looksLikeRepoPath, splitOpening, textPaths, TextPathsContext } from './repoPaths'
import { textLinks } from './textLinks'
import { AppLinkCode, AppLinkText, MdLink, WebLink } from './AppLinkText'
import { str } from './store'
import { keptDrafts } from './unsent'
import { TextButton } from './parts/Button'
import { PickChip } from './parts/PickChip'
import { Tag } from './parts/Tag'
import { TitleText } from './parts/cardParts'
export { AppLinkProvider } from './AppLinkText'

/** 그린 수식을 기억하는 수. 넘으면 쓴 지 가장 오래된 것부터 버린다 */
const MATH_KEPT = 500
const drawnMath = new Map<string, string>()
/** 같은 수식은 한 번만 그린다: 메모 글의 수식은 매크로 없이 글만으로 정해진다 (명세 141) */
export function mathHtml(tex: string, display: boolean): string {
  const key = `${display ? 'd' : 'i'}${tex}`
  const html = drawnMath.get(key) ?? katex.renderToString(tex, { throwOnError: false, displayMode: display })
  drawnMath.delete(key)
  drawnMath.set(key, html)
  if (drawnMath.size > MATH_KEPT) for (const oldest of drawnMath.keys()) { drawnMath.delete(oldest); break }
  return html
}

/** 글 속 주소(https://…)는 새 창으로 여는 링크로(대화의 논문 주소는 앱의 논문 화면으로), 나머지는 그대로 (앱 안 링크 포함). 메모 본문 밖의 한 줄 글도 이것을 쓴다 */
export function LinkText({ text }: { text: string }) {
  return <>{textLinks(text).map((x, j) => x.kind === 'url'
    ? <WebLink key={j} to={x.text} name={x.text}>{x.text}</WebLink>
    : <AppLinkText key={j} text={x.text} />)}</>
}

/** inLink: 웹 링크의 이름 속. 번호 · 대화 id · 피드백 키 · 주소를 다시 링크로 만들지 않는다 (링크 하나에 ↗ 하나, 12/23 피드백 15:56) */
function InlineText({ parts, inLink }: { parts: Inline[]; inLink?: boolean }) {
  // `경로` · [이름](경로) 바로 앞의 여는 괄호는 그 칩과 묶어 그린다 (ChipHold)
  const opening = (i: number) => {
    const p = parts[i], next = parts[i + 1]
    const path = next?.kind === 'code' ? splitLine(next.text).path : next?.kind === 'link' ? next.href : ''
    return !inLink && p?.kind === 'text' && looksLikeRepoPath(path.replace(/^\//, '')) ? splitOpening(p.text)[1] : ''
  }
  return <>{parts.map((p, i) => {
    const held = opening(i - 1)
    if (held) return <ChipHold key={i} opening={held}><InlineText parts={[p]} /></ChipHold>
    switch (p.kind) {
      case 'math': return <span key={i} className={p.display ? 'memo-math-block' : undefined} dangerouslySetInnerHTML={{ __html: mathHtml(p.tex, !!p.display) }} />
      case 'bold': return <strong key={i}><InlineText parts={parseInline(p.text)} inLink={inLink} /></strong>
      case 'code': return inLink ? <code key={i} className="memo-code">{p.text}</code> : <AppLinkCode key={i} text={p.text} />
      // 앱 안 링크 · 저장소 경로 링크의 이름은 코드 글씨로 그리지 않는다 (기호 + 밑줄 글로 코드와 가름, 12/2 피드백 19:13)
      case 'link': { const name = p.text.replace(/`/g, ''); return <MdLink key={i} to={p.href} name={name}>{p.href.startsWith('#/') || looksLikeRepoPath(p.href) ? <TitleText text={name} /> : <InlineText parts={parseInline(p.text)} inLink={/^https?:\/\//.test(p.href)} />}</MdLink> }
      default: return <span key={i}>{inLink ? p.text : <LinkText text={p.text.slice(0, p.text.length - opening(i).length)} />}</span>
    }
  })}</>
}

/** 같은 이름의 줄 단추를 가려 부르게 이름 뒤에 붙이는 글 (도구·화면 읽기 프로그램용) */

/** 칸이 이만큼 넘는 표는 칸 안에서 줄을 바꾸지 않고 옆으로 넘긴다 (한 칸이 몇 글자 폭이 되지 않게) */
const MANY_COLUMNS = 6

function MemoBlockView({ b }: { b: MemoBlock }) {
  switch (b.kind) {
    case 'math': return <div className="memo-math-block" dangerouslySetInnerHTML={{ __html: mathHtml(b.tex, true) }} />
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
      return <Tag>{b.items.map((it, j) => <li key={j} value={it.num} data-depth={it.depth} style={{ marginLeft: `calc(var(--sp-4) * ${it.depth})`, listStyleType: it.ordered ? undefined : it.depth === 0 ? 'disc' : it.depth === 1 ? 'circle' : 'square' }}><InlineText parts={it.inline} /></li>)}</Tag>
    }
  }
}

/** 메모 본문: 제목(#)·목록(-, *, 1.)·굵게·코드·코드 블록·수식·표·인용(>)·링크를 그린다 */
export function MemoText({ text }: { text: string }) {
  const blocks = useMemo(() => parseMemo(text), [text])
  const paths = useMemo(() => textPaths(text), [text])
  return <TextPathsContext.Provider value={paths}><div className="memo-text">{blocks.map((b, i) => <MemoBlockView key={i} b={b} />)}</div></TextPathsContext.Provider>
}

/** 메모 본문의 한 줄만: 굵게 · 코드 · 수식 · 링크를 그리고, 줄 앞의 목록 · 제목 기호는 글자 그대로 둔다. 감싸는 칸에 memo-text를 붙인다 (기록 카드의 첫 줄 제목, 12/27 피드백 09:15) */
export function MemoLine({ text }: { text: string }) {
  const parts = useMemo(() => parseInline(text), [text])
  const paths = useMemo(() => textPaths(text), [text])
  return <TextPathsContext.Provider value={paths}><InlineText parts={parts} /></TextPathsContext.Provider>
}

/** 메모 입력칸. 빠른 메모 창과 메모 탭이 함께 쓴다 */
/** 빠른 메모를 Esc · 바깥 누르기로 닫아도 적던 글이 남게: 붙는 곳마다 하나, 저장하면 지운다 (화면을 새로 열면 없어진다) */
const quickDrafts = keptDrafts('quick', str)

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
      <VoiceArea ref={ta} keep={target} disabled={busy} rows={compact ? 1 : 3} value={text} aria-label={t('메모', 'Memo')}
        placeholder={compact ? t(`${targetLabel}에 메모 — 생각, 의문, 다음 할 일 (- 목록, $수식$)`, `Memo on ${targetLabel}: thoughts, doubts, next steps (- list, $math$)`) : t('떠오른 생각을 적고 ⌘↵ — Esc로 닫기. - 로 목록, $…$로 수식', 'Write a thought and press ⌘↵. Esc closes. - for a list, $…$ for math')}
        onText={setText} row={(mic) => <div className="memo-bar">
        <Tag label line className="memo-at" data-ui="붙는 곳" title={t('이 메모가 붙는 곳', 'Where this memo is attached')}>↳ {targetLabel}</Tag>
        <PickChip data-ui="할 일로 버튼" on={todo} onClick={() => setTodo((v) => !v)}>{t('할 일로', 'As to-do')}</PickChip>
        {error && <span className="error-text">{error}</span>}
        <span className="sp" />
        <span className="memo-hint">{t('오늘 일지에 저장 · ⌘↵', "Saves to today's journal · ⌘↵")}</span>
        {mic}
        <button className="ac-send memo-send" data-ui="저장 버튼" aria-label={t('메모 저장', 'Save memo')} disabled={!has || busy} onClick={() => void save()}>
          <svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </div>} />
    </SendBox>
  )
}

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

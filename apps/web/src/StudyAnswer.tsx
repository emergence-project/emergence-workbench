/**
 * 공부 문제의 템플릿 (명세 181, 시안 .agents/notes/designs/2027-01-01-study-problem-templates): 자료 칸과 답하는 칸.
 * 고르기 · 여러 개 고르기 · O/X · 빈칸 · 순서 · 짧은 답의 모양은 앱이 정하고, 문제에는 내용만 있다. 답을 적는 꼴과 채점은 core의 studyAnswer.ts.
 * 색은 쓰지 않는다: 내 답은 고른 줄과 「내 답」, 정답은 진한 「정답」이다. 대화 속의 문제 카드는 QuizAsk.tsx
 */
import type { ReactNode } from 'react'
import { kindOfStudy, LIBRARY_RID, mixed, numbersOf, STUDY_BLANK, type StudyKind } from '@rw/core'
import type { StudyProblem } from '@rw/core/contract/studyProblems'
import { useConceptRender } from './conceptRender'
import { t } from './i18n'
import { Icon } from './icons'
import { MemoText } from './memo'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { TitleText } from './parts/cardParts'
import { cx } from './parts/cx'
import { ListArea } from './parts/ListArea'
import { Tag } from './parts/Tag'

export const templateName = (k: StudyKind): string => ({ pick: t('고르기', 'Choose'), many: t('여러 개 고르기', 'Choose several'), ox: 'O/X', blank: t('빈칸', 'Blank'), order: t('순서', 'Order'), own: t('짧은 답', 'Short answer') })[k]
export const OX = [['O', t('맞다', 'True')], ['X', t('틀리다', 'False')]] as const

/** 답을 읽을 글로: 번호 대신 그 선택지의 글 */
export function sayAnswer(p: StudyProblem, v: string, numbered = true): string {
  const kind = kindOfStudy(p), of = (n: number) => p.choices?.[n - 1] ?? String(n)
  if (kind === 'order') return numbersOf(v).map(of).join(' → ')
  if (kind === 'ox') return `${v} ${OX.find(([k]) => k === v)?.[1] ?? ''}`.trim()
  return p.choices ? numbersOf(v).map((n) => (numbered ? `${n}. ${of(n)}` : of(n))).join(', ') : v
}
/** 화면에 보이는 차례의 번호 (순서 문제만 섞는다) */
export const rowsOf = (p: StudyProblem): number[] => (p.kind === 'order' ? mixed(p.id, p.choices?.length ?? 0) : (p.choices ?? []).map((_, i) => i + 1))

const Mine = () => <Tag line>{t('내 답', 'My answer')}</Tag>
const Right = () => <Tag strong>{t('정답', 'Right answer')}</Tag>

/** 자료의 글에서 빈칸이 든 코드 블록이나 문단을 가른다 */
export function cutBlank(text: string): { head: string; pre: string; post: string; tail: string; code: boolean } | null {
  const cut = (body: string) => { const m = body.match(new RegExp(STUDY_BLANK.source)); return m?.index === undefined ? null : { pre: body.slice(0, m.index), post: body.slice(m.index + m[0].length) } }
  for (const m of text.matchAll(/^```[^\n]*\n([\s\S]*?)\n?```[ \t]*$/gm)) {
    const got = cut(m[1]!)
    if (got) return { head: text.slice(0, m.index).trim(), ...got, tail: text.slice(m.index + m[0].length).trim(), code: true }
  }
  const at = text.search(new RegExp(STUDY_BLANK.source))
  if (at < 0) return null
  const from = text.lastIndexOf('\n\n', at) + 1, end = text.indexOf('\n\n', at), to = end < 0 ? text.length : end
  const got = cut(text.slice(from, to).trim())
  return got && { head: text.slice(0, from).trim(), ...got, tail: text.slice(to).trim(), code: false }
}

/** 자료 칸: 노트 본문과 같은 글 (그림 · 코드 · 식 · 표). blank = 빈칸 자리에 놓을 것 */
function Material({ text, blank }: { text: string; blank?: ReactNode }) {
  const options = useConceptRender(), md = (x: string) => x && <ObsidianMarkdown text={x} options={options} />
  const cut = blank !== undefined ? cutBlank(text) : null
  return <figure className="st-mat md" data-ui="문제 자료">
    {!cut ? md(text) : <>{md(cut.head)}{cut.code ? <pre>{cut.pre}{blank}{cut.post}</pre> : <p><TitleText text={cut.pre} />{blank}<TitleText text={cut.post} /></p>}{md(cut.tail)}</>}
  </figure>
}

export interface StudyAnswerProps {
  p: StudyProblem
  /** 답한 것. 없으면 답하기 전이고, 정답을 그리지 않는다 (C13) */
  mine?: string
  /** 정답을 보인다 */
  shown: boolean
  right?: boolean
  busy: boolean
  /** 고르는 중인 답 */
  draft: string; setDraft(v: string): void
  /** 줄 하나를 누른다: 고르기와 O/X는 바로 답이 된다 */
  onPick(v: string): void
  /** 빈칸에서 Enter */
  onCheck(): void
}

export function StudyAnswer(props: StudyAnswerProps) {
  const { p, mine, shown, right, busy, draft, setDraft, onCheck } = props, kind = kindOfStudy(p), done = mine !== undefined
  const blank = kind !== 'blank' ? undefined : done ? <span className="st-blank-said"><b>{mine}</b> <Mine />{shown && !right && <> <b>{p.answer}</b> <Right /></>}</span>
    : <input className="st-blank" data-ui="빈칸" aria-label={t('빈칸', 'Blank')} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={2000} value={draft} disabled={busy} style={{ width: `${Math.min(36, Math.max(12, draft.length + 3))}ch` }}
      onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onCheck() } }} />
  return <>
    {p.material && <Material text={p.material} {...(blank && { blank })} />}
    {kind === 'order' ? <OrderRows {...props} /> : kind === 'own' ? (!done ? <ListArea className="st-own" data-ui="문제의 답" rows={3} maxLength={2000} rid={LIBRARY_RID} aria-label={t('내 답', 'My answer')} placeholder={t('한두 문장으로 적어 주세요', 'Write a sentence or two')} value={draft} onText={setDraft} />
      : <><div className="scr-said"><Mine /><MemoText text={mine} /></div><div className="scr-said"><Tag strong>{t('모범 답', 'Model answer')}</Tag><MemoText text={p.answer} /></div></>)
      : kind !== 'blank' && <ChoiceRows {...props} />}
  </>
}

/** 고르기 · 여러 개 고르기 · O/X: 번호 붙은 줄 */
function ChoiceRows({ p, mine, shown, busy, draft, onPick }: StudyAnswerProps) {
  const done = mine !== undefined, many = kindOfStudy(p) === 'many', now = (done ? mine : draft).split(',')
  const rows: { v: string; name: string }[] = p.kind === 'ox' ? OX.map(([v, name]) => ({ v, name })) : (p.choices ?? []).map((name, i) => ({ v: String(i + 1), name }))
  const answers = p.answer.split(',')
  return <div className="kcard-opts ac-choices st-rows" role="group" aria-label={t('선택지', 'Choices')} data-ui="문제 선택지 상자">{rows.map(({ v, name }) => {
    const on = now.includes(v), ans = done && shown && answers.includes(v)
    const body = <><b className="mono">{v}</b><span><MemoText text={name} /></span></>
    return done ? <div key={v} className={cx('ac-choice scr-told', on ? 'on' : !ans && 'passed')} data-ui="문제 선택지">{body}{on && <Mine />}{ans && <Right />}</div>
      : <button key={v} type="button" className={cx('ac-choice', on && 'on')} aria-pressed={many ? on : undefined} data-ui="문제 선택지" disabled={busy} onClick={() => onPick(v)}>{body}{many && <i className="st-tick" aria-hidden>{on && Icon.check}</i>}</button>
  })}</div>
}

/** 순서: 줄을 차례대로 누르면 번호가 붙고, 다시 누르면 빠진다. 답한 뒤에는 맞는 차례로 바꿔 보인다 */
function OrderRows({ p, mine, shown, busy, draft, onPick }: StudyAnswerProps) {
  const name = (n: number) => <span><MemoText text={p.choices?.[n - 1] ?? ''} /></span>, mineAt = numbersOf(mine ?? ''), now = numbersOf(draft)
  return <div className="kcard-opts ac-choices st-rows" role="group" aria-label={t('줄', 'Steps')} data-ui="문제 선택지 상자">{mine !== undefined
    ? (shown ? numbersOf(p.answer) : mineAt).map((n, i) => <div key={n} className="ac-choice scr-told" data-ui="문제 선택지"><b className="mono">{i + 1}</b>{name(n)}{shown && mineAt[i] !== n && <Tag line>{t(`내 답은 ${mineAt.indexOf(n) + 1}번째`, `I put it ${mineAt.indexOf(n) + 1}`)}</Tag>}</div>)
    : rowsOf(p).map((n) => { const at = now.indexOf(n); return <button key={n} type="button" className={cx('ac-choice', at >= 0 && 'on')} aria-pressed={at >= 0} data-ui="문제 선택지" disabled={busy} onClick={() => onPick(String(n))}><b className="mono">{at >= 0 ? at + 1 : <i className="st-tick" aria-hidden />}</b>{name(n)}</button> })}</div>
}

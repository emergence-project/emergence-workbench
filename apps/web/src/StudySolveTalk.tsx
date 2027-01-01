import { useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { kindOfStudy, LIBRARY_RID, studyBrief } from '@rw/core'
import type { StudyProblem, StudyProblems } from '@rw/core/contract/studyProblems'
import { AgentPanel } from './AgentChats'
import { askNotify, isLive, useChat } from './AgentChatParts'
import { setPanelChat } from './agentPanelOpen'
import { agentChatsApi, type Attach, type StudyBook } from './api'
import { t } from './i18n'
import { Button } from './parts/Button'
import { ComposeBox } from './parts/Conversation'
import { cx } from './parts/cx'
import { qk } from './queries'
import { screenLine } from './screenView'
import { rowsOf, sayAnswer, templateName } from './StudyAnswer'
import { wrongLine } from './studyModel'
import type { Run } from './StudySolve'

/**
 * 문제 화면 옆의 대화 (명세 181 PR 4, 2027-01-01 사용자 결정): 사용자가 부르면 돕고, 문제를 틀리면 정답을 보이기 전에 까닭을 되묻는다.
 * 되묻는 차례는 물음 하나, 더 좁은 물음 하나, 설명, 다른 각도에서 한 번 더다 (Jane Street의 socratic-tutor 스킬에서 가져온 방식). 어느 차례인지는 붙이는 글에 적어 에이전트가 안다.
 * 대화는 처음 말할 때 지식 라이브러리에 하나 열리고, 푸는 동안 이어진다. 말마다 지금 푸는 문제가 붙는다.
 * 붙인 글은 사용자가 펼쳐 볼 수 있으므로, 답하기 전의 글에는 정답 · 풀이 · 근거를 적지 않는다 (C13).
 */

/** 답하기 전의 문제: 자료와 선택지까지. 순서 문제는 화면에 섞여 보이는 차례로 적는다 */
const asked = (book: Pick<StudyBook, 'id' | 'title'>, p: StudyProblem): string[] => [
  t(`공부 주제 「${book.title}」(${book.id})의 문제 · ${templateName(kindOfStudy(p))}`, `A problem of the study topic "${book.title}" (${book.id}) · ${templateName(kindOfStudy(p))}`), `${t('문제', 'Question')}: ${p.q}`, ...(p.material ? [p.material.slice(0, 1500)] : []),
  ...rowsOf(p).map((n, i) => `${p.kind === 'order' ? '-' : `${i + 1}.`} ${p.choices?.[n - 1] ?? ''}`)]
/** 되묻는 차례 (now.tries = 사용자가 답한 수) */
const turnOf = (now: Run['now'], file: string): string => {
  if (!now.tries && !now.asked) return t('제가 까닭을 직접 찾도록 짧은 물음을 하나만 해 주세요. 정답은 말하지 말아 주세요.', 'Ask me one short question so I can find out why myself. Do not tell the answer.')
  if (!now.tries) return t('제 말을 받아 더 좁은 물음을 하나만 더 해 주세요. 정답은 아직 말하지 말아 주세요.', 'Take up what I say and ask one narrower question. Do not tell the answer yet.')
  return t(`제 말을 받은 뒤 정답과 까닭을 짧게 설명해 주세요. 이어서 같은 개념을 다른 각도에서 묻는 짧은 물음을 하나 해 주세요. 정답은 ${file}에 있습니다.`, `After I answer, explain the right answer and why, briefly. Then ask one short question on the same idea from another angle. The answer is in ${file}.`)
}
/** 틀린 뒤 되묻는 중: 두 번 답하거나 「그냥 알려줘」를 누르면 끝난다 */
const ASKS = 2
const asking = (p: StudyProblem, now: Run['now']) => now.right === false && (kindOfStudy(p) === 'own' ? !!now.asked && (now.tries ?? 0) < ASKS : !now.shown)
/** 대화에 붙일 지금의 문제 */
export function problemText(book: Pick<StudyBook, 'id' | 'title'>, p: StudyProblem, now: Run['now']): string {
  const head = asked(book, p), turn = asking(p, now) && turnOf(now, `study/${book.id}.problems.yaml#${p.id}`)
  if (now.mine === undefined) return [...head, t('아직 답하지 않았습니다. 정답은 말하지 말고 실마리만 주세요.', 'Not answered yet. Do not tell the answer, only give a lead.')].join('\n')
  const mine = `${t('내 답', 'My answer')}: ${sayAnswer(p, now.mine)}`, own = kindOfStudy(p) === 'own'
  if (!now.shown) return [...head, `${mine} (${t('틀림', 'wrong')})`, t('정답을 아직 보지 않았습니다.', 'I have not seen the right answer yet.'), turn].filter(Boolean).join('\n')
  return [...head, `${mine}${now.right === undefined ? '' : ` (${now.right ? t('맞음', 'right') : t('틀림', 'wrong')})`}`, `${own ? t('모범 답', 'Model answer') : t('정답', 'Right answer')}: ${sayAnswer(p, p.answer)}`, p.why && `${t('풀이', 'Explanation')}: ${p.why}`, p.sources.length && `${t('근거', 'Sources')}: ${p.sources.join(', ')}`,
    own && now.asked && asking(p, now) && t('제 답에서 모자란 점을 물음으로 짚어 주세요. 두 번까지만 묻고, 그다음에는 설명해 주세요.', 'Point out what my answer lacks by asking. Ask at most twice, then explain.')].filter(Boolean).join('\n')
}

/** tell = 보내면서 정답과 풀이를 보인다 */
interface Say { label: string; text: string; tell?: true }
const EASIER = () => t('물음을 더 쉽게 바꿔 주세요. 정답은 아직 말하지 말아 주세요.', 'Make the question easier. Do not tell the answer yet.')
/** 지금 바로 보낼 수 있는 말. set = 지금 문제가 든 묶음의 이름 */
export function saysOf(run: Run, p: StudyProblem | undefined, set = run.name): Say[] {
  const item = run.items[run.at], { now } = run
  if (!item) return run.said.some((x) => !x.right) ? [{ label: t('노트에 적기', 'Write it in the note'), text: t('이번에 틀린 문제에서 제가 헷갈린 차이를 해당하는 개념노트에 적어 주세요. 맞는 노트가 없으면 어디에 적을지 먼저 물어봐 주세요.', 'Write what I mixed up in the problems I got wrong into the matching concept note. If no note fits, ask me first where to put it.') }] : []
  const hint = { label: t('힌트', 'Hint'), text: t('힌트를 하나만 주세요. 정답은 말하지 말아 주세요.', 'Give me one hint. Do not tell the answer.') }
  if (item.kind === 'note') return [hint]
  if (!p) return []
  if (now.mine === undefined) return [hint, { label: t('개념 다시 보기', 'Review the concept'), text: t('이 문제에 필요한 개념만 짧게 다시 설명해 주세요. 정답은 말하지 말아 주세요.', 'Explain again, briefly, only the concept this problem needs. Do not tell the answer.') }]
  if (now.right === undefined) return []
  if (asking(p, now)) return [{ label: t('더 쉽게', 'Easier'), text: EASIER() }, { label: t('그냥 알려줘', 'Just tell me'), text: t('정답과 까닭을 짧게 설명해 주세요. 이어서 같은 개념을 다른 각도에서 묻는 짧은 물음을 하나 해 주세요.', 'Explain the right answer and why, briefly. Then ask one short question on the same idea from another angle.'), tell: true }]
  const more = (label: string, ko: string, en: string): Say => ({ label, text: t(`이 문제와 같은 곳을 묻는 ${ko} 문제를 하나 내서 이 주제의 「${set}」 묶음에 추가해 주세요.`, `Make one ${en} problem on the same point and add it to the set "${set}" of this topic.`) })
  return [
    ...(now.right === false && !now.asked ? [{ label: t('왜 틀렸나요?', 'Why was I wrong?'), text: t('제 답이 왜 틀렸는지 설명해 주세요.', 'Explain why my answer was wrong.') }] : []),
    more(t('더 쉬운 문제', 'An easier problem'), '더 쉬운', 'easier'), more(t('더 어려운 문제', 'A harder problem'), '더 어려운', 'harder'),
  ]
}

export interface SolveTalk {
  busy: boolean
  says: Say[]
  /** tell = 보내면서 정답과 풀이를 보인다 */
  send(text: string, tell?: boolean): Promise<boolean>
  /** 문제를 틀렸다: 결과 한 줄과 함께 되묻기를 보낸다. 보내지 못하면 풀이를 바로 보인다 */
  wrong(mine: string): void
}

export function useSolveTalk({ book, data, run, put, onSaved }: { book: StudyBook | null; data: StudyProblems | null; run: Run | null; put(id: string, f: (r: Run) => Run): void; onSaved(m: string): void }): SolveTalk {
  const client = useQueryClient(), [busy, setBusy] = useState(false)
  const item = run?.items[run.at], p = item?.kind === 'problem' ? data?.problems.find((x) => x.id === item.id) : undefined
  const chat = useChat(run?.chat ?? '', !!run?.chat).data
  // 되물음에 두 번 답하면 풀이를 보인다. 「더 쉽게」는 답으로 세지 않는다
  const from = run?.now.asked, tries = from ? Math.min(ASKS, chat?.items.filter((x) => x.kind === 'user' && !x.auto && x.at > from.at && x.text !== from.text && x.text !== EASIER()).length ?? 0) : 0
  const id = run?.id, more = tries > (run?.now.tries ?? 0)
  useEffect(() => { if (more && id) put(id, (r) => ({ ...r, now: { ...r.now, tries, shown: r.now.shown || tries >= ASKS } })) }, [more, tries, id, put])
  const post = async (text: string, now: Run['now']): Promise<{ at: string; text: string } | null> => {
    if (!run || !book || busy) return null
    setBusy(true); askNotify()
    const attach: Attach[] = noteFor(book, data, { ...run, now }).map((n) => ({ kind: 'selection', ref: n.file, label: n.title, text: n.text }))
    try {
      const brief = studyBrief(book), c = run.chat ? await agentChatsApi.send(run.chat, { text, view: screenLine(), attach })
        : await agentChatsApi.create({ rid: LIBRARY_RID, title: t(`문제 풀기 · ${run.name}`, `Solving · ${run.name}`).slice(0, 120), text, view: screenLine(), scope: { kind: 'project' }, attach: [...(brief ? [{ kind: 'selection' as const, ref: `study/${book.id}.yaml`, label: book.title, text: brief.slice(0, 4000) }] : []), ...attach] })
      client.setQueryData(qk.agentChat(c.id), c)
      if (!run.chat) { void client.invalidateQueries({ queryKey: qk.agentChats }); put(run.id, (r) => ({ ...r, chat: c.id })); setPanelChat(LIBRARY_RID, c.id) }
      const mine = c.items.filter((x) => x.kind === 'user' && !x.auto).at(-1)
      return { at: mine?.at ?? new Date().toISOString(), text }
    } catch (e) { onSaved(e instanceof Error ? e.message : String(e)); return null } finally { setBusy(false) }
  }
  return {
    busy, says: run ? saysOf(run, p, data?.sets.find((x) => x.id && x.id === p?.set)?.title) : [],
    send: async (text, tell) => {
      const at = run!.at, now = tell ? { ...run!.now, shown: true, tries: ASKS } : run!.now, ok = !!await post(text, now)
      if (ok && tell) put(run!.id, (r) => (r.at === at ? { ...r, now: { ...r.now, shown: true, tries: ASKS } } : r))
      return ok
    },
    wrong: (mine) => {
      if (!run || !p) return
      const at = run.at, own = kindOfStudy(p) === 'own'
      void post(wrongLine(own ? templateName('own') : p.kind === 'order' ? t('내가 놓은 차례', 'My order') : sayAnswer(p, mine, false)), { mine, right: false, shown: own, ...(own && { asked: { at: '', text: '' } }) }).then((asked) => put(run.id, (r) => (r.at === at ? { ...r, now: { ...r.now, ...(asked ? { asked } : { shown: true }) } } : r)))
    },
  }
}

/** 지금 푸는 것: 대화의 입력란에 붙는다. 다 풀었으면 없다 */
function noteFor(book: StudyBook, data: StudyProblems | null, run: Run): { file: string; title: string; text: string }[] {
  const item = run.items[run.at], file = `study/${book.id}.problems.yaml`
  if (!item) {
    const wrong = run.items.flatMap((x, i) => (x.kind === 'problem' && run.said[i]?.right === false ? data?.problems.find((p) => p.id === x.id) ?? [] : []))
    return wrong.length ? [{ file, title: t(`틀린 문제 ${wrong.length}개`, `${wrong.length} wrong`), text: wrong.map((p) => [p.q, `${t('정답', 'Right answer')}: ${sayAnswer(p, p.answer)}`, p.sources.join(', ')].filter(Boolean).join('\n')).join('\n\n').slice(0, 4000) }] : []
  }
  if (item.kind === 'note') return [{ file: `concepts/${item.due.id}.md`, title: t(`복습하는 노트 · ${item.due.title}`, `Note in review · ${item.due.title}`), text: [t(`개념노트 「${item.due.title}」의 내용을 떠올리는 중입니다. 내용을 그대로 말하지 말고 실마리만 주세요.`, `I am recalling the concept note "${item.due.title}". Do not recite it, only give a lead.`), item.due.cue && `${t('학습 목표', 'Goal')}: ${item.due.cue}`].filter(Boolean).join('\n') }]
  const p = data?.problems.find((x) => x.id === item.id)
  return p ? [{ file: `${file}#${p.id}`, title: t(`지금 푸는 문제 · ${p.q}`, `Current problem · ${p.q}`).slice(0, 200), text: problemText(book, p, run.now).slice(0, 4000) }] : []
}

function Says({ talk }: { talk: SolveTalk }) {
  return talk.says.length > 0 && <div className="st-says" role="group" aria-label={t('바로 보낼 말', 'Quick messages')} data-ui="바로 보낼 말">{talk.says.map((s) => <Button key={s.label} sm disabled={talk.busy} title={s.text} data-ui="바로 보낼 말 단추" data-ui-item={s.label} onClick={() => void talk.send(s.text, s.tell)}>{s.label}</Button>)}</div>
}
const IDLE = () => t('막히면 물어보세요. 답하기 전에는 정답을 말하지 않습니다.', 'Ask when you are stuck. The answer is not told before you answer.')

/** 오른쪽 사이드바(폰은 펼친 아래 칸)의 대화 */
export function SolvePanel({ book, data, run, talk, onChat, onSaved }: { book: StudyBook; data: StudyProblems | null; run: Run; talk: SolveTalk; onChat(id: string | null): void; onSaved(m: string): void }) {
  const now = noteFor(book, data, run)[0], brief = studyBrief(book)
  // 새 대화의 첫 말에는 주제 설명도 함께 간다 (C11)
  return <AgentPanel key={run.id} rid={LIBRARY_RID} note={now && { ...now, ...(!run.chat && brief && { text: `${now.text}\n\n${brief}`.slice(0, 4000) }) }} quick={<Says talk={talk} />} onSaved={onSaved}
    start={{ chat: run.chat ?? null, onOpen: onChat, note: <p className="st-idle" data-ui="문제 대화 안내">{IDLE()}</p> }} />
}

/** 폰: 문제 아래에 붙는 대화. 접으면 마지막 답과 바로 보낼 말, 펼치면 대화 전체 */
export function SolveDock({ run, talk, panel }: { run: Run; talk: SolveTalk; panel: ReactNode }) {
  const [open, setOpen] = useState(false), [text, setText] = useState('')
  const chat = useChat(run.chat ?? '', !!run.chat).data
  const last = chat?.items.filter((x) => x.kind === 'text' && !x.sub).at(-1)
  const line = chat?.draft || (chat && isLive(chat.state) ? t('답하는 중…', 'Answering…') : last?.kind === 'text' ? last.text : IDLE())
  const send = () => { const v = text.trim(); if (v) void talk.send(v).then((ok) => { if (ok) setText('') }) }
  return (
    <section className={cx('st-dock', open && 'open')} aria-label={t('옆의 대화', 'Conversation')} data-ui="문제 대화 칸">
      <button type="button" className="st-dock-h" aria-expanded={open} data-ui="문제 대화 펼치기" onClick={() => setOpen(!open)}><span>{open ? <b>{t('대화', 'Conversation')}</b> : line}</span><span className={cx('st-chev', !open && 'up')} aria-hidden>⌄</span></button>
      {open ? panel : <><Says talk={talk} /><ComposeBox ui="문제 대화 입력란" value={text} onChange={setText} placeholder={t('이어서 쓰기', 'Write a message')} send={{ onSend: send, disabled: talk.busy || !text.trim() }} /></>}
    </section>)
}

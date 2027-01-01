// 「내 차례」 카드의 답하기 (2027-01-01 사용자 결정): 「ㄴ」은 답을 받을 대화가 있는 카드에만 있다.
// 글로 묻는 대화와 질문 · 지시 기록은 「ㄴ 답하기」로 카드 안에서 답하고, 카드에서 골라야 하는 대화(허락 · 계획 · 시안 · 앱의 확인 카드)는 그 대화로 간다.
// 대화가 없는 카드는 처리하는 화면의 이름을 보인다 (WhereTo)
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { askedText } from '@rw/core'
import { agentChatsApi, type Chat } from '../api'
import { ASKED_FROM } from '../askedFrom'
import { flash } from '../flash'
import { t } from '../i18n'
import { Icon } from '../icons'
import { MemoText } from '../memo'
import { NoticePlace, noticeKindName, type Notice } from '../NoticeBell'
import { Card, CardLabel, CardThread, CardTurn } from '../parts/Card'
import { ComposeBox } from '../parts/Conversation'
import { Tag } from '../parts/Tag'
import { TextButton } from '../parts/Button'
import { qk } from '../queries'
import { RecordReply, unsentReplies } from '../RecordThread'
import { useRecordActions } from '../useRecordActions'
import type { FlatRecord } from '../workRecords'
import { opens } from './opens'

/** 첨부는 4,000자까지 받는다 (contract Attach) */
const ATTACH_MAX = 4000

/** 마지막 내 말 뒤에 에이전트가 쓴 마지막 글에서 묻는 문단 (서버 chatWaiting.ts와 같은 고르기, 자르지 않는다) */
export function askedOf(items: Chat['items']): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user') return undefined
    if (it.kind === 'text' && !it.sub) return askedText(it.text) ?? it.text.trim().split(/\n\s*\n/).at(-1)
  }
  return undefined
}

/** 첨부 칩에 적는 이름: 기호를 뺀 물음의 첫머리 */
export const askedLabel = (question: string): string => {
  const line = question.replace(/[*`#]/g, '').replace(/\s+/g, ' ').trim()
  return `${t('질문', 'Question')} · ${line.length > 60 ? `${line.slice(0, 59)}…` : line}`
}

/** 접힌 한 줄: 「ㄴ ↩ 답하기」 */
const ReplyLine = ({ onOpen }: { onOpen(): void }) => <CardThread>
  <button type="button" className="kcard-thread-line ph-reply-line" data-ui="내 차례 답하기" onClick={onOpen}>{Icon.reply}{t('답하기', 'Reply')}</button>
</CardThread>
const ReplyBox = ({ children }: { children: ReactNode }) => <CardThread><div className="kcard-thread-row ph-reply">{children}</div></CardThread>

/** 카드에서 골라야 하는 대화로 가는 줄의 이름 */
const goLabel = (w: NonNullable<Notice['wait']>): string => {
  switch (w.waiting?.kind) {
    case 'plan': return t('대화에서 계획 보기', 'See the plan in the conversation')
    case 'mockup': return t('대화에서 시안 고르기', 'Pick a mockup in the conversation')
    case 'ask': return t('대화에서 허락하기', 'Answer the permission in the conversation')
    case 'question': return t('대화에서 답하기', 'Answer in the conversation')
    default: return t('대화 열기', 'Open the conversation')
  }
}

/** 대화가 나를 기다리는 카드: 상단줄에 대화 이름, 본문에 물음, 그 아래 「ㄴ」 */
export function ChatTurnCard({ notice, chat, wait, projects }: { notice: Notice; chat: string; wait: NonNullable<Notice['wait']>; projects?: { id: string; title: string }[] }) {
  const client = useQueryClient(), keep = `chat:${chat}`
  const [open, setOpen] = useState(() => unsentReplies.has(keep))
  const [text, setText] = useState(() => unsentReplies.get(keep) ?? '')
  const [quote, setQuote] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  useEffect(() => { if (text) unsentReplies.set(keep, text); else unsentReplies.delete(keep) }, [keep, text])
  const writing = open && !!wait.byText
  // 목록은 물음의 첫머리만 준다: 입력란을 열면 대화에서 끝까지 읽는다. 못 읽으면 첫머리로 답한다
  const full = useQuery({ queryKey: qk.agentChat(chat), queryFn: () => agentChatsApi.get(chat), enabled: writing })
  const short = wait.waiting?.text ?? '', question = (writing && full.data && askedOf(full.data.items)) || short
  const send = async () => {
    const said = text.trim()
    if (!said || busy || full.isLoading) return
    setBusy(true); setError(null)
    try {
      const sent = await agentChatsApi.send(chat, { text: said, ...(quote && question && { attach: [{ kind: 'selection' as const, ref: ASKED_FROM(), label: askedLabel(question), text: question.slice(0, ATTACH_MAX) }] }) })
      // 보내면 이 카드가 곧 빠져 setText가 닿지 않을 수 있다: 적던 글을 여기서 지운다
      unsentReplies.delete(keep); setText(''); setOpen(false)
      client.setQueryData(qk.agentChat(chat), sent)
      void client.invalidateQueries({ queryKey: qk.agentChatLists })
      flash(t('답을 보냈습니다', 'Answer sent'))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <Card link className="ph-card" data-kind="ask" data-ui="내 차례 카드" {...opens(() => notice.open?.())}
      top={<><CardTurn /><CardLabel>{noticeKindName(notice)}</CardLabel>{wait.waiting && wait.waiting.kind !== 'question' && <Tag>{wait.state}</Tag>}<span className="kcard-m ph-chat-name" title={wait.title}>{wait.title}</span></>}
      bottom={notice.place && <NoticePlace id={notice.place} projects={projects} />}>
      <div className="kcard-text is-asked">{question ? <MemoText text={question} /> : wait.state}</div>
      {!wait.byText ? <CardThread><button type="button" className="kcard-thread-line ph-reply-line" data-ui="내 차례 대화로" onClick={() => notice.open?.()}>{goLabel(wait)} ›</button></CardThread>
        : !open ? <ReplyLine onOpen={() => setOpen(true)} />
          : <ReplyBox><ComposeBox ui="이어 쓰기" value={text} onChange={setText} disabled={busy} error={error} focus placeholder={t('에이전트에게 답하기', 'Answer the agent')} onCancel={() => setOpen(false)}
            chips={quote && question && <div className="ac-chips"><Tag className="ac-chip" data-ui="첨부 칩"><span className="ac-chip-t" title={question}>{askedLabel(question)}</span>
              <button type="button" className="ac-chip-x" aria-label={t('질문 첨부 제거', 'Remove the attached question')} onClick={() => setQuote(false)}>{Icon.x}</button></Tag></div>}
            send={{ onSend: () => void send(), disabled: busy || full.isLoading || !text.trim(), tip: t('답하기 (⌘↵)', 'Reply (⌘↵)') }} /></ReplyBox>}
    </Card>
  )
}

/** 에이전트가 남긴 질문 · 지시에 답하기: 기록 화면의 답하기와 같은 길. 받을 대화는 서버가 정한다 (쓴 대화, 없으면 주 대화) */
export function RecordTurnReply({ rid, rec, onSaved }: { rid: string; rec: FlatRecord; onSaved(m: string): void }) {
  const client = useQueryClient(), keep = `${rid}:${rec.entry.id}`
  const [open, setOpen] = useState(() => unsentReplies.has(keep))
  const { busy, error, run } = useRecordActions(rid)
  if (!open) return <ReplyLine onOpen={() => setOpen(true)} />
  const reply = async (text: string) => {
    const ok = await run(rec.file.target, (w) => w.reply(rec.file.target, rec.entry.id, text))
    if (ok) {
      for (const queryKey of [qk.records(rid), qk.recordTurns]) void client.invalidateQueries({ queryKey })
      onSaved(t('답을 보냈습니다', 'Answer sent'))
    }
    return ok
  }
  return <ReplyBox><RecordReply keep={keep} busy={busy} asked onReply={reply} onCancel={() => setOpen(false)} />{error && <span className="error-text">{error}</span>}</ReplyBox>
}

/** 대화가 없는 카드가 처리되는 화면의 이름 */
export function whereLabel(n: Pick<Notice, 'kind' | 'place'>, place: string): string {
  switch (n.kind) {
    case 'doc': return t('앱 문서에서 보기', 'See in App docs')
    case 'repo': case 'update': return t('설정에서 보기', 'See in Settings')
    case 'about': return t('소개에서 정하기', 'Decide in About')
    case 'feedback': return t('피드백에서 보기', 'See in Feedback')
    case 'check': return t(`${place}에서 점검`, `Check in ${place}`)
    default: return t('열기', 'Open')
  }
}
/** 하단줄 오른쪽 끝의 「앱 문서에서 보기 ›」 */
export const WhereTo = ({ label, onOpen }: { label: string; onOpen(): void }) => <><span className="sp" /><TextButton sm className="ph-where" data-ui="내 차례 처리할 곳" onClick={onOpen}>{label} ›</TextButton></>

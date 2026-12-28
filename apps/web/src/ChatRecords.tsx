// 대화의 「기록」 칸 (12/28 사용자 결정): 이 대화가 남긴 기록과 맡은 기록을 노트의 기록과 같은 카드로 본다. 레일의 주황 수도 여기서 센다
import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { isDoneRecord, LIBRARY_RID } from '@rw/core'
import { commentsApi, type Chat, type RecordFile } from './api'
import { chatGroupName } from './AgentChatParts'
import { asking, askKey, useAskTick } from './Comments'
import { t } from './i18n'
import { openRecordBeside } from './openRecord'
import { TextButton } from './parts/Button'
import { useRecords } from './projectQueries'
import { qk } from './queries'
import { liveChat } from './recordChat'
import { RecordTile } from './RecordColumns'
import { recordTitleLabel } from './recordLabels'
import { RecordList } from './RecordList'
import { originState } from './recordOrigin'
import { unsentReplies } from './RecordThread'
import { flatRecords, recordKind, SIDE_KINDS, turnsIn, type RecordAt } from './recordsPanelHelpers'
import { inProject } from './RelatedLinks'
import { useRecordActions } from './useRecordActions'

/** 기록 단추가 있는 대화: 연구 프로젝트와 지식 라이브러리. 앱 고치기 · 중앙 · 토론은 기록을 쓰지 않는다 */
export const hasRecords = (rid: string | undefined): rid is string => inProject(rid) || rid === LIBRARY_RID

/** 기록과 그것이 있는 프로젝트 */
export interface ChatRecord extends RecordAt { rid: string }
export interface ChatRecordsFound { handled?: ChatRecord; open: ChatRecord[]; done: ChatRecord[]; turns: number; count: number; ready: boolean }

const ALL = new Set<string>(SIDE_KINDS)
/** 이 대화의 기록: 맡은 것 하나와 이 대화의 에이전트가 남긴 것(내 차례 · 고정 · 최근 것 차례) */
export function recordsOfChat(chat: Pick<Chat, 'id' | 'rid' | 'record'>, places: readonly { rid: string; files: readonly RecordFile[] | undefined }[]): ChatRecordsFound {
  const open: ChatRecord[] = [], done: ChatRecord[] = []
  for (const { rid, files } of places) {
    const whole = new Map((files ?? []).map((f) => [f.target, f]))
    const mine = (files ?? []).map((f) => ({ ...f, comments: f.comments.filter((c) => c.by && c.chat === chat.id) }))
    const found = flatRecords(mine, ALL, 'new', undefined, true)
    // 카드는 그 할 일에 딸린 다른 질문도 읽으므로 거르기 전의 파일을 준다
    const whereabouts = ({ file, c }: RecordAt): ChatRecord => ({ rid, file: whole.get(file.target) ?? file, c })
    open.push(...found.open.map(whereabouts)); done.push(...found.done.map(whereabouts))
  }
  const file = chat.record && places.find((p) => p.rid === chat.rid)?.files?.find((f) => f.target === chat.record!.target)
  const c = file?.comments.find((x) => x.id === chat.record!.id)
  const handled = file && c ? { rid: chat.rid, file, c } : undefined
  // 완료한 기록은 내 차례로 세지 않는다
  const turns = [...open, ...(handled && !isDoneRecord(handled.c) ? [handled] : [])].reduce((n, r) => n + turnsIn(r), 0)
  return { ...(handled && { handled }), open, done, turns, count: open.length + done.length + (handled ? 1 : 0), ready: places.every((p) => p.files) }
}

/** 이 대화가 쓸 수 있는 프로젝트의 기록에서 찾는다: 대화의 프로젝트와 함께 고른 프로젝트 */
export function useChatRecords(chat: Chat | undefined): ChatRecordsFound | undefined {
  const rids = chat && hasRecords(chat.rid) ? [...new Set([chat.rid, ...(chat.scope.kind === 'project' ? chat.scope.also ?? [] : [])])] : []
  const lists = useQueries({ queries: rids.map((rid) => ({ queryKey: qk.records(rid), queryFn: () => commentsApi(rid).records() })) })
  return chat && rids.length ? recordsOfChat(chat, rids.map((rid, i) => ({ rid, files: lists[i]?.data?.files }))) : undefined
}

/** 먼저 보이는 수. 넘는 것은 「n개 더 보기」 */
const FIRST = 5
const keyOf = (r: ChatRecord) => `${r.rid}\n${r.file.target}\n${r.c.id}`

/** 기록 칸: 남긴 기록 · 맡은 기록 · 접힌 완료 */
export function ChatRecords({ chat, found }: { chat: Chat; found: ChatRecordsFound }) {
  const { handled, open, done, ready } = found
  const [all, setAll] = useState(false)
  const [doneOpen, setDoneOpen] = useState(false)
  const nothing = !open.length && !done.length && !chat.record
  const card = (r: ChatRecord) => <ChatRecordCard key={keyOf(r)} chat={chat} r={r} />
  return <div className="ac-records" data-ui="이 대화의 기록">
    {ready && nothing && <span className="muted ac-hint" data-ui="이 대화 기록 없음">{t('이 대화가 남기거나 맡은 기록이 없습니다', 'This conversation has not written or handled a record')}</span>}
    {open.length > 0 && <section data-ui="남긴 기록">
      <h3 title={t('이 대화의 에이전트가 쓴 기록', 'Records the agent of this conversation wrote')}>{t('남긴 기록', 'Records it wrote')} <span className="rs-n">· {open.length}</span></h3>
      <div className="record-flat">{(all ? open : open.slice(0, FIRST)).map(card)}</div>
      {!all && open.length > FIRST && <TextButton sm muted className="rs-more" data-ui="남긴 기록 더 보기" onClick={() => setAll(true)}>{t(`${open.length - FIRST}개 더 보기`, `Show ${open.length - FIRST} more`)}</TextButton>}
    </section>}
    {chat.record && ready && <section data-ui="맡은 기록">
      <h3 title={t('이 대화가 답하는 기록', 'The record this conversation answers')}>{t('맡은 기록', 'Record it handles')}</h3>
      {handled ? <div className="record-flat">{card(handled)}</div> : <span className="muted ac-hint">{t('기록을 찾지 못했습니다 (지웠을 수 있음)', 'Record not found (it may have been deleted)')}</span>}
    </section>}
    {done.length > 0 && <details className="record-done-fold" data-ui="완료한 남긴 기록" open={doneOpen} onToggle={(e) => setDoneOpen(e.currentTarget.open)}>
      <summary>{t('완료한 기록', 'Done records')} <span className="n">{done.length}</span></summary>
      {doneOpen && <div className="record-flat">{done.map(card)}</div>}
    </details>}
  </div>
}

/** 카드 하나: 접힌 작은 카드, 누르면 그 자리에서 답과 입력란이 있는 기록 카드로. 여기서 쓴 글은 이 대화로 온다 */
function ChatRecordCard({ chat, r: { rid, file, c } }: { chat: Chat; r: ChatRecord }) {
  // 적던 답이 남아 있으면 펼친 채로 연다 (RecordBoard와 같은 규칙)
  const [open, setOpen] = useState(() => unsentReplies.has(`${rid}:${c.id}`))
  const quick = useRecordActions(rid, { report: 'flash' })
  useAskTick()
  const handles = chat.record?.target === file.target && chat.record.id === c.id
  const working = asking.has(askKey(rid, file.target, c.id)) || (handles ? liveChat(chat) : originState(rid, file.target, c, chat) === 'works')
  const go = () => openRecordBeside(rid, file, c.id, chat.id)
  if (open) return <RecordList rid={rid} file={file} filter="전체" items={[c]} inChat={chat.id} showSource onGo={go} liftTurns="asked" onFold={() => setOpen(false)} />
  return <RecordTile rid={rid} r={{ file, c }} mark working={working} busy={quick.busy} onOpen={() => setOpen(true)} onGo={go}
    onDone={() => void quick.run(file.target, (w) => w.setState(file.target, c.id, isDoneRecord(c) ? '대기' : '끝냄', file.hash))} />
}

/** 기본정보의 「종류」: 기록에서 시작한 대화면 그 기록이 있는 곳. 누르면 대화를 옆에 두고 연다 */
export function ChatOrigin({ chat }: { chat: Chat }) {
  const record = chat.record
  const file = useRecords(chat.rid, !!record).data?.files.find((f) => f.target === record?.target)
  const c = file?.comments.find((x) => x.id === record?.id)
  if (!record || !file || !c) return <>{chatGroupName(chat)}</>
  const place = file.target === 'project' ? t('이 프로젝트', 'This project') : recordTitleLabel(file.title).replace(/^(노트 |Note: )/, '')
  return <>{recordKind(c) === '지시' ? t('기록의 지시', 'Record instruction') : t('기록의 질문', 'Record question')} · <TextButton data-ui="대화가 시작된 기록" data-tip={t('이 대화가 맡은 기록이 있는 곳', 'Where the record this conversation handles is')} onClick={() => openRecordBeside(chat.rid, file, c.id, chat.id)}>{place}</TextButton></>
}

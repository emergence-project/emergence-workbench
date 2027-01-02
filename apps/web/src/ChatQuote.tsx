import { LIBRARY_RID } from '@rw/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type RefObject } from 'react'
import { api, APP_RID, CENTRAL_RID, DEBATE_RID, tasksApi, type Attach, type Chat } from './api'
import { chatHash, chatLinkName } from './copyChatLink'
import { flash } from './flash'
import { t } from './i18n'
import { Icon } from './icons'
import { openRecordEntry } from './openRecord'
import { AttachBox, PickActions, RecordBox } from './PickBox'
import { placeOfPick, type Place } from './pickedRange'
import { useTaskScan } from './projectQueries'
import { qk } from './queries'
import { RecordMenu } from './RecordMenus'
import { go } from './router'
import { selectedText } from './selectedText'
import { onTouchPick } from './touchPick'

/** 대화 줄에서 끌어 고른 글 (뷰포트 좌표 x · y는 메뉴 자리) */
interface Picked { x: number; y: number; text: string; mine: boolean; /** 에이전트의 답이면 그 답의 시각 (주장의 출처) */ at?: string }

/**
 * 대화 줄들(list) 안에서 고른 글: 한 줄(li) 안이고 버튼 · 입력칸이 아닐 때만.
 * 크게 보기 창(PictureGallery)은 대화 줄 안에 그려진다: 그 창의 글과 창 옆 대화의 글은 뒤에 있는 이 대화의 것이 아니다
 */
function readPick(list: HTMLElement): Picked | null {
  const s = window.getSelection()
  if (!s || s.isCollapsed || s.rangeCount === 0) return null
  const range = s.getRangeAt(0)
  const at = (n: Node) => (n instanceof Element ? n : n.parentElement)
  const start = at(range.startContainer)
  const item = start?.closest('li')
  if (!item || start?.closest('.ac-items, .gallery') !== list || start.closest('button, input, textarea, [contenteditable="true"]')) return null
  const text = selectedText(s)
  if (!text) return null
  const last = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).at(-1) ?? range.getBoundingClientRect()
  return { x: last.right, y: last.bottom, text: text.slice(0, 4000), mine: item.matches('.ac-me, .ac-said'), ...(item.dataset.at && { at: item.dataset.at }) }
}

/** 기록의 끝에 붙이는 대화 링크 */
export const chatLink = (chat: Pick<Chat, 'id' | 'title'>) => `[${t('대화', 'Conversation')} · ${chatLinkName(chat)}](${chatHash(chat.id)})`

/** 대화에서 고른 글을 그 프로젝트의 기록으로 남기는 칸. 「보기」는 기록 화면을 연다 (대화 화면의 오른쪽 칸에는 기록이 없다) */
function ChatRecordBox({ rid, chat, picked, onClose }: { rid: string; chat: Pick<Chat, 'id' | 'title'>; picked: { pick: Picked; place: Place }; onClose(): void }) {
  const title = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches.find((r) => r.id === rid)?.title ?? rid
  return <RecordBox rid={rid} target={{ target: 'project', title }} place={picked.place} draft={{ quote: picked.pick.text }} origin={chatLink(chat)}
    onView={(id) => openRecordEntry(rid, { target: 'project' }, id)} onClose={onClose} />
}

/**
 * 대화의 답 일부를 다음 질문에 붙이거나 기록으로 남기기 (11/19 "대화에 대한 질문에 컨텍스트 추가", 12/26 「일반적인 대화에서도」).
 * 프로젝트의 대화면 「기록」도 뜬다: 고른 글과 적은 말이 이 대화의 링크와 함께 그 프로젝트의 기록에 남는다.
 * 대화 줄에서 글을 끌어 고르면 그 끝에 「대화에 첨부」가 뜨고, 노트에서 고른 글과 같은 칸(PickBox.tsx)에서 할 말을 적어 붙인다 (12/26).
 * 받을 대화는 이 대화가 처음이고 바꿀 수 있다. 말을 받을 수 없는 대화(보관 · 다른 컴퓨터)에서 고르면 다른 대화나 새 대화가 받는다.
 * 에이전트의 답이면 「주장으로 남기기」도 뜬다(onClaim, 명세 108 C7): 고른 문장을 이 대화의 작업에 주장으로 더한다.
 * 보내면 에이전트는 그 글을 인용(>)으로 받는다(서버 promptOf, 노트에서 고른 글과 같은 칩). 칩은 ×로 뺀다
 */
export function ChatQuoteMenu({ list, chat, onQuote, onClaim }: { list: RefObject<HTMLElement | null>; chat: Pick<Chat, 'id' | 'rid' | 'title' | 'machine'>; onQuote(a: Attach): void; onClaim?(at: string, statement: string): void }) {
  const [pick, setPick] = useState<Picked | null>(null)
  const [open, setOpen] = useState<{ mode: 'attach' | 'record'; pick: Picked; place: Place } | null>(null)
  const project = chatProject(chat)
  useEffect(() => {
    const el = list.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout>
    const read = () => { clearTimeout(timer); timer = setTimeout(() => setPick(readPick(el)), 0) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Shift' || e.key.startsWith('Arrow')) read() }
    el.addEventListener('mouseup', read)
    el.addEventListener('keyup', onKey)
    const offTouch = onTouchPick(() => { const p = readPick(el); if (p) setPick(p) })
    return () => { offTouch(); clearTimeout(timer); el.removeEventListener('mouseup', read); el.removeEventListener('keyup', onKey) }
  }, [list])
  // 다른 대화에 붙이면 어느 대화의 글인지 이름과 번호를 함께
  const from = (mine: boolean) => (to?: string) => to === chat.id
    ? mine ? t('이 대화의 내 지시', 'my earlier message in this conversation') : t('이 대화의 앞 답', 'an earlier answer in this conversation')
    : mine ? t(`대화 「${chat.title}」(${chat.id})의 내 지시`, `my message in the conversation "${chat.title}" (${chat.id})`) : t(`대화 「${chat.title}」(${chat.id})의 답`, `an answer in the conversation "${chat.title}" (${chat.id})`)
  if (open?.mode === 'record' && project) return <ChatRecordBox rid={project} chat={chat} picked={open} onClose={() => setOpen(null)} />
  if (open) return <AttachBox rid={chat.rid} here={chat.id} place={open.place} quote={open.pick.text} source={from(open.pick.mine)} onAttach={onQuote} onClose={() => setOpen(null)} />
  if (!pick) return null
  const done = () => { setPick(null); window.getSelection()?.removeAllRanges() }
  const at = pick.at
  const start = (mode: 'attach' | 'record') => { setOpen({ mode, pick, place: placeOfPick(pick) }); done() }
  return (
    <RecordMenu anchor={pick} owner={list.current} quote={pick.text} onClose={() => setPick(null)} onDefault={() => start('attach')}>
      <PickActions onAttach={() => start('attach')} onRecord={project ? () => start('record') : undefined} />
      {onClaim && at && <button data-ui="주장으로 남기기" title={t('고른 문장을 이 대화의 작업에 주장으로 더합니다. 노트에는 쓰지 않습니다', 'Add the selected sentence to this conversation\'s task as a claim. Notes are not changed')} onClick={() => { onClaim(at, pick.text); done() }}>
        <span className="ico">{Icon.check}</span> {t('주장으로 남기기', 'Keep as a claim')}
      </button>}
    </RecordMenu>
  )
}

/** 대화에서 고른 글의 주장과 기록을 받을 프로젝트: 앱 고치기 · 중앙 · 토론 · 라이브러리 대화에는 작업 목록도 프로젝트 기록도 없고(물으면 404), 다른 컴퓨터의 대화는 그 컴퓨터에서 남긴다 */
export const chatProject = (chat: Pick<Chat, 'rid' | 'machine'>): string | undefined =>
  chat.machine || [APP_RID, CENTRAL_RID, DEBATE_RID, LIBRARY_RID].includes(chat.rid) ? undefined : chat.rid

/** 「주장으로 남기기」 (명세 108 C7). 작업 형식 2를 켠 프로젝트의 이 컴퓨터 대화에서만 쓴다: 그 밖에는 undefined라 메뉴에 보이지 않는다 */
export function useKeepClaim(chat: Chat | undefined) {
  const client = useQueryClient()
  const rid = chat && chatProject(chat)
  const on = useTaskScan(rid ?? '', !!rid).data?.format2 === true
  if (!on || !rid || !chat) return undefined
  return (at: string, statement: string) => void tasksApi(rid).keepClaim({ chat: chat.id, at, statement }).then(({ task, claim }) => {
    void client.invalidateQueries({ queryKey: qk.tasks(rid) })
    flash(t(`작업 「${task.title}」에 주장 ${claim}로 남겼습니다`, `Kept as claim ${claim} in task "${task.title}"`), { label: t('작업 열기', 'Open task'), run: () => go({ page: 'task', rid, task: task.id }) })
  }).catch((e: Error) => flash(e.message, undefined, { error: true }))
}

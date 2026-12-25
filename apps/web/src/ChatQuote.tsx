import { LIBRARY_RID } from '@rw/core'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type RefObject } from 'react'
import { APP_RID, CENTRAL_RID, DEBATE_RID, tasksApi, type Attach, type Chat } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Icon } from './icons'
import { useTaskScan } from './projectQueries'
import { qk } from './queries'
import { RecordMenu } from './RecordMenus'
import { go } from './router'

/** 대화 줄에서 끌어 고른 글 (뷰포트 좌표 x · y는 메뉴 자리) */
interface Picked { x: number; y: number; text: string; mine: boolean; /** 에이전트의 답이면 그 답의 시각 (주장의 출처) */ at?: string }

/** 대화 줄들(list) 안에서 고른 글: 한 줄(li) 안이고 버튼 · 입력칸이 아닐 때만 */
function readPick(list: HTMLElement): Picked | null {
  const s = window.getSelection()
  if (!s || s.isCollapsed || s.rangeCount === 0) return null
  const range = s.getRangeAt(0)
  const at = (n: Node) => (n instanceof Element ? n : n.parentElement)
  const start = at(range.startContainer)
  const item = start?.closest('li')
  if (!item || !list.contains(item) || start?.closest('button, input, textarea, [contenteditable="true"]')) return null
  const text = s.toString().trim()
  if (!text) return null
  const last = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).at(-1) ?? range.getBoundingClientRect()
  return { x: last.right, y: last.bottom, text: text.slice(0, 4000), mine: item.classList.contains('ac-me'), ...(item.dataset.at && { at: item.dataset.at }) }
}

/**
 * 대화의 답 일부를 다음 질문에 붙이기 (11/19 "대화에 대한 질문에 컨텍스트 추가").
 * 대화 줄에서 글을 끌어 고르면 그 끝에 「답글」이 뜨고, 누르면 입력란 위에 「고른 글」 칩으로 붙는다.
 * 에이전트의 답이면 「주장으로 남기기」도 뜬다(onClaim, 명세 108 C7): 고른 문장을 이 대화의 작업에 주장으로 더한다.
 * 보내면 에이전트는 그 글을 인용(>)으로 받는다(서버 promptOf, 노트에서 고른 글과 같은 칩). 칩은 ×로 뺀다
 */
export function ChatQuoteMenu({ list, onQuote, onClaim }: { list: RefObject<HTMLElement | null>; onQuote(a: Attach): void; onClaim?(at: string, statement: string): void }) {
  const [pick, setPick] = useState<Picked | null>(null)
  useEffect(() => {
    const el = list.current
    if (!el) return
    let timer: ReturnType<typeof setTimeout>
    const read = () => { clearTimeout(timer); timer = setTimeout(() => setPick(readPick(el)), 0) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Shift' || e.key.startsWith('Arrow')) read() }
    el.addEventListener('mouseup', read)
    el.addEventListener('keyup', onKey)
    return () => { clearTimeout(timer); el.removeEventListener('mouseup', read); el.removeEventListener('keyup', onKey) }
  }, [list])
  if (!pick) return null
  const done = () => { setPick(null); window.getSelection()?.removeAllRanges() }
  const at = pick.at
  const add = () => {
    onQuote({
      kind: 'selection',
      ref: pick.mine ? t('이 대화의 내 지시', 'my earlier message in this conversation') : t('이 대화의 앞 답', 'an earlier answer in this conversation'),
      label: pick.text.replace(/\s+/g, ' ').slice(0, 40),
      text: pick.text,
    })
    done()
  }
  return (
    <RecordMenu anchor={pick} owner={list.current} onClose={() => setPick(null)} onDefault={add}>
      <button data-ui="답글" title={t('고른 글을 인용해 이어서 묻습니다', 'Quote the selected text in your next message')} onClick={add}>
        <span className="ico">{Icon.ask}</span> {t('답글', 'Reply')}
      </button>
      {onClaim && at && <button data-ui="주장으로 남기기" title={t('고른 문장을 이 대화의 작업에 주장으로 더합니다. 노트에는 쓰지 않습니다', 'Add the selected sentence to this conversation\'s task as a claim. Notes are not changed')} onClick={() => { onClaim(at, pick.text); done() }}>
        <span className="ico">{Icon.check}</span> {t('주장으로 남기기', 'Keep as a claim')}
      </button>}
    </RecordMenu>
  )
}

/** 주장을 받을 프로젝트: 앱 고치기 · 중앙 · 토론 · 라이브러리 대화에는 작업 목록이 없고(물으면 404), 다른 컴퓨터의 대화는 그 컴퓨터에서 남긴다 */
export const claimProject = (chat: Pick<Chat, 'rid' | 'machine'>): string | undefined =>
  chat.machine || [APP_RID, CENTRAL_RID, DEBATE_RID, LIBRARY_RID].includes(chat.rid) ? undefined : chat.rid

/** 「주장으로 남기기」 (명세 108 C7). 작업 형식 2를 켠 프로젝트의 이 컴퓨터 대화에서만 쓴다: 그 밖에는 undefined라 메뉴에 보이지 않는다 */
export function useKeepClaim(chat: Chat | undefined) {
  const client = useQueryClient()
  const rid = chat && claimProject(chat)
  const on = useTaskScan(rid ?? '', !!rid).data?.format2 === true
  if (!on || !rid || !chat) return undefined
  return (at: string, statement: string) => void tasksApi(rid).keepClaim({ chat: chat.id, at, statement }).then(({ task, claim }) => {
    void client.invalidateQueries({ queryKey: qk.tasks(rid) })
    flash(t(`작업 「${task.title}」에 주장 ${claim}로 남겼습니다`, `Kept as claim ${claim} in task "${task.title}"`), { label: t('작업 열기', 'Open task'), run: () => go({ page: 'task', rid, task: task.id }) })
  }).catch((e: Error) => flash(e.message, undefined, { error: true }))
}

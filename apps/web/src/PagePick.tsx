// 자기 메뉴가 없는 화면(피드백 · 소개 · 앱 문서 · 기록 …)에서 고른 글의 「대화에 첨부」 (12/26 피드백 19:35).
// 노트 · 보고서 · 편집기 · PDF(Comments.tsx · PdfView.tsx), 작업물의 글(OutputBody.tsx), 에이전트의 답(ChatQuote.tsx)은 자기 메뉴를 띄우므로 뺀다
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { useChatList } from './AgentChatParts'
import { APP_RID, appDocsApi, CENTRAL_RID } from './api'
import { AttachBox, PickActions } from './PickBox'
import { appDocOpen, studyOpen, usePickChat } from './pickChat'
import { pickEditNow, pickSayNow } from './pickEdit'
import { placeOfPick, type Place } from './pickedRange'
import { qk } from './queries'
import { RecordMenu } from './RecordMenus'
import { parseRoute, type Route } from './router'
import { screenLine } from './screenView'
import { selectedText } from './selectedText'
import { onTouchPick } from './touchPick'

const TYPING = 'input, textarea, [contenteditable="true"]'
/** 자기 메뉴가 있거나 글을 고르는 뜻이 다른 곳 */
const OWN_MENU = `${TYPING}, button, .note-ask, .cn-edit, .ob-scroll, .pdf-area, .xterm, .record-menu, .popover, [data-ui="대화 줄들"], [data-feedback-ui]`

/** 앱 문서의 편집기에서 고른 글도 읽을 때처럼 대화에 붙인다 (12/27 통일안). 다른 편집기는 자기 메뉴가 있다 */
const inDocEditor = (el: Element) => !!el.closest('.cn-edit') && !!el.closest('[data-ui="앱 문서 글"]')

interface PagePicked { x: number; y: number; text: string; owner: HTMLElement; /** 고른 글이 시작하는 곳 */ start: HTMLElement; /** 어느 화면의 글인지 (에이전트가 받는 자리) */ from: string }

/** 지금 고른 글. 자기 메뉴가 있는 곳 · 입력칸 · 피드백 모드면 null */
export function readPagePick(): PagePicked | null {
  const s = window.getSelection()
  const text = s ? selectedText(s) : ''
  if (!s?.rangeCount || !text || document.body.classList.contains('feedback-on')) return null
  // 입력칸 안에서 고르면 크롬은 anchorNode로 그 칸의 바깥 요소를 준다. 초점이 있는 칸으로 가린다
  const active = document.activeElement
  if (active?.closest(TYPING) && !inDocEditor(active)) return null
  const range = s.getRangeAt(0)
  const at = (n: Node) => (n instanceof HTMLElement ? n : n.parentElement)
  const start = at(range.startContainer), end = at(range.endContainer), owner = at(range.commonAncestorContainer)
  if (!start || !end || !owner || [start, end].some((x) => x.closest(OWN_MENU) && !inDocEditor(x))) return null
  const { left, bottom } = range.getBoundingClientRect()
  return { x: left, y: bottom, text: text.slice(0, 4000), owner, start, from: screenLine() }
}

/** 대화를 찾을 곳: 프로젝트 화면은 그 프로젝트, 지식 · 지도 · 논문 · 공부 주제는 지식, 앱 문서의 글 한 장은 앱 고치기(열 수 있는 앱이면), 그 밖은 중앙 */
export const pagePickRid = (route: Route, appChats: boolean): string => ('rid' in route && route.rid) || (['library', 'kmap', 'shelf'].includes(route.page) || studyOpen(route) ? LIBRARY_RID : appChats && appDocOpen(route) ? APP_RID : CENTRAL_RID)

/** 앱에 하나 (main.tsx). 누르기 전에는 아무것도 붙이지 않는다 */
export function PagePick() {
  const [got, setGot] = useState<PagePicked | null>(null)
  const [open, setOpen] = useState<Opened | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const read = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('.record-menu, .popover')) return
      if (e instanceof KeyboardEvent && e.key !== 'Shift' && !e.key.startsWith('Arrow')) return
      clearTimeout(timer)
      timer = setTimeout(() => setGot(readPagePick()), 0)
    }
    const leave = () => { clearTimeout(timer); setGot(null); setOpen(null) }
    document.addEventListener('mouseup', read)
    document.addEventListener('keyup', read)
    window.addEventListener('hashchange', leave)
    const offTouch = onTouchPick(() => { const p = readPagePick(); if (p) setGot(p) })
    return () => { offTouch(); clearTimeout(timer); document.removeEventListener('mouseup', read); document.removeEventListener('keyup', read); window.removeEventListener('hashchange', leave) }
  }, [])
  return open || got ? <PagePickAt got={got} open={open} setGot={setGot} setOpen={setOpen} /> : null
}

type Opened = { pick: PagePicked; place: Place }
function PagePickAt({ got, open, setGot, setOpen }: { got: PagePicked | null; open: Opened | null; setGot(v: PagePicked | null): void; setOpen(v: Opened | null): void }) {
  // 앱 문서 옆 패널과 같은 값으로 가린다(appdocs/claims.tsx useDocAgent). 다르면 고른 글이 보이지 않는 입력칸에 붙는다
  const admin = useQuery({ queryKey: qk.appDocs, queryFn: appDocsApi.list, enabled: false }).data?.admin, app = useChatList().data?.app
  const rid = pagePickRid(parseRoute(location.hash), !!admin && !!app)
  if (open) return <AttachBox rid={rid} place={open.place} quote={open.pick.text} source={() => open.pick.from} onClose={() => setOpen(null)} />
  if (!got) return null
  return <PageMenu key={rid} rid={rid} pick={got} onClose={() => setGot(null)} onAttach={() => {
    setOpen({ pick: got, place: placeOfPick(got) })
    setGot(null)
    window.getSelection()?.removeAllRanges()
  }} />
}

/** 고칠 수도 없고 받을 대화도 하나 없으면 메뉴를 띄우지 않는다 */
function PageMenu({ rid, pick, onAttach, onClose }: { rid: string; pick: PagePicked; onAttach(): void; onClose(): void }) {
  const chat = usePickChat(rid), [edit] = useState(() => pickEditNow()?.(pick.start, pick.text) ?? null), [say] = useState(() => pickSayNow()?.(pick.start, pick.text) ?? null)
  const can = !chat.loading && (chat.canNew || chat.list.length > 0)
  if (!can && !edit && !say) return null
  const then = (run: (() => void) | null) => (run ? () => { onClose(); window.getSelection()?.removeAllRanges(); run() } : undefined)
  return <RecordMenu anchor={pick} owner={pick.owner} quote={pick.text} onClose={onClose}><PickActions onEdit={then(edit)} onSay={then(say)} onAttach={can ? onAttach : undefined} /></RecordMenu>
}

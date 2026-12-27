import { useQuery } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { agentChatsApi, type ChatRow, type EditTarget } from './api'
import { openChatInSidebar } from './agentPanelOpen'
import { useConceptRender } from './conceptRender'
import { keptLine } from './EditBundles'
import { editNotes } from './editNotes'
import { editAsset } from './editRender'
import { settleHunkDrafts } from './hunkEdit'
import { t } from './i18n'
import { Icon } from './icons'
import { LeftDrafts } from './LeftDrafts'
import { pieceRenderer } from './noteRender'
import { openRight, useRightHidden, useRightMode } from './noteScreen'
import { Button, IconButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { MoreMenu } from './parts/MoreMenu'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { ReviewItemRow } from './ReviewItemRow'
import { useDocItems, useReviewActions, useReviewCount } from './reviewData'
import { groupsOf, heldReview, inOrder, nextOf, openKeys, type ReviewGroup, type ReviewItem } from './reviewItems'
import { drawer } from './reviewPlace'
import { LIBRARY_SCOPE } from './SuggestionReview'
import { inReviewTarget, showSuggestionSpot, useReviewSaveOwner, useReviewShownOwner, useSuggestionReview } from './suggestionView'
import { chooseRecordFilter, chooseRecordPlace } from './workRecords'

/** 본문에 있는 쪽의 글 */
const inFile = (x: ReviewItem) => (x.edit ? x.after : x.before)

/**
 * 오른쪽 사이드바의 「수정 검토」 칸 (12/27 사용자가 고른 시안): 지금 문서에서 정할 것을 한 목록에 「제안 n」으로 둔다.
 * 아직 넣지 않은 제안과 이미 노트에 들어간 고침을 나누지 않는다: 하는 판단이 같고, 들어간 것에만 「노트에 반영됨」 태그가 있다.
 * 번호는 본문의 차례이고 본문의 태그와 같다. 제안 사이는 옅은 선 하나로 나누고, 보고 있는 제안에만 옅은 바탕이 있다.
 * 한 차례에 낸 제안이 둘 이상이면 한 줄 머리(접기 · 수 · ⋯ · 모두 승인)로 묶는다. 하나를 정하면 다음 제안으로 가고 본문도 그 자리로 간다. ↑↓로 옮기고 ⌘↵로 승인한다
 */
export function SuggestionReviewPane() {
  const shown = useRightMode() === 'review', hidden = useRightHidden()
  useReviewShownOwner(shown && !hidden)
  const { target, order, focus, nonce, draw: bodyDraw } = useSuggestionReview(), { count, scope } = useReviewCount()
  const { items, reviews, loading } = useDocItems(shown)
  const acts = useReviewActions(scope)
  const options = useConceptRender(scope === LIBRARY_SCOPE || !scope ? undefined : scope)
  const own = useMemo(() => {
    const at: EditTarget | null = !target ? null : 'concept' in target ? { kind: 'concept', id: target.concept } : { kind: 'note', rid: target.scope, file: target.file }
    return drawer(pieceRenderer('', options, at ? editAsset(at) : undefined))
  }, [target, options])
  const draw = bodyDraw ?? own
  const list = useMemo(() => inOrder(items, order), [items, order])
  const groups = useMemo(() => groupsOf(list), [list]), flat = groups.flatMap((g) => g.items)
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [fail, setFail] = useState<string | null>(null)
  const els = useRef(new Map<string, HTMLElement>())
  /** 키보드로 옮겼거나 정한 뒤: 그 제안이 그려지면 글쇠를 받게 한다 */
  const catchKeys = useRef<string | null>(null)
  // 적던 글: 정해진 검토의 것은 남은 글로 보인다 (LeftDrafts)
  useEffect(() => { for (const rv of reviews) settleHunkDrafts(rv.key, rv.hunks) }, [reviews])
  useEffect(() => { for (const x of items) if (x.s) { const d = heldReview(x.s); settleHunkDrafts(d.rv.key, d.rv.hunks) } }, [items])
  // 고른 제안의 묶음이 접혀 있으면 편다
  useEffect(() => { const g = groups.find((v) => v.items.some((x) => x.id === focus)); if (g) setFolded((f) => (f[g.id] ? { ...f, [g.id]: false } : f)) }, [focus, nonce]) // eslint-disable-line react-hooks/exhaustive-deps -- 고를 때만: 그 뒤에 접는 것은 막지 않는다
  useLayoutEffect(() => {
    const el = focus && shown ? els.current.get(focus) : undefined
    if (!el) return
    el.scrollIntoView({ block: 'nearest' })
    if (catchKeys.current === focus) { catchKeys.current = null; el.focus({ preventScroll: true }) }
  }, [focus, nonce, shown, flat.length])
  const pick = (x: ReviewItem, keys = false) => { if (keys) catchKeys.current = x.id; showSuggestionSpot(x.id, x.target, inFile(x)) }
  /** 정하고, 되면 다음 제안으로. 돌려주는 글 = 정하지 못한 까닭 */
  const settle = async (gone: string[], work: () => Promise<number | void>): Promise<string | null> => {
    setBusy(true); setFail(null)
    try {
      const kept = await work()
      if (kept) setFail(keptLine(kept))
      const id = nextOf(flat, gone), next = id && flat.find((x) => x.id === id)
      if (next) pick(next, true)
      return null
    } catch (e) { const why = e instanceof Error ? e.message : String(e); setFail(why); return why } finally { setBusy(false) }
  }
  const decide = (x: ReviewItem, take: boolean, text?: string) => settle([x.id], () => acts.decide(x, take, text))
  // 본문에서 고친 글도 여기서 저장한다 (BodyEdit.tsx)
  useReviewSaveOwner(async (id, text) => { const x = items.find((v) => v.id === id); return x ? decide(x, true, text) : t('이 제안이 목록에 없습니다.', 'This suggestion is no longer in the list.') })
  const decideAll = (g: ReviewGroup, take: boolean) => settle(g.items.map((x) => x.id), () => acts.decideAll(g, take))
  const press = (e: React.KeyboardEvent) => {
    if (e.target instanceof Element && e.target.closest('textarea, input, select, [contenteditable="true"], [role="menu"]')) return
    const i = flat.findIndex((x) => x.id === (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-review-id]')?.dataset.reviewId : undefined))
    const at = i >= 0 ? i : flat.findIndex((x) => x.id === focus), open = flat.filter((x) => !folded[groups.find((g) => g.items.includes(x))!.id])
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.metaKey && !e.altKey) {
      const k = open.indexOf(flat[at]!), next = open[k < 0 ? 0 : k + (e.key === 'ArrowDown' ? 1 : -1)]
      e.preventDefault()
      if (next) pick(next, true)
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !busy && flat[at] && open.includes(flat[at]) && !flat[at].s?.revising) { e.preventDefault(); void decide(flat[at], true) }
  }
  const chats = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: shown && groups.some((g) => g.chat) }).data?.chats
  const numberOf = new Map(list.map((x, i) => [x.id, i + 1]))
  return (
    <div className="rs-scroll rvp" data-ui="제안 검토 칸" onKeyDown={press}>
      {fail && <p className="error-text rvp-fail" role="alert">{fail}</p>}
      {target && <LeftDrafts match={(tg) => inReviewTarget(target, tg) && (tg.kind === 'concept' || tg.rid === target.scope)} open={openKeys(loading ? items.flatMap((x) => (x.edit ? [x.edit.rv] : [])) : reviews, items.flatMap((x) => (x.s ? [x.s] : [])))} />}
      {groups.map((g) => {
        const many = g.items.length > 1, open = !folded[g.id], applied = g.items.filter((x) => x.edit).length
        const chat = chats?.find((c) => c.id === g.chat)
        return (
          <section key={g.id} className="rvp-group" data-ui="제안 묶음">
            {many && <GroupHead g={g} open={open} applied={applied === g.items.length} chat={chat} busy={busy} onToggle={() => setFolded((f) => ({ ...f, [g.id]: open }))} onAll={(take) => void decideAll(g, take)} />}
            {open && g.items.map((x) => <ReviewItemRow key={x.id} x={x} n={numberOf.get(x.id)!} scope={scope} on={x.id === focus} applied={!!x.edit && !(many && applied === g.items.length)} draw={draw}
              inBody={order.includes(x.id)} bodyShown={!!bodyDraw} busy={busy} chat={many || !chat ? undefined : { rid: chat.rid, id: chat.id }} onPick={() => pick(x)} onDecide={(take, text) => decide(x, take, text)} onSent={() => void acts.refresh()}
              itemRef={(el) => { if (el) els.current.set(x.id, el); else els.current.delete(x.id) }} />)}
          </section>
        )
      })}
      {!count && !items.length && <Empty className="ns-empty">{t('이 문서에 기다리는 제안이 없습니다.', 'No suggestions wait on this document.')}</Empty>}
    </div>
  )
}

/** 묶음의 머리 한 줄: 접기 · 제안 n개 · (모두 들어간 묶음이면) 「노트에 반영됨」 · ⋯ · 모두 승인. 접은 묶음은 보지 않고 승인하지 않게 승인이 없다 (12/23 사용자 결정) */
function GroupHead({ g, open, applied, chat, busy, onToggle, onAll }: { g: ReviewGroup; open: boolean; applied: boolean; chat?: ChatRow; busy: boolean; onToggle(): void; onAll(take: boolean): void }) {
  const fold = open ? t('묶음 접기', 'Collapse group') : t('묶음 펼치기', 'Expand group')
  const title = chat?.title ?? (g.chat ? t('목록에 없는 대화', 'Conversation not in the list') : g.bundles[0]?.b.kind === 'before' ? t('이전 수정', 'Earlier edits') : t('대화 밖의 수정', 'Edits from outside conversations'))
  const notes = g.bundles.flatMap(({ rv, b }) => editNotes(b.notes, rv.hunks.filter((h) => b.hunks.includes(h.id))))
  const about = [title, ...notes].join(' · '), record = chat?.record
  const reject = { label: t('모두 거절', 'Reject all'), lead: <span className="ico">{Icon.x}</span>, ui: '되돌리기 버튼', tip: t('이 묶음의 제안을 모두 버립니다. 노트에 들어간 것은 수정 전 글로 되돌립니다', 'Drop every suggestion in this group. Those in the note go back to the text from before'), onClick: () => onAll(false) }
  const menu = [
    ...(chat ? [{ label: t('대화 보기', 'Show the conversation'), lead: <span className="ico">{Icon.bot}</span>, ui: '대화 보기', onClick: () => openChatInSidebar(chat.rid, chat.id) }] : []),
    ...(record ? [{ label: t('기록 보기', 'Show the record'), lead: <span className="ico">{Icon.comment}</span>, ui: '기록 보기', onClick: () => { chooseRecordFilter('전체'); chooseRecordPlace(record.target); openRight('records') } }] : []),
    reject,
  ]
  return (
    <div className="rvp-head" data-ui="고친 대화" data-ui-item={title}>
      <IconButton sm className="tip-start" data-ui="펼치기 버튼" aria-expanded={open} data-tip={fold} aria-label={`${fold} — ${title}`} onClick={onToggle}>{open ? Icon.collapse : Icon.expand}</IconButton>
      <b title={about}>{t(`제안 ${g.items.length}개`, `${g.items.length} suggestions`)}</b>
      {applied && <Tag line>{t('노트에 반영됨', 'In the note')}</Tag>}
      <span className="sp" />
      <MoreMenu small disabled={busy} items={menu.map((it, i) => (i ? it : { ...it, heading: about }))} />
      {open && <Button sm data-ui="승인 버튼" disabled={busy || g.items.some((x) => x.s?.revising)} data-tip={t('이 묶음의 제안을 모두 승인합니다', 'Approve every suggestion in this group')} onClick={() => onAll(true)}>{Icon.approve}{t('모두 승인', 'Approve all')}</Button>}
    </div>
  )
}

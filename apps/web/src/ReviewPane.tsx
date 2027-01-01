import { useQuery } from '@tanstack/react-query'
import { useMemo, type Ref } from 'react'
import { agentChatsApi, type ChatRow, type EditTarget } from './api'
import { openChatInSidebar } from './agentPanelOpen'
import { useConceptRender } from './conceptRender'
import { editNotes } from './editNotes'
import { editAsset } from './editRender'
import { t } from './i18n'
import { Icon } from './icons'
import { LeftDrafts } from './LeftDrafts'
import { pieceRenderer } from './noteRender'
import { openRight, useRightMode } from './noteScreen'
import { Button, IconButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { ReviewItemRow } from './ReviewItemRow'
import { useDocItems, useReviewActions, useReviewCount } from './reviewData'
import { foldedOf, foldName, groupsOf, inOrder, openKeys, openName, type ReviewGroup, type ReviewItem } from './reviewItems'
import { useReviewList } from './reviewList'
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
  const shown = useRightMode() === 'review'
  useReviewShownOwner(shown)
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
  const groups = useMemo(() => groupsOf(list), [list])
  const { busy, fail, decide, decideAll, press, pick, isOpen, toggle, refOf } = useReviewList({ groups, reviews, focus, nonce, shown, acts, onPick: (x) => showSuggestionSpot(x.id, x.target, inFile(x)) })
  // 본문에서 고친 글도 여기서 저장한다 (BodyEdit.tsx)
  useReviewSaveOwner(async (id, text) => { const x = items.find((v) => v.id === id); return x ? decide(x, true, text) : t('이 제안이 목록에 없습니다.', 'This suggestion is no longer in the list.') })
  const listed = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: shown && groups.some((g) => g.chat) }).data, chats = listed?.chats
  const numberOf = new Map(list.map((x, i) => [x.id, i + 1]))
  const folded = foldedOf(list, focus)
  return (
    <div className="rs-scroll rvp" data-ui="제안 검토 칸" onKeyDown={press}>
      {fail && <p className="error-text rvp-fail" role="alert">{fail}</p>}
      {target && <LeftDrafts match={(tg) => inReviewTarget(target, tg) && (tg.kind === 'concept' || tg.rid === target.scope)} open={openKeys(loading ? items.flatMap((x) => (x.edit ? [x.edit.rv] : [])) : reviews, items.flatMap((x) => (x.s ? [x.s] : [])))} />}
      {groups.map((g) => {
        const many = g.items.length > 1, open = isOpen(g), applied = g.items.filter((x) => x.edit).length
        const chat = chats?.find((c) => c.id === g.chat), folds = g.items.some((x) => folded.has(x.id))
        return (
          <section key={g.id} className="rvp-group" data-ui="제안 묶음">
            {many && <GroupHead g={g} open={open} applied={applied === g.items.length} chat={chat} unread={listed?.partial} busy={busy} folds={folds} onToggle={() => toggle(g)} onAll={(take) => void decideAll(g, take)} />}
            {open && g.items.map((x) => folded.has(x.id) ? <FoldedRow key={x.id} x={x} n={numberOf.get(x.id)!} onOpen={() => pick(x)} itemRef={refOf(x.id)} />
              : <ReviewItemRow key={x.id} x={x} n={numberOf.get(x.id)!} label={folded.size > 0 && x.s ? openName(x) : undefined} scope={scope} on={x.id === focus || (folded.size > 0 && !!x.s)} applied={!!x.edit && !(many && applied === g.items.length)} draw={draw}
              inBody={order.includes(x.id)} bodyShown={!!bodyDraw} busy={busy} chat={many || !chat ? undefined : { rid: chat.rid, id: chat.id }} onPick={() => pick(x)} onDecide={(take, text) => decide(x, take, text)} onSent={() => void acts.refresh()}
              itemRef={refOf(x.id)} />)}
          </section>
        )
      })}
      {!count && !items.length && <Empty className="ns-empty">{t('이 문서에 기다리는 제안이 없습니다.', 'No suggestions wait on this document.')}</Empty>}
    </div>
  )
}

/** 접힌 제안 한 줄 (12/28, 개념노트): 번호와 이름. 누르면 이것이 펼쳐지고 보던 것이 접힌다. 읽지 않고 승인하지 않게 단추가 없다 */
function FoldedRow({ x, n, onOpen, itemRef }: { x: ReviewItem; n: number; onOpen(): void; itemRef: Ref<HTMLElement> }) {
  const name = foldName(x)
  return (
    <article ref={itemRef} className="rvp-item is-folded" data-ui="접힌 제안" data-ui-item={name} data-review-id={x.id} tabIndex={0} role="button" aria-expanded={false} aria-label={t(`제안 ${n} 펼치기: ${name}`, `Open suggestion ${n}: ${name}`)} onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onOpen() } }}>
      <div className="rvp-top"><b>{t(`제안 ${n}`, `Suggestion ${n}`)}</b><span className="rvp-name">{name}</span><span className="sp" /><span className="ico" aria-hidden>{Icon.forward}</span></div>
    </article>
  )
}

/** 한 묶음의 이름과 ⋯ 항목(대화 보기 · 기록 보기 · 모두 거절). 묶음 머리와 왼쪽 「수정 검토」의 노트 ⋯(대화마다)가 같이 쓴다 */
export function groupMenu(g: ReviewGroup, chat: ChatRow | undefined, onReject: () => void, /** 보관한 대화를 아직 받지 못했다 (chatArchive.ts) */ unread = false): { title: string; about: string; menu: MoreItem[] } {
  const title = chat?.title ?? (g.chat ? unread ? t('읽는 중…', 'Loading…') : t('목록에 없는 대화', 'Conversation not in the list') : g.bundles[0]?.b.kind === 'before' ? t('이전 수정', 'Earlier edits') : t('대화 밖의 수정', 'Edits from outside conversations'))
  const notes = g.bundles.flatMap(({ rv, b }) => editNotes(b.notes, rv.hunks.filter((h) => b.hunks.includes(h.id))))
  const about = [title, ...notes].join(' · '), record = chat?.record
  const reject = { label: t('모두 거절', 'Reject all'), lead: <span className="ico">{Icon.x}</span>, ui: '되돌리기 버튼', tip: t('이 묶음의 제안을 모두 버립니다. 노트에 들어간 것은 수정 전 글로 되돌립니다', 'Drop every suggestion in this group. Those in the note go back to the text from before'), onClick: onReject }
  const menu: MoreItem[] = [
    ...(chat ? [{ label: t('대화 보기', 'Show the conversation'), lead: <span className="ico">{Icon.bot}</span>, ui: '대화 보기', onClick: () => openChatInSidebar(chat.rid, chat.id) }] : []),
    ...(record ? [{ label: t('기록 보기', 'Show the record'), lead: <span className="ico">{Icon.comment}</span>, ui: '기록 보기', onClick: () => { chooseRecordFilter('전체'); chooseRecordPlace(record.target); openRight('records') } }] : []),
    reject,
  ]
  return { title, about, menu }
}

/** 묶음의 머리 한 줄: 접기 · 제안 n개 · (모두 들어간 묶음이면) 「노트에 반영됨」 · ⋯ · 모두 승인. 접은 묶음은 보지 않고 승인하지 않게 승인이 없다 (12/23 사용자 결정).
 * folds = 접힌 제안이 있다: 같은 까닭으로 「모두 승인」이 없다 (12/28).
 * 왼쪽 「수정 검토」 화면은 노트 전체를 한 글로 보이므로 이 머리를 쓰지 않는다 (명세 156 PR 4) */
function GroupHead({ g, open, applied, folds, chat, unread, busy, onToggle, onAll }: { g: ReviewGroup; open: boolean; applied: boolean; folds?: boolean; chat?: ChatRow; unread?: boolean; busy: boolean; onToggle(): void; onAll(take: boolean): void }) {
  const fold = open ? t('묶음 접기', 'Collapse group') : t('묶음 펼치기', 'Expand group'), { title, about, menu } = groupMenu(g, chat, () => onAll(false), unread)
  return (
    <div className="rvp-head" data-ui="고친 대화" data-ui-item={title}>
      <IconButton sm className="tip-start" data-ui="펼치기 버튼" aria-expanded={open} data-tip={fold} aria-label={`${fold} — ${title}`} onClick={onToggle}>{open ? Icon.collapse : Icon.expand}</IconButton>
      <b title={about}>{t(`제안 ${g.items.length}개`, `${g.items.length} suggestions`)}</b>
      {applied && <Tag line>{t('노트에 반영됨', 'In the note')}</Tag>}
      <span className="sp" />
      <MoreMenu small disabled={busy} items={menu.map((it, i) => (i ? it : { ...it, heading: about }))} />
      {open && !folds && <Button sm data-ui="승인 버튼" disabled={busy || g.items.some((x) => x.s?.revising)} data-tip={t('이 묶음의 제안을 모두 승인합니다', 'Approve every suggestion in this group')} onClick={() => onAll(true)}>{Icon.approve}{t('모두 승인', 'Approve all')}</Button>}
    </div>
  )
}

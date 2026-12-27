import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { agentChatsApi, type EditBundle, type EditHunk, type EditReview } from './api'
import { openChatInSidebar } from './agentPanelOpen'
import { editNotes } from './editNotes'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { openRight } from './noteScreen'
import { Button, IconButton } from './parts/Button'
import { MoreMenu } from './parts/MoreMenu'
import { qk } from './queries'
import { localStamp, shortStamp } from './taskView'
import { chooseRecordFilter, chooseRecordPlace } from './workRecords'

/**
 * 수정 검토의 묶음 (12/23 사용자 결정): 대화의 한 차례가 고친 곳들을 한 묶음으로 접고 펴며, 한 번에 승인하거나 거절한다(거절 = 수정 전 글로 되돌림).
 * 수정 검토 화면(AgentEditsPage)과 기록 · 대화의 작은 검토(InlineEdits)가 같은 머리를 쓴다. 문서 옆 「수정 검토」 칸의 머리는 한 줄이다 (ReviewPane.tsx, 12/27)
 */
export interface OpenBundle { b: EditBundle; hunks: EditHunk[]; open: boolean; toggle(): void }

/** 검토의 묶음들. 처음에는 첫 묶음만 펼친다: 첫 묶음을 끝내면 다음 묶음이 첫째가 되어 펼쳐진다 */
export function useBundles(rv: EditReview | null | undefined): OpenBundle[] {
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  if (!rv) return []
  const hunks = new Map(rv.hunks.map((h) => [h.id, h]))
  return rv.bundles.map((b, i) => {
    const open = picked[b.id] ?? i === 0
    return { b, hunks: b.hunks.flatMap((id) => hunks.get(id) ?? []), open, toggle: () => setPicked((p) => ({ ...p, [b.id]: !open })) }
  })
}

/** 되돌리지 않고 남긴 곳을 알리는 글 */
export const keptLine = (n: number) => t(`직접 고친 글이 섞인 ${n}곳은 되돌리지 않고 남겼습니다. 문단마다 정해 주세요.`, `Not reverted: ${n} with your own edits. Decide those one by one.`)

/** 묶음 머리: 펼치기 · 대화 제목 · 차례 시각 · 제안 수 · 고친 까닭, 오른쪽에 대화 보기 · ⋯ · 승인. 좁은 칸(small)에서는 대화 보기를 ⋯에 둔다.
 * 승인은 펼친 묶음에만 있다: 내용을 보지 않고 승인하지 않게 (12/23 사용자 결정) */
export function BundleHead({ x, small, busy, onAct }: { x: OpenBundle; small?: boolean; busy: boolean; onAct(b: EditBundle, action: 'accept' | 'revert'): void }) {
  const { b, hunks, open, toggle } = x
  const chat = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list(), enabled: b.kind === 'chat' }).data?.chats.find((c) => c.id === b.chat)
  const title = b.kind === 'before' ? t('이전 수정', 'Earlier edits') : b.kind === 'outside' ? t('대화 밖의 수정', 'Edits from outside conversations') : chat?.title ?? t('목록에 없는 대화', 'Conversation not in the list')
  const at = shortStamp(localStamp(Date.parse(b.at)))
  const notes = editNotes(b.notes, hunks).join(' · ')
  const fold = open ? t('묶음 접기', 'Collapse group') : t('묶음 펼치기', 'Expand group')
  const show = t('대화 보기', 'Show the conversation')
  const openChat = () => { if (chat) openChatInSidebar(chat.rid, chat.id) }
  const record = chat?.record
  return (
    <div className={`eb-head${small ? ' small' : ''}`} data-ui="고친 대화" data-ui-item={title}>
      <IconButton sm className="tip-start" data-ui="펼치기 버튼" aria-expanded={open} data-tip={fold} aria-label={`${fold} — ${title}`} onClick={toggle}>{open ? Icon.collapse : Icon.expand}</IconButton>
      <b className="eb-name" title={title}>{title}</b>
      <span className="eb-acts">
        {!small && chat && <IconButton data-ui="대화 보기" data-tip={show} aria-label={show} onClick={openChat}>{Icon.bot}</IconButton>}
        <MoreMenu small={!!small} disabled={busy} items={[
          ...(small && chat ? [{ label: show, lead: <span className="ico">{Icon.bot}</span>, ui: '대화 보기', onClick: openChat }] : []),
          ...(record ? [{ label: t('기록 보기', 'Show the record'), lead: <span className="ico">{Icon.comment}</span>, ui: '기록 보기', onClick: () => { chooseRecordFilter('전체'); chooseRecordPlace(record.target); openRight('records') } }] : []),
          { label: t('모두 거절', 'Reject all'), note: t(`제안 ${hunks.length}`, plural(hunks.length, 'suggestion')), lead: <span className="ico">{Icon.x}</span>, ui: '되돌리기 버튼', tip: t('이 묶음의 제안을 모두 수정 전 글로 되돌립니다', 'Put back the text from before the edits, for this whole group'), onClick: () => onAct(b, 'revert') },
        ]} />
        {open && <Button sm={!!small} data-ui="승인 버튼" disabled={busy} data-tip={t('이 묶음의 제안을 모두 승인합니다 (파일은 그대로)', 'Approve every suggestion in this group (the file stays as it is)')} onClick={() => onAct(b, 'accept')}>{Icon.approve}{t('모두 승인', 'Approve all')}</Button>}
      </span>
      <span className="eb-meta muted">
        <span>{b.kind === 'chat' ? t(`${at} 차례`, `Turn at ${at}`) : at} · {t(`제안 ${hunks.length}`, plural(hunks.length, 'suggestion'))}</span>
        {notes && <span className={open ? '' : 'eb-cut'} data-ui="고친 까닭" title={t('에이전트가 적은 고친 까닭', 'Why the agent made these edits')}>{notes}</span>}
      </span>
    </div>
  )
}

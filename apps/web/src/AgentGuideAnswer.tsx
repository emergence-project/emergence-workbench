/**
 * 지침 제안 카드에 답한 때의 한 줄 (피드백 1/2 01:21). 답한 카드는 제안한 자리에서 접혀, 그 아래에 「카드가 답을 기다립니다」 같은 앞의 글만 남으면
 * 답이 들어갔는지 보이지 않는다. 그래서 답한 때의 자리에도 결과를 한 줄 둔다. 저장하지 않고 카드의 answeredAt으로 그린다: 줄 형식은 strict라 새 칸을 더하면 옛 버전이 그 줄을 버린다
 */
import { useQuery } from '@tanstack/react-query'
import { APP_RID, appDocsApi, type AppDocWrite } from './api'
import { hm } from './AgentAskCards'
import { doneLabel, linkOf, nameOf, type GuideCardItem } from './AgentGuideCard'
import { moving, writeSince } from './appdocs/writes'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { qk } from './queries'
import type { RowChat } from './rowChat'
import { isSay } from './talkFold'
import { blockAt, type Block, type LogEntry } from './WorkLog'

export type GuideAnswerBlock = { kind: 'guide-answer'; item: GuideCardItem; at: string }

/**
 * 답한 때의 줄을 넣을 자리: before번 블록의 앞. 카드와 그 자리 사이에 글이 없으면 카드가 바로 위에 보이므로 두지 않는다.
 * 의견만 보낸 답은 그 의견이 내 말로 보이고, 새 카드로 바뀐 것은 사용자의 답이 아니라 두지 않는다
 */
export function guideAnswers(blocks: readonly Block[], log: LogEntry[]): { before: number; block: GuideAnswerBlock }[] {
  return blocks.flatMap((b, i) => {
    const it = b.kind === 'one' && b.item.kind === 'guide' ? b.item : undefined
    if (!it?.answeredAt || (it.answer !== 'applied' && it.answer !== 'rejected' && it.answer !== 'stale')) return []
    const answered = Date.parse(it.answeredAt)
    const next = blocks.findIndex((x, n) => n > i && Date.parse(blockAt(x, log) ?? '') > answered)
    const before = next < 0 ? blocks.length : next
    return blocks.slice(i + 1, before).some(isSay) ? [{ before, block: { kind: 'guide-answer' as const, item: it, at: it.answeredAt } }] : []
  }).sort((a, b) => a.before - b.before || a.block.at.localeCompare(b.block.at))
}

const progress = (w: AppDocWrite): string => {
  switch (w.state) {
    case 'queued': return t('연결되면 보냄', 'sent when GitHub can be reached')
    case 'opening': case 'waiting': return t('앱이 main에 넣는 중', 'the app is putting it on main')
    case 'briefing': return t('합치기 전 브리핑을 기다림', 'waiting for the briefing before the merge')
    case 'blocked': return t('합치지 못함', 'could not be merged')
    case 'changed': return t('그새 글이 바뀌어 넣지 못함', 'not added: the document changed in the meantime')
    case 'told': return t('이 글을 고치는 대화에 전함', 'sent to the conversation that is editing this document')
    case 'merged': return t('main에 넣음', 'added to main')
  }
}

export function GuideAnswerLine({ chat, it }: { chat: RowChat; it: GuideCardItem }) {
  const file = it.guide.file, at = it.answeredAt ?? it.at
  // 앱 문서의 승인만 PR로 간다. 다른 컴퓨터의 대화는 그 진행을 이 컴퓨터가 모른다
  const goes = chat.rid === APP_RID && it.answer === 'applied', here = goes && !chat.machine
  const list = useQuery({ queryKey: qk.appDocs, queryFn: appDocsApi.list, staleTime: 30_000, enabled: here, refetchInterval: (q) => (moving(q.state.data) ? 5_000 : false) }).data
  const w = here && list ? writeSince(list.writes, file, at) : undefined
  const link = !it.guide.fresh || it.answer === 'applied' ? linkOf(chat.rid, file) : undefined, name = nameOf(chat.rid, file)
  return (
    <li className="ac-note muted" data-ui="지침 제안의 답" title={new Date(at).toLocaleString()}>
      <span>{hm(at)} · {goes && w ? `${t('승인함', 'Approved')} · ${progress(w)}` : doneLabel(chat.rid, it)}</span>
      {link ? <TextButton sm data-ui="바뀔 지침 열기" href={link}>{name}</TextButton> :<span>{name}</span>}
      {w?.pr && <TextButton sm data-ui="승인한 글의 PR" href={w.pr.url} target="_blank" rel="noreferrer">{t('PR 보기 ›', 'View the PR ›')}</TextButton>}
    </li>
  )
}

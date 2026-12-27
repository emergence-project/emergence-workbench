// 입력란 바로 위의 「작업 중」 줄 (12/25 제안, 12/26 진행 「A로 하자」): 지금 하는 일 · 걸린 시간 · 1분 넘게 조용하면 마지막 변화.
// 대화 끝에 두면 위로 올려 읽을 때 보이지 않아 입력란 위에 고정한다
import { useEffect, useRef, useState } from 'react'
import type { Chat } from './api'
import { t } from './i18n'
import { StatusDot } from './parts/StatusDot'
import { toolCode } from '@rw/core'
import { toolName } from './ToolName'
import type { Step } from './WorkLog'

/** 이만큼 바뀐 것이 없으면 「마지막 변화 n분 전」을 붙인다. 오래 걸리는 명령은 도는 동안 소식이 없어 경고가 아니라 사실로만 보인다 */
const QUIET_MS = 60_000

type Now = Pick<Chat, 'items' | 'draft' | 'compacting'>

/** 아직 도는 도구. 압축 · 답 쓰기 · 생각 중이면 없음 */
function runningStep(chat: Now): Step | undefined {
  if (chat.compacting || chat.draft) return undefined
  const steps: Step[] = []
  for (const it of [...chat.items].reverse()) {
    if (it.kind === 'todos' || (it.kind === 'user' && it.queued)) continue
    if (it.kind !== 'step') break
    steps.push(it)
  }
  // 도구 여럿을 함께 부르면 먼저 끝난 것이 있다: 아직 도는 것을 보인다. done이 없으면(옛 대화 · 호출 id 없는 에이전트) 마지막 도구
  return steps.find((s) => s.done !== true)
}

/** 지금 하는 일 한 줄. 마지막 줄이 끝나지 않은 도구면 그 도구, 아니면 생각하는 중 */
export function workingNow(chat: Now): string {
  if (chat.compacting) return t('앞 내용을 압축하는 중', 'Compacting earlier messages')
  if (chat.draft) return t('답 쓰는 중', 'Writing the answer')
  const now = runningStep(chat)
  return now ? [toolName(now.tool), now.summary].filter(Boolean).join(' · ') : t('생각하는 중', 'Thinking')
}

/** 걸린 시간: 38초 · 1분 24초 · 1시간 2분 */
export function tookName(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60)
  if (h) return t(`${h}시간 ${m % 60}분`, `${h}h ${m % 60}m`)
  return m ? t(`${m}분 ${s % 60}초`, `${m}m ${s % 60}s`) : t(`${s}초`, `${s}s`)
}

/** 1분 넘게 바뀐 것이 없을 때만 */
export function quietName(last: number, now: number): string | undefined {
  const ms = now - last
  if (!(ms >= QUIET_MS)) return undefined
  const m = Math.floor(ms / 60_000)
  return t(`마지막 변화 ${m}분 전`, `last change ${m} min ago`)
}

export function ChatWorking({ chat }: { chat: Chat }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h) }, [])
  // 쓰는 중인 글은 chat.updated를 바꾸지 않는다: 글이 온 때를 여기서 적는다
  const wrote = useRef({ draft: chat.draft, at: 0 })
  if (wrote.current.draft !== chat.draft) wrote.current = { draft: chat.draft, at: Date.now() }
  const what = workingNow(chat)
  const step = runningStep(chat)
  const quiet = quietName(Math.max(Date.parse(chat.updated), wrote.current.at), now)
  const since = Date.parse(chat.since ?? '')
  return (
    <div className="ac-working" data-ui="작업 중 줄">
      <StatusDot s="in-progress" name={t('작업 중', 'Working')} />
      <b>{t('작업 중', 'Working')}</b>
      <span className="ac-working-what" role="status" title={step ? `${what}\n${toolCode(step.tool)}` : what}>{what}</span>
      {quiet && <span className="ac-working-quiet">{quiet}</span>}
      {Number.isFinite(since) && <span className="ac-working-took">{tookName(now - since)}</span>}
    </div>
  )
}

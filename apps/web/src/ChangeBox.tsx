/**
 * 바꾸자는 제안 카드의 내용 상자 (12/26 사용자 승인 시안 topic-card-a2): 오른쪽 위 「변경 전 | 변경 후」로 한쪽씩 보고, 처음에는 변경 후다.
 * 두 쪽을 같은 자리에 겹쳐 그려, 눌러 바꿔도 카드 높이와 단추 자리가 그대로다.
 * 바뀐 낱말은 수정 검토와 같은 색(빠지는 글 분홍 · 새 글 초록)으로 칠한다. 주제 카드와 프로젝트 정보 카드가 함께 쓴다
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ConflictError, type Chat } from './api'
import { errorOf } from './AgentChatParts'
import { askScope } from './AgentAskFrame'
import { cx } from './parts/cx'
import { paintDiff } from './diffPaint'
import { t } from './i18n'
import { forgetKept } from './keptEdit'
import { Segmented } from './parts/Segmented'
import { qk } from './queries'

type Side = 'before' | 'after'
const SIDE: Record<Side, () => string> = { before: () => t('변경 전', 'Before'), after: () => t('변경 후', 'After') }

/** 견줄 조각 하나. 두 쪽의 같은 name끼리 견준다. short(이름 · 짧은 값)는 절반 넘게 바뀌어도 칠한다 */
export function Changed({ name, short, className, children }: { name: string; short?: boolean; className?: string; children: ReactNode }) {
  return <div className={className} data-change={name} data-short={short || undefined}>{children}</div>
}

/** 두 쪽은 카드가 열린 때의 값이라 바뀌지 않는다: 그린 뒤 한 번만 칠한다 (카드마다 key가 달라 새로 그린다) */
function Panes({ side, before, after }: { side: Side; before: ReactNode; after: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const [a, b] = root.current?.children ?? []
    if (!a || !b || root.current!.dataset.painted) return
    root.current!.dataset.painted = 'yes'
    for (const from of a.querySelectorAll<HTMLElement>('[data-change]')) {
      const to = b.querySelector(`[data-change="${from.dataset.change}"]`)
      if (to) paintDiff(from, to, !!from.dataset.short)
    }
  }, [])
  return (
    <div className="ac-change" ref={root}>
      <div className={cx(side !== 'before' && 'off')} data-ui="변경 전 내용">{before}</div>
      <div className={cx(side !== 'after' && 'off')} data-ui="변경 후 내용">{after}</div>
    </div>
  )
}

export function ChangeBox({ label, ui, before, after }: { label: string; ui: string; before: ReactNode; after: ReactNode }) {
  const [side, setSide] = useState<Side>('after')
  return (
    <div className="ac-well" data-ui={ui}>
      <div className="ac-change-head">
        <span className="muted ac-well-label">{label}</span>
        <Segmented small role="radiogroup" aria-label={t('변경 전후', 'Before and after')} data-ui="변경 전후 고르기">
          {(['before', 'after'] as const).map((s) => <button key={s} type="button" role="radio" aria-checked={side === s} className={side === s ? 'on' : ''} data-ui={s === 'before' ? '변경 전 보기' : '변경 후 보기'} onClick={() => setSide(s)}>{SIDE[s]()}</button>)}
        </Segmented>
      </div>
      <Panes side={side} before={before} after={after} />
    </div>
  )
}

/** 제안 카드의 답하기: 한 번에 하나, 저장이 부딪히면 카드에 알리고 나머지 오류는 대화에 알린다. settle = 보낸 답의 새 대화를 화면에 넣는다 */
export function useCardRun(chat: Chat, card: string, onError: (m: string) => void) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const settle = async (sent: Promise<Chat>) => {
    client.setQueryData(qk.agentChat(chat.id), await sent)
    forgetKept(askScope(chat.id, card))
  }
  const run = (work: () => Promise<void>) => {
    setBusy(true); setWarn('')
    void work().catch((e: unknown) => {
      if (e instanceof ConflictError) setWarn(t('저장하는 사이 다른 곳에서 research.yaml이 바뀌어 쓰지 않았습니다. 다시 눌러 주세요', 'Not saved: research.yaml changed elsewhere meanwhile. Press again'))
      else onError(errorOf(e))
    }).finally(() => setBusy(false))
  }
  return { client, busy, warn, setWarn, run, settle }
}

/** 고칠 칸을 담은 제안 카드(프로젝트 정보 · 주제)의 답하기. note = 답과 함께 보내는 의견 (AgentOpinion.tsx) */
export function useProposal<A extends string = 'changed' | 'drop'>(chat: Chat, card: string, send: (answer: A, edited: boolean, note?: string) => Promise<Chat>, onError: (m: string) => void) {
  const { settle, ...rest } = useCardRun(chat, card, onError)
  return { ...rest, tell: (answer: A, edited = false, note?: string) => settle(send(answer, edited, note)) }
}

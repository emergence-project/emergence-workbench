/**
 * 확정 카드 「확정할까요?」 (명세 95, 12/23 사용자 승인 시안 confirm-card, 서버 agentConfirmCard.ts · repoConfirm.ts):
 * 프로젝트 대화가 confirm_ask로 연다. 누르면 브랜치가 있는 컴퓨터의 앱이 올리기 · PR · 합치기를 한다. 에이전트와 중앙은 답하지 못한다.
 * only: 'push'인 카드는 「브랜치만 올릴까요?」다 (12/31 피드백, 시안 confirm-branch-only): 올리기 · 하지 않기 · 할 말뿐이고 PR과 합치기가 없다.
 * 공개 저장소는 문장을 쳐야 「확정」과 「PR까지만」(브랜치만이면 「올리기」)이 켜진다. 답한 뒤에는 한 줄(올리는 중 · 검사 기다림 · 확정함 · PR까지 올림 · 멈춤)로 접힌다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { confirmOpens, confirmTarget,type ConfirmAnswerBody, type ConfirmCard as ConfirmCardItem } from '@rw/core/contract/agentConfirm'
import { agentChatsApi, type ChatItem } from './api'
import { errorOf } from './AgentChatParts'
import { heavyReady, HeavyType } from './AgentAskHeavy'
import { ASK_FOCUS, askScope, AskFrame, Choices } from './AgentAskFrame'
import { AskBox, AskHead } from './AgentAskParts'
import { t } from './i18n'
import { forgetKept } from './keptEdit'
import { qk } from './queries'
import { CardActions, CardLabel } from './parts/Card'
import { TextButton } from './parts/Button'
import { Tag } from './parts/Tag'
import type { RowChat } from './rowChat'

export type { ConfirmCardItem }
export const confirmCardPending = (it: ChatItem): it is ConfirmCardItem => it.kind === 'confirm' && !it.answer

const asks = (it: ConfirmCardItem) => it.only ? t('브랜치만 올릴까요?', 'Push only the branch?') : t('확정할까요?', 'Confirm this?')
const way = (it: ConfirmCardItem) => it.only ? t(`${it.branch} → GitHub의 같은 이름`, `${it.branch} → same name on GitHub`) : `${it.branch} → ${it.base}`
const shas = (list: string[], n = list.length) => `${list.slice(0, 4).map((c) => c.slice(0, 7)).join(' · ')}${n > 4 ? t(` 외 ${n - 4}개`, ` and ${n - 4} more`) : ''}`

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function ConfirmCardSpot({ it }: { it: ConfirmCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{asks(it)} · {it.repo.name} · {it.branch}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 답한 뒤의 이름 */
function doneName(it: ConfirmCardItem): string {
  if (it.answer === 'drop') return t('하지 않음', 'Not done')
  if (it.answer === 'say') return t('할 말을 보냄', 'Sent a note instead')
  if (it.answer === 'withdrawn') return t('새 카드로 바뀜', 'Replaced by a newer card')
  return { pushing: t('올리는 중', 'Pushing'), checks: t('검사 기다림', 'Waiting for checks'), merged: t('확정함', 'Confirmed'), pr: t('PR까지 올림', 'Pull request opened'), pushed: t('브랜치 올림', 'Branch pushed'), stopped: t('멈춤', 'Stopped') }[it.state ?? 'pushing']
}

export function ConfirmCard({ chat, it, onError, dock, pager }: { chat: RowChat; it: ConfirmCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [typed, setTyped] = useState('')
  const target = confirmTarget(it.repo.slug)
  const answer = (a: ConfirmAnswerBody['answer'], more?: { typed?: string; note?: string }) => {
    setBusy(true)
    void agentChatsApi.confirmCard(chat.id, it.id, a, more)
      .then((c) => { client.setQueryData(qk.agentChat(chat.id), c); forgetKept(askScope(chat.id, it.id)) }, (e: unknown) => onError(errorOf(e))).finally(() => setBusy(false))
  }

  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="확정 카드" className="ac-fbcard" top={<>
      <CardLabel>{doneName(it)}</CardLabel>
      <span className="kcard-m" title={`${it.repo.slug} · ${way(it)}${it.why ? `\n${it.why}` : ''}`}>{it.state === 'stopped' && it.why ? it.why : way(it)}</span>
      {it.pr && <CardActions><TextButton data-ui="확정 카드의 PR 열기" href={it.pr.url} target="_blank" rel="noreferrer">PR #{it.pr.number}</TextButton></CardActions>}
    </>} />
  }

  const opens = confirmOpens(it).map((n) => `#${n}`).join(' · ')
  const ready = !it.repo.public || heavyReady(target, typed, busy)
  const go = (a: 'confirm' | 'pr' | 'push') => () => { if (ready) answer(a, it.repo.public ? { typed } : undefined) }
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="확정 카드" className="ac-fbcard" top={<AskHead kind="offer" q={asks(it)} pager={pager} />}>
      <AskBox ui="확정할 것">
        <div className="ac-confirm-row"><span className="muted">{t('저장소', 'Repository')}</span><b>{it.repo.slug}</b><Tag strong={it.repo.public}>{it.repo.public ? t('공개', 'Public') : t('비공개', 'Private')}</Tag><span className="muted">{t(`${it.machine}에서 올림`, `Pushed from ${it.machine}`)}</span></div>
        <div className="ac-confirm-row"><span className="muted">{t('브랜치', 'Branch')}</span><span>{way(it)}</span><span className="muted">{t(`파일 ${it.files}개`, `${it.files} files`)}</span></div>
        {it.only
          ? <div className="ac-confirm-row"><span className="muted">{t('하는 일', 'What happens')}</span><span>{t('PR을 열지 않고, 합치지 않음', 'No pull request, no merge')}</span></div>
          : <div className="ac-confirm-row"><span className="muted">{t('PR 제목', 'PR title')}</span><span>{it.title}</span></div>}
        {opens && <div className="ac-confirm-row"><span className="muted">{t('열린 PR', 'Open PR')}</span><span>{it.only ? t(`${opens}에도 커밋이 들어감`, `The commits also go into ${opens}`) : t(`${opens}에 올림`, `Goes to ${opens}`)}</span><span className="muted">{t('그 PR의 제목과 설명은 그대로', 'its title and description stay')}</span></div>}
        <ul className="ac-confirm-items" data-ui="확정할 설명">
          {it.items.map((x, i) => <li key={i}><span>{x.text}</span><span className="mono muted" title={x.commits.join('\n')}>{shas(x.commits)}</span></li>)}
          {it.loose && <li data-ui="설명 없는 커밋"><Tag caution>{t(`설명 없는 커밋 ${it.loose.n}개`, `${it.loose.n} commits without a description`)}</Tag><span className="mono muted" title={it.loose.shas.join('\n')}>{shas(it.loose.shas, it.loose.n)}</span></li>}
        </ul>
      </AskBox>
      {it.repo.public && <HeavyType target={target} typed={typed} onTyped={setTyped} onEnter={go(it.only ?? 'confirm')} ok={ready} />}
      <Choices busy={busy}
        choices={[
          ...(it.only ? [{ label: t('올리기', 'Push'), ui: '브랜치만 올리기 버튼', disabled: !ready, run: go('push') }] : [
            { label: t('확정', 'Confirm'), ui: '확정 버튼', disabled: !ready, run: go('confirm') },
            { label: t('PR까지만', 'Pull request only'), ui: 'PR까지만 버튼', disabled: !ready, run: go('pr') },
          ]),
          { label: t('하지 않기', 'Do not do it'), ui: '확정하지 않기 버튼', run: () => answer('drop') },
        ]}
        say={{ label: t('아니요, 할 말 쓰기', 'No, write a note'), placeholder: t('무엇을 바꿀지 씁니다', 'Write what to change'), keep: askScope(chat.id, it.id), send: (note) => { if (note) answer('say', { note }) } }} />
    </AskFrame>
  )
}

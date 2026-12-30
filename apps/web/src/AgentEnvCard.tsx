/**
 * 폴더 · 사이트를 청하는 카드 (명세 138, 승인 시안 「환경 설정」의 대화 카드, 서버 agentEnvAsk.ts). 에이전트가 env_request로 연다.
 * 1 이 대화만 · 2 거절 · 3 환경에 추가. 에이전트와 중앙은 답하지 못한다. 자리는 줄이지 않고 그대로 보인다. 받지 못한 답의 이유는 카드에 보인다. 거절하면 이 대화에서 다시 청하지 못한다.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { envOf } from '@rw/core'
import type { EnvAnswerBody, EnvCard as EnvCardItem } from '@rw/core/contract/envAsk'
import { agentChatsApi, type ChatItem } from './api'
import { ASK_FOCUS, askScope, AskFrame, Choices } from './AgentAskFrame'
import { errorOf } from './AgentChatParts'
import { AskBox, AskHead, AskWhy, FolderLine } from './AgentAskParts'
import { ENV_NAMES } from './envNames'
import { t } from './i18n'
import { forgetKept } from './keptEdit'
import { CardLabel } from './parts/Card'
import { qk } from './queries'
import { href } from './router'
import type { RowChat } from './rowChat'

export type { EnvCardItem }
export const envCardPending = (it: ChatItem): it is EnvCardItem => it.kind === 'env' && !it.answer

const ASKS: Record<EnvCardItem['want'], string> = {
  read: t('이 폴더를 읽어도 될까요?', 'Allow reading this folder?'),
  write: t('이 폴더를 읽고 수정해도 될까요?', 'Allow reading and editing this folder?'),
  site: t('이 사이트에 접속해도 될까요?', 'Allow connecting to this site?'),
}
const BOX: Record<EnvCardItem['want'], string> = { read: t('읽기', 'Read'), write: t('읽기와 수정', 'Read and edit'), site: t('사이트', 'Site') }
const DONE = { chat: t('이 대화만 허락함', 'Allowed in this conversation'), always: t('환경에 추가함', 'Added to the environment'), denied: t('거절함', 'Refused'), withdrawn: t('다른 대화가 이어받아 닫음', 'Closed: another conversation took over') }
const nameOf = (it: EnvCardItem) => (it.want === 'site' ? it.place : it.place.split('/').filter(Boolean).pop() ?? it.place)

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function EnvCardSpot({ it }: { it: EnvCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{ASKS[it.want]} · {nameOf(it)}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

export function EnvCard({ chat, it, dock, pager }: { chat: RowChat; it: EnvCardItem; dock?: boolean; pager?: ReactNode }) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const tell = (answer: EnvAnswerBody['answer']) => {
    setBusy(true); setWarn('')
    void agentChatsApi.envCard(chat.id, it.id, answer).then((c) => {
      client.setQueryData(qk.agentChat(chat.id), c)
      forgetKept(askScope(chat.id, it.id))
      if (answer === 'always') void client.invalidateQueries({ queryKey: qk.envFolders })
    }).catch((e: unknown) => setWarn(errorOf(e))).finally(() => setBusy(false))
  }
  if (it.answer) {
    return <AskFrame dock={dock} kind="permit" done ui="폴더 · 사이트 카드" className="ac-fbcard" top={<>
      <CardLabel>{DONE[it.answer]}</CardLabel>
      <a className="kcard-m" data-ui="환경 설정 보기" title={it.why} href={href({ page: 'settings', part: 'agents', sub: 'environments', item: envOf(chat.rid) })}>{BOX[it.want]} · {it.place}</a>
    </>} />
  }
  const where = ENV_NAMES[envOf(chat.rid)]
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="폴더 · 사이트 카드" className="ac-fbcard" top={<AskHead kind="permit" q={ASKS[it.want]} pager={pager} />}>
      <AskWhy>{it.why}</AskWhy>
      <AskBox ui="청한 폴더나 사이트"><FolderLine path={it.place} tag={BOX[it.want]} whole site={it.want === 'site'} /></AskBox>
      <AskWhy>{it.want === 'site' ? t(`「환경에 추가」를 누르면 설정 › 에이전트 › 환경 › ${where}의 사이트 목록에 들어갑니다.`, `"Add to environment" puts it in the site list in Settings › Agents › Environments › ${where}.`)
        : t(`「환경에 추가」를 누르면 설정 › 에이전트 › 환경 › ${where}의 폴더 목록에 들어갑니다.`, `"Add to environment" puts it in the folder list in Settings › Agents › Environments › ${where}.`)}</AskWhy>
      {warn && <p className="error-text ac-info-warn" role="alert" data-ui="폴더 · 사이트 카드 알림">{warn}</p>}
      <Choices busy={busy}
        choices={[
          { label: t('이 대화만', 'This conversation only'), ui: '이 대화만 허락 버튼', run: () => tell('chat') },
          { label: t('거절', 'Refuse'), ui: '폴더 · 사이트 거절 버튼', left: true, run: () => tell('denied') },
          { label: t('환경에 추가', 'Add to environment'), ui: '환경에 추가 버튼', run: () => tell('always') },
        ]} />
    </AskFrame>
  )
}

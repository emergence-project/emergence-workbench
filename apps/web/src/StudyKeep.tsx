import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import type { StudyKeep } from '@rw/core/contract/studyCard'
import { openChatInSidebar } from './agentPanelOpen'
import { agentChatsApi } from './api'
import { t } from './i18n'
import { Button } from './parts/Button'
import { DecideBar } from './parts/DecideBar'
import { usePhone } from './phoneLayout'
import { qk } from './queries'
import { go } from './router'

/**
 * 지식에 넣을 노트의 하단 띠 (명세 175 PR 4, 2027-01-01 사용자가 고른 시안): 노트를 가운데에 두고 사이드바에서 이야기하며 고친 뒤 여기서 넣는다.
 * 「지식에 넣기…」는 「노트 옮기기」 창을 연다. 그 창이 옮기고, 이 줄은 서버가 다음에 읽을 때 닫는다 (agentStudyCard.ts studyKeeps)
 */
export function KeepBar({ keep: { chat, card }, disabled, onMove, onSaved }: { keep: StudyKeep; disabled: boolean; onMove(): void; onSaved(msg: string): void }) {
  const client = useQueryClient(), phone = usePhone(), [busy, setBusy] = useState(false), copy = !!card.note?.of
  // 장의 노트로 들어와도 이 노트를 쓴 대화가 옆에 보인다. 폰은 「대화 보기」로 연다
  useEffect(() => { if (!phone) openChatInSidebar(LIBRARY_RID, chat) }, [chat, card.id, phone])
  const leave = async () => {
    setBusy(true)
    try { client.setQueryData(qk.agentChat(chat), await agentChatsApi.studyCard(chat, { card: card.id, answer: 'drop' })) } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) } finally { setBusy(false); void client.invalidateQueries({ queryKey: qk.studyTalks }) }
  }
  return (
    <div className="st-keep" data-ui="지식에 넣을 노트">
      <DecideBar title={copy ? t('지식의 개념노트에 반영할 글입니다. 끝까지 읽어 주세요', 'This text will update the concept note in Knowledge. Read it to the end') : t('지식에 넣을 노트입니다. 끝까지 읽어 주세요', 'This note is for Knowledge. Read it to the end')}
        note={copy ? t('고칠 곳은 직접 고치거나 대화로 말하면 됩니다. 반영하기 전까지 지식의 글은 그대로입니다.', 'Edit it yourself or ask in the conversation. Knowledge stays as it is until you apply it.') : t('고칠 곳은 직접 고치거나 대화로 말하면 됩니다. 넣기 전까지 지식에는 보이지 않습니다.', 'Edit it yourself or ask in the conversation. It does not show in Knowledge until you put it in.')}>
        <Button disabled={busy} data-ui="지식에 넣지 않기" title={t('지식은 그대로이고, 노트는 공부에 남습니다', 'Knowledge stays as it is, and the note stays in the study')} onClick={() => void leave()}>{copy ? t('반영하지 않기', 'Do not apply') : t('넣지 않기', 'Do not put in')}</Button>
        {phone && <Button data-ui="대화 보기" onClick={() => go({ page: 'agent', id: chat })}>{t('대화 보기', 'Conversation')}</Button>}
        <Button primary disabled={busy || disabled} data-ui="지식에 넣기" onClick={onMove}>{copy ? t('지식에 반영…', 'Apply…') : t('지식에 넣기…', 'Put in Knowledge…')}</Button>
      </DecideBar>
    </div>
  )
}

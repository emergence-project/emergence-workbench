// 설정 › 에이전트 › 대화 기본 설정 › 중앙 (11/16 시안 9x2Bud4dVQyYkS6RhdnbAG §6 · §9 ⑤, 12/1 시안 「에이전트 설정 탭 넷」 2절):
// 중앙 메모 = 사용자가 정한 오래 갈 사실("앞으로 X는 Y로"). 중앙 대화가 새로 열릴 때와 메모가 바뀐 뒤에 읽는다. 중앙이 memo_write로 고치기도 하고, 사용자가 여기서 고친다.
// 개인 저장소가 있으면 거기 두어 두 맥이 함께 읽는다. 그 아래 줄은 소개 「중앙이 하는 것과 남기는 것」으로 가는 링크
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { agentChatsApi } from './api'
import { t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { VoiceArea } from './parts/VoiceArea'
import { href } from './router'
import { SetRow } from './parts/SetRow'
import { Button, IconButton, TextButton } from './parts/Button'

/** 서버의 한도 (agentTidy.ts MEMO_MAX) */
const MEMO_MAX = 4000

export function CentralMemoSettings({ onSaved }: { onSaved(m: string): void }) {
  const client = useQueryClient()
  const q = useQuery({ queryKey: qk.centralMemo, queryFn: agentChatsApi.memo })
  const [text, setText] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (v: string) => agentChatsApi.setMemo(v),
    onSuccess: (v) => { client.setQueryData(qk.centralMemo, v); setText(null); onSaved(t('중앙 메모를 저장했습니다', 'Saved the central memo')) },
  })
  const m = q.data
  return (<>
    <h3 className="set-h3">{t('중앙', 'Central')}</h3>
    <div className="set-rows ac-memo" data-ui="중앙 메모">
      {/* 긴 설명은 소개 › 설정 › 에이전트에 (11/29 결정 안 A) */}
      <div className="ac-memo-head">
        <div className="set-name">{t('중앙 메모', 'Central memo')}</div>
        <div className="set-desc">{m?.where === 'personal'
          ? t('앞으로 지킬 규칙처럼 오래 갈 사실. 중앙이 새 대화를 열 때 읽고, 두 컴퓨터가 함께 씁니다.', 'Lasting facts such as rules to keep. Central reads it when a new conversation opens; both computers share it.')
          : t('앞으로 지킬 규칙처럼 오래 갈 사실. 중앙이 새 대화를 열 때 읽고, 이 컴퓨터에만 둡니다.', 'Lasting facts such as rules to keep. Central reads it when a new conversation opens; it stays on this computer.')}</div>
      </div>
      {!m ? <p className="muted setup-row">{q.error?.message ?? t('읽는 중…', 'Reading…')}</p>
        : text === null
          ? <div className="ac-memo-view">
            {m.text ? <p className="ac-memo-text">{m.text}</p> : <p className="muted">{t('아직 적은 것이 없습니다.', 'Nothing written yet.')}</p>}
            <IconButton data-tip={t('메모 수정', 'Edit memo')} aria-label={t('메모 수정', 'Edit memo')} onClick={() => setText(m.text)}>{Icon.pencil}</IconButton>
          </div>
          : <div className="ac-memo-edit">
            <VoiceArea className="input ac-memo-input" autoFocus rows={Math.min(14, Math.max(4, text.split('\n').length + 1))} maxLength={MEMO_MAX} value={text} aria-label={t('중앙 메모', 'Central memo')} placeholder={t('예: 그림 설명은 「전」 「후」로 쓴다', 'e.g. Captions use Before and After')} onText={setText}
              row={(mic) => <div className="setup-acts">
                {save.error && <span className="error-text">{save.error.message}</span>}
                {mic}
                <Button onClick={() => setText(null)}>{t('취소', 'Cancel')}</Button>
                <Button primary disabled={save.isPending || text === m.text} onClick={() => save.mutate(text)}>{t('저장', 'Save')}</Button>
              </div>} />
          </div>}
      <SetRow ui="중앙 규칙 링크" name={t('중앙이 하는 것과 남기는 것', 'What Central does and leaves to you')} desc={t('중앙이 스스로 답하는 것과 나에게 남기는 것을 소개에서 봅니다.', 'See in About what Central answers itself and what it leaves to you.')}>
        <TextButton className="solo nowrap" href={href({ page: 'about', part: 'agents', anchor: 'central-rules' })}>{t('보기 ›', 'View ›')}</TextButton>
      </SetRow>
    </div>
  </>)
}

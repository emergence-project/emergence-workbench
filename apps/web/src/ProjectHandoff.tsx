import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { descriptionCount, PROJECT_DESCRIPTION_MAX } from '@rw/core'
import { agentChatsApi, CENTRAL_RID } from './api'
import { useChatList } from './AgentChatParts'
import { t } from './i18n'
import { Button, TextButton } from './parts/Button'

/** Keep unconfirmed text outside the project draft, including its in-memory autosave. */
export function useProjectHandoff(active: boolean, title: string, summary: string, save: (value: string) => void) {
  const dialog = useId()
  const central = useChatList().data?.chats.find(c => c.rid === CENTRAL_RID && !c.archived && !c.local)
  const id = central?.id
  const key = JSON.stringify([id, title, summary])
  const [dismissed, dismiss] = useState<string>()
  const [edit, setEdit] = useState<{ key: string; value: string }>()
  const enabled = active && !!id && dismissed !== key
  const query = useQuery({
    queryKey: ['central-project-draft', dialog, key],
    queryFn: () => agentChatsApi.projectDraft(id!, title, summary),
    enabled, retry: false, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  })
  const preview = enabled && !!query.data?.text
  const value = preview ? (edit?.key === key ? edit.value : query.data!.text) : undefined
  const pending = enabled && (query.isPending || preview)
  const onChange = (text: string) => {
    if (preview) setEdit({ key, value: text })
    else { dismiss(key); save(text) }
  }
  const accept = () => { if (value?.trim()) { save(value.trim()); dismiss(key) } }
  const notice = enabled && <div className="np-central-goal" data-ui="중앙 맥락 검토">
    <span role="status">{query.isPending ? t('중앙이 최근 대화에서 이 프로젝트의 맥락을 정리하고 있어요…', 'Central is drafting from recent messages…')
      : query.isError ? t('중앙이 초안을 만들지 못했습니다. 직접 작성해도 됩니다.', 'Central could not draft a summary. You can write your own.')
      : preview ? t('확인한 설명은 프로젝트에 저장하고, 에이전트와 만들 때 주 대화에도 전달합니다.', 'The confirmed description is saved in the project. Create with agent also shares it with the main chat.')
      : t('관련된 대화가 없어 설명을 비워 뒀습니다.', 'No relevant conversation found. The description is blank.')}</span>
    <div>
      {preview && <Button sm data-ui="중앙 맥락 확인" disabled={!value?.trim() || value.trim().length > 2000 || descriptionCount(value) > PROJECT_DESCRIPTION_MAX} onClick={accept}>{t('이 내용 확인', 'Confirm this text')}</Button>}
      {query.isError && <TextButton onClick={() => void query.refetch()}>{t('다시 정리', 'Retry')}</TextButton>}
      {pending && <TextButton data-ui="중앙 맥락 제외" onClick={() => dismiss(key)}>{t('가져오지 않기', 'Skip import')}</TextButton>}
    </div>
  </div>
  return { pending, notice, value, onChange }
}

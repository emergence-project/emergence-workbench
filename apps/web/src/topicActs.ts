// 주제에 하는 일: 만들기 · 즐겨찾기 · 지우기. 맥의 주제 화면(Topics.tsx) · 목차(TopicTree.tsx) · 첫 화면(OverviewPage.tsx)과 폰의 ⋯(phone/PhoneProjects.tsx)가 함께 쓴다
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { TopicsOverview } from '@rw/core/contract/notes'
import { ConflictError, LIMITS, notesApi, type Topic } from './api'
import { askConfirm, askText } from './askText'
import { eulReul, plural, t } from './i18n'
import { LOOSE_NOTES_LABEL } from './noteKinds'
import { useTopicsOverview } from './projectQueries'
import { qk } from './queries'

/**
 * 주제를 저장한 답의 해시를 받아 둔 주제 목록에 바로 넣는다. 목록을 다시 받기 전에 또 고치면 옛 해시를 보내,
 * 방금 자기가 고친 것을 「다른 곳에서 바뀌었다」고 거절당했다. 저장은 옛 해시가 맞을 때만 되므로 그 사이 다른 곳의 고침을 덮지 않는다
 */
export function keepTopicsHash(client: QueryClient, rid: string, saved: { hash: string; topic?: Topic }): void {
  client.setQueryData<TopicsOverview>(qk.topicsOverview(rid), (old) => old && {
    ...old, hash: saved.hash,
    topics: old.topics.map((x) => (x.id === saved.topic?.id ? { ...saved.topic, notes: x.notes, byStatus: x.byStatus, kinds: x.kinds, ...(x.updated !== undefined && { updated: x.updated }) } : x)),
  })
}

/** 이름을 물어 새 주제를 만든다. 그만두면 undefined. hint = 만든 뒤 설명을 어디에서 적는지 */
export async function askNewTopic(client: QueryClient, rid: string, hash: string, hint: string): Promise<Topic | undefined> {
  const title = (await askText({ title: t('새 주제', 'New topic'), label: t('이름', 'Name'), placeholder: t('예: Kempe 사슬', 'e.g. Kempe chains'), hint: `${t(`${LIMITS.title}자까지.`, `Up to ${LIMITS.title} characters.`)} ${hint}`, ok: t('만들기', 'Create') }))?.trim()
  if (!title) return undefined
  const saved = await notesApi(rid).createTopic({ title: title.slice(0, LIMITS.title) }, hash)
  keepTopicsHash(client, rid, saved)
  return saved.topic
}
export const topicMade = (x: Pick<Topic, 'title'>) => t(`주제 "${x.title}"${eulReul(x.title)} 만들었습니다`, `Created topic "${x.title}"`)

export function useTopicActs(rid: string, onChanged: () => void, onSaved: (m: string) => void) {
  const client = useQueryClient(), overview = useTopicsOverview(rid), data = overview.data, api = notesApi(rid)
  const done = () => { void client.invalidateQueries({ queryKey: qk.topicsOverview(rid) }); onChanged() }
  const fail = (e: unknown) => onSaved(e instanceof ConflictError ? t('다른 곳에서 파일이 바뀌어 고치지 않았습니다. 다시 해 보세요.', 'The file changed elsewhere, so nothing was changed. Try again.') : e instanceof Error ? e.message : String(e))
  return {
    data, failed: overview.isError, done, fail,
    star: (x: Topic) => data && api.patchTopic(x.id, { star: !x.star }, data.hash)
      .then((saved) => { keepTopicsHash(client, rid, saved); done(); onSaved(x.star ? t(`"${x.title}"${eulReul(x.title)} 즐겨찾기에서 뺐습니다`, `Removed "${x.title}" from favorites`) : t(`"${x.title}"${eulReul(x.title)} 즐겨찾기에 넣었습니다`, `Added "${x.title}" to favorites`)) }).catch(fail),
    /** count = 이 주제의 노트 수. gone = 지운 뒤 화면이 할 일 */
    remove: async (x: Topic, count: number, gone: () => void) => {
      if (!data || !await askConfirm({ title: t(`주제 "${x.title}"${eulReul(x.title)} 지울까요?`, `Delete topic "${x.title}"?`), hint: t(`노트 ${count}개는 그대로 남고, 다른 주제가 없는 노트는 "${LOOSE_NOTES_LABEL}"로 갑니다. 원고의 장과 파일은 그대로입니다.`, `The ${plural(count, 'note')} stay. Notes with no other topic go to "${LOOSE_NOTES_LABEL}". Manuscript chapters and files stay.`), ok: t('삭제', 'Delete') })) return
      await api.deleteTopic(x.id, data.hash).then(({ hash }) => { keepTopicsHash(client, rid, { hash }); done(); onSaved(t(`주제 "${x.title}"${eulReul(x.title)} 지웠습니다`, `Deleted topic "${x.title}"`)); gone() }).catch(fail)
    },
  }
}

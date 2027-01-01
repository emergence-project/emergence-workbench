/** 작업물의 원본 글을 병합 편집기에서: 고치는 사이 새 버전이 생겼을 때 (OutputEditor.tsx). 슬라이드와 시안은 글이 아니라 보던 자리에서 고치므로 여기서 다루지 않는다 */
import { outputsApi, type OutputRow } from './api'
import { t } from './i18n'
import type { MergeFile } from './mergeFile'
import { savedBy } from './mergeFile'
import { textMergeFile } from './textMerge'
import { agentFace } from './parts/NameTag'
import { canEditText, editsInPlace, forgetOutputDraft, outputDraft, outputDrafts, outputDraftTimes, readNow } from './outputEdit'

export const canMergeText = (o: OutputRow) => canEditText(o) && !editsInPlace(o)

export function outputMergeFile(rid: string, o: Pick<OutputRow, 'id' | 'name' | 'folder' | 'chat' | 'versions'>): MergeFile {
  const api = outputsApi(rid)
  return {
    ...textMergeFile({
      key: `output:${rid}/${o.id}`, rid, path: `${o.folder}${o.name}`, title: o.name,
      draft: () => { const d = outputDraft(rid, o.id); return d ? { base: d.base.text, text: d.text } : null }, read: () => readNow(api, o.id),
      write: async (text, hash) => { await api.editText(o.id, hash, text, t('새 버전과 병합함', 'Merged with the newer version')); forgetOutputDraft(rid, o.id) },
    }),
    talk: { rid, output: o },
    about: async () => {
      const [saved, list] = await Promise.all([api.saved(o.id), api.list()])
      // 누가 고쳤는지는 버전에 적혀 있다: 커밋하기 전에도 안다
      const v = list.outputs.find((x) => x.id === o.id)?.versions.at(-1), at = v && Date.parse(v.at.replace(' ', 'T'))
      return { saved: { ...savedBy(saved), ...(v && { by: v.by === 'me' ? t('나', 'Me') : agentFace(v.agent ?? v.by).name }), ...(at && { at }) }, mine: outputDraftTimes(rid, o.id) }
    },
  }
}

/** 이 작업물과, 같은 프로젝트에서 저장하지 않은 글이 새 버전과 어긋난 다른 작업물들 */
export async function outputMergeFiles(rid: string, o: OutputRow): Promise<MergeFile[]> {
  const rows = (await outputsApi(rid).list()).outputs
  const others = outputDrafts(rid).flatMap(({ id, base }) => { const x = rows.find((r) => r.id === id); return x && id !== o.id && canMergeText(x) && x.hash !== base.hash ? [x] : [] })
  return [o, ...others].map((x) => outputMergeFile(rid, x))
}

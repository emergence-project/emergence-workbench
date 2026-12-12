// 작업물을 앱 안에서 고치는 창 (명세 92 PR 1): md · txt · tex · tikz · svg · csv의 지금 판을 고치고, 저장하면 「나」의 새 판이 된다.
// tikz의 실시간 미리 보기는 명세 92 PR 4(#1202 뒤)
import { useQueryClient } from '@tanstack/react-query'
import { OUTPUT_TEXT_EDIT } from '@rw/core/contract/outputs'
import { outputsApi, type OutputRow } from './api'
import { TextEditDialog } from './TextEditDialog'
import { flash } from './flash'
import { qk } from './queries'
import { t } from './i18n'

/** 앱에서 고칠 수 있는 작업물: 글 형식 · 10MB 이하(git 안) · 파일이 있음 */
export const canEditText = (o: OutputRow) => (OUTPUT_TEXT_EDIT as readonly string[]).includes(o.ext) && !o.outsideGit && !o.missing

export function OutputTextEdit({ rid, o, onClose }: { rid: string; o: OutputRow; onClose(): void }) {
  const client = useQueryClient()
  const api = outputsApi(rid)
  const load = async () => {
    const now = (await api.list()).outputs.find((x) => x.id === o.id)
    if (!now) throw new Error(t('작업물이 없어졌습니다', 'The output is gone'))
    return { text: await api.text(o.id), hash: now.hash }
  }
  const save = async (base: { hash: string }, text: string) => {
    const r = await api.editText(o.id, base.hash, text)
    await Promise.all([client.invalidateQueries({ queryKey: qk.outputs(rid) }), client.invalidateQueries({ queryKey: qk.outputsInbox })])
    flash(t(`버전 ${r.output.versions.at(-1)?.n ?? ''}로 저장했습니다`, `Saved as v${r.output.versions.at(-1)?.n ?? ''}`))
  }
  return <TextEditDialog title={t(`수정: ${o.name}`, `Edit: ${o.name}`)} ui="작업물 고치기" ext={o.ext} name={o.name} load={load} save={save} onClose={onClose}
    saveLabel={t('저장 (새 버전)', 'Save (new version)')}
    hint={o.ext === 'tikz' || o.ext === 'tex'
      ? t('저장하면 「나」의 새 버전이 되고, 앞 버전은 그대로 남습니다. tikz 그림은 저장한 뒤 미리 보기에 보입니다.', 'Saving makes a new version by you, and earlier versions stay. A tikz figure shows in the preview after saving.')
      : t('저장하면 「나」의 새 버전이 되고, 앞 버전은 그대로 남습니다.', 'Saving makes a new version by you, and earlier versions stay.')} />
}

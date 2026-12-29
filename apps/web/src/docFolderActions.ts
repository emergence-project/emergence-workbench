// 「규칙과 운영」의 글과 폴더를 바꾸는 일 (명세 158): 바꾼 뒤 연 탭을 닫거나 다시 열고, 알림에서 되돌린다
import { useQueryClient } from '@tanstack/react-query'
import { api, type DocSide } from './api'
import { flash } from './flash'
import { eulReul, josa, plural, t } from './i18n'
import { noteGone } from './noteGone'
import { isOperatingDoc } from './operatingDocs'
import { qk } from './queries'
import { go, type Route } from './router'

export interface FolderRef { side: DocSide; name: string }
/** 글을 여는 화면: 규칙은 잠글 수 있는 지침 탭, 운영 문서는 노트 편집기 */
export const docRoute = (rid: string, file: string): Route => (isOperatingDoc(file) ? { page: 'part', rid, file } : { page: 'file', rid, path: file })
const closeTab = (rid: string, file: string) => noteGone(rid, isOperatingDoc(file) ? { k: 'part', file } : { k: 'file', path: file })

export function useDocFolderActions(rid: string) {
  const client = useQueryClient(), rapi = api.research(rid)
  const reread = () => Promise.all([client.invalidateQueries({ queryKey: qk.repoFiles(rid) }), client.invalidateQueries({ queryKey: qk.status(rid) })])
  /** 되면 true. 되지 않으면 까닭을 알리고 그대로 둔다 */
  const run = async (job: () => Promise<void>): Promise<boolean> => {
    try { await job(); return true } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }); return false } finally { void reread() }
  }
  const undo = (job: () => Promise<void>) => ({ label: t('되돌리기', 'Undo'), run: () => void run(async () => { await job(); flash(t('되돌렸습니다', 'Undone')) }) })

  const moveFolder = (at: FolderRef, to: FolderRef) => rapi.moveDocFolder(at.side, at.name, to)
  return {
    create: (side: DocSide, title: string, folder: string | null, newFolder = false) => run(async () => {
      const made = await rapi.createProjectDoc({ side, title, folder, newFolder })
      go(docRoute(rid, made.file))
    }),
    renameDoc: (file: string, title: string) => run(async () => { await rapi.renameProjectDoc(file, title) }),
    moveDoc: (file: string, side: DocSide, from: string | null, folder: string | null, place: string) => run(async () => {
      const moved = await rapi.moveProjectDoc(file, side, folder)
      closeTab(rid, file)
      flash(t(`「${moved.title}」${eulReul(moved.title)} 「${place}」${josa(place, '로')} 옮겼습니다`, `Moved "${moved.title}" to ${place}`), undo(async () => { await rapi.moveProjectDoc(moved.file, side, from); closeTab(rid, moved.file) }))
    }),
    /** 다른 쪽으로 옮기기: 폴더는 따라가지 않고 그쪽 맨 위에 둔다. 옮긴 글을 새 자리에서 연다 */
    switchDoc: (d: { file: string; title: string; folder: string | null }, side: DocSide) => run(async () => {
      const moved = await rapi.moveProjectDoc(d.file, side, null), from: DocSide = side === 'rules' ? 'operations' : 'rules'
      closeTab(rid, d.file)
      go(docRoute(rid, moved.file))
      flash(side === 'rules' ? t(`「${d.title}」${josa(d.title, '은')} 이제 승인해야 바뀝니다`, `"${d.title}" now changes only with your approval`) : t(`「${d.title}」${josa(d.title, '은')} 이제 에이전트가 바로 고칩니다`, `Agents now edit "${d.title}" directly`),
        undo(async () => { const back = await rapi.moveProjectDoc(moved.file, from, d.folder); closeTab(rid, moved.file); go(docRoute(rid, back.file)) }))
    }),
    removeDoc: (file: string, title: string) => run(async () => {
      const gone = await rapi.trashProjectDoc(file)
      closeTab(rid, file)
      flash(t(`「${title}」${eulReul(title)} 휴지통으로 옮겼습니다`, `Moved "${title}" to the trash`), undo(async () => { await rapi.restoreNote(gone.id) }))
    }),
    renameFolder: (at: FolderRef, name: string, files: string[]) => run(async () => { await moveFolder(at, { side: at.side, name }); files.forEach((f) => closeTab(rid, f)) }),
    /** 다른 쪽으로 옮기면 고치는 법이 바뀐다: 알림이 바뀐 뜻을 말한다 */
    switchFolder: (at: FolderRef, files: string[]) => run(async () => {
      const to: FolderRef = { side: at.side === 'rules' ? 'operations' : 'rules', name: at.name }, { docs } = await moveFolder(at, to), n = at.name
      files.forEach((f) => closeTab(rid, f))
      flash(to.side === 'rules' ? t(`「${n}」${josa(n, '은')} 이제 승인해야 바뀝니다`, `"${n}" now changes only with your approval`) : t(`「${n}」${josa(n, '은')} 이제 에이전트가 바로 고칩니다`, `Agents now edit "${n}" directly`),
        undo(async () => { await moveFolder(to, at); docs.forEach((d) => closeTab(rid, d.file)) }))
    }),
    removeFolder: (at: FolderRef, files: string[]) => run(async () => {
      const gone = await rapi.trashDocFolder(at.side, at.name)
      files.forEach((f) => closeTab(rid, f))
      flash(t(`「${at.name}」${josa(at.name, '과')} 글 ${files.length}개를 휴지통으로 옮겼습니다`, `Moved "${at.name}" and ${plural(files.length, 'document')} to the trash`), undo(async () => { await rapi.restoreNote(gone.id) }))
    }),
  }
}
export type DocFolderActions = ReturnType<typeof useDocFolderActions>

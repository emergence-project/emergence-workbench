// 작업물에 하는 일 (12/2 「작업물 · Outputs」): 확인함 · 보관 · 꺼내기 · 폴더에서 보기 · 열기 · 삭제 확인 창.
// 앱은 아무것도 저절로 지우지 않는다: 삭제는 사용자가 이 확인 창에서 누를 때만, 근거로 쓰이는 것은 서버도 거절한다
import { useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { archiveLock, deleteLock } from '@rw/core'
import { outputsApi, type OutputRow, type OutputStored } from './api'
import { Dialog } from './parts/Dialog'
import { flash } from './flash'
import { qk } from './queries'
import { plural, t } from './i18n'
import { bytes, deletable, dropSecondPress, openOutputTab, pickOutput, whenLong, type Press } from './outputsView'
import { openRight } from './noteScreen'
import type { MoreItem } from './parts/MoreMenu'
import { Icon } from './icons'
import { Button, IconButton } from './parts/Button'

// ---------- 삭제를 물을 것 (카드 메뉴 · 선택 줄 · 정보 칸이 열고, 작업물 화면이 창을 그린다) ----------
let asking: string[] | null = null
const listeners = new Set<() => void>()
export function askDelete(ids: string[] | null) { asking = ids; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useAskingDelete = () => useSyncExternalStore(subscribe, () => asking, () => asking)

export function useOutputActions(rid: string) {
  const client = useQueryClient()
  const api = outputsApi(rid)
  const reload = async () => { await Promise.all([client.invalidateQueries({ queryKey: qk.outputs(rid) }), client.invalidateQueries({ queryKey: qk.outputsInbox })]) }
  const fail = (e: unknown) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
  const setState = async (list: OutputRow[], state: OutputStored) => {
    try { for (const o of list) await api.patch(o.id, o.hash, { state }) } catch (e) { fail(e) }
    await reload()
  }
  return {
    reload,
    check: (list: OutputRow[]) => setState(list.filter((o) => o.state === 'waiting'), 'checked'),
    /** 받은편지함 대화 묶음의 「모두 확인함」: 알림의 되돌리기로 바꾼 것만 다시 기다림으로 */
    checkAll: async (list: OutputRow[]) => {
      const done: OutputRow[] = []
      try { for (const o of list.filter((x) => x.state === 'waiting')) done.push((await api.patch(o.id, o.hash, { state: 'checked' })).output) } catch (e) { fail(e) }
      await reload()
      if (done.length) flash(t(`작업물 ${done.length}개를 확인함으로 바꿨습니다`, `Marked ${plural(done.length, 'output')} checked`), { label: t('되돌리기', 'Undo'), run: () => void setState(done, 'waiting') })
    },
    archive: (list: OutputRow[]) => setState(list.filter((o) => o.state !== 'archived' && !archiveLock(o.uses)), 'archived'),
    unarchive: (list: OutputRow[]) => setState(list.filter((o) => o.state === 'archived'), 'checked'),
    reveal: (o: OutputRow) => api.reveal(o.id).catch(fail),
    open: (o: OutputRow, v?: number) => api.open(o.id, v).catch(fail),
    remove: async (list: OutputRow[]) => {
      let n = 0
      try { for (const o of list) { await api.remove(o.id, o.hash); n++ } } catch (e) { fail(e) }
      if (n) flash(t(`작업물 ${n}개를 삭제했습니다`, `Deleted ${plural(n, 'output')}`))
      await reload()
    },
  }
}

/** 「확인함으로 표시」 단추 (작업물 탭 · 대화 옆 큰 화면). 기다림일 때만 있다. 승인(내용의 판정)이 아니라 「봤음」이라 체크 아이콘이다 (12/23 사용자 「확인함으로라는 말보다 아이콘」) */
export function OutputCheck({ rid, o }: { rid: string; o: OutputRow | undefined }) {
  const a = useOutputActions(rid)
  if (o?.state !== 'waiting') return null
  return <IconButton type="button" data-ui="작업물 확인함" data-tip={t('확인함으로 표시: 기다림에서 뺍니다', 'Mark checked: takes it out of Waiting')} aria-label={t('확인함으로 표시', 'Mark checked')} onClick={() => void a.check([o])}>{Icon.check}</IconButton>
}

/** 이 컴퓨터에서 그 형식에 연결된 앱(VSCode 등)으로 여는 단추. 앱 안에서 고치는 「수정」과 이름을 나눈다 (12/23 피드백) */
export const openElsewhereLabel = () => t('다른 앱으로 열기', 'Open in another app')

/**
 * 카드 누르기 (12/23 피드백 「클릭하면 중앙 화면으로」): 누르면 가운데 탭으로 열고, 정보만 보는 길은 ⋯의 맨 앞에 둔다.
 * 폰은 거꾸로다: 누르면 정보가 열리고 ⋯에 「탭으로 열기」가 있다. 작업물 화면과 받은편지함이 함께 쓴다
 */
export function outputPress(rid: string, id: string, phone: boolean): { press(at?: Press): void; other: MoreItem } {
  const info = () => { pickOutput(rid, id); openRight('info') }
  if (phone) return { press: info, other: { label: t('탭으로 열기', 'Open in a tab'), ui: '작업물 탭으로 열기', onClick: () => openOutputTab(rid, id) } }
  return {
    press: (at) => { openOutputTab(rid, id); if (at) dropSecondPress(at) },
    other: { label: t('정보 보기', 'Show info'), ui: '작업물 정보 보기', onClick: info },
  }
}
/** 카드 ⋯ 메뉴 (정보 칸의 단추와 같은 일). 맨 앞은 누르기가 하지 않는 쪽 (outputPress의 other) */
export function outputMenu(o: OutputRow, a: ReturnType<typeof useOutputActions>, other: MoreItem): MoreItem[] {
  return [other, ...menuItems(o, a).map((it, i) => (i === 0 ? { ...it, divider: true } : it))]
}
/** 막대 ⋯ (작업물 탭, 명세 122): 노트에 넣기 · 판 바꿔 보기 · 카드와 같은 일 */
export function outputBarMenu(o: OutputRow, a: ReturnType<typeof useOutputActions>, view: { /** 그 형식의 보기 (outputLook.tsx): 맨 위에 둔다 */ top?: MoreItem[]; v?: number; onVersion(v?: number): void; onNote(): void }): MoreItem[] {
  const last = o.versions.at(-1)?.n, seen = [...o.versions].reverse().filter((v) => v.n === last || v.kept)
  return [
    ...view.top ?? [],
    { label: t('노트에 넣기', 'Add to a note'), ui: '작업물 노트에 넣기', divider: !!view.top?.length, disabled: !!o.missing, onClick: view.onNote },
    ...(seen.length > 1 ? [{
      label: t('판', 'Version'), ui: '작업물 판 고르기', onClick: () => undefined,
      select: { value: String(view.v ?? last), options: seen.map((v) => ({ value: String(v.n), label: v.n === last ? t(`판 ${v.n} · 지금`, `v${v.n} · current`) : t(`판 ${v.n} · ${whenLong(v.at)}`, `v${v.n} · ${whenLong(v.at)}`) })), onChange: (x: string) => view.onVersion(Number(x) === last ? undefined : Number(x)) },
    }] : []),
    ...menuItems(o, a).map((it, i) => (i === 0 ? { ...it, divider: true } : it)),
  ]
}
/** 보관 · 삭제를 막는 까닭 한 줄 (규칙은 core의 output-uses.ts, 서버도 같은 것으로 거절한다) */
export function lockText(lock: 'used' | 'task' | null, what: 'archive' | 'delete'): string | undefined {
  if (!lock) return undefined
  if (lock === 'used') return what === 'archive' ? t('근거로 쓰이는 동안은 보관하지 않습니다', 'Not while it is used as evidence') : t('근거로 쓰이는 동안은 삭제할 수 없습니다', 'Cannot delete while it is used as evidence')
  return what === 'archive' ? t('진행 중인 작업이 가리키는 동안은 보관하지 않습니다', 'Not while an open task points to it') : t('버리거나 멈춰 닫은 작업만 가리킬 때 삭제할 수 있습니다', 'Can be deleted only when every task that points to it is closed as dropped or paused')
}
function menuItems(o: OutputRow, a: ReturnType<typeof useOutputActions>): MoreItem[] {
  return [
    ...(o.state === 'waiting' ? [{ label: t('확인함으로 표시', 'Mark checked'), ui: '작업물 확인함', onClick: () => void a.check([o]) }] : []),
    o.state === 'archived'
      ? { label: t('보관에서 꺼내기', 'Unarchive'), ui: '작업물 꺼내기', onClick: () => void a.unarchive([o]) }
      : { label: t('보관', 'Archive'), ui: '작업물 보관', disabled: !!archiveLock(o.uses), desc: lockText(archiveLock(o.uses), 'archive'), onClick: () => void a.archive([o]) },
    { label: t('폴더에서 보기', 'Show in folder'), ui: '작업물 폴더에서 보기', divider: true, onClick: () => void a.reveal(o) },
    { label: openElsewhereLabel(), ui: '작업물 열기', disabled: !!o.missing, onClick: () => void a.open(o) },
    { label: t('삭제', 'Delete'), ui: '작업물 삭제', danger: true, divider: true, disabled: !!deleteLock(o.uses), desc: lockText(deleteLock(o.uses), 'delete'), onClick: () => askDelete([o.id]) },
  ]
}

const versionsText = (o: OutputRow) => (o.versions.length > 1 ? t(`판 ${o.versions.map((v) => v.n).join(' · ')} 모두`, `all versions (${o.versions.map((v) => v.n).join(', ')})`) : t('판 1', 'version 1'))

/** 삭제 확인 창: 무엇이 사라지고 무엇이 남는지 적는다 (CLAUDE.md 화면 기준 「확인은 되돌릴 수 없는 지우기만, 무엇이 남는지 적어서」) */
export function OutputDeleteDialog({ list, onDone, onDelete }: { list: OutputRow[]; onDone(): void; onDelete(ok: OutputRow[]): Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const { ok, used } = deletable(list, new Set(list.map((o) => o.id)))
  const close = () => { if (!busy) onDone() }
  return (
    <Dialog title={t(`파일 ${ok.length}개를 삭제할까요?`, `Delete ${plural(ok.length, 'file')}?`)} ui="작업물 삭제" onClose={close}
      footer={<>
        <Button onClick={close} disabled={busy}>{t('취소', 'Cancel')}</Button>
        <Button danger disabled={busy || !ok.length} onClick={() => { setBusy(true); void onDelete(ok).finally(() => { setBusy(false); onDone() }) }}>{t('삭제', 'Delete')}</Button>
      </>}>
      <div className="out-del" data-ui="작업물 삭제 내용">
        <ul className="out-del-list">{ok.map((o) => <li key={o.id}><b>{o.name}</b><span className="muted">{versionsText(o)} · {bytes(o.total)}</span></li>)}</ul>
        <p>{t('이 컴퓨터와 저장소에서 그 폴더(workbench/outputs/ 안)가 사라지고, 앱에서는 되살릴 수 없습니다. git에 올렸던 판은 저장소의 지난 커밋에만 남습니다.', 'Its folder (inside workbench/outputs/) is removed from this computer and the repository, and the app cannot bring it back. Versions that were in git remain only in earlier commits.')}</p>
        <p><b>{t('남는 것', 'What stays')}</b> · {t('건넨 대화와 그 글은 그대로입니다.', 'The conversation that handed it over, and its messages, stay as they are.')}</p>
        {used.length > 0 && <p><b>{t('삭제하지 않는 것', 'Not deleted')}</b> · {used.map((o) => t(`「${o.name}」`, `"${o.name}"`)).join(', ')}{t('은 근거로 쓰이고 있어 그대로 둡니다. 근거에서 빼면 삭제할 수 있습니다.', ': used as evidence, so it stays. Remove it from the evidence to delete it.')}</p>}
      </div>
    </Dialog>
  )
}

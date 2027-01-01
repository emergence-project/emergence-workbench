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
import { askOutputName, canRename, openOutputEdit } from './outputEdit'
import { phoneNow } from './phoneLayout'
import type { MoreItem } from './parts/MoreMenu'
import { Icon } from './icons'
import { Button, IconButton, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'
import { Empty } from './parts/Empty'

// ---------- 삭제를 물을 것 (카드 메뉴 · 선택 줄 · 정보 칸이 열고, 작업물 화면이 창을 그린다) ----------
let asking: string[] | null = null
const listeners = new Set<() => void>()
export function askDelete(ids: string[] | null) { asking = ids; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useAskingDelete = () => useSyncExternalStore(subscribe, () => asking, () => asking)

/** 여럿에 한 일의 결과. done: 된 것(서버가 돌려준 줄, 삭제는 지운 줄) · failed: 서버가 거절한 것과 그 까닭 */
export interface OutputBatch { done: OutputRow[]; failed: { o: OutputRow; message: string }[] }
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * 하나씩 차례로 한다. 하나가 거절돼도 남은 것을 끝까지 한다:
 * 화면은 받아 둔 목록의 쓰임 · hash로 고르므로, 그 사이 작업이 가리키게 됐거나(400) 다른 곳에서 바뀐 것(409)이 섞일 수 있다
 */
export async function eachOutput(list: readonly OutputRow[], run: (o: OutputRow) => Promise<OutputRow>): Promise<OutputBatch> {
  const out: OutputBatch = { done: [], failed: [] }
  for (const o of list) {
    try { out.done.push(await run(o)) } catch (e) { out.failed.push({ o, message: reasonOf(e) }) }
  }
  return out
}

/** 하지 못한 것이 있을 때의 알림 한 줄: 된 수 · 안 된 수 · 첫 까닭. 하나만 했으면 그 까닭만 */
export function batchFailText(r: OutputBatch, what: 'change' | 'delete'): string {
  const first = r.failed[0]?.message ?? '', done = r.done.length, failed = r.failed.length
  if (done + failed <= 1) return first
  return what === 'delete'
    ? t(`작업물 ${done}개를 삭제하고 ${failed}개는 삭제하지 못했습니다: ${first}`, `Deleted ${done}, could not delete ${failed}: ${first}`)
    : t(`작업물 ${done}개를 바꾸고 ${failed}개는 바꾸지 못했습니다: ${first}`, `Changed ${done}, could not change ${failed}: ${first}`)
}

type BatchApi = Pick<ReturnType<typeof outputsApi>, 'patch' | 'remove'>
/** 여럿에 하는 일 (상태 바꾸기 · 모두 확인함 · 삭제). 끝까지 한 뒤 알림을 한 번만 띄우고 결과를 돌려준다. 테스트가 api · 알림을 바꿔 부른다 */
export function outputBatches(api: BatchApi, say: typeof flash, reload: () => Promise<void>) {
  const setState = async (list: readonly OutputRow[], state: OutputStored): Promise<OutputBatch> => {
    const r = await eachOutput(list, async (o) => (await api.patch(o.id, o.hash, { state })).output)
    if (r.failed.length) say(batchFailText(r, 'change'), undefined, { error: true })
    await reload()
    return r
  }
  return {
    setState,
    /** 받은편지함 대화 묶음의 「모두 확인함」: 알림의 되돌리기로 바꾼 것만 다시 기다림으로 */
    checkAll: async (list: readonly OutputRow[]): Promise<OutputBatch> => {
      const r = await eachOutput(list.filter((x) => x.state === 'waiting'), async (o) => (await api.patch(o.id, o.hash, { state: 'checked' })).output)
      await reload()
      const undo = r.done.length ? { label: t('되돌리기', 'Undo'), run: () => void setState(r.done, 'waiting') } : undefined
      if (r.failed.length) say(batchFailText(r, 'change'), undo, { error: true })
      else if (undo) say(t(`작업물 ${r.done.length}개를 확인함으로 바꿨습니다`, `Marked ${plural(r.done.length, 'output')} checked`), undo)
      return r
    },
    remove: async (list: readonly OutputRow[]): Promise<OutputBatch> => {
      const r = await eachOutput(list, async (o) => { await api.remove(o.id, o.hash); return o })
      if (r.failed.length) say(batchFailText(r, 'delete'), undefined, { error: true })
      else if (r.done.length) say(t(`작업물 ${r.done.length}개를 삭제했습니다`, `Deleted ${plural(r.done.length, 'output')}`))
      await reload()
      return r
    },
  }
}

export function useOutputActions(rid: string) {
  const client = useQueryClient()
  const api = outputsApi(rid)
  const reload = async () => { await Promise.all([client.invalidateQueries({ queryKey: qk.outputs(rid) }), client.invalidateQueries({ queryKey: qk.outputsInbox })]) }
  const fail = (e: unknown) => flash(reasonOf(e), undefined, { error: true })
  const { setState, checkAll, remove } = outputBatches(api, flash, reload)
  return {
    reload,
    check: (list: OutputRow[]) => setState(list.filter((o) => o.state === 'waiting'), 'checked'),
    checkAll,
    archive: (list: OutputRow[]) => setState(list.filter((o) => o.state !== 'archived' && !archiveLock(o.uses)), 'archived'),
    unarchive: (list: OutputRow[]) => setState(list.filter((o) => o.state === 'archived'), 'checked'),
    reveal: (o: OutputRow) => api.reveal(o.id).catch(fail),
    open: (o: OutputRow, v?: number) => api.open(o.id, v).catch(fail),
    remove,
    /** 새 HTML 슬라이드(from이 있으면 그 사본)를 만들고 바로 고치는 탭을 연다. 이름은 거기서 정한다 (12/28 시안 A) */
    newSlides: async (from?: OutputRow) => {
      try {
        const { output } = await api.newSlides(from?.id)
        await reload()
        askOutputName(rid, output.id)
        openOutputEdit(rid, output.id)
        // 만들고 고치는 일의 대부분은 에이전트에게 말한다: 입력란에 이 파일이 붙은 칸을 함께 연다 (폰은 칸이 화면을 덮는다)
        if (!from && !phoneNow()) openRight('agent')
      } catch (e) { fail(e) }
    },
    rename: async (o: OutputRow, name: string) => { try { await api.patch(o.id, o.hash, { name }); await reload() } catch (e) { fail(e) } },
  }
}

/** 목록을 읽지 못했을 때의 글: 까닭과 「다시 읽기」 (rw-guide-status: 실패하면 그 자리에서 까닭과 다시 하기) */
function ReadErrorText({ error, onRetry }: { error: Error; onRetry(): void }) {
  return <>{t('작업물을 읽지 못했습니다.', 'Could not read the outputs.')} {error.message} <TextButton data-ui="작업물 다시 읽기" onClick={onRetry}>{t('다시 읽기', 'Reload')}</TextButton></>
}
/** 받아 둔 목록 위의 띠: 다시 받기가 실패해도 보던 목록은 그대로 두고 위에서 알린다 */
export function OutputsReadBanner({ error, onRetry }: { error: Error; onRetry(): void }) {
  return <Banner danger data-ui="작업물 읽기 오류"><span><ReadErrorText error={error} onRetry={onRetry} /></span></Banner>
}
/** 받아 둔 목록이 없을 때: 빈 화면의 글 */
export function OutputsReadFailed({ error, onRetry, center }: { error: Error; onRetry(): void; center?: boolean }) {
  return <Empty center={center} data-ui="작업물 읽기 오류"><ReadErrorText error={error} onRetry={onRetry} /></Empty>
}

/** 정보 칸에 고른 것이 없을 때의 안내. 폰은 카드 누르기가 정보를 열고 ⋯에 「정보 보기」가 없다 (outputPress) */
export const infoHint = (phone: boolean) => (phone
  ? t('카드를 누르면 판과 사용처가 여기 보입니다.', 'Tap a card to see its versions and where it is used.')
  : t('카드 ⋯의 「정보 보기」를 누르면 판과 사용처가 여기 보입니다.', 'Choose "Show info" in a card\'s ⋯ menu to see its versions and where it is used.'))

/** 여럿 선택 줄의 알림: 고른 것 가운데 보관 · 삭제하지 않는 수. 끝난 작업이 가리키는 것은 보관은 되고 삭제만 막힌다 */
export function pickedLockNote(rows: readonly OutputRow[]): string | null {
  const noArchive = rows.filter((o) => archiveLock(o.uses)).length, noDelete = rows.filter((o) => deleteLock(o.uses)).length
  if (!noDelete && !noArchive) return null
  if (noArchive === noDelete) return t(`근거나 진행 중인 작업이 쓰는 ${noArchive}개는 보관 · 삭제하지 않습니다`, `${noArchive} used as evidence or by an open task will not be archived or deleted`)
  if (!noArchive) return t(`작업이 가리키는 ${noDelete}개는 삭제하지 않습니다`, `${noDelete} that a task points to will not be deleted`)
  return t(`근거나 작업이 쓰는 것 가운데 ${noArchive}개는 보관하지 않고 ${noDelete}개는 삭제하지 않습니다`, `Of those used as evidence or by a task, ${noArchive} will not be archived and ${noDelete} will not be deleted`)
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
export function outputBarMenu(o: OutputRow, a: ReturnType<typeof useOutputActions>, view: { /** 시안을 보던 자리에서 고친다 (명세 169) */ onEdit?(): void; /** 머리줄의 이름을 칸으로 바꾼다 (앱에서 만든 작업물만) */ onRename?(): void; /** 그 형식의 보기 (outputLook.tsx): 맨 위에 둔다 */ top?: MoreItem[]; /** 슬라이드의 내보내기 (outputHand.tsx) */ exports?: MoreItem[]; v?: number; onVersion(v?: number): void; /** 없으면 줄을 두지 않는다 (공부 주제가 가진 파일: 프로젝트의 노트는 이 폴더를 읽지 않는다) */ onNote?(): void; /** 공부의 장에 더한다 (명세 175) */ onStudy?(): void }): MoreItem[] {
  const last = o.versions.at(-1)?.n, seen = [...o.versions].reverse().filter((v) => v.n === last || v.kept)
  return [
    ...(view.onEdit ? [{ label: t('직접 수정', 'Edit by hand'), ui: '시안 직접 수정', onClick: view.onEdit }] : []),
    ...(view.top ?? []).map((it, i) => (i === 0 && view.onEdit ? { ...it, divider: true } : it)),
    ...(view.onNote ? [{ label: t('노트에 넣기', 'Add to a note'), ui: '작업물 노트에 넣기', divider: !!(view.top?.length || view.onEdit), disabled: !!o.missing, onClick: view.onNote }] : []),
    ...(view.onStudy ? [{ label: t('공부에 추가…', 'Add to Study…'), ui: '공부에 추가', divider: !view.onNote && !!(view.top?.length || view.onEdit), onClick: view.onStudy }] : []),
    ...(seen.length > 1 ? [{
      label: t('판', 'Version'), ui: '작업물 판 고르기', onClick: () => undefined,
      select: { value: String(view.v ?? last), options: seen.map((v) => ({ value: String(v.n), label: v.n === last ? t(`판 ${v.n} · 지금`, `v${v.n} · current`) : t(`판 ${v.n} · ${whenLong(v.at)}`, `v${v.n} · ${whenLong(v.at)}`) })), onChange: (x: string) => view.onVersion(Number(x) === last ? undefined : Number(x)) },
    }] : []),
    ...(view.onRename && canRename(o) ? [{ label: t('이름 바꾸기', 'Rename'), ui: '작업물 이름 바꾸기', onClick: view.onRename }] : []),
    ...view.exports ?? [],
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
    ...(o.slides && !o.outsideGit ? [{ label: t('사본 만들기', 'Make a copy'), ui: '작업물 사본 만들기', disabled: !!o.missing, onClick: () => void a.newSlides(o) }] : []),
    o.state === 'archived'
      ? { label: t('보관에서 꺼내기', 'Unarchive'), ui: '작업물 꺼내기', onClick: () => void a.unarchive([o]) }
      : { label: t('보관', 'Archive'), ui: '작업물 보관', disabled: !!archiveLock(o.uses), desc: lockText(archiveLock(o.uses), 'archive'), onClick: () => void a.archive([o]) },
    { label: t('폴더에서 보기', 'Show in folder'), ui: '작업물 폴더에서 보기', divider: true, onClick: () => void a.reveal(o) },
    { label: openElsewhereLabel(), ui: '작업물 열기', disabled: !!o.missing, onClick: () => void a.open(o) },
    { label: t('삭제', 'Delete'), ui: '작업물 삭제', danger: true, divider: true, disabled: !!deleteLock(o.uses), desc: lockText(deleteLock(o.uses), 'delete'), onClick: () => askDelete([o.id]) },
  ]
}

/** 삭제 확인 창의 「삭제하지 않는 것」: 막는 까닭(근거 · 작업)마다 이름과 글을 적는다. 글의 정본은 lockText 하나다 (카드 메뉴 · 정보 칸과 같은 글) */
export function notDeletedText(list: readonly OutputRow[]): string {
  return (['used', 'task'] as const).flatMap((lock) => {
    const names = list.filter((o) => deleteLock(o.uses) === lock).map((o) => t(`「${o.name}」`, `"${o.name}"`))
    return names.length ? [`${names.join(', ')}: ${lockText(lock, 'delete')}.`] : []
  }).join(' ')
}

const versionsText = (o: OutputRow) => (o.versions.length > 1 ? t(`판 ${o.versions.map((v) => v.n).join(' · ')} 모두`, `all versions (${o.versions.map((v) => v.n).join(', ')})`) : t('판 1', 'version 1'))

/** 삭제 확인 창: 무엇이 사라지고 무엇이 남는지 적는다 (CLAUDE.md 화면 기준 「확인은 되돌릴 수 없는 지우기만, 무엇이 남는지 적어서」) */
export function OutputDeleteDialog({ list, onDone, onDelete }: { list: OutputRow[]; onDone(): void; onDelete(ok: OutputRow[]): Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  const { ok, used } = deletable(list, new Set(list.map((o) => o.id)))
  const kept = notDeletedText(used), dir = list[0]?.folder.replace(/[^/]+\/$/, '') ?? 'workbench/outputs/'
  const close = () => { if (!busy) onDone() }
  return (
    <Dialog title={t(`파일 ${ok.length}개를 삭제할까요?`, `Delete ${plural(ok.length, 'file')}?`)} ui="작업물 삭제" onClose={close}
      footer={<>
        <Button onClick={close} disabled={busy}>{t('취소', 'Cancel')}</Button>
        <Button danger disabled={busy || !ok.length} onClick={() => { setBusy(true); void onDelete(ok).finally(() => { setBusy(false); onDone() }) }}>{t('삭제', 'Delete')}</Button>
      </>}>
      <div className="out-del" data-ui="작업물 삭제 내용">
        <ul className="out-del-list">{ok.map((o) => <li key={o.id}><b>{o.name}</b><span className="muted">{versionsText(o)} · {bytes(o.total)}</span></li>)}</ul>
        <p>{t(`이 컴퓨터와 저장소에서 그 폴더(${dir} 안)가 사라지고, 앱에서는 되살릴 수 없습니다. git에 올렸던 판은 저장소의 지난 커밋에만 남습니다.`, `Its folder (inside ${dir}) is removed from this computer and the repository, and the app cannot bring it back. Versions that were in git remain only in earlier commits.`)}</p>
        <p><b>{t('남는 것', 'What stays')}</b> · {t('건넨 대화와 그 글은 그대로입니다.', 'The conversation that handed it over, and its messages, stay as they are.')}</p>
        {kept && <p data-ui="작업물 삭제하지 않는 것"><b>{t('삭제하지 않는 것', 'Not deleted')}</b> · {kept}</p>}
      </div>
    </Dialog>
  )
}

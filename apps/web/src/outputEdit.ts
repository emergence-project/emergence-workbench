// 작업물 탭의 보기/수정 (명세 122). 수정은 잠금이다: 「보기」로 열리고, 「수정」에서 고친 것은 「저장」을 눌러야 「나」의 새 판 하나가 된다.
// 정보 칸의 「수정」으로 열 때만 바로 「수정」이다 (12/23 피드백).
// 저장하지 않고 「보기」로 바꾸거나 탭을 닫으면 묻는다. 고치는 사이 새 판이 왔으면 덮지 않는다
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { OUTPUT_TEXT_EDIT } from '@rw/core/contract/outputs'
import { ConflictError } from './api/http'
import { outputsApi, type OutputRow } from './api'
import { askConfirm } from './askText'
import { AutosaveContext } from './autosave'
import { flash, flashRestored } from './flash'
import { josa, t } from './i18n'
import { openOutputTab } from './outputsView'
import { qk } from './queries'
import { like } from './store'
import { keptDrafts } from './unsent'

/** 원본 글이 아니라 보던 자리에서 고치는 HTML */
export const editsInPlace = (o: Pick<OutputRow, 'slides' | 'page'>) => !!(o.slides || o.page)
/** 앱에서 고칠 수 있는 작업물: 글 형식 · 10MB 이하(git 안) · 파일이 있음. html은 슬라이드와 시안만 (12/27, 명세 169) */
export const canEditText = (o: OutputRow) => (OUTPUT_TEXT_EDIT as readonly string[]).includes(o.ext) && (editsInPlace(o) || !/^html?$/.test(o.ext)) && !o.outsideGit && !o.missing

// ---------- 「수정」으로 열어 달라 (정보 칸 → 가운데 탭) ----------
let wanted: string | null = null
const listeners = new Set<() => void>()
const want = (key: string | null) => { wanted = key; listeners.forEach((f) => f()) }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
/** 가운데 탭을 수정 상태로 연다. 이미 열린 탭이면 그 탭이 수정으로 바뀐다 */
export function openOutputEdit(rid: string, id: string) { want(`${rid}/${id}`); openOutputTab(rid, id) }
export const useWantsEdit = (rid: string, id: string) => useSyncExternalStore(subscribe, () => wanted, () => wanted) === `${rid}/${id}`
/** 부탁을 한 번만 가져간다: 다음에 여는 탭은 다시 「보기」다 */
export function takeWantedEdit(rid: string, id: string): boolean {
  if (wanted !== `${rid}/${id}`) return false
  want(null)
  return true
}

// ---------- 이름 정하기 (12/28): 새 슬라이드는 이름 칸이 골라진 채 열린다. 탭 머리줄(OutputTab.tsx)이 칸을 그린다 ----------
let naming: string | null = null
export function askOutputName(rid: string, id: string | null) { naming = id && `${rid}/${id}`; listeners.forEach((f) => f()) }
export const useNaming = (rid: string, id: string) => useSyncExternalStore(subscribe, () => naming, () => naming) === `${rid}/${id}`
/** 앱에서 만든 작업물만 이름을 바꾼다: 노트나 작업이 가리키면 그 줄이 끊긴다 (서버도 같은 것으로 거절한다) */
export const canRename = (o: OutputRow) => o.versions[0]?.by === 'me' && !o.uses.length && !o.outsideGit && !o.missing

interface Base { text: string; hash: string }
interface Draft { base: Base; text: string }
/** 저장하지 않은 편집. 다른 화면에 다녀오거나 앱을 다시 열어도 남는다 (이 창에서 고친 동안은 앱의 새로 고침도 미룬다) */
const drafts = keptDrafts<Draft>('output', like({ base: { text: '', hash: '' }, text: '' }))
export const outputDraft = (rid: string, id: string): Draft | undefined => drafts.get(`${rid}/${id}`)
export const outputDraftTimes = (rid: string, id: string) => drafts.timesOf(`${rid}/${id}`)
export const outputDrafts = (rid: string): { id: string; base: Base }[] => [...drafts].flatMap(([key, d]) => (key.startsWith(`${rid}/`) ? [{ id: key.slice(rid.length + 1), base: d.base }] : []))
/** 병합해 저장했다: 초안을 지운다. 열려 있는 편집기는 merged()로 새 글을 읽는다 */
export const forgetOutputDraft = (rid: string, id: string): void => { drafts.delete(`${rid}/${id}`) }
// 창을 닫거나 새로 읽을 때 묻는다. 탭이 그려져 있을 때만 물으면 다른 화면에 가 있는 동안 닫은 편집이 말없이 사라진다 (12/26)
if (typeof window !== 'undefined') window.addEventListener('beforeunload', (e) => { if (drafts.changed) { e.preventDefault(); e.returnValue = '' } })

type Api = Pick<ReturnType<typeof outputsApi>, 'list' | 'text' | 'editText'>
/** 지금 판의 글과 hash. hash를 먼저 읽는다: 그 사이 바뀌면 저장이 409로 막힌다 */
export async function readNow(api: Api, id: string): Promise<Base> {
  const now = (await api.list()).outputs.find((x) => x.id === id)
  if (!now) throw new Error(t('작업물이 없어졌습니다', 'The output is gone'))
  return { hash: now.hash, text: await api.text(id) }
}

/** 판의 한 줄 (200자까지): 다음에 고치는 에이전트가 사용자가 무엇을 옮겼는지 안다 */
export const movedNote = (names: string[], slides = false) => {
  if (!names.length) return undefined
  const list = names.join(' · ')
  return (slides ? t(`슬라이드에서 수정:${list}`, `Edited on the slides: ${list}`) : t(`그림에서 바꿈: ${list}`, `Edited on the figure: ${names.join(', ')}`)).slice(0, 200)
}

/**
 * 새 판으로 저장한다. 그 사이 상태(확인함 · 보관)만 바뀌었으면 새 hash로 한 번 더 저장하고,
 * 글이 바뀌었으면 null을 돌려준다: 덮지 않는다
 */
export async function saveEdit(api: Api, id: string, base: Base, text: string, note?: string): Promise<{ base: Base; n: number } | null> {
  const put = async (hash: string) => { const o = (await api.editText(id, hash, text, note)).output; return { base: { text, hash: o.hash }, n: o.versions.at(-1)?.n ?? 1 } }
  try { return await put(base.hash) } catch (e) {
    if (!(e instanceof ConflictError)) throw e
    const now = await readNow(api, id)
    if (now.text !== base.text) return null
    try { return await put(now.hash) } catch (again) { if (again instanceof ConflictError) return null; throw again }
  }
}

export interface OutputEdit {
  on: boolean; text: string; dirty: boolean; busy: boolean
  /** 다른 곳에서 새 판이 생겨 저장이 막혔다 */
  stale: boolean
  /** 편집을 새로 열거나 파일을 다시 읽을 때마다 바뀐다 (글 편집기의 key) */
  round: number
  start(): void; change(text: string): void
  /** 그림 · 슬라이드에서 고친 것의 이름: 저장할 때 판에 한 줄로 적는다. undone = 되돌려 처음과 같다 */
  moved(name: string, undone?: boolean): void
  save(): Promise<void>
  /** 「보기」로. 저장하지 않은 것이 있으면 묻고, 그만두면 false */
  stop(): Promise<boolean>
  /** 내가 고친 것을 버리고 새 판을 읽는다 */
  reread(): Promise<void>
  /** 병합 편집기가 저장했다: 묻지 않고 저장한 글로 다시 연다 */
  merged(): Promise<void>
}

export function useOutputEdit(rid: string, o: OutputRow): OutputEdit {
  const key = `${rid}/${o.id}`, api = outputsApi(rid), client = useQueryClient()
  const [d, setDraft] = useState<Draft | null>(() => drafts.get(key) ?? null)
  const [busy, setBusy] = useState(false)
  const [stale, setStale] = useState(false)
  const [round, setRound] = useState(0)
  const now = useRef(d)
  useEffect(() => { if (drafts.takeRestored(key)) flashRestored() }, [key])
  const names = useRef(new Set<string>())
  const saving = useRef<Promise<void> | null>(null)
  const set = (next: Draft | null) => {
    now.current = next
    setDraft(next)
    if (next && next.text !== next.base.text) drafts.set(key, next)
    else drafts.delete(key)
  }
  /** 편집이 바탕으로 삼은 판의 번호 */
  const seen = useRef(o.versions.at(-1)?.n ?? 1)
  const dirty = !!d && d.text !== d.base.text
  const isDirty = () => !!now.current && now.current.text !== now.current.base.text
  const fail = (e: unknown) => flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
  const open = async () => {
    setBusy(true)
    try { const base = await readNow(api, o.id); set({ base, text: base.text }); setStale(false); setRound((n) => n + 1) } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const write = async () => {
    const cur = now.current
    if (!cur || !isDirty() || stale) return
    setBusy(true)
    try {
      const r = await saveEdit(api, o.id, cur.base, cur.text, movedNote([...names.current], editsInPlace(o)))
      if (!r) { setStale(true); return }
      names.current.clear()
      seen.current = r.n
      // 저장하는 동안 더 고친 글은 그대로 두고, 그만큼이 저장하지 않은 것으로 남는다
      set({ base: r.base, text: now.current?.text ?? cur.text })
      await Promise.all([client.invalidateQueries({ queryKey: qk.outputs(rid) }), client.invalidateQueries({ queryKey: qk.outputsInbox })])
      flash(t(`판 ${r.n}${josa(String(r.n), '로')} 저장했습니다`, `Saved as v${r.n}`))
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  // 고친 것이 없는 채로 「수정」을 켜 두었으면 에이전트가 건넨 새 판을 바로 보인다 (12/28). 고친 것이 있으면 저장할 때 알린다
  const last = o.versions.at(-1)?.n ?? 1
  useEffect(() => {
    if (last <= seen.current || busy || isDirty()) return
    seen.current = last
    if (now.current) void open()
  }, [last, busy, dirty]) // eslint-disable-line react-hooks/exhaustive-deps -- 새 판이 온 때만
  const save = () => (saving.current ??= write().finally(() => { saving.current = null }))
  const discardable = async () => {
    await saving.current
    return !isDirty() || askConfirm({ title: t('저장하지 않은 수정을 버릴까요?', 'Discard unsaved edits?'), hint: t(`「${o.name}」의 지금 판은 그대로 남습니다.`, `The current version of "${o.name}" stays as it is.`), ok: t('버리기', 'Discard'), danger: true })
  }
  const stop = async () => {
    if (!(await discardable())) return false
    set(null); setStale(false); names.current.clear()
    return true
  }
  // 탭을 닫을 때 묻는다 (Workspace.tsx close → AutosaveGroup)
  const group = useContext(AutosaveContext)
  const latest = useRef(stop)
  latest.current = stop
  useEffect(() => group?.register({ get pending() { return isDirty() || !!saving.current }, flush: () => latest.current() }), [group])
  return {
    on: !!d, text: d?.text ?? '', dirty, busy, stale, round,
    start: () => { if (!d && !busy) void open() },
    change: (text) => { if (now.current) set({ ...now.current, text }) },
    moved: (name, undone) => { if (undone) names.current.delete(name); else names.current.add(name) },
    save, stop,
    reread: async () => { if (await discardable()) await open() },
    merged: async () => {
      names.current.clear()
      // 이미 저장했다: 새 글을 읽는 동안 「저장하지 않았습니다」가 남지 않게 먼저 내린다
      setStale(false)
      await open()
      await Promise.all([client.invalidateQueries({ queryKey: qk.outputs(rid) }), client.invalidateQueries({ queryKey: qk.outputsInbox })])
    },
  }
}

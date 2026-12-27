/**
 * 저장 공간 정리 (명세 93): 고른 묶음을 사용자가 누를 때만 정리한다. 저절로 하지 않는다.
 * - 다시 만들 수 있는 것은 바로 지우고, 만들지 못하는 것은 앱 휴지통(appTrash.ts)에 15일 두고, 끝낸 기록은 보관만 한다(recordArchive.ts)
 * - 지우기 전에 목록을 다시 세어, 화면이 본 목록(baseHash)과 다르면 409다
 * - 항목마다 옮기거나 지우기 바로 전에 쓰는 중인지 다시 본다 (storageUnits.ts safeNow)
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { TIDY_WAYS, TidyKind, type AppTrash as AppTrashList, type TidyBody, type TidyDone, type TidyGroup, type TidyItem } from '@rw/core/contract/storage'
import { APP_TRASH_DAYS } from '@rw/core/contract/storage'
import { AppTrash } from './appTrash.js'
import { countFolders, type Size } from './folderSizes.js'
import { hashOf } from './fsutil.js'
import { t } from './i18n.js'
import { archivePlan, archiveRecords } from './recordArchive.js'
import { homeOf, safeNow, unitsOf, type TidyPlaces, type Unit } from './storageUnits.js'
import { REMOVING, wipe } from './wipe.js'
import { ConflictError, WorkbenchError } from './workbench.js'
import { readYaml, writeYaml } from './yamlFile.js'

interface Listed { group: TidyGroup; units: Map<string, Unit> }
const said = (e: unknown) => (e instanceof Error ? e.message : String(e))
const busyNow = () => t('지금 쓰는 중이라 그대로 두었습니다', 'Left as it is: in use now')

export class StorageTidy {
  readonly trash: AppTrash
  /** 정리 · 되살리기 · 비우기는 한 번에 하나만 */
  private working = false
  constructor(private readonly places: () => TidyPlaces, o: { configDir: string; now?: () => number; rename?: typeof fs.renameSync }) { this.trash = new AppTrash(o.configDir, o.now, o.rename) }

  async list(kind?: TidyKind): Promise<TidyGroup[]> {
    const at = this.places(), out: TidyGroup[] = []
    for (const k of kind ? [kind] : TidyKind.options) out.push((await this.look(at, k)).group)
    return out
  }

  private async look(at: TidyPlaces, kind: TidyKind): Promise<Listed> {
    if (kind === 'done-records') return this.records(at)
    const units = new Map((await unitsOf(kind, at)).map((u) => [u.id, u])), sizes = new Map<string, Size>()
    if (units.size) await countFolders([...units.values()].map((u): [string, string[]] => [u.id, u.paths]), (id, s) => sizes.set(id, s)).done
    if (sizes.size !== units.size) throw new Error('storage count stopped early')
    // 파일이 없는 것(빈 폴더)은 정리할 것이 아니다
    for (const [id, s] of sizes) if (!s.files) units.delete(id)
    const rows = [...units.values()].map((u) => ({ u, s: sizes.get(u.id)! })).sort((a, b) => b.s.bytes - a.s.bytes || a.u.id.localeCompare(b.u.id))
    return {
      units,
      group: {
        kind, way: TIDY_WAYS[kind], hash: hashOf(JSON.stringify([kind, ...rows.map(({ u, s }) => [u.id, s.files, s.bytes, s.newest])])),
        items: rows.map(({ u, s }): TidyItem => ({ id: u.id, name: u.name, ...(u.place !== undefined && { place: u.place }), files: s.files, bytes: s.bytes })),
      },
    }
  }

  private records(at: TidyPlaces): Listed {
    const plans = at.records.flatMap((r) => { try { const moves = archivePlan(r.root); return moves.length ? [{ r, moves }] : [] } catch { return [] } })
    return {
      units: new Map(),
      group: {
        kind: 'done-records', way: 'archive', hash: hashOf(JSON.stringify(plans.map(({ r, moves }) => [r.rid, moves]))),
        items: plans.map(({ r, moves }) => ({ id: r.rid, name: r.place, files: 0, bytes: 0, records: moves.reduce((n, m) => n + m.ids.length, 0) })),
      },
    }
  }

  async tidy(b: TidyBody): Promise<TidyDone> {
    return this.alone(async () => {
      const at = this.places(), { group, units } = await this.look(at, b.kind), picked = new Set(b.ids)
      const items = group.items.filter((i) => picked.has(i.id))
      if (group.hash !== b.baseHash || items.length !== picked.size) throw new ConflictError(t('목록을 본 뒤 바뀐 것이 있어 아무것도 정리하지 않았습니다. 목록을 다시 보고 고르세요', 'Nothing was tidied: the list changed after you saw it. Look at the list again and pick'), group.hash)
      const done: TidyDone = { items: 0, files: 0, bytes: 0, failed: [] }
      for (const i of items) {
        try {
          if (b.kind === 'done-records') (done.moved ??= []).push({ rid: i.id, moves: archiveRecords(at.records.find((r) => r.rid === i.id)!.root) })
          else await (group.way === 'delete' ? this.remove(at, b.kind, units.get(i.id)!) : this.shelve(at, b.kind, units.get(i.id)!))
          done.items++; done.files += i.files; done.bytes += i.bytes
        } catch (e) { done.failed.push({ id: i.id, name: i.name, why: said(e) }) }
      }
      return done
    })
  }

  /** 바로 지운다. 확인한 바로 그 순간에 이름을 바꿔 떼어 낸 뒤 지운다: 지우는 동안 시작한 컴파일은 새 폴더에 쓴다 */
  private async remove(at: TidyPlaces, kind: TidyKind, u: Unit): Promise<void> {
    if (!safeNow(at, kind, u)) throw new Error(busyNow())
    const gone: string[] = []
    for (const p of u.paths) {
      const st = fs.lstatSync(p, { throwIfNoEntry: false })
      if (!st) continue
      if (!st.isDirectory()) { fs.rmSync(p, { force: true }); continue }
      const to = path.join(path.dirname(p), `${REMOVING}${crypto.randomBytes(6).toString('hex')}`)
      fs.renameSync(p, to)
      gone.push(to)
      if (u.remake && !path.basename(p).startsWith(REMOVING)) fs.mkdirSync(p)
    }
    for (const p of gone) await wipe(p)
  }

  /** 앱 휴지통으로. 대화는 목록에서 먼저 빼고, 옮기지 못하면 다시 넣는다 */
  private async shelve(at: TidyPlaces, kind: TidyKind, u: Unit): Promise<void> {
    if (!safeNow(at, kind, u)) throw new Error(busyNow())
    const undo = u.chat === undefined ? () => {} : at.chats?.unlist(u.chat)
    if (!undo) throw new Error(busyNow())
    try { await this.trash.put({ kind, name: u.name, place: u.place, paths: u.paths }) } catch (e) { undo(); throw e }
  }

  /** 앱 휴지통의 목록. 읽을 때 15일이 지난 것을 비운다 */
  async trashed(): Promise<AppTrashList> { return { items: await this.trash.list(), days: APP_TRASH_DAYS } }

  async empty(ids: string[]): Promise<AppTrashList> {
    return this.alone(async () => { await this.trash.empty(ids); return this.trashed() })
  }

  async restore(id: string): Promise<AppTrashList> {
    return this.alone(async () => {
      const at = this.places()
      const back = await this.trash.restore(id, {
        baseOf: (kind, from) => homeOf(at, kind, from),
        // 노트 휴지통은 노트를 지운 때부터 15일을 센다. 되살리자마자 비워지지 않게 지금부터 다시 센다
        before: (kind, files) => { if (kind === 'note-trash') for (const f of files) restart(f.at) },
      })
      // <id>.json 하나가 대화다 (.items.json.gz · .older.jsonl은 그 곁의 파일)
      if (back.kind === 'archived-chats') for (const p of back.paths) if (p.endsWith('.json')) at.chats?.takeBack(path.basename(p, '.json'))
      return this.trashed()
    })
  }

  private async alone<T>(work: () => Promise<T>): Promise<T> {
    if (this.working) throw new WorkbenchError(409, t('다른 정리가 끝나지 않았습니다. 잠시 뒤에 다시 하세요', 'Another tidy is still running. Try again in a moment'))
    this.working = true
    try { return await work() } finally { this.working = false }
  }
}

/** 노트 휴지통의 15일을 지금부터 다시 센다. 읽지 못한 기록은 손대지 않는다: 그런 폴더는 폴더의 시각으로 세니(noteTrash.ts listTrashIn) 그 시각만 지금으로 바꾼다 */
function restart(dir: string): void {
  const file = path.join(dir, 'trash.yaml'), now = new Date()
  if (!fs.lstatSync(dir).isDirectory()) return
  let was: unknown
  try { was = readYaml(file) } catch { was = undefined }
  if (was && typeof was === 'object' && !Array.isArray(was)) writeYaml(file, { ...was, at: now.toISOString() })
  else fs.utimesSync(dir, now, now)
}

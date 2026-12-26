/**
 * 앱 휴지통 (명세 93): 저장 공간 정리가 다시 만들지 못하는 것을 지우기 전에 15일 두는 곳. <설정 폴더>/trash/<id>/
 * - trash.yaml(종류 · 이름 · 원래 경로)과 files/<번호>. 기록을 먼저 쓰고 옮긴다: 도중에 꺼져도 어디로 돌려놓을지 안다
 * - 15일이 지난 것은 목록을 읽을 때 비운다 (noteTrash.ts와 같은 방식). 기록을 읽지 못하는 항목은 저절로 비우지 않는다
 * - 다른 디스크면 사본을 다 만든 뒤 원본의 이름을 바꿔 떼어 내고 지운다: 지우다 멈춰도 원래 자리에 반쯤 지운 것이 남지 않는다
 * - 되살리기는 원래 자리로만 한다. 그 자리에 다른 파일이 있으면 아무것도 옮기지 않고 거절한다
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { APP_TRASH_DAYS, TidyKind, type AppTrashItem } from '@rw/core/contract/storage'
import { t } from './i18n.js'
import { realBelow } from './realBelow.js'
import { REMOVING, wipe } from './wipe.js'
import { WorkbenchError } from './workbench.js'
import { readYaml, writeYaml } from './yamlFile.js'

const DAY = 24 * 60 * 60_000
const INFO = 'trash.yaml', FILES = 'files', PART = '.part'
const ID = /^\d{8}T\d{6}-[0-9a-f]{8}$/

const Info = z.object({
  kind: TidyKind, name: z.string(), place: z.string().optional(), at: z.string().refine((s) => !Number.isNaN(Date.parse(s))),
  files: z.array(z.object({ as: z.string().regex(/^\d+$/), from: z.string().refine((p) => path.isAbsolute(p) && path.normalize(p) === p) })).min(1),
})
type Info = z.infer<typeof Info>

const exists = (p: string) => !!fs.lstatSync(p, { throwIfNoEntry: false })
const said = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** 다른 디스크로 옮길 때 원본을 떼어 두는 이름: 원본 곁, 휴지통 항목마다 하나 */
const asideOf = (id: string, f: { as: string; from: string }) => path.join(path.dirname(f.from), `${REMOVING}${id}-${f.as}`)

/** 옮기기. 다른 디스크면 복사를 다 마친 뒤에 원본의 이름을 aside로 바꿔 떼어 내고 지운다. 떼어 내지 못하면 사본을 치우고 던진다 */
async function move(from: string, to: string, aside: string, rename: typeof fs.renameSync): Promise<void> {
  try { rename(from, to); return } catch (e) { if (!(e instanceof Error && 'code' in e && e.code === 'EXDEV')) throw e }
  const part = `${to}${PART}`
  try {
    await fs.promises.cp(from, part, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true, errorOnExist: true, force: false })
    fs.renameSync(part, to)
  } catch (e) { await wipe(part).catch(() => {}); throw e }
  try { fs.renameSync(from, aside) } catch (e) { await wipe(to).catch(() => {}); throw e }
  // 여기부터는 사본이 온전하고 원래 자리는 비었다. 다 지우지 못해도 옮긴 것이고, 남은 것은 다음에 치운다 (clear)
  await wipe(aside).catch((e: unknown) => console.warn(`[trash] ${from}: copied but not fully removed: ${said(e)}`))
}

export interface PutIn { kind: TidyKind; name: string; place?: string | undefined; paths: string[] }
export interface RestoreRules {
  /** 되살려도 되는 자리면 그 위의 믿는 폴더. 그 아래 칸은 모두 링크가 아닌 폴더여야 한다. 안 되는 자리면 던지거나 없음 */
  baseOf: (kind: TidyKind, from: string) => string | undefined
  /** 옮기기 바로 전에 휴지통 안의 파일에 할 일 */
  before?: (kind: TidyKind, files: { at: string; from: string }[]) => void
}

export class AppTrash {
  readonly root: string
  /** 옮기거나 비우는 중인 항목 */
  private readonly busy = new Set<string>()
  constructor(configDir: string, private readonly now: () => number = Date.now, private readonly rename: typeof fs.renameSync = fs.renameSync) { this.root = path.join(configDir, 'trash') }

  private ready(): boolean {
    const st = fs.lstatSync(this.root, { throwIfNoEntry: false })
    if (st && !st.isDirectory()) throw new WorkbenchError(409, t('앱 휴지통이 폴더가 아니라 쓰지 않습니다', 'The app trash is not a folder, so it is not used'))
    return !!st
  }
  private read(id: string): Info | undefined {
    try { const got = Info.safeParse(readYaml(path.join(this.root, id, INFO))); return got.success ? got.data : undefined } catch { return undefined }
  }
  private at(id: string, as: string): string { return path.join(this.root, id, FILES, as) }
  /** 휴지통 안의 것을 떼어 두는 이름. 항목을 비울 때 함께 지워진다 */
  private aside(id: string, as: string): string { return path.join(this.root, id, FILES, `${REMOVING}${as}`) }
  /** 원래 자리 곁에 떼어 두고 다 지우지 못한 것을 치운다 */
  private async clear(id: string, info: Info): Promise<void> {
    for (const f of info.files) { const p = asideOf(id, f); if (exists(p)) await wipe(p).catch((e: unknown) => console.warn(`[trash] ${p}: could not be removed: ${said(e)}`)) }
  }

  /** 휴지통에 넣는다. 하나라도 옮기지 못하면 모두 제자리에 되돌리고 던진다 */
  async put(x: PutIn): Promise<string> {
    if (!this.ready()) fs.mkdirSync(this.root, { recursive: true, mode: 0o700 })
    const at = new Date(this.now()).toISOString()
    const id = `${at.replace(/[-:]/g, '').slice(0, 15)}-${crypto.randomBytes(4).toString('hex')}`
    const files = x.paths.map((from, i) => ({ as: String(i), from: path.resolve(from) }))
    this.busy.add(id)
    const moved: typeof files = []
    try {
      fs.mkdirSync(path.join(this.root, id, FILES), { recursive: true, mode: 0o700 })
      writeYaml(path.join(this.root, id, INFO), { kind: x.kind, name: x.name, ...(x.place !== undefined && { place: x.place }), at, files } satisfies Info, { mode: 0o600 })
      for (const f of files) { await move(f.from, this.at(id, f.as), asideOf(id, f), this.rename); moved.push(f) }
      return id
    } catch (e) {
      let back = true
      for (const f of moved) try { await move(this.at(id, f.as), f.from, this.aside(id, f.as), this.rename) } catch (e2) { back = false; console.warn(`[trash] ${f.from}: could not be put back, kept in ${id}: ${said(e2)}`) }
      // 되돌리지 못한 것이 있으면 항목을 남긴다 (목록에서 되살린다)
      await this.clear(id, { kind: x.kind, name: x.name, at, files })
      if (back) await wipe(path.join(this.root, id)).catch(() => {})
      throw e
    } finally { this.busy.delete(id) }
  }

  /** 목록 (최근 것부터). 15일이 지난 것은 이때 비운다 */
  async list(): Promise<AppTrashItem[]> {
    if (!this.ready()) return []
    const out: AppTrashItem[] = []
    for (const e of fs.readdirSync(this.root, { withFileTypes: true })) {
      if (!e.isDirectory() || this.busy.has(e.name)) continue
      const dir = path.join(this.root, e.name)
      if (e.name.startsWith(REMOVING)) { await wipe(dir).catch(() => {}); continue }
      if (!ID.test(e.name)) continue
      const info = this.read(e.name)
      if (!info) { out.push({ id: e.name, name: e.name, at: (fs.statSync(dir, { throwIfNoEntry: false })?.mtime ?? new Date(this.now())).toISOString() }); continue }
      await this.clear(e.name, info)
      if (!info.files.some((f) => exists(this.at(e.name, f.as)))) {
        // 기록만 쓰고 옮기기 전에, 또는 되살린 뒤 비우기 전에 꺼졌다: 원본은 제자리에 있다
        let left: string[] = []
        try { left = fs.readdirSync(path.join(dir, FILES)) } catch { /* 없음 */ }
        if (left.every((n) => n.endsWith(PART) || n.startsWith(REMOVING))) await this.drop(e.name).catch(() => {})
        continue
      }
      const until = Date.parse(info.at) + APP_TRASH_DAYS * DAY
      if (until <= this.now()) { await this.drop(e.name).catch((err: unknown) => console.warn(`[trash] ${e.name}: could not be emptied: ${said(err)}`)); continue }
      out.push({ id: e.name, kind: info.kind, name: info.name, ...(info.place !== undefined && { place: info.place }), at: info.at, until: new Date(until).toISOString() })
    }
    return out.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
  }

  /** 정말 지운다: 이름을 먼저 바꿔, 도중에 꺼져도 반쯤 지운 것을 되살리지 않게 */
  private async drop(id: string): Promise<void> {
    if (this.busy.has(id)) return
    this.busy.add(id)
    try {
      const gone = path.join(this.root, `${REMOVING}${id}`)
      fs.renameSync(path.join(this.root, id), gone)
      await wipe(gone)
    } finally { this.busy.delete(id) }
  }

  private must(id: string): string {
    if (!ID.test(id)) throw new WorkbenchError(400, t('잘못된 이름', 'Invalid name'))
    if (!this.ready() || !fs.lstatSync(path.join(this.root, id), { throwIfNoEntry: false })?.isDirectory()) throw new WorkbenchError(404, t('앱 휴지통에 없습니다', 'Not in the app trash'))
    if (this.busy.has(id)) throw new WorkbenchError(409, t('옮기는 중입니다. 잠시 뒤에 다시 하세요', 'It is being moved. Try again in a moment'))
    return id
  }

  /** 바로 비우기 */
  async empty(ids: string[]): Promise<void> {
    for (const id of new Set(ids)) await this.drop(this.must(id))
  }

  /** 원래 자리로. 되살린 것의 종류와 자리 */
  async restore(id: string, rules: RestoreRules): Promise<{ kind: TidyKind; paths: string[] }> {
    this.must(id)
    const info = this.read(id)
    if (!info) throw new WorkbenchError(409, t('휴지통의 기록(trash.yaml)을 읽지 못해 원래 자리를 알 수 없습니다', 'The trash record (trash.yaml) could not be read, so the original place is unknown'))
    const files = info.files.map((f) => ({ as: f.as, at: this.at(id, f.as), from: f.from })).filter((f) => exists(f.at))
    if (!files.length) throw new WorkbenchError(404, t('되살릴 파일이 없습니다', 'There is nothing to restore'))
    const placed = files.map((f) => ({ ...f, base: rules.baseOf(info.kind, f.from) }))
    for (const f of placed) {
      if (!f.base) throw new WorkbenchError(409, t(`원래 있던 폴더를 이 앱에서 찾지 못해 되살리지 않았습니다: ${f.from}`, `Not restored: the original folder is not in this app: ${f.from}`))
      if (!realBelow(f.base, path.dirname(f.from), true)) throw new WorkbenchError(409, t(`원래 폴더가 링크로 바뀌어 되살리지 않았습니다: ${f.from}`, `Not restored: the original folder is now a link: ${f.from}`))
      if (exists(f.from)) throw new WorkbenchError(409, t(`원래 자리에 다른 파일이 있어 되살리지 않았습니다: ${f.from}`, `Not restored: another file is in the original place: ${f.from}`))
    }
    this.busy.add(id)
    const moved: typeof files = []
    try {
      rules.before?.(info.kind, files)
      for (const f of files) {
        fs.mkdirSync(path.dirname(f.from), { recursive: true })
        if (exists(f.from)) throw new WorkbenchError(409, t(`원래 자리에 다른 파일이 있어 되살리지 않았습니다: ${f.from}`, `Not restored: another file is in the original place: ${f.from}`))
        await move(f.at, f.from, this.aside(id, f.as), this.rename); moved.push(f)
      }
    } catch (e) {
      for (const f of moved) try { await move(f.from, f.at, asideOf(id, f), this.rename) } catch (e2) { console.warn(`[trash] ${f.from}: restored, but the rest of ${id} was not: ${said(e2)}`) }
      throw e
    } finally { this.busy.delete(id) }
    await this.drop(id).catch((e: unknown) => console.warn(`[trash] ${id}: restored, but its folder is left: ${said(e)}`))
    return { kind: info.kind, paths: files.map((f) => f.from) }
  }
}

/**
 * 입력란에 올린 파일 (PDF · CSV 등, 12/26 피드백 「외부 파일 첨부」). 그 대화의 것이고, 연구 저장소와 참고 자료에는 넣지 않는다.
 * - 원본: <설정 폴더>/agent-uploads/<대화>/<올린 번호>/<이름>. 보내기 전에 올린 것은 new/ 아래에 두었다가, 보낼 때 그 대화의 폴더로 옮긴다 (take).
 * - 에이전트가 읽는 자리: 이 대화만의 임시 폴더에 둔 사본 (envFolders.ts ownTemp). 설정 폴더는 벽이 늘 닫으므로 그 안을 열지 않고 사본만 연다.
 *   Codex는 셸로만 읽어 파일 도구에만 여는 자리로는 모자라다. 임시 폴더가 비워지면(다시 켜기 등) 다음 차례에 원본에서 다시 만든다.
 * - 보낸 파일은 대화를 지울 때만 함께 지운다. 끝내 보내지 않은 것(new/)만 하루가 지나면 저절로 지운다 (sweep: 앱을 켤 때와 파일을 올릴 때).
 *   그 뒤에 다시 보내도 화면이 파일을 들고 있어 새로 올린다 (has가 없다고 답한다, 웹의 chatFiles.ts).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { CHAT_FILE_MAX, type Attach, type ChatFileUp, type ImageIn } from '@rw/core/contract/agentChats'
import { ownTemp, ownTempPath } from './envFolders.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 아직 보내지 않은 파일의 폴더. 대화 id는 날짜로 시작해 겹치지 않는다 */
const NEW = 'new'
/** 첨부의 ref: 보내기 전에는 upload:<번호>/<이름>, 보낸 뒤에는 에이전트가 읽는 절대 경로 (끝의 두 마디는 같다) */
const REF = /(?:^upload:|\/)([0-9a-f]{16})\/([^/.][^/]*)$/
/** 댓글로 고른 영역의 그림의 파일 이름 */
export const CROP = 'crop.jpg'
/** 화면에 그림으로 내주는 이름: 올린 다른 파일을 그림으로 내주지 않게 영역 그림과 붙인 그림(pictures)만 연다 */
const SHOWN = /^upload:[0-9a-f]{16}\/(?:crop\.jpg|picture\.(?:png|jpeg|gif|webp))$/
export const isShown = (ref: string): boolean => SHOWN.test(ref)
/** 백업에 올리는 파일 하나의 한도 (명세 186 Q2) */
export const BACKUP_FILE_MAX = 10 * 1024 * 1024
/** 백업에 올릴 파일 하나: 올린 번호 · 이름 · 원본의 자리 */
export interface StoredFile { id: string; name: string; from: string }
const hashId = (bytes: Buffer): string => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16)
/** 내용의 해시 폴더에 한 번만 쓴다 */
function put(dir: string, name: string, bytes: Buffer): void {
  if (fs.existsSync(path.join(dir, name))) return
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  fs.writeFileSync(path.join(dir, name), bytes, { mode: 0o600 })
}
const CHAT_ID =/^[\w-]+$/
/** 보내지 않은 파일을 두는 동안. 지우기 전 한 시간부터는 다시 쓰지 않는다: 있다고 답한 파일이 보내는 사이에 지워지지 않게 */
export const UNSENT_KEEP_MS = 24 * 60 * 60_000
const UNSENT_REUSE_MS = UNSENT_KEEP_MS - 60 * 60_000

/** 파일 이름 한 마디: 폴더 · 제어 글자를 빼고, 디스크의 한도(255바이트) 안으로 줄이되 확장자는 남긴다 */
export function uploadName(raw: string): string {
  const base = (raw.normalize('NFC').split(/[/\\]/).pop() ?? '').replace(/\p{Cc}/gu, '').replace(/^[.\s]+/, '').trim() || 'file'
  const ext = /\.[A-Za-z0-9]{1,12}$/.exec(base)?.[0] ?? ''
  let stem = [...base.slice(0, base.length - ext.length)]
  while (stem.length && Buffer.byteLength(stem.join('')) + ext.length > 180) stem = stem.slice(0, -1)
  return `${stem.join('')}${ext}` || 'file'
}

export class ChatUploads {
  /** place = 그 대화의 사본을 둘 폴더 (시험에서 바꾼다). 만들 수 없으면(리눅스 등 벽이 없는 곳) 원본의 폴더를 그대로 읽는다 */
  constructor(private readonly dir: string, private readonly place: { make(chat: string): string | undefined; at(chat: string): string } = { make: (c) => ownTemp(`files-${c}`), at: (c) => ownTempPath(`files-${c}`) }) {}

  private of(chat: string): string {
    if (!CHAT_ID.test(chat) || chat === NEW) throw new WorkbenchError(400, t('대화가 맞지 않습니다', 'Invalid conversation'))
    return path.join(this.dir, chat)
  }

  /** 파일 하나를 받아 둔다. 돌려준 ref를 첨부에 적어 보낸다 */
  add(raw: string, bytes: Buffer): ChatFileUp {
    if (!bytes.length) throw new WorkbenchError(400, t('빈 파일입니다', 'The file is empty'))
    if (bytes.length > CHAT_FILE_MAX) throw new WorkbenchError(413, t('파일은 하나에 50MB까지입니다', 'Files can be up to 50 MB each'))
    const id = crypto.randomBytes(8).toString('hex'), name = uploadName(raw), at = path.join(this.dir, NEW, id)
    fs.mkdirSync(at, { recursive: true, mode: 0o700 })
    fs.writeFileSync(path.join(at, name), bytes, { mode: 0o600 })
    this.sweep()
    return { ref: `upload:${id}/${name}`, name, bytes: bytes.length }
  }

  /** 올린 파일이 든 폴더: 그 대화의 것(chat이 있으면)이 먼저, 다음이 아직 보내지 않은 것 */
  private find(ref: string, chat?: string): { id: string; name: string; from: string } | undefined {
    const [, id = '', name = ''] = REF.exec(ref) ?? []
    const from = [...(chat ? [path.join(this.of(chat), id)] : []), path.join(this.dir, NEW, id)].find((d) => id && fs.existsSync(path.join(d, name)))
    return from ? { id, name, from } : undefined
  }

  /** 다시 보낼 때: 전에 올린 파일을 이 대화(없으면 새 대화)에 그대로 붙일 수 있는가 */
  has(ref: string, chat?: string): boolean {
    const f = ref.startsWith('upload:') ? this.find(ref, chat) : undefined
    if (!f) return false
    if (path.dirname(f.from) !== path.join(this.dir, NEW)) return true
    const st = fs.statSync(f.from, { throwIfNoEntry: false })
    return !!st && Date.now() - st.mtimeMs < UNSENT_REUSE_MS
  }

  /** 보내지 않고 하루가 지난 파일을 지운다. new/ 아래에 이 앱이 만든 폴더(올린 번호)만 보고, 대화의 폴더는 보지 않는다 */
  sweep(): void {
    const dir = path.join(this.dir, NEW)
    let ids: string[]
    try { ids = fs.readdirSync(dir) } catch { return } // 아직 올린 것이 없다
    for (const id of ids) {
      if (!/^[0-9a-f]{16}$/.test(id)) continue
      const at = path.join(dir, id)
      try {
        const st = fs.lstatSync(at)
        if (st.isDirectory() && Date.now() - st.mtimeMs > UNSENT_KEEP_MS) fs.rmSync(at, { recursive: true, force: true })
      } catch (e) { console.warn(`[agent-uploads] ${id}: 보내지 않은 파일을 지우지 못함`, e) } // 다음에 다시
    }
  }

  /** 올린 파일의 폴더를 그 대화의 것(own)으로 옮긴다 (이미 그 대화의 것이면 그대로) */
  private move(f: { id: string; from: string }, own: string): void {
    if (!fs.existsSync(f.from) || path.dirname(f.from) === own) return
    fs.mkdirSync(own, { recursive: true, mode: 0o700 })
    fs.renameSync(f.from, path.join(own, f.id))
  }

  /** 사용자가 대화에서 볼 그림: 댓글로 고른 영역 (12/28, 웹의 attachCrop.ts)과 입력란에 붙인 그림 (명세 186 PR 5). 없으면 undefined */
  crop(ref: string, chat?: string): string | undefined {
    const f = isShown(ref) ? this.find(ref, chat) : undefined
    return f && path.join(f.from, f.name)
  }

  /** 입력란에 붙인 그림을 그 대화에 남긴다 (명세 186 PR 5). 폴더 이름은 내용의 해시라 같은 그림은 한 벌이다. 보기 위한 것이라, 쓰지 못하면 막지 않고 이름만 남는다 */
  private pictures(chat: string, images: readonly ImageIn[]): string[] | undefined {
    try {
      return images.map((im) => {
        const bytes = Buffer.from(im.data, 'base64'), id = hashId(bytes), name = `picture.${im.type.slice('image/'.length)}`
        put(path.join(this.of(chat), id), name, bytes)
        return `upload:${id}/${name}`
      })
    } catch (e) { console.warn(`[agent-uploads] ${chat}: 붙인 그림을 남기지 못함`, e); return undefined }
  }

  /** 다른 컴퓨터의 대화를 이어 올 때: 백업에 있던 그 대화의 파일(from)을 새 대화의 것으로. 없거나 읽지 못하면 이름만 보인다 */
  bring(chat: string, from: string): void {
    try { if (fs.lstatSync(from, { throwIfNoEntry: false })?.isDirectory()) fs.cpSync(from, this.of(chat), { recursive: true, filter: (f) => !fs.lstatSync(f).isSymbolicLink() }) } catch (e) { console.warn(`[agent-uploads] ${chat}: 백업의 파일을 가져오지 못함`, e) }
  }

  /** 백업에 올릴 파일 (명세 186 PR 5): 이 대화의 것 가운데 BACKUP_FILE_MAX 이하. 없거나 더 크거나 읽지 못하면 undefined (그 파일만 빠지고 백업은 이어진다) */
  toBackup(ref: string, chat: string): StoredFile | undefined {
    const [, id = '', name = ''] = REF.exec(ref) ?? [], from = path.join(this.of(chat), id, name)
    try {
      const st = id ? fs.lstatSync(from, { throwIfNoEntry: false }) : undefined
      return st?.isFile() && st.size <= BACKUP_FILE_MAX ? { id, name, from } : undefined
    } catch (e) { console.warn(`[agent-uploads] ${chat}: 백업할 파일을 읽지 못함`, e); return undefined }
  }

  /** 영역 그림도 그 대화의 것으로. 보기 위한 것이라, 없으면 막지 않고 그림만 빼고 보낸다 */
  private takeCrop(chat: string, a: Attach): Attach {
    if (!a.crop) return a
    const { crop, ...rest } = a
    const f = this.crop(crop, chat) ? this.find(crop, chat) : undefined
    if (!f) return rest
    this.move(f, this.of(chat))
    return a
  }

  /** 보내는 말에 붙은 파일을 그 대화의 것으로 옮기고, 첨부와 이미 지은 글(prompt)의 ref를 에이전트가 읽을 경로로 바꾼다. 파일이 없으면 보내지 않는다 */
  take<T extends { attach?: Attach[]; images?: ImageIn[]; pics?: string[] }>(chat: string, m: T, prompt?: string): { m: T; prompt?: string } {
    const pics = m.images?.length ? this.pictures(chat, m.images) : undefined
    if (pics) m = { ...m, pics }
    if (m.attach?.some((a) => a.crop)) m = { ...m, attach: m.attach.map((a) => this.takeCrop(chat, a)) }
    if (!m.attach?.some((a) => a.kind === 'upload')) return { m, ...(prompt !== undefined && { prompt }) }
    const own = this.of(chat)
    const found = m.attach.map((a) => {
      if (a.kind !== 'upload') return undefined
      const f = this.find(a.ref, chat)
      if (!f) throw new WorkbenchError(404, t(`올린 파일 「${a.label}」을 찾을 수 없습니다. 첨부를 지우고 다시 붙여 주세요`, `The uploaded file "${a.label}" is missing. Remove it and attach it again`))
      return f
    })
    for (const f of found) if (f) this.move(f, own)
    const at = this.folder(chat)
    let text = prompt
    const attach = m.attach.map((a, i) => {
      const f = found[i]
      if (!f) return a
      const ref = path.join(at, f.id, f.name)
      text = text?.replaceAll(a.ref, () => ref) // 글로 넘기면 이름의 $$ · $&를 치환 문법으로 읽는다
      return { ...a, ref }
    })
    return { m: { ...m, attach }, ...(text !== undefined && { prompt: text }) }
  }

  /** 앱이 가진 파일 하나(피드백 그림, feedbackPictureCopies.ts)를 이 대화의 것으로 복사하고 에이전트가 읽을 경로를 답한다. 폴더 이름은 내용의 해시라, 같은 그림을 다시 보내도 한 벌이다 */
  keep(chat: string, name: string, file: string): string {
    const bytes = fs.readFileSync(file), id = hashId(bytes)
    put(path.join(this.of(chat), id), name, bytes)
    return path.join(this.folder(chat), id, name)
  }

  /**
   * 에이전트가 읽을 이 대화의 폴더. 올린 파일이 없어도 빈 폴더를 만들어 늘 같은 자리를 답한다: 벽은 에이전트를 열 때 정해지고 뒤에서 명령이 돌면
   * 다시 열지 않으므로, 첫 파일을 올린 뒤에야 답하면 그 파일이 벽 밖에 남는다 (12/27 피드백). 없거나 크기가 다른 사본은 원본에서 다시 만든다
   */
  folder(chat: string): string {
    const own = this.of(chat), to = this.place.make(chat)
    if (!to) { fs.mkdirSync(own, { recursive: true, mode: 0o700 }); return own }
    if (!fs.existsSync(own)) return to
    try {
      for (const id of fs.readdirSync(own)) for (const name of fs.readdirSync(path.join(own, id))) {
        const from = path.join(own, id, name), copy = path.join(to, id, name)
        if (fs.statSync(copy, { throwIfNoEntry: false })?.size === fs.statSync(from).size) continue
        fs.mkdirSync(path.dirname(copy), { recursive: true, mode: 0o700 })
        fs.copyFileSync(from, copy, fs.constants.COPYFILE_FICLONE)
      }
    } catch (e) { console.warn(`[agent-uploads] ${chat}: 사본을 만들지 못함`, e) } // 대화는 그대로 연다: 에이전트가 읽지 못하면 그렇게 말한다
    return to
  }

  /** 사용자가 대화를 지울 때: 그 대화의 원본과 사본. 올린 파일이 없어도 사본의 빈 폴더는 있다 */
  remove(chat: string): void {
    const own = this.of(chat)
    for (const d of [this.place.at(chat), own]) fs.rmSync(d, { recursive: true, force: true })
  }
}

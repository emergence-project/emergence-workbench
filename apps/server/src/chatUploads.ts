/**
 * 입력란에 올린 파일 (PDF · CSV 등, 12/26 피드백 「외부 파일 첨부」). 그 대화의 것이고, 연구 저장소와 참고 자료에는 넣지 않는다.
 * - 원본: <설정 폴더>/agent-uploads/<대화>/<올린 번호>/<이름>. 보내기 전에 올린 것은 new/ 아래에 두었다가, 보낼 때 그 대화의 폴더로 옮긴다 (take).
 * - 에이전트가 읽는 자리: 이 대화만의 임시 폴더에 둔 사본 (envFolders.ts ownTemp). 설정 폴더는 벽이 늘 닫으므로 그 안을 열지 않고 사본만 연다.
 *   Codex는 셸로만 읽어 파일 도구에만 여는 자리로는 모자라다. 임시 폴더가 비워지면(다시 켜기 등) 다음 차례에 원본에서 다시 만든다.
 * - 대화를 지우면 함께 지운다. 저절로 지우는 일은 없다.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { CHAT_FILE_MAX, type Attach, type ChatFileUp } from '@rw/core/contract/agentChats'
import { ownTemp, ownTempPath } from './envFolders.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 아직 보내지 않은 파일의 폴더. 대화 id는 날짜로 시작해 겹치지 않는다 */
const NEW = 'new'
/** 첨부의 ref: 보내기 전에는 upload:<번호>/<이름>, 보낸 뒤에는 에이전트가 읽는 절대 경로 (끝의 두 마디는 같다) */
const REF = /(?:^upload:|\/)([0-9a-f]{16})\/([^/.][^/]*)$/
const CHAT_ID = /^[\w-]+$/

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
    return { ref: `upload:${id}/${name}`, name, bytes: bytes.length }
  }

  /** 보내는 말에 붙은 파일을 그 대화의 것으로 옮기고, 첨부와 이미 지은 글(prompt)의 ref를 에이전트가 읽을 경로로 바꾼다. 파일이 없으면 보내지 않는다 */
  take<T extends { attach?: Attach[] }>(chat: string, m: T, prompt?: string): { m: T; prompt?: string } {
    if (!m.attach?.some((a) => a.kind === 'upload')) return { m, ...(prompt !== undefined && { prompt }) }
    const own = this.of(chat)
    const found = m.attach.map((a) => {
      if (a.kind !== 'upload') return undefined
      const [, id = '', name = ''] = REF.exec(a.ref) ?? []
      const from = [path.join(own, id), path.join(this.dir, NEW, id)].find((d) => id && fs.existsSync(path.join(d, name)))
      if (!from) throw new WorkbenchError(404, t(`올린 파일 「${a.label}」을 찾을 수 없습니다. 첨부를 지우고 다시 붙여 주세요`, `The uploaded file "${a.label}" is missing. Remove it and attach it again`))
      return { id, name, from }
    })
    for (const f of found) if (f && fs.existsSync(f.from) && path.dirname(f.from) !== own) { fs.mkdirSync(own, { recursive: true, mode: 0o700 }); fs.renameSync(f.from, path.join(own, f.id)) }
    const at = this.folder(chat) ?? own
    let text = prompt
    const attach = m.attach.map((a, i) => {
      const f = found[i]
      if (!f) return a
      const ref = path.join(at, f.id, f.name)
      text = text?.replaceAll(a.ref, ref)
      return { ...a, ref }
    })
    return { m: { ...m, attach }, ...(text !== undefined && { prompt: text }) }
  }

  /** 에이전트가 읽을 이 대화의 폴더 (올린 파일이 없으면 없음). 없거나 크기가 다른 사본은 원본에서 다시 만든다 */
  folder(chat: string): string | undefined {
    const own = this.of(chat)
    if (!fs.existsSync(own)) return undefined
    const to = this.place.make(chat)
    if (!to) return own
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

  /** 사용자가 대화를 지울 때: 그 대화의 원본과 사본 */
  remove(chat: string): void {
    const own = this.of(chat)
    if (!fs.existsSync(own)) return
    for (const d of [this.place.at(chat), own]) fs.rmSync(d, { recursive: true, force: true })
  }
}

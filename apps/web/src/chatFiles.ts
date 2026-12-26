import { CHAT_FILE_MAX, CHAT_FILES_MAX } from '@rw/core/contract/agentChats'
import { agentChatsApi, type Attach } from './api'
import { imageType } from './chatDrop'
import { fileSize } from './fileSize'
import { t } from './i18n'

/**
 * 입력란에 붙인 이 컴퓨터의 파일 (12/26 피드백 「외부 파일 첨부」): 붙일 때는 타일만 두고, 보낼 때 대화가 도는 컴퓨터로 올린다.
 * 붙였다 지운 파일이 서버에 남지 않게 하려는 것이다. 파일의 내용은 첨부(Attach) 옆에 이 화면이 열려 있는 동안만 들고 있다.
 */
const held = new WeakMap<Attach, File>()

/** 그림 카드로 붙이는 그림의 크기 한도 (에이전트에게 글과 함께 바로 보낸다). 더 큰 그림은 파일로 붙는다 */
export const IMAGE_MAX = 5 * 1024 * 1024
/** 그림 카드로 갈 것과 파일 타일로 갈 것 */
export function splitFiles(files: File[]): { pictures: File[]; others: File[] } {
  const picture = (f: File) => !!imageType(f) && f.size <= IMAGE_MAX
  return { pictures: files.filter(picture), others: files.filter((f) => !picture(f)) }
}

/** 타일의 윗줄: 종류(확장자)와 크기 */
export function fileKind(f: { name: string; size: number }): string {
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(f.name)?.[1]
  return `${ext ? ext.toUpperCase() : t('파일', 'File')} · ${fileSize(f.size)}`
}

const quoted = (names: string[]) => names.map((n) => t(`「${n}」`, `"${n}"`)).join(' · ')

/** 읽을 수 있는 파일인가. 끌어 놓은 폴더는 파일처럼 오지만 읽으면 실패한다 */
const readable = async (f: File) => { try { await f.slice(0, 1).arrayBuffer(); return true } catch { return false } }

/** 파일을 첨부로. 붙이지 못한 것이 있으면 그 까닭을 함께 준다. had = 이미 붙은 파일 수 */
export async function fileAttaches(files: File[], had: number): Promise<{ add: Attach[]; fail?: string }> {
  const why: string[] = [], ok: File[] = []
  const big = files.filter((f) => f.size > CHAT_FILE_MAX)
  if (big.length) why.push(t(`${quoted(big.map((f) => f.name))}: 파일은 하나에 50MB까지입니다`, `${quoted(big.map((f) => f.name))}: files can be up to 50 MB each`))
  const bad: string[] = []
  for (const f of files) if (!big.includes(f)) { if (f.size && await readable(f)) ok.push(f); else bad.push(f.name) }
  if (bad.length) why.push(t(`${quoted(bad)}: 폴더이거나 빈 파일이라 붙이지 않았습니다`, `${quoted(bad)}: a folder or an empty file, so not attached`))
  const room = Math.max(0, CHAT_FILES_MAX - had)
  if (ok.length > room) why.push(t(`파일은 한 번에 ${CHAT_FILES_MAX}개까지입니다. 나머지는 붙이지 않았습니다`, `Up to ${CHAT_FILES_MAX} files at a time. The rest were not attached`))
  const add = ok.slice(0, room).map((f) => {
    const a: Attach = { kind: 'upload', ref: `local:${crypto.randomUUID()}`, label: f.name.slice(0, 200), text: fileKind(f) }
    held.set(a, f)
    return a
  })
  return { add, ...(why.length && { fail: why.join(' / ') }) }
}

/** 올릴 곳: 이어 쓰는 대화의 id, 또는 새 대화를 이 컴퓨터에서 여는가 */
export interface UploadTo { chat?: string; here?: boolean }

/** 보내기 직전: 아직 올리지 않은 파일을 올리고 ref를 서버가 준 것으로 바꾼다 */
export const uploadFiles = (attach: Attach[], to: UploadTo = {}): Promise<Attach[]> => Promise.all(attach.map(async (a) => {
  const f = held.get(a)
  return f ? { ...a, ref: (await agentChatsApi.upload(f, to)).ref } : a
}))

/**
 * 방 사람 · 토론 참가자에게 갈 물음에 사용자가 붙인 것을 담는다 (12/29, 전에는 글만 가서 붙인 파일과 고른 글을 보지 못한 채 답했다).
 * 이들은 한 번 묻고 답하는 실행이라 파일 도구가 없거나(Claude) 저마다 다르다: 올린 파일은 글을 뽑아 그대로 넣어 모두 같은 것을 보게 한다.
 * 넣지 못한 것(그림 · 글이 아닌 파일)은 못 본다고 적어, 본 것처럼 답하지 않게 한다
 */
import fs from 'node:fs'
import type { Attach } from '@rw/core/contract/agentChats'
import { promptOf } from './agentPrompts.js'
import { pdfPages } from './pdfText.js'

/** 파일 하나 · 모두에서 넣는 글자 수. 토론은 단계마다 다시 보낸다 */
const FILE_MAX = 60_000
const ALL_MAX = 120_000

/** 올린 파일의 글 (max자까지). 글이 아니거나 읽지 못하면 undefined */
async function textOf(file: string, max: number): Promise<{ text: string; cut: boolean } | undefined> {
  try {
    if (/\.pdf$/i.test(file)) {
      const text = (await pdfPages(file)).map((p, i) => `[page ${i + 1}]\n${p}`).join('\n\n')
      return text.replace(/\[page \d+\]/g, '').trim() ? { text: text.slice(0, max), cut: text.length > max } : undefined
    }
    const fd = fs.openSync(file, 'r')
    try {
      // 한 글자는 UTF-8로 넷까지다
      const buf = Buffer.alloc(Math.min(fs.fstatSync(fd).size, max * 4)), n = fs.readSync(fd, buf, 0, buf.length, 0)
      if (buf.subarray(0, n).includes(0)) return undefined
      const text = new TextDecoder().decode(buf.subarray(0, n))
      // 글이 아닌 바이트(엑셀 · 사진 등)는 깨진 글자가 된다. 끝에서 잘린 한 글자는 봐준다
      if ((text.match(/\uFFFD/g)?.length ?? 0) > 1 + text.length / 100) return undefined
      return { text: text.slice(0, max), cut: text.length > max || fs.fstatSync(fd).size > n }
    } finally { fs.closeSync(fd) }
  } catch { return undefined }
}

/** 물음에 붙인 것을 담은 글. 올린 파일의 ref는 이미 읽을 수 있는 절대 경로다 (chatUploads.ts take) */
export async function askedText(q: string, m: { attach?: Attach[]; images?: unknown[] }): Promise<string> {
  const out = [promptOf(q, m.attach, { files: true })]
  let left = ALL_MAX
  for (const a of m.attach ?? []) {
    if (a.kind !== 'upload') continue
    const got = left > 0 ? await textOf(a.ref, Math.min(FILE_MAX, left)) : undefined
    if (!got) { out.push(`(The contents of the attached file "${a.label}" could not be included here. If you cannot open it, say so instead of guessing.)`); continue }
    left -= got.text.length
    out.push(`--- contents of ${a.label}${got.cut ? ' (cut: only the beginning)' : ''} ---\n${got.text}\n--- end of ${a.label} ---`)
  }
  if (m.images?.length) out.push(`(The user also attached ${m.images.length} image(s) that you cannot see here. If the answer depends on them, say so instead of guessing.)`)
  return out.join('\n\n')
}

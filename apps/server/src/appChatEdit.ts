// 앱 고치기 대화의 코드 · 글 파일을 크게 보기 창에서 바로 고친다 (12/27 피드백 「크게보기 창에서도 바로 편집」).
// 쓰는 곳은 그 대화의 작업 폴더뿐이다: 폴더를 치워 앱 저장소의 파일을 보이는 때에는 고치지 않는다 (도는 앱의 폴더일 수 있다).
// 고친 것은 커밋하지 않는다. 그 대화가 다음에 올리는 PR에 들어간다.
import fs from 'node:fs'
import path from 'node:path'
import { isProtected } from '@rw/core'
import type { RepoFile } from '@rw/core/contract/research'
import { appChatRoots, findAppChatFile } from './appChatFiles.js'
import { hashOf } from './fsutil.js'
import { t } from './i18n.js'
import { readProtectedList } from './protectedList.js'
import { plainText, refuse, savePlain } from './repoEdit.js'
import { WorkbenchError } from './workbench.js'

interface Editable { abs: string; file: string; raw: string }

/** 고칠 수 있는 파일이면 실제 자리와 지금 글. 아니면 까닭과 함께 던진다. base = 작업 폴더들이 있는 곳 */
async function editable(rid: string, base: string, asked: string, locked: () => readonly string[] | null): Promise<Editable> {
  // 앱 저장소를 주지 않는다: 작업 폴더에서만 찾는다. git이 빼는 것 · 비밀 · 폴더 밖은 여기서 「없음」이다
  const { root, found } = await findAppChatFile(appChatRoots(rid, base, undefined), asked)
  if (!root || found.status !== 'here') throw new WorkbenchError(404, t('이 대화의 작업 폴더에 없는 파일이라 고치지 않습니다', 'Not edited: the file is not in the work folder of this conversation'))
  const file = found.path
  if (found.kind !== 'text' && found.kind !== 'markdown') refuse(415, `글 파일만 고칩니다: ${file}`, `Only text files are edited here: ${file}`)
  // 링크로 .git이나 잠긴 글에 닿지 않게, 적힌 자리와 실제 자리가 같은 파일만 고친다
  const abs = fs.realpathSync.native(path.join(root, file))
  const real = path.relative(fs.realpathSync.native(root), abs).split(path.sep).join('/')
  if (real.normalize('NFC') !== file.normalize('NFC')) refuse(403, `링크는 여기서 고치지 않습니다: ${file}`, `Links are not edited here: ${file}`)
  // 잠긴 글은 앱 문서 화면이나 허락 카드로만 바뀐다. 목록을 읽지 못하면 막는 쪽으로 본다. 다른 앱의 대화(:own)에는 이 앱의 목록을 대지 않는다
  if (!rid.endsWith(':own')) {
    const paths = locked()
    if (!paths || isProtected(file, paths)) refuse(423, `잠긴 글은 여기서 고치지 않습니다: ${file}`, `Locked texts are not edited here: ${file}`)
  }
  return { abs, file, raw: plainText(abs) }
}

/** 고칠 수 있으면 화면에 준 글(text)의 해시 (저장할 때 baseHash). 아니거나 그새 파일이 바뀌었으면 undefined */
export async function appChatEditHash(rid: string, base: string, file: string, text: string, locked = () => readProtectedList()): Promise<string | undefined> {
  try { return (await editable(rid, base, file, locked)).raw === text ? hashOf(text) : undefined } catch { return undefined }
}

/** 글을 저장한다. 읽은 뒤 에이전트가 고쳤으면 쓰지 않는다(409) */
export async function writeAppChatText(rid: string, base: string, asked: string, text: string, baseHash: string, locked = () => readProtectedList()): Promise<RepoFile> {
  const at = await editable(rid, base, asked, locked)
  return savePlain(at, at.file, text, baseHash)
}

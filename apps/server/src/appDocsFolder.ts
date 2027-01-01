/**
 * 물음의 답을 받는 대화의 폴더에도 같은 줄을 적는다 (2027-01-02 피드백). 답은 앱의 PR로 main에 가므로, 합쳐지기 전에는 그 대화의 폴더에도 main에도 없다.
 * 에이전트가 번호나 문장을 짐작하지 않게, 어디에 적었는지 사실대로 알린다. 답이 main에 가지 못하면 그 줄을 도로 빼고 알린다. 고위험: 에이전트의 작업 폴더에 쓴다
 */
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { hasChange, mergeDoc } from '@rw/core'
import type { z } from 'zod'
import { messageOf, safeFile, type DocChats, type Job, type Note } from './appDocsJob.js'
import { moveIn, readIn, removeIn, writeIn } from './gitBox.js'
import { t } from './i18n.js'

interface Change { before: string; after: string }
const folderOf = (base: string, chat: string): string | null => (path.basename(chat) === chat && !chat.startsWith('.') ? path.join(base, chat) : null)
/** before → after로 바꾼 것이 글에 그대로 있는가: 도로 뺄 수 있으면 있는 것이다. 대화가 그 줄을 다르게 적었으면 아니다 */
export const holds = (f: Change, now: string) => !mergeDoc(f.after, f.before, now).missed.length

/** 폴더의 글에 바꾼 것을 넣는다. 이미 있으면 그대로 둔다. 그 글이 없거나 대화가 같은 자리를 고쳤으면 적지 않는다 (false) */
export async function putInFolder(dir: string, p: string, f: Change): Promise<boolean> {
  try {
    safeFile(dir, p)
    const now = readIn(dir, p)
    if (!now) return false
    const text = now.toString('utf8')
    if (holds(f, text)) return true
    const m = mergeDoc(f.before, f.after, text)
    if (m.missed.length) return false
    // 옆에 적어 자리를 바꾼다: 그사이 바로 가기로 바뀌어도 따라가 쓰지 않는다
    const tmp = `${p}.${randomUUID()}.tmp`
    try {
      await writeIn(dir, tmp, m.text)
      // 적는 사이 에이전트가 고쳤으면 덮지 않는다
      if (!readIn(dir, p)?.equals(now)) return false
      await moveIn(dir, dir, path.join(dir, tmp), safeFile(dir, p))
      return true
    } finally { await removeIn(dir, [tmp]) }
  } catch { return false }
}

const wherePut = (p: string, here: boolean) => (here
  ? t(`이 대화의 폴더에 있는 ${p}에도 이 줄이 들어 있습니다(앱이 적었으면 아직 커밋하지 않은 변경입니다). 앱이 같은 줄을 따로 PR로 main에 올립니다.`, `These lines are also in ${p} in the folder of this conversation (a change that is not committed yet, if the app wrote it). The app sends the same lines to main in its own pull request.`)
  : t(`앱이 이 줄을 따로 PR로 main에 올립니다. 이 대화의 폴더에는 적지 않았습니다. ${p}을(를) 고치거나 올릴 때 이 줄이 없으면 그대로 넣어 주세요. 다르게 적으면 main과 부딪힙니다.`, `The app sends these lines to main in its own pull request. It did not write them in the folder of this conversation. When you edit or submit ${p} and the lines are not there, put them in exactly as they are: other text conflicts with main.`))

/** 대화에 보낼 말. 답을 전하는 말이면 먼저 그 폴더에 적고, 줄이 어디에 있는지 붙인다. chat = 받는 대화. 새로 여는 대화면 아직 없다 */
export async function placedText(note: z.infer<typeof Note>, p: string, base: string, chat: string | null): Promise<string> {
  if (!note.put && !note.todo) return note.text
  const dir = chat && folderOf(base, chat)
  return `${note.text}\n${wherePut(p, !!note.put && !!dir && await putInFolder(dir, p, note.put))}`
}

interface Deps { chats?: () => DocChats | undefined; refresh?: () => Promise<unknown>; docs: { now(p: string): Promise<{ raw: string } | null> } }
/**
 * 답을 사용자가 버렸거나 main에 넣지 못했다: 전한 대화의 폴더에서 그 줄을 도로 빼고 대화마다 한 번 알린다. 빼지 못하면 그렇다고 알린다.
 * 그 대화의 PR로 이미 main에 들어간 답은 그대로 둔다. 다른 대화에 맡긴 PR은 아직 합쳐질 수 있어 빼지 않는다
 */
export async function takeBack(j: Job, base: string, d: Deps): Promise<void> {
  const gave = j.gave
  j.gave = []
  if (!gave.length || (j.chat && j.state !== 'told')) return
  await d.refresh?.().catch(() => undefined)
  const main = (await d.docs.now(j.path).catch(() => null))?.raw, outs = new Map<string, boolean>()
  for (const g of [...gave].reverse()) {
    if (main !== undefined && hasChange(g.before, g.after, main)) continue
    const dir = folderOf(base, g.chat), out = !!dir && await putInFolder(dir, j.path, { before: g.after, after: g.before })
    outs.set(g.chat, out && outs.get(g.chat) !== false)
  }
  for (const [chat, out] of outs) {
    const text = `${t(`앞서 전한 답이 main에 들어가지 않습니다. 사용자가 버렸거나, 그사이 main의 글이 바뀌었습니다: ${j.path}. 그 답으로 하던 일을 멈추고 사용자의 답을 기다려 주세요.`, `The answer sent earlier does not go to main: the user discarded it, or the doc on main changed meanwhile: ${j.path}. Stop the work that rests on it and wait for the user's answer.`)}\n${out
      ? t('이 대화의 폴더에 있는 그 글에는 그 답의 줄이 없습니다. 이미 커밋했으면 뺀 것도 커밋해 주세요.', 'The doc in the folder of this conversation does not have the lines of that answer. If you had committed them, commit the removal too.')
      : t('앱이 이 대화의 폴더에서 그 줄을 빼지 못했습니다. 그 글에 답의 줄이 있으면 답하기 전으로 되돌려 주세요.', 'The app could not take the lines out of the folder of this conversation. If the doc has the lines of the answer, put back what was there before it.')}`
    try { d.chats?.()?.send(chat, { text }) } catch (e) { console.warn(`앱 문서: 답이 main에 가지 못한 것을 대화에 알리지 못했습니다: ${messageOf(e)}`) }
  }
}

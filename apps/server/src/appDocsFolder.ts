/**
 * 물음의 답을 받는 대화의 폴더에도 같은 줄을 적는다 (2027-01-02 피드백). 답은 앱의 PR로 main에 가므로, 합쳐지기 전에는 그 대화의 폴더에도 main에도 없다.
 * 에이전트가 번호나 문장을 짐작하지 않게, 어디에 적었는지 사실대로 알린다. 답이 main에 가지 못하면 그 줄을 도로 빼고 알린다. 고위험: 에이전트의 작업 폴더에 쓴다
 */
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { hasChange, mergeDoc } from '@rw/core'
import type { z } from 'zod'
import { gapOf, messageOf, safeFile, STOP, type DocChats, type Job, type Note, type Store } from './appDocsJob.js'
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

type Stored = z.infer<typeof Store>
type Back = NonNullable<Stored['backs']>[number]
interface Deps { chats?: () => DocChats | undefined; refresh?: () => Promise<unknown>; docs: { now(p: string): Promise<{ raw: string; text: string } | null> } }
/** 답이 main에 가지 못하게 된 일: 전한 답을 뺄 것에 적어 둔다 (takeBack). 일을 지우는 저장에 함께 적는다. 다른 대화에 맡긴 PR은 아직 합쳐질 수 있어 적지 않는다 */
export function toTakeBack(store: Stored, j: Job, now: Date): void {
  if (j.gave.length && (!j.chat || j.state === 'told')) (store.backs ??= []).push({ path: j.path, gave: j.gave, since: now.toISOString(), looked: '' })
  j.gave = []
}
/** 지금 다시 볼 때인가: 처음에는 바로, 그 뒤는 적어도 1분에 한 번이고 PR을 볼 때처럼 사이를 벌린다 */
const dueBack = (b: Back, now: number) => !b.looked || now - Date.parse(b.looked) >= Math.max(60_000, gapOf(now - Date.parse(b.since)))
/**
 * 사용자가 버렸거나 main에 넣지 못한 답: 전한 대화의 폴더에서 그 줄을 도로 빼고 대화마다 한 번 알린다. 빼지 못하면 그렇다고 알린다.
 * 새 main을 읽은 뒤에만 한다: 그 대화의 PR로 이미 합친 답을 빼게 하면 합친 답이 지워진다. 읽지 못하면 아무것도 빼지 않고 다음에 다시 본다
 */
export async function takeBack(store: Stored, base: string, d: Deps, now: () => Date, save: () => void): Promise<void> {
  const due = (store.backs ?? []).filter((b) => dueBack(b, now().getTime())), chats = d.chats?.()
  if (!due.length || !chats) return
  for (const b of due) b.looked = now().toISOString()
  save()
  const fresh = await d.refresh?.().then(() => true, () => false) ?? false
  for (const b of due) {
    const cur = fresh ? await d.docs.now(b.path).catch(() => null) : null, old = now().getTime() - Date.parse(b.since) >= STOP
    if (!cur && !old) continue
    await tellBack(b, cur, base, chats)
    store.backs = store.backs?.filter((x) => x !== b); save()
  }
}
/** 답이 바꾼 앞의 줄 (`- Q2. 답 기다림`) */
const waitingIn = (g: Change): string[] => { const after = new Set(g.after.split('\n')); return g.before.split('\n').filter((l) => !after.has(l)) }
/** cur = 새 main의 글. null = 이레 동안 읽지 못했다: 빼지 않고 그렇다고만 알린다 */
async function tellBack(b: Back, cur: { raw: string; text: string } | null, base: string, chats: DocChats): Promise<void> {
  const outs = new Map<string, boolean>()
  for (const g of [...b.gave].reverse()) {
    // 이미 main에 있거나, 사용자가 같은 답을 다시 해 main에 가는 중이다
    if (cur && [cur.raw, cur.text].some((x) => hasChange(g.before, g.after, x))) continue
    // 그사이 그 물음에 다른 답을 했다: 새 답의 말이 이미 갔으니 멈추라고 하지 않는다. 옆 줄의 물음에 한 답은 세지 않는다
    if (cur && waitingIn(g).some((l) => cur.raw.split('\n').includes(l) && !cur.text.split('\n').includes(l))) continue
    const dir = cur && folderOf(base, g.chat), out = !!dir && await putInFolder(dir, b.path, { before: g.after, after: g.before })
    outs.set(g.chat, out && outs.get(g.chat) !== false)
  }
  for (const [chat, out] of outs) {
    const text = !cur ? t(`앞서 전한 답을 앱이 main에 올리지 않았습니다: ${b.path}. 그 답이 다른 PR로 main에 들어갔는지는 앱이 확인하지 못했고, 이 대화의 폴더는 그대로 두었습니다. main의 글을 보고, 답이 없으면 사용자에게 물어 주세요.`, `The app did not send the earlier answer to main: ${b.path}. It could not check whether another pull request put it there, and it left the folder of this conversation as it is. Look at the doc on main, and ask the user if the answer is not there.`) : `${t(`앞서 전한 답이 main에 들어가지 않습니다. 사용자가 버렸거나, 그사이 main의 글이 바뀌었습니다: ${b.path}. 그 답으로 하던 일을 멈추고 사용자의 답을 기다려 주세요.`, `The answer sent earlier does not go to main: the user discarded it, or the doc on main changed meanwhile: ${b.path}. Stop the work that rests on it and wait for the user's answer.`)}\n${out
      ? t('이 대화의 폴더에 있는 그 글에는 그 답의 줄이 없습니다. 이미 커밋했으면 뺀 것도 커밋해 주세요.', 'The doc in the folder of this conversation does not have the lines of that answer. If you had committed them, commit the removal too.')
      : t('앱이 이 대화의 폴더에서 그 줄을 빼지 못했습니다. 그 글에 답의 줄이 있으면 답하기 전으로 되돌려 주세요.', 'The app could not take the lines out of the folder of this conversation. If the doc has the lines of the answer, put back what was there before it.')}`
    try { chats.send(chat, { text }) } catch (e) { console.warn(`앱 문서: 답이 main에 가지 못한 것을 대화에 알리지 못했습니다: ${messageOf(e)}`) }
  }
}

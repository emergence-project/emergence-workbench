/**
 * 명세의 물음 · 배경 · 선택 · 답과 「아님」의 이유 · 다르게 정한 말의 원문을 개인 저장소에 둔다 (2026-12-31 사용자 결정): 공개 명세에는 정한 결과만 남는다 (core spec-talk.ts).
 * - 개인 저장소의 `spec-talks/status.yaml` 한 파일이고, 키는 「specs/<명세 파일 이름>#Q1」(목표는 goals/, 조건은 #C1, 판단은 #J1)이다. 개인 저장소가 없으면 이 컴퓨터의 설정 폴더에 둔다.
 * - 파일 이름이 status.yaml인 것은 두 컴퓨터의 고침을 맨 위 키마다 합치는 규칙(feedbackMerge.ts)을 그대로 쓰기 위해서다. 답은 목록에 더하기만 해, 같은 물음에 두 컴퓨터가 답해도 둘 다 남는다.
 * - 답했는지는 공개 명세가 정한다. 여기에는 원문만 있어, 이 파일을 고쳐도 승인이나 합치기의 판정은 달라지지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { z } from 'zod'
import { oneLineWords, openAsks, publicResult, unknownResults, waitLine, withTalk, type SpecQuestion, type TalkEntry } from '@rw/core'
import type { SpecAskBody, SpecAsked } from '@rw/core/contract/appDocs'
import { t } from './i18n.js'
import { publishPersonal } from './personalRepo.js'
import { rawAskError, unknownError } from './specAskGuard.js'
import { WorkbenchError } from './workbench.js'

const DIR = 'spec-talks', FILE = `${DIR}/status.yaml`
const Option = z.object({ name: z.string(), text: z.string().nullable(), pros: z.string().optional(), cons: z.string().optional(), effect: z.string().optional() })
const Entry = z.object({
  text: z.string(), by: z.string().optional(), background: z.string().optional(), multi: z.boolean().optional(), recommended: z.array(z.string()).optional(), options: z.array(Option),
  answers: z.array(z.object({ at: z.string(), day: z.string(), words: z.string(), n: z.number().optional() })),
})
type Entries = Record<string, TalkEntry>
/** 개인 저장소에 둘 사용자의 말 하나. text = 「아님」을 누른 조건이나 다르게 정한 판단의 글: 원문이 아직 없으면 이것으로 만든다. 물음의 답이면 없다. n = 같은 날 몇째인가 (TalkEntry) */
export interface Kept { id: string; words: string; text?: string | undefined; n?: number | undefined }

export interface SpecTalks {
  /** 공개 글에서 읽은 물음들에 원문을 채운다 */
  fill<T extends SpecQuestion>(file: string, questions: readonly T[]): SpecQuestion[]
  entry(file: string, id: string): TalkEntry | undefined
  /** by = 묻는 대화. 답하기 전의 물음은 물은 대화만 고친다 */
  ask(b: SpecAskBody, by?: string): SpecAsked
  /** 답 · 「아님」의 이유 · 다르게 정한 말의 원문을 더한다. 돌려준 함수는 그 말을 뺀다: 공개 명세에 적지 못했을 때 */
  answer(file: string, id: string, words: string, day: string, more?: Pick<Kept, 'text' | 'n'>): () => void
  /** 아직 올리지 못한 것을 올린다 */
  push(): Promise<void>
}

/** 앱이 main에 넣을 글 하나 (에이전트의 제안): 원문으로 새로 적은 물음이나 앱이 모르는 결과가 있으면 던진다 */
export function refuseRawChange(f: { path: string; before: string; after: string }, talks: Pick<SpecTalks, 'entry'>): void {
  const ids = openAsks(f.after, [f.before]), odd = unknownResults(f.after, [f.before], (id) => talks.entry(f.path, id))
  if (ids.length) throw rawAskError(`${f.path} ${ids.join(' · ')}`)
  if (odd.length) throw unknownError(`${f.path} ${odd.join(' · ')}`)
}

/** 사용자의 말의 원문을 먼저 적고 run(공개 글에 적기)을 한다. 공개 글에 적지 못하면 원문을 도로 뺀다 */
export async function keepWords<T>(talks: Pick<SpecTalks, 'answer'> | undefined, file: string, keep: readonly Kept[], day: string, run: () => Promise<T>): Promise<T> {
  const undo: (() => void)[] = []
  try {
    for (const k of keep) {
      if (!talks) throw new WorkbenchError(409, t('이 앱에는 명세의 토의를 둘 곳이 없습니다', 'This app has no place to keep spec discussions'))
      undo.push(talks.answer(file, k.id, k.words, day, k))
    }
    return await run()
  } catch (e) {
    // 도로 빼지 못해도 처음의 까닭을 알린다. 남은 원문은 공개 글에 답이 없어 보이지 않는다
    for (const f of undo) try { f() } catch (x) { console.warn(`명세의 토의에서 답을 도로 빼지 못했습니다: ${x instanceof Error ? x.message : String(x)}`) }
    throw e
  }
}

/** personal = 개인 저장소의 사본. publish는 시험이 바꾼다 */
export function specTalks(o: { configDir: string; personal?: string | undefined; publish?: ((root: string) => Promise<unknown>) | undefined; now?: () => Date; warn?: (m: string) => void }): SpecTalks {
  const root = o.personal ?? o.configDir, file = path.join(root, FILE), now = o.now ?? (() => new Date())
  const publish = o.publish ?? ((dir: string) => publishPersonal(dir, DIR, 'Update spec discussions'))
  const warn = o.warn ?? ((m: string) => console.warn(m))
  // 앱이 꺼진 사이 올리지 못한 것이 있을 수 있어 처음에는 올릴 것이 있다고 본다
  let unsent = !!o.personal, busy: Promise<void> | undefined, had: { stamp: string; all: Entries } | undefined
  // 보관함(archive/)으로 옮겨도 같은 열쇠다. 명세와 목표는 이름이 같아도 갈린다
  const keyOf = (p: string, id: string) => `${p.startsWith('.agents/goals/') ? 'goals' : 'specs'}/${path.posix.basename(p, '.md')}#${id}`

  const parse = (at: string): Entries => z.record(z.string(), Entry).parse(YAML.parse(fs.readFileSync(at, 'utf8')) ?? {})
  // 개인 저장소를 연결하기 전에 이 컴퓨터의 설정 폴더에 둔 원문: 개인 저장소에 없는 열쇠만 보인다. 다음에 적을 때 개인 저장소에도 들어가고, 이 파일은 고치지 않는다
  let local: Entries = {}
  const localFile = path.join(o.configDir, FILE)
  if (localFile !== file && fs.existsSync(localFile)) try { local = parse(localFile) } catch (e) { warn(`개인 저장소를 연결하기 전의 토의를 읽지 못했습니다: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`) }
  /** 읽지 못하면 던진다: 읽지 못한 파일에 덮어쓰지 않는다 */
  function read(): Entries {
    let st: fs.Stats
    try { st = fs.statSync(file) } catch { return local }
    const stamp = `${st.mtimeMs}:${st.size}:${st.ino}`
    if (had?.stamp !== stamp) had = { stamp, all: { ...local, ...parse(file) } }
    return had.all
  }
  let told = false
  const shown = (): Entries => {
    try { const all = read(); told = false; return all } catch (e) {
      if (!told) warn(`명세의 토의를 읽지 못했습니다: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`)
      told = true
      return {}
    }
  }
  function write(key: string, make: (was: TalkEntry | undefined) => TalkEntry): void {
    let all: Entries
    try { all = read() } catch { throw new WorkbenchError(409, t('명세의 토의를 둔 파일을 읽지 못해 적지 않았습니다. 개인 저장소의 spec-talks/status.yaml을 확인해 주세요', 'Nothing was written, because the file with the spec discussions cannot be read. Check spec-talks/status.yaml in your personal repository')) }
    const next = { ...all, [key]: make(all[key]) }
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(`${file}.tmp`, YAML.stringify(next, { lineWidth: 0 }), { mode: 0o600 })
    fs.renameSync(`${file}.tmp`, file)
    had = undefined
    if (o.personal) { unsent = true; void push() }
  }
  function push(): Promise<void> {
    if (busy) return busy
    if (!unsent || !o.personal || !fs.existsSync(file)) return Promise.resolve()
    unsent = false
    busy = Promise.resolve(publish(o.personal)).then(() => undefined, (e: unknown) => { unsent = true; warn(`명세의 토의를 개인 저장소에 올리지 못했습니다. 다시 해 봅니다: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`) }).finally(() => { busy = undefined })
    return busy
  }

  return {
    push,
    entry: (p, id) => { const all = shown(), key = keyOf(p, id); return Object.hasOwn(all, key) ? all[key] : undefined },
    fill: (p, questions) => {
      if (!questions.some((q) => q.talk)) return [...questions]
      const all = shown()
      return questions.map((q) => {
        const key = keyOf(p, q.id ?? ''), talk = q.talk && Object.hasOwn(all, key) ? all[key] : undefined
        return q.talk && !talk && !q.answer ? { ...q, background: t('이 물음의 글이 이 컴퓨터에 없습니다. 개인 저장소를 받은 뒤에 보입니다. 명세의 이름을 바꿨으면 맡은 대화에 「앞의 이름에서 물음을 이어 달라」고 말해 주세요.', 'The text of this question is not on this computer. It appears after the personal repository is pulled. If the spec was renamed, ask the conversation that holds it to carry the question over from the old name.') } : withTalk(q, talk)
      })
    },
    ask(b, by) {
      const line = (s: string | undefined) => (s === undefined ? undefined : oneLineWords(s)), question = b.question
      if (b.moved_from) {
        const old = shown()[keyOf(b.moved_from, b.id)]
        if (question || !old) throw new WorkbenchError(400, question ? t('moved_from을 적으면 question은 적지 않습니다', 'Leave out question when you send moved_from') : t(`앞의 이름에 ${b.id}의 원문이 없습니다: ${b.moved_from}`, `${b.moved_from} has no text for ${b.id}`))
        // 앞의 이름의 것도 둔다: 합치기 전의 main과 다른 브랜치가 아직 그 이름으로 읽는다. 다시 부르면 그사이의 답을 더한다
        write(keyOf(b.path, b.id), (was) => {
          if (was && was.text !== old.text) throw new WorkbenchError(409, t(`새 이름의 ${b.id}은 다른 물음입니다`, `${b.id} of the new name is another question`))
          return { ...old, answers: [...old.answers, ...(was?.answers ?? []).filter((a) => !old.answers.some((x) => x.at === a.at && x.words === a.words))] }
        })
        const last = [...old.answers].sort((x, y) => (x.at < y.at ? -1 : 1)).at(-1)
        return { line: last ? `- ${b.id}. ${publicResult(old, last.words)} (${last.day})` : waitLine(b.id), shared: !!o.personal }
      }
      if (!question) throw new WorkbenchError(400, t('question을 적으세요', 'Send question'))
      write(keyOf(b.path, b.id), (was) => {
        if (was?.answers.length) throw new WorkbenchError(409, t(`이미 답한 물음입니다: ${b.id}. 새 번호로 물으세요`, `${b.id} is already answered. Ask with a new number`))
        if (was && was.by !== by) throw new WorkbenchError(409, t(`다른 대화가 이미 쓴 번호입니다: ${b.id}. 새 번호로 물으세요`, `Another conversation already uses ${b.id}. Ask with a new number`))
        return {
          text: oneLineWords(question), ...(by && { by }),...(b.background && { background: b.background.trim() }), ...(b.multi && { multi: true }), ...(b.recommended?.length && { recommended: b.recommended.map(oneLineWords) }),
          options: (b.options ?? []).map((x) => { const pros = line(x.pros), cons = line(x.cons), effect = line(x.effect); return { name: oneLineWords(x.name), text: line(x.text) ?? null, ...(pros && { pros }), ...(cons && { cons }), ...(effect && { effect }) } }),
          answers: [],
        }
      })
      return { line: waitLine(b.id), shared: !!o.personal }
    },
    answer(p, id, words, day, { text, n } = {}) {
      const key = keyOf(p, id), at = now().toISOString(), mine = { at, day, words, ...(n && n > 1 && { n }) }
      write(key, (had) => {
        const was = had ?? (text === undefined ? undefined : { text, options: [], answers: [] })
        if (!was) throw new WorkbenchError(409, t('이 물음의 글이 이 컴퓨터에 없어 답을 적지 않았습니다', 'The text of this question is not on this computer, so the answer was not written'))
        return { ...was, answers: [...was.answers, mine] }
      })
      return () => write(key, (was) => ({ ...was!, answers: was!.answers.filter((a) => a.at !== at || a.words !== words) }))
    },
  }
}

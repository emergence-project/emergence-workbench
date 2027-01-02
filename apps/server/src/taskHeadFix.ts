/**
 * 머리말 오류로 읽기 전용이 된 작업 파일을 에이전트가 Edit으로 고치는 길 (2027-01-02). 판정만 하고 파일은 쓰지 않는다 (agentResearchWrite.ts가 부른다).
 * 앱은 여전히 그 파일에 쓰지 않는다 (명세 105, 2026-12-18 결정). 그래서 전에는 형식이 깨진 파일을 고칠 길이 없었다.
 * 여는 조건: 옛 형식의 파일이고, 지금 글이 마지막 커밋 그대로이며, Edit 한 번의 결과가 정상 머리말이고, 본문의 바이트와 사용자가 정한 값이 그대로다.
 * 형식 2는 열지 않는다: 주장 안에 에이전트의 글과 사용자의 판정이 섞여 있고, 그 파일은 도구로만 쓴다 (docs/agent-delegated-work.md §5).
 */
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { frontMatter } from '@rw/core'
import YAML from 'yaml'
import { t } from './i18n.js'
import { committed } from './restorableDelete.js'
import { inspectTask, TASK_ID, type TaskDiagnostic } from './taskValidation.js'

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)

/** 저장소 기준 경로가 작업 파일인가 (workbench/tasks/<id>.md) */
export const isTaskFile = (rel: string): boolean => {
  const m = /^workbench\/tasks\/([^/]+)\.md$/.exec(rel)
  return !!m && TASK_ID.test(m[1]!)
}

/** 에이전트가 보고로 스스로 둘 수 있는 상태. done · paused · stopped는 사용자의 판단이다 */
const AGENT_STATES = ['working', 'proposed', 'result']
/** 사용자만 정하는 칸: 새로 넣지도, 바꾸지도, 빼지도 못한다 */
const USER_KEYS = ['end-condition', 'answers', 'judged'] as const
/** 사용자가 맡길 때 적는 칸: 위와 같다. 다만 없거나 빈 title · task는 필수 칸이라 채울 수 있다 */
const ASKED_KEYS = ['title', 'task', 'avoid', 'priority'] as const

/** 깨진 머리말에서 값을 가려 읽지 못했다 */
const UNREAD = Symbol('unread')
/** 맨 위 칸 하나의 줄들(줄 끝까지 적힌 그대로). 깨진 YAML에서는 풀어 읽은 값을 믿지 못해 글로 찾는다 */
function blocks(yaml: string, key: string): string[] {
  const head = new RegExp(`^(["']?)${key}\\1\\s*:(?:\\s|$)`), found: string[][] = []
  let open = false
  for (const line of yaml.split(/(?<=\n)/)) {
    if (head.test(line)) { found.push([line]); open = true }
    else if (open && (!line.trim() || /^[\s#-]/.test(line))) found.at(-1)!.push(line)
    else open = false
  }
  return found.map((b) => b.join(''))
}

/**
 * 따옴표 없는 콜론으로 깨진 칸의 값: 적힌 글을 따옴표로 감쌌을 때 YAML이 읽는 글이다 (줄 끝의 빈칸은 빼고, 이어 쓴 줄은 빈칸 하나로 잇는다).
 * 목록 · 묶음이나 빈 줄 · 주석이 섞인 글은 가려 읽지 못한다
 */
function written(block: string): string | typeof UNREAD {
  const text = block.slice(block.indexOf(':') + 1).trimEnd()
  return /^\s*(?:[-[{&*!|>])|\n\s*(?:\n|[#-])/.test(text) ? UNREAD : text.split('\n').map((l) => l.trim()).filter(Boolean).join(' ')
}

/** 머리말의 값 읽기. 머리말이 통째로 풀리면 그 값, 아니면 칸마다 따로 푼다 */
function reader(yaml: string): (key: string) => unknown {
  const parse = (text: string): Rec | undefined => {
    try { const d = YAML.parseDocument(text, { prettyErrors: false }), v: unknown = d.errors.length ? undefined : d.toJSON(); return isRec(v) ? v : undefined } catch { return undefined }
  }
  const whole = parse(yaml)
  return (key) => {
    if (whole) return whole[key]
    const all = blocks(yaml, key)
    if (all.length !== 1) return all.length ? UNREAD : undefined
    const one = parse(all[0]!)
    return one ? one[key] : written(all[0]!)
  }
}

/** 다른 칸 안에 든 사용자의 것: 사람의 확인(check.human)과 다음 지시를 시작하거나 뺀 표시 */
const human = (v: unknown) => (isRec(v) ? v.human : undefined)
const chosen = (v: unknown) => (Array.isArray(v) ? v.filter((x) => isRec(x) && (x.started !== undefined || x.dropped !== undefined)) : [])

/** 거절: reason = 사용자에게 보일 까닭, message = 에이전트에게 돌려줄 까닭(영어) */
export interface HeadRefusal { reason: string; message: string }
const no = (ko: string, en: string): HeadRefusal => ({ reason: t(ko, en), message: en })

/** 읽기 전용이라 거절하는 답에 붙이는 고치는 길. 모르는 형식에는 붙이지 않는다 */
export const headFixHint = (errors: readonly TaskDiagnostic[]): string[] => (errors.some((d) => d.code === 'format') ? [] : [
  t('옛 형식 작업이면 앱 안 프로젝트 대화의 에이전트가 Edit 한 번으로 머리말만 고칠 수 있습니다. 본문과 사용자가 정한 값은 바꾸지 못합니다.', 'For an old-format task, an agent in a project conversation of the app can repair the front matter alone with one Edit call. The body and the values the user set cannot change.'),
])

const HOW ='Use one Edit call whose result is already a valid front matter.'

/**
 * 파일 글 before를 after로 바꾸는 것이 머리말 고치기인가. 맞으면 undefined, 아니면 까닭.
 * 이미 읽을 수 있는 파일이면 'valid': 부른 쪽이 전처럼 막는다.
 */
export function headFixRefusal(file: string, before: string, after: string): HeadRefusal | 'valid' | undefined {
  const was = inspectTask(file, before)
  if (!was.diagnostics.length) return 'valid'
  const old = frontMatter(before), read = reader(old?.yaml ?? '')
  const format = read('format')
  if (format !== undefined && format !== 1) {
    return format === 2
      ? no('형식 2 작업은 직접 고치지 않습니다', 'this is a format 2 task, which is never edited directly. Tell the user what is broken.')
      : no('앱이 모르는 작업 형식입니다', 'this app does not know the task format, so the file stays closed. Tell the user.')
  }
  // 어디까지가 머리말인지 모르면 본문이 그대로인지도 모른다
  // (닫는 ---가 없거나, 본문의 ---까지를 머리말로 읽었거나, 머리말이 칸과 값이 아니다)
  if (old ? /^#{2,6} /m.test(old.yaml) || !(was.front || was.diagnostics.every((d) => d.code === 'yaml')) : before.startsWith('---')) {
    return no('머리말이 어디서 끝나는지 알 수 없습니다', 'the app cannot tell where the front matter ends and the body starts. Tell the user.')
  }
  const now = inspectTask(file, after), next = frontMatter(after)
  if (now.diagnostics.length || !next || !now.front) {
    return no('고친 뒤에도 머리말에 오류가 있습니다', `the front matter would still have errors. ${HOW}\n${now.diagnostics.map((d) => `- line ${d.line}: ${d.message}`).join('\n')}`)
  }
  // 머리말이 없던 파일은 글 전체가 본문이다. 머리말과 본문 사이의 빈 줄 하나는 더해도 된다
  if (next.body !== (old?.body ?? before) && (old || next.body !== `\n${before}`)) {
    return no('본문이 바뀝니다', 'the body would change. Change only the front matter and keep every byte of the body.')
  }
  const data = now.front
  if (data.format !== format) return no('형식 칸은 바꾸지 않습니다', 'do not add or change the format field.')
  // 줄 나눔 · 빈칸 · 빈 값까지 정확히 같아야 한다
  const keeps = (key: string, a: unknown, b: unknown) => (a !== UNREAD && isDeepStrictEqual(a, b) ? undefined
    : no(`사용자가 정하는 값은 바꾸지 않습니다: ${key}`, `${key} is the user's to set: do not add, change or remove it${a === UNREAD ? ' (the app cannot read its present value)' : ''}. If it is what is broken, tell the user.`))
  for (const key of USER_KEYS) { const bad = keeps(key, read(key), data[key]); if (bad) return bad }
  for (const key of ASKED_KEYS) {
    const a = read(key)
    if ((key === 'title' || key === 'task') && (a === undefined || a === null || (typeof a === 'string' && !a.trim()))) continue
    const bad = keeps(key, a, data[key]); if (bad) return bad
  }
  const state = read('state'), told = typeof state === 'string' ? state : blocks(old?.yaml ?? '', 'state').join('\n')
  if (data.state !== state && (!AGENT_STATES.includes(String(data.state)) || /\b(?:done|paused|stopped)\b/i.test(told))) {
    return no(`사용자가 정하는 상태입니다: ${String(data.state)}`, `state can only become ${AGENT_STATES.join(', ')}, and a state the user set (done, paused, stopped) stays. The user closes, pauses or drops a task.`)
  }
  // 읽지 못한 칸에 사용자의 표시가 있었을 수 있으면 막는다
  const part = (key: 'check' | 'next', marks: RegExp, pick: (v: unknown) => unknown) => {
    const a = read(key), lost = a === UNREAD || typeof a === 'string'
    return keeps(key === 'check' ? 'check.human' : 'next (started, dropped)', lost && marks.test(blocks(old?.yaml ?? '', key).join('\n')) ? UNREAD : pick(a), pick(data[key]))
  }
  return part('check', /\bhuman\b/, human) ?? part('next', /\b(?:started|dropped)\b/, chosen)
}

/** 작업 파일(저장소 기준 rel)에 쓰기 도구를 부를 때의 판정. 허락이면 undefined, 정상 작업이거나 읽을 수 없는 파일이면 'valid' */
export function judgeHeadFix(repo: string, rel: string, tool: string, input: Rec): HeadRefusal | 'valid' | undefined {
  const file = path.join(repo, rel)
  let bytes: Buffer
  try { if (!fs.lstatSync(file).isFile()) return 'valid'; bytes = fs.readFileSync(file) } catch { return 'valid' }
  const before = bytes.toString('utf8')
  if (!inspectTask(rel, before).diagnostics.length) return 'valid'
  // Edit이 글을 다시 적으며 바꿀 수 있는 것(줄 끝 · BOM · 깨진 글자)은 결과를 미리 알 수 없다
  if (/^\uFEFF|\r/.test(before) || !Buffer.from(before, 'utf8').equals(bytes)) return no('줄 끝이 CRLF이거나 BOM이 있거나 UTF-8이 아닌 파일입니다', 'the file has CRLF line endings or a BOM, or is not UTF-8, so the app cannot promise the body stays the same. Tell the user.')
  const { old_string: from, new_string: to } = input
  if (tool !== 'Edit' || typeof from !== 'string' || typeof to !== 'string' || !from || !to || input.replace_all === true || input.replace_all === 'true') {
    return no('Edit 한 번으로 머리말만 고칠 수 있습니다', `only the front matter can be repaired, with the Edit tool (old_string and new_string not empty, no replace_all). ${HOW}`)
  }
  // 정확히 한 곳에서 찾을 때만: 그 밖에는 Edit이 비슷한 글을 찾아 고치므로 결과를 모른다
  const at = before.indexOf(from)
  if (at < 0 || before.indexOf(from, at + 1) >= 0) return no('바꿀 글을 정확히 한 곳에서 찾지 못했습니다', 'old_string must match the file exactly and only once. Read the file again and copy the text as it is.')
  const bad = headFixRefusal(rel, before, before.slice(0, at) + to + before.slice(at + from.length))
  if (bad) return bad
  // git이 앞의 글을 되돌릴 수 있을 때만: 사본을 되살리는 길은 workbench/에 닫혀 있다 (agentWriteCopies.ts)
  return committed(repo, rel) ? undefined : no('마지막 커밋과 다른 파일입니다. 먼저 커밋해야 합니다', 'the file is not in git exactly as it is now (never committed, ignored, or changed since the last commit), so git could not bring it back. Commit the file as it is first, then repeat this edit; if you cannot commit it, tell the user.')
}

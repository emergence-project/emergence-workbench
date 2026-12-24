/**
 * 에이전트가 글로만 답하는 일 (명세 133 PR 5): 말로 맡긴 고침(words) · 직접 고친 잠긴 글의 여파(impact) · 승인하기 전의 견줌(compare).
 * 대화가 고친 글을 도구로 내는 길은 없다. 그래서 「읽기만」으로 연 앱 고치기 대화에 물어 마지막 글을 읽는다. 「읽기만」은 지금의 판정(agentPolicy.ts)이
 * 이미 파일 고치기를 거절하므로 허락 판정은 바뀌지 않는다. 고친 글은 바뀌는 덩어리만 받아(SEARCH/REPLACE) 앱이 넣는다: 다른 줄은 바이트까지 그대로다.
 * 낸 글은 이 컴퓨터에만 둔다. 사용자가 「승인」을 누르기 전에는 파일도 PR도 생기지 않는다 (appDocsWrite.ts approveWords)
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { applyPatches, docHunks, docWay, privateIn, readPatches, sameCompared, specApproval, withBody } from '@rw/core'
import { APP_RID } from '@rw/core/contract/agentChats'
import { AppDocCheck, type AppDocCheckBody } from '@rw/core/contract/appDocs'
import { z } from 'zod'
import { LIVE } from './agentChatsStored.js'
import type { AppDocsReader, DocNow } from './appDocs.js'
import { sha256 } from './appDocsApproval.js'
import { COMPARED_TITLE } from './appDocsJob.js'
import type { AppDocsWriter, DocChats } from './appDocsWrite.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const Row = AppDocCheck.extend({ /** 견준 초안이 있는 곳과 견준 글의 커밋 · 글 */ from: z.string().nullable(), commit: z.string(), text: z.string(), /** 실패한 견줌을 앱이 다시 한 번 수 */ tries: z.number().default(0) })
type Row = z.infer<typeof Row>
const Store = z.object({ rows: z.array(Row) })
/** 답의 끝: 이 줄이 없으면 답이 잘렸거나 끝나지 않았다 (대화 기록은 한 글을 8천 자까지 적는다) */
const END = 'END OF ANSWER'
const KEEP = 40
/** 견주는 대화를 저절로 한 번에 하나만 연다 */
const AUTO_AT_ONCE = 1
/** 실패한 견줌을 앱이 다시 하는 수와 그 사이의 쉼. 그 뒤에는 사용자가 누를 때만 한다 */
const RETRIES = 2, PAUSE = 10 * 60_000
/** 다른 컴퓨터가 올린 견줌의 PR이 있으면 이만큼 뒤에 다시 본다: 합치면 main이 바뀌어 바로 안다 */
const OTHERS = 60 * 60_000

const RULES = (last: string) => `Work read-only: do not change any file, do not open a pull request, and do not ask the user anything. Answer in one final message in the user's language, at most 6000 characters, and end it with the line "${END}"${last}.`
const wordsPrompt = (p: string, said: string) => `The user wants to change the document ${p} of this repository. What the user said, between the lines:
-----
${said}
-----
Read the document, the files that point to it and .agents/decisions.md. Then answer with the change as text: the app applies it after the user approves it.
${RULES('')}
For each place that changes, write exactly this form (first the path line, then the block). The SEARCH part is copied exactly from the file, is as short as possible and occurs once in the file. Include other documents (.md) only when they would become wrong. Do not touch the front matter approval or the 승인 section.
FILE: <path>
<<<<<<< SEARCH
exact old lines
=======
new lines
>>>>>>> REPLACE
After the blocks write the line "IMPACT:" and then, in short plain sentences, what this change affects: the documents changed along with it and the decisions it conflicts with. Write that there is none when there is none.`
const impactPrompt = (p: string, diff: string) => `The user is editing the locked document ${p} of this repository and has not saved it. The change:
${diff}
Read the document, the files that point to it and .agents/decisions.md. Tell the user what this change affects: other documents that must change with it, and decisions it conflicts with. Write the line "IMPACT:" and then short plain sentences. Write that there is none when there is none.
${RULES('')}`
const comparePrompt = (p: string, commit: string) => `Check the spec ${p} before the user approves it (text at commit ${commit || 'of the draft'}). The user reads only the section 「내가 읽을 것」 and approves only that. You did not write this spec.
Read the whole spec. Compare the section 「내가 읽을 것」 with the rest of the text: is anything the user must know missing from it or different from it (what changes, decisions, risks, high-risk or protected files, what the user must check)?
${RULES(' after the result line')}
The result line is exactly one of these: "RESULT: 맞음" when nothing is missing or different, or "RESULT: 빠짐 — <what is missing or different, one short sentence>".`

export interface CheckDeps {
  docs: Pick<AppDocsReader, 'now' | 'list' | 'prsOn' | 'stamp'>
  writer: Pick<AppDocsWriter, 'compared' | 'approveWords'>
  configDir: string
  chats: () => DocChats | undefined
  changed?: () => void
  now?: () => Date
}

export function appDocsChecker(d: CheckDeps) {
  const file = path.join(d.configDir, 'app-docs-checks.json'), now = d.now ?? (() => new Date())
  let store: z.infer<typeof Store>
  try { store = Store.parse(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch { store = { rows: [] } }
  const save = () => {
    // 도는 일은 지우지 않는다
    const old = store.rows.filter((r) => r.state !== 'running').slice(0, -KEEP)
    store.rows = store.rows.filter((r) => !old.includes(r))
    fs.mkdirSync(d.configDir, { recursive: true })
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(store), { mode: 0o600 })
    fs.renameSync(`${file}.tmp`, file)
    d.changed?.()
  }
  const wire = ({ from: _f, commit: _c, text: _t, tries: _n, ...r }: Row): AppDocCheck => r
  const ask = (o: Pick<Row, 'kind' | 'path'> & Partial<Row>, prompt: string, title: string): Row => {
    const chats = d.chats()
    if (!chats) throw new WorkbenchError(404, t('에이전트 대화를 쓸 수 없습니다', 'Agent conversations are not available'))
    const r: Row = { id: crypto.randomUUID(), state: 'running', chat: null, at: now().toISOString(), words: null, hash: null, files: [], impact: null, error: null, from: null, commit: '', text: '', tries: 0, ...o }
    r.chat = chats.create({ rid: APP_RID, text: prompt, title: title.slice(0, 120), write: 'read' }).id
    store.rows.push(r)
    save()
    return r
  }
  const need = async (p: string): Promise<DocNow> => {
    const cur = await d.docs.now(p)
    if (!cur) throw new WorkbenchError(404, t('앱 문서에 없는 글입니다', 'Not in the app documents'))
    if (docWay(p, { tab: cur.tab, chars: cur.text.length, spec: cur.doc?.spec ?? null }).way === 'read') throw new WorkbenchError(403, t('읽기만 하는 글입니다', 'This doc is read-only'))
    return cur
  }

  const compareAsk = (r: Pick<Row, 'path' | 'from' | 'commit' | 'text' | 'tries'>): Row => {
    const { path: p, from, commit, text, tries } = r, name = path.posix.basename(p, '.md')
    return ask({ kind: 'compare', path: p, from, commit, text, tries }, comparePrompt(from ? `${p} (draft; read this text)\n-----\n${text}\n-----\n` : p, commit), t(`승인 전 견줌: ${name}`, `Check before approval: ${name}`))
  }
  /** 견준 결과를 글에 적는다. 견주는 사이 글이 바뀌었으면 적지 않는다: 새 글로 다시 견준다. 적지 못하면 실패로 남겨 다른 명세가 이어진다 */
  async function record(r: Row): Promise<void> {
    try {
      const cur = await d.docs.now(r.path, r.from ?? undefined)
      if (cur && sameCompared(r.text, cur.text) && !specApproval(cur.text).approved) await d.writer.compared(r.path, r.from ?? undefined, r.commit, r.text, r.impact ?? '')
    } catch (e) { return fail(r, t(`견준 결과를 글에 적지 못했습니다: ${e instanceof Error ? e.message : String(e)}`, `The result could not be written in the doc: ${e instanceof Error ? e.message : String(e)}`)) }
    r.state = 'done'; r.error = null
    save()
  }
  /** 실패한 견줌을 다시: 답을 받았으면 적기만 다시 하고, 아니면 새 대화에 묻는다 */
  async function again(r: Row, tries: number): Promise<Row> {
    if (r.impact !== null) { r.tries = tries; r.at = now().toISOString(); await record(r); return r }
    const next = compareAsk({ ...r, tries })
    store.rows = store.rows.filter((x) => x !== r); save()
    return next
  }
  const compareRow = (p: string, text: string) => store.rows.filter((r) => r.kind === 'compare' && r.path === p && sameCompared(r.text, text)).at(-1)
  /** 사용자가 견줌을 다시 시켰다 */
  async function compareNow(p: string, from: string | undefined): Promise<AppDocCheck> {
    const cur = await d.docs.now(p, from), s = cur?.doc?.spec
    if (!cur?.commit || s?.kind !== 'spec' || !s.asks || s.gaps.length) throw new WorkbenchError(409, t('견줄 수 있는 글이 아닙니다', 'This doc cannot be compared now'))
    const r = compareRow(p, cur.text)
    if (r?.state === 'running') return wire(r)
    if (r?.state === 'failed') return wire(await again(r, 0))
    const next = compareAsk({ path: p, from: from ?? null, commit: cur.commit, text: cur.text, tries: 0 })
    store.rows = store.rows.filter((x) => x !== r); save()
    return wire(next)
  }

  async function start(b: AppDocCheckBody): Promise<AppDocCheck> {
    if (b.kind === 'compare') return compareNow(b.path, b.from)
    const cur = await need(b.path), name = path.posix.basename(b.path, '.md')
    if (b.kind === 'words') {
      const bad = privateIn(b.words)
      if (bad) throw new WorkbenchError(400, t(`공개 저장소에 올리지 않는 글이 있습니다: ${bad}`, `Some text must not go to the public repository: ${bad}`))
      return wire(ask({ kind: 'words', path: b.path, words: b.words, text: cur.text }, wordsPrompt(b.path, b.words), t(`고칠 글 만들기: ${name}`, `Draft a change: ${name}`)))
    }
    if (sha256(cur.text) !== b.hash) throw new WorkbenchError(409, t('그새 글이 바뀌었습니다. 저장하면 바뀐 글을 보입니다', 'The doc changed meanwhile. Saving shows the new text'))
    const next = withBody(cur.text, b.body), diff = docHunks(cur.text, next).map((h) => [`@@ line ${h.at + 1}`, ...h.del.map((l) => `- ${l}`), ...h.add.map((l) => `+ ${l}`)].join('\n')).join('\n')
    return wire(ask({ kind: 'impact', path: b.path, hash: sha256(next), text: cur.text }, impactPrompt(b.path, diff.slice(0, 40_000)), t(`여파 물어보기: ${name}`, `Ask about the impact: ${name}`)))
  }

  /** 끝난 대화의 마지막 글. 아직 도는 중이면 undefined */
  function answerOf(r: Row): string | null | undefined {
    let chat: ReturnType<DocChats['get']>
    try { const c = d.chats()?.get(r.chat ?? ''); if (!c) return undefined; chat = c } catch { return null }
    if (LIVE.has(chat.state)) return undefined
    const texts = chat.items.flatMap((x) => (x.kind === 'text' ? [x.text] : []))
    // 나눠 말했을 수 있다: 마지막 사용자 말 뒤의 글을 모두 잇는다
    return texts.length ? texts.join('\n') : chat.state === 'idle' ? undefined : null
  }
  const fail = (r: Row, why: string) => { r.state = 'failed'; r.error = why.slice(0, 1000); if (r.kind === 'compare') r.at = now().toISOString(); save() }

  async function read(r: Row): Promise<void> {
    const said = answerOf(r)
    if (said === undefined) return
    if (said === null) return fail(r, t('에이전트가 답을 마치지 못했습니다', 'The agent did not finish its answer'))
    const at = said.lastIndexOf(END)
    if (at < 0) return fail(r, t('에이전트의 답이 끝까지 오지 않았습니다. 바꿀 것을 나누어 말해 보세요', 'The answer did not arrive in full. Try to ask for smaller changes'))
    const answer = said.slice(0, at)
    if (r.kind === 'compare') {
      const m = [...answer.matchAll(/^[ \t*`]*RESULT:[ \t]*(맞음|빠짐)(.*)$/gm)].at(-1)
      if (!m) return fail(r, t('견준 결과를 읽지 못했습니다', 'The result of the check could not be read'))
      r.impact = `${m[1]}${m[2]!.replace(/[*`"]+\s*$/, '')}`.trim()
      return record(r)
    }
    const impact = answer.split(/^[ \t*#]*IMPACT:[ \t*]*/m).slice(1).join('\n').trim()
    r.impact = impact || t('적지 않음', 'Not stated')
    if (r.kind === 'words') {
      const patches = readPatches(answer)
      if (!patches.length) return fail(r, impact || t('바꿀 곳을 내지 않았습니다', 'The agent proposed no change'))
      const files: Row['files'] = []
      for (const p of [...new Set([r.path, ...patches.map((x) => x.path)])]) {
        const list = patches.filter((x) => x.path === p)
        if (!list.length) return fail(r, t('고치려던 글에는 바꿀 곳을 내지 않았습니다', 'The agent proposed no change for this doc'))
        // 함께 고치는 글도 앱 문서에 있고 고칠 수 있는 글이어야 한다
        const cur = await need(p).catch((e: Error) => e)
        if (cur instanceof Error) return fail(r, `${p}: ${cur.message}`)
        if (p === r.path && cur.text !== r.text) return fail(r, t('만드는 사이 글이 바뀌었습니다. 다시 맡기세요', 'The doc changed meanwhile. Ask again'))
        try { files.push({ path: p, before: cur.text, after: applyPatches(cur.text, list) }) } catch (e) { return fail(r, t(`바꿀 곳을 글에서 찾지 못했습니다 (${p}): ${(e as Error).message}`, `The place to change was not found (${p}): ${(e as Error).message}`)) }
      }
      r.files = files
    }
    r.state = 'done'
    save()
  }

  /** 승인을 청한 명세 가운데 견주지 않았거나 견준 뒤 바뀐 것. 같은 글을 두 번 견주지 않는다. 바뀐 것이 없어도 다시 볼 때를 준다 (없으면 Infinity) */
  async function compareNext(): Promise<number> {
    let wake = Infinity
    if (store.rows.filter((r) => r.kind === 'compare' && r.state === 'running').length >= AUTO_AT_ONCE) return wake
    const list = await d.docs.list()
    // 초안은 앱 안 대화의 것만: 결과를 적을 곳이 그 대화의 글이다
    const rows = [...list.docs.map((x) => ({ path: x.path, spec: x.spec, from: undefined })), ...list.drafts.flatMap((x) => { const s = x.sources.find((y) => y.kind === 'chat'); return s && x.trusted ? [{ path: x.path, spec: x.spec, from: s.id }] : [] })]
    for (const x of rows) {
      if (!x.spec || x.spec.kind !== 'spec' || !x.spec.asks || x.spec.gaps.length || (x.spec.compare && !x.spec.compare.stale)) continue
      const cur = await d.docs.now(x.path, x.from)
      if (!cur?.commit) continue
      const had = compareRow(x.path, cur.text)
      if (had) {
        // 답이 있는데 맞는 견줌 줄이 글에 없다: 적는 중이 아니면 그 일이 치워진 것이라 적기만 다시 한다
        const lost = had.state === 'done' && had.impact !== null
        if (lost && list.writes.some((w) => w.path === x.path && w.from === x.from && w.did.includes('compare') && w.state !== 'merged' && w.state !== 'changed')) { wake = Math.min(wake, now().getTime() + PAUSE); continue }
        if ((had.state !== 'failed' && !lost) || had.tries >= RETRIES) continue
        const at = Date.parse(had.at) + PAUSE
        if (now().getTime() < at) { wake = Math.min(wake, at); continue }
        await again(had, had.tries + 1)
        return wake
      }
      // 다른 컴퓨터의 앱이 견준 결과를 이미 올렸다
      if ((await d.docs.prsOn(x.path)).some((p) => p.title.endsWith(COMPARED_TITLE))) { wake = Math.min(wake, now().getTime() + OTHERS); continue }
      compareAsk({ path: x.path, from: x.from ?? null, commit: cur.commit, text: cur.text, tries: 0 })
      return wake
    }
    return wake
  }
  let looked = '', wakeAt = Infinity
  /** 글이나 견줌이 바뀌었거나 다시 볼 때가 됐을 때만 목록을 만든다: 할 일이 없는 앱은 GitHub를 부르지 않는다 */
  async function compareIfChanged(): Promise<void> {
    const key = JSON.stringify([await d.docs.stamp(), ...store.rows.filter((r) => r.kind === 'compare').map((r) => [r.id, r.state, r.tries])])
    if (key === looked && now().getTime() < wakeAt) return
    wakeAt = await compareNext(); looked = key
  }
  let running: Promise<void> | undefined
  const collect = () => (running ??= (async () => { for (const r of store.rows.filter((x) => x.state === 'running')) await read(r).catch((e: unknown) => console.warn(`앱 문서: 에이전트의 답을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`)) })().finally(() => { running = undefined }))
  return {
    start, collect,
    tick: async () => { await collect(); await compareIfChanged() },
    rows: () => store.rows.map(wire),
    /** 사용자가 결과를 승인했다 */
    async approve(id: string) {
      const r = store.rows.find((x) => x.id === id && x.kind === 'words' && x.state === 'done')
      if (!r) throw new WorkbenchError(404, t('승인할 고친 글을 찾지 못했습니다', 'The proposed text was not found'))
      const out = await d.writer.approveWords(r.words ?? '', r.files)
      if (out.write) { store.rows = store.rows.filter((x) => x !== r); save() }
      return out
    },
    drop(id: string) { store.rows = store.rows.filter((x) => x.id !== id || x.kind === 'compare'); save() },
  }
}

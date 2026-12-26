/**
 * 에이전트가 폴더 · 사이트를 청하는 카드 (명세 138 PR 2): env_request는 카드만 연다. 사용자만 화면에서 답한다 (routes/agentCentral.ts).
 * - 기다리지 않는다: 카드를 연 에이전트는 다른 일을 이어 가고, 답은 새 말로 간다. 폴더의 벽은 에이전트를 다시 열 때 서므로 답과 함께 다시 연다.
 * - 더할 수 있는지는 envFolders.ts checkFolder 하나가 정한다. 청할 때와 답할 때 모두 본다: 그사이 링크로 바뀌었을 수 있다.
 * - 「이 대화만」은 그 대화의 own에 두고 「늘 허락한 것」에 함께 보인다. 사용자가 거기서 빼면 다음 차례부터 막힌다. 거절한 것은 대화에 적어 두고 다시 청하면 카드 없이 거절한다.
 */
import crypto from 'node:crypto'
import { autoOf, envOf, type ChatEnv } from '@rw/core'
import type { Chat } from '@rw/core/contract/agentChats'
import type { EnvAnswerBody, EnvAskBody, EnvAsked, EnvCard, EnvWant } from '@rw/core/contract/envAsk'
import { foldersAt } from './envFolders.js'
import { SITES_MAX, type EnvNet } from '@rw/core/contract/envFolders'
import { LIVE, now, wireOf, type Session, type Stored } from './agentChatsBase.js'
import { OPEN_CARDS_MAX } from './agentFeedbackCard.js'
import { within } from './agentPlaces.js'
import { ownComputer } from './agentSandbox.js'
import { TopicCardChats } from './agentTopicCard.js'
import { realAt, type AddedFolder } from './envFolderParts.js'
import { listedFor, siteListed, siteOf } from './envNet.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 환경의 설정을 읽고 고치는 것 (routes/envFolders.ts envDeps) */
export interface EnvDeps {
  net(env: ChatEnv): EnvNet | undefined
  /** 더할 수 있는 폴더면 실제 자리, 아니면 까닭과 함께 던진다 */
  check(path: string, access: AddedFolder['access'], env: ChatEnv): Promise<AddedFolder>
  addFolder(env: ChatEnv, f: AddedFolder): void
  addSite(env: ChatEnv, host: string): void
  /** 격리에 막힌 일 하나를 센다 (envBlocked.ts) */
  blocked(env: ChatEnv, program: string, place: string): void
}

const cardsOf = (c: Stored): EnvCard[] => c.packed ? [] : c.items.filter((x): x is EnvCard => x.kind === 'env')
const touching = (a: string, b: string) => within(a, b) || within(b, a)
/** 이 대화에서 거절한 것인가: 같은 사이트, 또는 그 폴더와 그 안 · 그것을 품은 폴더. 읽기를 거절했으면 수정도 거절이다 */
const refusedOf = (c: Stored, want: EnvWant, place: string): boolean => (c.refused ?? []).some((r) => want === 'site' || r.want === 'site' ? r.want === want && r.place === place : (r.want === 'read' || want === 'write') && touching(r.place, place))
const AGAIN = 'The user already refused this in this conversation. Do not ask again; continue without it.'

/** 에이전트에게 전하는 답 */
export function envNote(it: EnvCard): string {
  const what = it.want === 'site' ? `connecting to ${it.place}` : `${it.want === 'read' ? 'reading' : 'reading and editing'} the folder ${it.place}`
  if (it.answer === 'denied') return `[Automatic message from the app] The user refused ${what}. Do not ask for it again or look for another way. Continue without it.`
  return `[Automatic message from the app] The user allowed ${what} ${it.answer === 'chat' ? 'in this conversation only' : 'in every conversation of this environment'}. Continue the work that waited for it. If it is still refused, a background command keeps this conversation from reopening. Do not retry: the app tells you when it is open.`
}
const shown = (it: EnvCard) => {
  const what = it.want === 'site' ? t('사이트', 'Site') : it.want === 'read' ? t('폴더 읽기', 'Read folder') : t('폴더 읽기와 수정', 'Read and edit folder')
  return `${it.answer === 'denied' ? t('거절함', 'Refused') : it.answer === 'chat' ? t('이 대화만 허락함', 'Allowed in this conversation') : t('환경에 추가함', 'Added to the environment')} · ${what} · ${it.place}`
}

export abstract class EnvAskChats extends TopicCardChats {
  /** env_request: 카드를 연다. 열 것이 없으면 까닭을 돌려준다 */
  async envAsk(id: string, b: EnvAskBody): Promise<EnvAsked> {
    const c = this.must(id), d = this.deps.env, env = envOf(c.rid)
    if (!d || c.machine || c.archived || c.handedTo || c.asked) throw new WorkbenchError(409, t('이 대화에서는 폴더나 사이트를 청할 수 없습니다', 'This conversation cannot ask for folders or sites'))
    const got = b.want === 'site' ? this.siteFor(c, d, b.place) : await this.folderFor(c, d, b.place, b.want)
    if ('say' in got) return got
    const place = got.place, open = cardsOf(c).filter((x) => !x.answer), dup = open.find((x) => x.want === b.want && x.place === place)
    const wait = 'Go on with work that does not need it, or end your turn; the app sends you the answer. Do not wait, poll or try the place meanwhile.'
    if (dup) return { card: dup.id, say: `Already asked: the card for ${place} still waits for the user. ${wait}` }
    if (open.length >= OPEN_CARDS_MAX) return { say: `Not asked: ${open.length} cards already wait for the user. Wait for those answers first.` }
    const card: EnvCard = { kind: 'env', at: now(), id: crypto.randomBytes(6).toString('hex'), want: b.want, place, why: b.why }
    c.items.push(card)
    this.touch(c)
    return { card: card.id, say: `Asked: a card for ${place} is open in this conversation. ${wait}` }
  }

  /** 중앙의 도구는 대화 id를 모른다: 지금의 중앙 대화 */
  async envAskCentral(b: EnvAskBody): Promise<EnvAsked> {
    const c = this.central()
    if (!c) throw new WorkbenchError(404, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.envAsk(c.id, b)
  }

  private siteFor(c: Stored, d: EnvDeps, raw: string): EnvAsked | { place: string } {
    // 격리된 Codex 대화: 접속이 열 때 정해져 앞의 허락 카드가 없다 (envNet.ts openNet)
    const host = siteOf(raw), codex = this.sessions.get(c.id)?.codexNet !== undefined, had = d.net(envOf(c.rid)), net = codex ? listedFor(!!this.workOf(c), had) : had
    if (!host || ownComputer(host)) return { say: 'Not asked: give one public host name such as example.org. This computer cannot be opened (use the workbench MCP tools for app data). For a device on the local network just connect once; the app asks the user itself.' }
    if (codex && !autoOf(c).web) return { say: 'Not asked: Web is off in this conversation, so no site can be opened. If you need one, tell the user which site and why, and that Web must be turned on.' }
    if (!net || net.all) return { say: `No need to ask: this environment has no site list. Connect to ${host} from the command; if the user must allow it, the app shows a card by itself.` }
    if (siteListed(net, host) || c.own?.sites.includes(host)) return { say: `${host} is already allowed. Just connect.` }
    return refusedOf(c, 'site', host) ? { say: AGAIN } : { place: host }
  }

  private async folderFor(c: Stored, d: EnvDeps, raw: string, want: 'read' | 'write'): Promise<EnvAsked | { place: string }> {
    if (!this.sessions.get(c.id)?.folders) return { say: 'Not asked: this conversation has no folder list. Use the folder directly; the app asks the user when it must.' }
    if (want === 'write' && c.write === 'read') return { say: 'Not asked: this conversation is read-only, so it cannot edit a folder. Ask with want "read" if reading is enough.' }
    const said = realAt(raw.trim())
    if (refusedOf(c, want, said)) return { say: AGAIN }
    let f: AddedFolder
    try { f = await d.check(raw, want, envOf(c.rid)) } catch (e) {
      if (!(e instanceof WorkbenchError)) throw e
      return { say: `Not asked, because this folder cannot be opened: ${e.message}. Do not try another way to reach it.` }
    }
    if (refusedOf(c, want, f.path)) return { say: AGAIN }
    const has = this.foldersOf(c), cwd = realAt(c.worktree ?? this.deps.project(c.rid).repo)
    // 「읽기와 수정」 폴더 안의 「읽기」 폴더는 카드로도 열리지 않는다 (envFolders.ts wallFor)
    const held = want === 'write' && !within(f.path, cwd) ? has?.read.find((r) => within(f.path, r) && has.write.some((w) => r !== w && within(r, w))) : undefined
    if (held) return { say: `Not asked: ${f.path} is read only because the Read folder ${held} is inside a read-and-edit folder. A card cannot change that; only the user can, in Settings › Agents › Environments. Tell the user if you need to edit it.` }
    if ([cwd, ...(has?.write ?? []), ...(want === 'read' ? [...(has?.read ?? []), ...(has && foldersAt(has, cwd).more || [])] : [])].some((x) => within(f.path, x))) return { say: `${f.path} is already open for ${want === 'read' ? 'reading' : 'editing'}. If it was just added, it opens from your next turn.` }
    return { place: f.path }
  }

  /** 사용자가 카드에 답한다 (화면의 길만) */
  async envAnswer(id: string, b: EnvAnswerBody): Promise<Chat> {
    const find = () => {
      const c = this.must(id), it = cardsOf(c).find((x) => x.id === b.card)
      if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 카드입니다', 'This card was already answered or does not exist'))
      if (c.archived) throw new WorkbenchError(409, t('보관한 대화입니다. 꺼낸 뒤 답하세요', 'This conversation is archived. Restore it, then answer'))
      return { c, it }
    }
    let { c, it } = find()
    const d = this.deps.env, env = envOf(c.rid)
    if (!d) throw new WorkbenchError(409, t('환경 설정을 읽지 못했습니다', 'The environment settings could not be read'))
    let f: AddedFolder | undefined
    if (b.answer !== 'denied' && it.want !== 'site') {
      f = await d.check(it.place, it.want, env)
      ;({ c, it } = find()) // 폴더를 훑는 사이에 다른 창에서 답했을 수 있다
      if (f.path !== it.place) throw new WorkbenchError(409, t('카드를 연 뒤 폴더가 다른 곳을 가리키게 바뀌었습니다. 거절한 뒤 에이전트에게 다시 청하게 하세요', 'The folder now points to another place. Refuse this card and have the agent ask again'))
    }
    // 되돌릴 값은 기다림이 모두 끝난 뒤에 잡는다: 그사이 바뀐 것을 옛 값으로 덮지 않게
    const was = { own: c.own, refused: c.refused }, own = c.own ?? { folders: [], sites: [] }
    if (b.answer === 'denied') c.refused = [...(c.refused ?? []), { want: it.want, place: it.place }]
    else if (b.answer === 'always') { if (f) d.addFolder(env, f); else d.addSite(env, it.place) }
    else if (f) { const x = f; c.own = { ...own, folders: [...own.folders.filter((o) => o.path !== x.path), x] } }
    else {
      if (own.sites.length >= SITES_MAX) throw new WorkbenchError(409, t(`이 대화에서 허락한 사이트가 ${SITES_MAX}개라 더 허락할 수 없습니다. 「늘 허락한 것」에서 제거한 뒤 다시 누르세요`, `This conversation already has ${SITES_MAX} allowed sites. Remove some from its always-allowed list, then try again`))
      c.own = { ...own, sites: [...new Set([...own.sites, it.place])] }
    }
    it.answer = b.answer
    it.answeredAt = now()
    // 사이트도 다시 연 에이전트에서 쓴다: 앞서 막힌 접속을 에이전트가 기억하고 있을 수 있다
    const s = this.sessions.get(id)
    const granted = s?.granted
    if (s && b.answer !== 'denied') { s.stale = true; s.granted = [...(granted ?? []), { want: it.want, place: it.place }] }
    this.touch(c)
    // 멈춘 대화는 거절로 깨우지 않는다. 다시 청하면 그때 거절한다
    if (b.answer === 'denied' && !LIVE.has(c.state) && c.state !== 'idle') return wireOf(c)
    // 말을 보내지 못하면 답하지 않은 카드로 되돌린다: 다시 누를 수 있다
    try { return this.send(id, { text: shown(it), app: true, typed: true }, envNote(it)) } catch (e) {
      delete it.answer; delete it.answeredAt
      Object.assign(c, was)
      if (s) s.granted = granted ?? []
      this.touch(c)
      throw e
    }
  }

  /** 뒤에서 도는 명령 때문에 늦게 닫힌 에이전트: 그동안 허락한 것이 아직 열려 있으면 말 하나로 다시 연다. 이미 다른 말로 다시 열렸거나 멈춘 대화는 부르지 않는다 (agentChatsRun.ts) */
  protected override afterClose(c: Stored, s: Session): void {
    super.afterClose(c, s)
    if (this.closing || c.state !== 'idle' || c.archived || c.handedTo || c.machine) return
    const has = this.foldersOf(c), net = this.deps.env?.net(envOf(c.rid))
    const open = [...new Set((s.granted ?? []).filter((x) => x.want === 'site' ? !!c.own?.sites.includes(x.place) || siteListed(net, x.place)
      : [...(has?.write ?? []), ...(x.want === 'read' ? has?.read ?? [] : [])].some((d) => within(x.place, d))).map((x) => x.place))]
    if (!open.length) return
    // 보내지 못하면 그대로 둔다: 폴더는 다음 지시에 열린다
    try { this.send(c.id, { text: t(`이제 열렸습니다 · ${open.join(' · ')}`, `Open now · ${open.join(' · ')}`), app: true }, `[Automatic message from the app] The background command ended and this conversation was reopened. Now open: ${open.join(', ')}. Continue the work that waited for it; if nothing waits, end your turn.`) } catch { /* 다음 지시 때 열린다 */ }
  }
}

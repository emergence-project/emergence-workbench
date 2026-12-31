// 대화와 환경의 폴더 (명세 138): 대화가 읽고 쓰는 폴더를 정하고, 폴더가 바뀌면 열어 둔 에이전트를 다시 연다. 벽은 envFolders.ts가 세운다
import { autoOf, hasPath } from '@rw/core'
import { CENTRAL_RID, type ChatItem, type CommitFilesBody, type FilesCommitted, type Unboxed } from '@rw/core/contract/agentChats'
import path from 'node:path'
import { pathOf, posix } from './agentPolicy.js'
import { t } from './i18n.js'
import { AgentChatsBase, now, ownLabels, type Session, type Stored } from './agentChatsBase.js'
import { within } from './agentPlaces.js'
import { ANSWER_MS } from './agentReviewers.js'
import { defaultConfigDir } from './appKey.js'
import { personalReadable } from './appWorktree.js'
import { envOf, type ChatEnv } from '@rw/core'
import { realAt, type AddedFolder } from './envFolderParts.js'
import { commitInBox } from './codexCommit.js'
import { openNet, type OpenNet } from './envNet.js'
import { lockedGuides } from './guideLocks.js'
import { readProtectedList } from './protectedList.js'
import { WorkbenchError } from './workbench.js'
import { foldersLost, holdsWall, sameAccess, wallBrief, type ChatFolders, type Wall } from './envFolders.js'

/** Codex 대화의 격리가 걸렸거나 풀렸다: 그 세션의 접속과 벽을 적는다. 풀렸으면 폴더 목록도 듣지 않는다 (codexBox.ts) */
export function codexSession(s: Session, net: OpenNet, on: boolean, wall: Wall | undefined): void {
  s.codexNet = on ? JSON.stringify(net) : undefined
  s.codexWall = wall
  if (!on) delete s.folders
}
/** 격리된 Codex의 고치기는 허락을 거치지 않는다: 고친 파일의 이름 (저장소 안일 때). 앱 고치기는 차례 끝의 git이 찾는다 */
export function codexEdited(repo: string, tool: string, input: Record<string, unknown>): string | undefined {
  const rel = tool === 'Edit' || tool === 'Write' ? posix(path.relative(repo, path.resolve(repo, pathOf(input)))) : ''
  return rel && !rel.startsWith('../') ? rel : undefined
}

export abstract class AgentChatsFolders extends AgentChatsBase {
  /** 검토 하나의 답을 기다리는 때 (시험은 줄인다). agentChatsRun.ts의 review가 쓴다 */
  reviewMs = ANSWER_MS
  /** 한 번에 부른 검토가 모두 끝남 (주 대화에 한 줄, agentTalk.ts) */
  protected reviewsDone(_c: Stored, _reviews: readonly Extract<ChatItem, { kind: 'review' }>[]): void { /* 위 층이 채운다 */ }

  /** 이 대화의 환경이 정한 폴더 (명세 138). 앱 개발 대화가 피드백을 맡았으면 그 그림과 개인 저장소의 공개용 자리도 파일 도구로 읽는다 (셸은 닫힌 채). 바깥 자리를 고칠 수 있는지(lent)도 함께 */
  protected foldersOf(c: Stored): (ChatFolders & { lent: boolean }) | undefined {
    const f = this.deps.folders?.(c, { mine: this.ownFolders([c]), all: this.ownFolders() }), app = this.workOf(c), s = this.sessions.get(c.id)
    // 에이전트를 열 때 격리를 만들기 전에 처음 부른다: 그때의 잠금을 적어 두고 wallMoved가 견준다
    if (s) s.locked ??= this.locksOf(c, f)
    if (!f) return undefined
    return { ...f, read: [...f.read, ...this.uploadsOf(c).map(realAt)].sort(), files: [...new Set([...f.files, ...this.feedbackPlaces(c).map(realAt)])], lent: !!app && !app.profile?.id && !!this.deps.lent?.().length, ...(app && !app.profile?.id && { kept: readProtectedList() }) }
  }
  /** 이 대화에 올린 파일의 사본 (chatUploads.ts): 이 대화에만, 읽기로. 올린 것이 없어도 넣는다 (첫 파일에 벽이 달라지지 않게) */
  protected uploadsOf(c: Stored): string[] { return this.deps.uploads ? [this.deps.uploads.folder(c.id)] : [] }
  /** 이 대화의 격리가 쓰기를 막을 잠긴 지침 (guideLocks.ts): 작업 폴더와 추가한 「읽기와 수정」 폴더 */
  private locksOf(c: Stored, f: ChatFolders | undefined): string { return this.workOf(c) ? '' : [this.cwdOf(c), ...(f?.write ?? [])].flatMap(lockedGuides).join('\n') }
  /** 「이 대화만」 허락한 폴더 (agentEnvAsk.ts) */
  ownFolders(of: Iterable<Stored> = this.chats.values()): AddedFolder[] { return [...of].flatMap((c) => c.archived ? [] : c.own?.folders ?? []) }
  /** 피드백을 맡은 앱 개발 대화가 묻지 않고 읽는 곳: 피드백 폴더(그림)와 개인 저장소의 공개용 자리 (personalReadable) */
  protected feedbackPlaces(c: Stored): string[] { const app = this.workOf(c); return app && c.feedback ? [...(this.deps.feedback ? [this.deps.feedback.dir] : []), ...personalReadable(app.personal)] : [] }
  /** 벽이 사용자가 정한 것과 다르게 서면 대화에 한 번 알린다: 「읽기」로 낮춘 폴더, 벽이 남지 않는 작업 폴더 */
  protected wallNotes(c: Stored, cwd: string, f: ChatFolders): void {
    const notes = [...(f.lowered ?? []).map((x) => `${x.path}: ${x.why}`), ...(holdsWall(cwd) ? [t('이 대화의 작업 폴더가 홈이나 디스크 전체라, 폴더 밖 읽기를 막는 벽이 없습니다. 더 안쪽 폴더를 프로젝트로 쓰세요', "This conversation's work folder is the whole home folder or disk, so nothing keeps it from reading other folders. Use a folder further inside as the project")] : [])]
    for (const text of notes) if (!c.items.some((x) => x.kind === 'error' && x.text === text)) this.push(c, { kind: 'error', at: now(), text })
  }
  /** 세션이 열렸다: 격리되었는지와 격리하지 못한 까닭, 마지막 격리 안내를 적는다 */
  protected sessionOpened(c: Stored, e: { id: string; box?: string; unboxed?: Unboxed }, isolated: boolean): void {
    if (c.isolated !== isolated || c.unboxed !== e.unboxed) { c.isolated = isolated; if (e.unboxed) c.unboxed = e.unboxed; else delete c.unboxed; this.touch(c) }
    c.sessionId = e.id
    delete c.opening // 이제 다시 켜지면 이 세션으로 이어 간다
    if (e.box) c.box = e.box; else delete c.box
    delete c.resumeAt
    this.write(c)
  }
  /** 격리된 Codex 대화가 열 접속 (envNet.ts openNet): 환경의 네트워크 · 「웹 보기」 · 「이 대화만」 허락한 사이트 */
  protected openNetOf(c: Stored): OpenNet { return openNet({ app: !!this.workOf(c), web: autoOf(c).web, net: this.deps.env?.net(envOf(c.rid)), own: c.own?.sites ?? [] }) }
  /** 열어 둔 에이전트의 벽이 지금 환경의 폴더와 같은가. 벽을 세우지 않은 에이전트는 늘 같다고 본다. 닫기로 한 에이전트(stale)는 다르다고 본다. 뒤에서 명령이 돌면 끝난 뒤로 미룬다: 다시 열면 그 계산이 끊긴다 */
  protected sameFolders(c: Stored, s: Session): boolean { return !this.wallMoved(c, s) || this.jobsRun(c) }
  /** 환경이 바뀌어 에이전트를 다시 열어야 하는가. Codex의 접속은 열 때 정해져, 그것이 바뀌어도 다시 연다 */
  protected wallMoved(c: Stored, s: Session): boolean {
    if (s.codexNet !== undefined && s.codexNet !== JSON.stringify(this.openNetOf(c))) return true
    // 잠긴 지침은 벽이 없는 격리(리눅스)에서도 견준다. 격리가 없으면 명령마다 다시 읽어 다시 열 것이 없다
    const now = (s.folders || c.isolated) && this.foldersOf(c)
    if (c.isolated && s.locked !== undefined && s.locked !== this.locksOf(c, now || undefined)) return true
    return !!s.stale || (!!s.folders && !(now && sameAccess(s.folders, now) && s.folders.lent === now.lent))
  }
  /** 뒤에서 명령이 도는가: 에이전트를 닫으면 그 명령이 끊긴다 */
  protected jobsRun(c: Stored): boolean { return !!c.live && (c.tasks ?? 0) > 0 }
  /** 에이전트가 닫힌 뒤 (agentEnvAsk.ts가 채운다) */
  protected afterClose(_c: Stored, _s: Session): void { /* 할 일 없음 */ }
  /** 환경의 폴더가 바뀐 뒤 (명세 138): 폴더를 잃은 쉬는 에이전트는 바로 닫고, 일하거나 뒤에서 명령이 도는 에이전트는 그것이 끝난 뒤 닫는다. 더하기만 했으면 다음 지시 때 다시 연다 (sameFolders) */
  foldersChanged(): void {
    for (const [id, s] of this.sessions) {
      const c = this.chats.get(id), now = c && s.folders && this.foldersOf(c)
      if (!c || !s.folders || !now || !foldersLost(s.folders, now)) continue
      this.shut(c, s)
    }
  }
  /** 앱이 대신 커밋하는 대화인가: 격리된 채 열려 있는 Codex 연구 대화 (그때만 file_commit 도구를 준다). 격리가 없으면 전처럼 명령의 판정을 거쳐 스스로 커밋한다 */
  commits(id: string): boolean { const c = this.chats.get(id); return !!c && !this.workOf(c) && c.rid !== CENTRAL_RID && c.write !== 'read' && this.sessions.get(id)?.codexNet !== undefined }
  async commitFiles(id: string, b: CommitFilesBody): Promise<FilesCommitted> {
    if (!this.commits(id)) throw new WorkbenchError(409, t('이 대화는 앱이 대신 커밋하지 않습니다', 'The app does not commit for this conversation'))
    const c = this.must(id), wall = this.sessions.get(id)?.codexWall
    if (!wall) throw new WorkbenchError(409, t('이 대화의 벽을 알지 못해 커밋하지 않았습니다', 'Nothing was committed: the folders of this conversation are not known'))
    const got = await commitInBox(this.cwdOf(c), defaultConfigDir(), b.files, b.message, wall, (f) => this.claimedBy(id, posix(f)))
    const others = b.files.map((f) => posix(path.normalize(f))).filter((f) => !hasPath(c.changed, f))
    return { ...got, ...(others.length && { others }) }
  }
  private shut(c: Stored, s: Session): void { if (!this.settled(c)) s.stale = true; else this.close(s) }
  /** 도는 Codex 대화의 접속이나 권한을 좁혔다: Codex의 격리는 열 때 정해져 도는 차례에는 바로 듣지 않는다 (Claude는 접속마다 앱이 본다). 그 사실과 바로 막는 길을 대화에 알린다 */
  protected narrowedNote(c: Stored, readOnly = false): void {
    const s = this.sessions.get(c.id)
    if (s?.codexNet === undefined || this.settled(c) || (!readOnly && s.codexNet === JSON.stringify(this.openNetOf(c)))) return
    const text = t('바꾼 접속과 권한은 다음 지시부터 듣습니다. 지금 도는 Codex 명령까지 바로 막으려면 대화를 멈추세요', 'The changed connections and permissions apply from the next instruction. To block the Codex commands running now, stop the conversation')
    const last = c.items.at(-1)
    if (last?.kind !== 'error' || last.text !== text) this.push(c, { kind: 'error', at: now(), text })
  }
  /** 환경의 네트워크를 좁힌 뒤: 격리는 한 번 연 사이트를 에이전트가 닫힐 때까지 열어 두므로, 그 환경의 에이전트를 닫는다 */
  netNarrowed(env: ChatEnv): void {
    for (const [id, s] of this.sessions) { const c = this.chats.get(id); if (c && envOf(c.rid) === env) { this.narrowedNote(c); this.shut(c, s) } }
  }
  /** 환경의 MCP 서버가 바뀐 뒤 (agentMcp.ts): 서버는 에이전트를 열 때 붙으므로, 그 환경의 Claude 에이전트를 닫아 다음 지시에 다시 연다. 다른 에이전트에는 붙지 않는다 */
  toolsChanged(envs: readonly ChatEnv[]): void {
    for (const [id, s] of this.sessions) { const c = this.chats.get(id); if (c && (!c.agent || c.agent === 'claude-code') && envs.includes(envOf(c.rid))) this.shut(c, s) }
  }
  /** 「늘 허락한 것」에서 「이 대화만」 허락한 폴더나 사이트를 뺀다 */
  protected dropOwn(c: Stored, label: string): void {
    const gone = ownLabels(c).filter((x) => x.label === label).map((x) => x.place), had = c.own
    if (!had || !gone.length) return
    c.own = { folders: had.folders.filter((f) => !gone.includes(f.path)), sites: had.sites.filter((x) => !gone.includes(x)) }
    const s = this.sessions.get(c.id)
    if (c.own.folders.length < had.folders.length) this.foldersChanged()
    if (s && c.own.sites.length < had.sites.length) this.shut(c, s)
  }
  /** 지침에 적을 이 대화의 폴더. 앱 설정 폴더 안의 피드백 자리는 Claude Code의 거절 규칙이 막아 알리지 않는다 (readRules) */
  protected wallText(c: Stored, f: ChatFolders): string {
    // 첨부 파일의 임시 사본은 대화별로 달라진다. 접근 권한은 유지하고 환경 안내에서만 뺀다.
    const uploads = this.uploadsOf(c).map(realAt)
    const shown = { ...f, read: f.read.filter((dir) => !uploads.includes(dir)) }
    return wallBrief(!!this.workOf(c), c.write === 'read', shown, this.feedbackPlaces(c).filter((d) => !within(realAt(d), realAt(defaultConfigDir()))))
  }
}

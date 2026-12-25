// 대화와 환경의 폴더 (명세 138): 대화가 읽고 쓰는 폴더를 정하고, 폴더가 바뀌면 열어 둔 에이전트를 다시 연다. 벽은 envFolders.ts가 세운다
import { t } from './i18n.js'
import { AgentChatsBase, now, ownLabels, type Session, type Stored } from './agentChatsBase.js'
import { within } from './agentPlaces.js'
import { defaultConfigDir } from './appKey.js'
import { personalReadable } from './appWorktree.js'
import { envOf, type ChatEnv } from '@rw/core'
import { realAt, type AddedFolder } from './envFolderParts.js'
import { foldersLost, holdsWall, sameAccess, wallBrief, type ChatFolders } from './envFolders.js'

export abstract class AgentChatsFolders extends AgentChatsBase {
  /** 이 대화의 환경이 정한 폴더 (명세 138). 앱 개발 대화가 피드백을 맡았으면 그 그림과 개인 저장소의 공개용 자리도 파일 도구로 읽는다 (셸은 닫힌 채). 바깥 자리를 고칠 수 있는지(lent)도 함께 */
  protected foldersOf(c: Stored): (ChatFolders & { lent: boolean }) | undefined {
    const f = this.deps.folders?.(c, { mine: this.ownFolders([c]), all: this.ownFolders() }), app = this.workOf(c)
    if (!f) return undefined
    return { ...f, files: [...new Set([...f.files, ...this.feedbackPlaces(c).map(realAt)])], lent: !!app && !app.profile?.id && !!this.deps.lent?.().length }
  }
  /** 「이 대화만」 허락한 폴더 (agentEnvAsk.ts) */
  ownFolders(of: Iterable<Stored> = this.chats.values()): AddedFolder[] { return [...of].flatMap((c) => c.archived ? [] : c.own?.folders ?? []) }
  /** 피드백을 맡은 앱 개발 대화가 묻지 않고 읽는 곳: 피드백 폴더(그림)와 개인 저장소의 공개용 자리 (personalReadable) */
  protected feedbackPlaces(c: Stored): string[] { const app = this.workOf(c); return app && c.feedback ? [...(this.deps.feedback ? [this.deps.feedback.dir] : []), ...personalReadable(app.personal)] : [] }
  /** 벽이 사용자가 정한 것과 다르게 서면 대화에 한 번 알린다: 「읽기」로 낮춘 폴더, 벽이 남지 않는 작업 폴더 */
  protected wallNotes(c: Stored, cwd: string, f: ChatFolders): void {
    const notes = [...(f.lowered ?? []).map((x) => `${x.path}: ${x.why}`), ...(holdsWall(cwd) ? [t('이 대화의 작업 폴더가 홈이나 디스크 전체라, 폴더 밖 읽기를 막는 벽이 없습니다. 더 안쪽 폴더를 프로젝트로 쓰세요', "This conversation's work folder is the whole home folder or disk, so nothing keeps it from reading other folders. Use a folder further inside as the project")] : [])]
    for (const text of notes) if (!c.items.some((x) => x.kind === 'error' && x.text === text)) this.push(c, { kind: 'error', at: now(), text })
  }
  /** 열어 둔 에이전트의 벽이 지금 환경의 폴더와 같은가. 벽을 세우지 않은 에이전트는 늘 같다고 본다. 닫기로 한 에이전트(stale)는 다르다고 본다. 뒤에서 명령이 돌면 끝난 뒤로 미룬다: 다시 열면 그 계산이 끊긴다 */
  protected sameFolders(c: Stored, s: Session): boolean { return !this.wallMoved(c, s) || this.jobsRun(c) }
  /** 환경이 바뀌어 에이전트를 다시 열어야 하는가 */
  protected wallMoved(c: Stored, s: Session): boolean {
    const now = s.folders && this.foldersOf(c)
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
  private shut(c: Stored, s: Session): void { if (!this.settled(c)) s.stale = true; else this.close(s) }
  /** 환경의 네트워크를 좁힌 뒤: 격리는 한 번 연 사이트를 에이전트가 닫힐 때까지 열어 두므로, 그 환경의 에이전트를 닫는다 */
  netNarrowed(env: ChatEnv): void {
    for (const [id, s] of this.sessions) { const c = this.chats.get(id); if (c && envOf(c.rid) === env) this.shut(c, s) }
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
    return wallBrief(!!this.workOf(c), c.write === 'read', f, this.feedbackPlaces(c).filter((d) => !within(realAt(d), realAt(defaultConfigDir()))))
  }
}

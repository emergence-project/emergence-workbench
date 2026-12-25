// 대화와 환경의 폴더 (명세 138): 대화가 읽고 쓰는 폴더를 정하고, 폴더가 바뀌면 열어 둔 에이전트를 다시 연다. 벽은 envFolders.ts가 세운다
import { autoOf, hasPath } from '@rw/core'
import { CENTRAL_RID, type CommitFilesBody, type FilesCommitted } from '@rw/core/contract/agentChats'
import path from 'node:path'
import { posix } from './agentPolicy.js'
import { t } from './i18n.js'
import { AgentChatsBase, now, type Session, type Stored } from './agentChatsBase.js'
import { within } from './agentPlaces.js'
import { defaultConfigDir } from './appKey.js'
import { personalReadable } from './appWorktree.js'
import { realAt } from './envFolderParts.js'
import { commitInBox } from './codexCommit.js'
import { WorkbenchError } from './workbench.js'
import { foldersLost, holdsWall, sameAccess, wallBrief, type ChatFolders } from './envFolders.js'

export abstract class AgentChatsFolders extends AgentChatsBase {
  /** 이 대화의 환경이 정한 폴더 (명세 138). 앱 개발 대화가 피드백을 맡았으면 그 그림과 개인 저장소의 공개용 자리도 파일 도구로 읽는다 (셸은 닫힌 채). 바깥 자리를 고칠 수 있는지(lent)도 함께 */
  protected foldersOf(c: Stored): (ChatFolders & { lent: boolean }) | undefined {
    const f = this.deps.folders?.(c), app = this.workOf(c)
    if (!f) return undefined
    return { ...f, files: [...new Set([...f.files, ...this.feedbackPlaces(c).map(realAt)])], lent: !!app && !app.profile?.id && !!this.deps.lent?.().length }
  }
  /** 피드백을 맡은 앱 개발 대화가 묻지 않고 읽는 곳: 피드백 폴더(그림)와 개인 저장소의 공개용 자리 (personalReadable) */
  protected feedbackPlaces(c: Stored): string[] { const app = this.workOf(c); return app && c.feedback ? [...(this.deps.feedback ? [this.deps.feedback.dir] : []), ...personalReadable(app.personal)] : [] }
  /** 벽이 사용자가 정한 것과 다르게 서면 대화에 한 번 알린다: 「읽기」로 낮춘 폴더, 벽이 남지 않는 작업 폴더 */
  protected wallNotes(c: Stored, cwd: string, f: ChatFolders): void {
    const notes = [...(f.lowered ?? []).map((x) => `${x.path}: ${x.why}`), ...(holdsWall(cwd) ? [t('이 대화의 작업 폴더가 홈이나 디스크 전체라, 폴더 밖 읽기를 막는 벽이 없습니다. 더 안쪽 폴더를 프로젝트로 쓰세요', "This conversation's work folder is the whole home folder or disk, so nothing keeps it from reading other folders. Use a folder further inside as the project")] : [])]
    for (const text of notes) if (!c.items.some((x) => x.kind === 'error' && x.text === text)) this.push(c, { kind: 'error', at: now(), text })
  }
  /** 열어 둔 에이전트의 벽이 지금 환경의 폴더와 같은가. 벽을 세우지 않은 에이전트는 늘 같다고 본다. 뒤에서 명령이 돌면 끝난 뒤로 미룬다: 다시 열면 그 계산이 끊긴다 */
  protected sameFolders(c: Stored, s: Session): boolean {
    if (s.codexWeb !== undefined && s.codexWeb !== autoOf(c).web) return false
    const now = s.folders && this.foldersOf(c)
    return !s.folders || (!!now && sameAccess(s.folders, now) && s.folders.lent === now.lent) || (!!c.live && (c.tasks ?? 0) > 0)
  }
  /** 환경의 폴더가 바뀐 뒤 (명세 138): 폴더를 잃은 쉬는 에이전트는 바로 닫고, 일하거나 뒤에서 명령이 도는 에이전트는 그것이 끝난 뒤 닫는다. 더하기만 했으면 다음 지시 때 다시 연다 (sameFolders) */
  foldersChanged(): void {
    for (const [id, s] of this.sessions) {
      const c = this.chats.get(id), now = c && s.folders && this.foldersOf(c)
      if (!c || !s.folders || !now || !foldersLost(s.folders, now)) continue
      if (!this.settled(c)) s.stale = true
      else this.close(s)
    }
  }
  /** 앱이 대신 커밋하는 대화인가: 격리된 채 열려 있는 Codex 연구 대화 (그때만 commit_files 도구를 준다). 격리가 없으면 전처럼 명령의 판정을 거쳐 스스로 커밋한다 */
  commits(id: string): boolean { const c = this.chats.get(id); return !!c && !this.workOf(c) && c.rid !== CENTRAL_RID && c.write !== 'read' && this.sessions.get(id)?.codexWeb !== undefined }
  async commitFiles(id: string, b: CommitFilesBody): Promise<FilesCommitted> {
    if (!this.commits(id)) throw new WorkbenchError(409, t('이 대화는 앱이 대신 커밋하지 않습니다', 'The app does not commit for this conversation'))
    const c = this.must(id), wall = this.sessions.get(id)?.codexWall
    if (!wall) throw new WorkbenchError(409, t('이 대화의 벽을 알지 못해 커밋하지 않았습니다', 'Nothing was committed: the folders of this conversation are not known'))
    const got = await commitInBox(this.cwdOf(c), defaultConfigDir(), b.files, b.message, wall, (f) => this.claimedBy(id, posix(f)))
    const others = b.files.map((f) => posix(path.normalize(f))).filter((f) => !hasPath(c.changed, f))
    return { ...got, ...(others.length && { others }) }
  }
  /** 지침에 적을 이 대화의 폴더. 앱 설정 폴더 안의 피드백 자리는 Claude Code의 거절 규칙이 막아 알리지 않는다 (readRules) */
  protected wallText(c: Stored, f: ChatFolders): string {
    return wallBrief(!!this.workOf(c), c.write === 'read', f, this.feedbackPlaces(c).filter((d) => !within(realAt(d), realAt(defaultConfigDir()))))
  }
}

/**
 * 다른 앱 고치기 대화가 고쳤고 그 PR이 아직 합쳐지지 않은 파일 (agentPolicy.ts judgeApp).
 * 합침은 정한 간격마다(일하는 중인 대화도, agentFeedbackTick.ts · agentCentral.ts), 그리고 이 잠금에 걸린 때 뒤에서 다시 본다(askMerged, 12/27): 글은 「마지막으로 봤을 때 합쳐지지 않음」이라고 적는다 (12/25 피드백: 합친 뒤에도 「not merged yet」이라 했다)
 * 격리 밖의 대화는 막는다. 격리가 실제로 걸린 대화는 고치게 두고 에이전트에게 알린다 (12/25 사용자 결정, 명세 134 Q2):
 * 저마다 제 clone에서 고치므로 서로 덮어쓰지 않고, 부딪힘은 합칠 때 git이 잡는다
 */
import type { Stored } from './agentChatsStored.js'
import type { Verdict } from './agentPolicy.js'
import type { AppWork } from './appWorktree.js'
import { t } from './i18n.js'
import { prLanded } from './protectedList.js'

/** 잠금에 걸려 합쳤는지 마지막으로 물은 때. 저장하지 않는다 */
const asked = new WeakMap<Stored, number>()

/**
 * 파일을 잡은 대화의 PR이 합쳐졌는지 뒤에서 GitHub에 묻고 적는다 (12/27 피드백 「파일 잠금」): 검사가 끝난 PR은 10분마다만 확인해(agentFeedbackTick.ts),
 * GitHub에서 합친 뒤에도 그동안 파일을 잡았다. 잠금에 걸린 때만, 대화마다 1분에 한 번 묻는다. 이번 답은 그대로이고 다시 고치면 풀려 있다
 */
export function askMerged(o: Stored, w: AppWork | undefined, save: () => void): void {
  const pr = o.pr?.number
  if (!w?.prMerged || pr === undefined || o.merged || !o.worktree || !o.branch || Date.now() - (asked.get(o) ?? 0) < 60_000) return
  asked.set(o, Date.now())
  w.prMerged(o.worktree, o.branch, pr).then((m) => {
    // 묻는 사이에 알았거나 새 PR을 열었으면 적지 않는다
    if (m && !o.merged && o.pr?.number === pr) { prLanded(o, m.sha); save() }
  }).catch(() => undefined) // gh 오류: 1분 뒤 다시 걸리면 또 묻는다
}

/** 다른 대화의 제목은 남이 쓴 글이다: 따옴표와 줄바꿈을 빼고 짧게 */
const title = (s: string): string => { const one = s.replace(/["“”`\s]+/g, ' ').trim(); return one.length > 60 ? `${one.slice(0, 60)}…` : one }

/** 막는 답의 글. 막는 판정은 agentPolicy.ts가 만든다 (고위험 목록이 그 파일을 본다) */
export const sharedDeny = (raw: string, file: string, other = title(raw)): { reason: string; message: string } => ({
  reason: t(`다른 앱 고치기 대화(「${other}」)가 고친 파일이라 합칠 때 부딪힙니다: ${file}`, `Another app conversation ("${other}") changed ${file}; both would collide when merging`),
  message: `Another app conversation ("${other}") has changed ${file}, and the app has not seen that change merged yet. This refusal makes the app check GitHub again (at most once a minute), so if that pull request has merged, trying again in a minute works. Otherwise do not change this file now: finish without it, or tell the user that it has to wait until that pull request merges.`,
})

/** 보통 판정에 붙이는 알림. 막힌 판정에는 붙이지 않는다 */
export function withSharedNote(v: Verdict, raw: string, file: string, other = title(raw)): Verdict {
  if (v.kind === 'deny') return v
  return { ...v, note: `Another app conversation ("${other}") has also changed ${file}, and the app has not seen that change merged yet. Your edit was made in this conversation's own copy. Keep your change to this file small, and tell the user about the overlap in your report. If the other pull request merges first, call mcp__workbench__app_sync, which merges main into your branch, and resolve the conflict before you merge yours.` }
}

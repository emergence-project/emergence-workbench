/**
 * app_submit의 draft (1/2 피드백 「app_submit」): 사용자가 초안으로 올리라고 한 PR을 초안으로 둔다. 전에는 일반 PR로만 열려 사용자가 GitHub에서 바꿨다.
 * 초안으로 두기만 하고 풀지 않는다. 그 뜻을 작업 폴더의 기록(hold)에 적어, 앱이 맡은 PR이라도 합칠 때 초안을 풀지 않는다 (appTake.ts readyToMerge)
 */
import { z } from 'zod'
import { dropHold, holdDraft, takenRecord } from './appTake.js'
import { errText, prView } from './ghRest.js'
import { t } from './i18n.js'

type Gh = (dir: string, args: string[]) => Promise<string>
/**
 * draft = PR이 초안이다. hold: app_merge가 합치지 않는다 · app: 앱이 맡은 PR이라 app_merge가 초안을 풀고 합친다 · theirs: 그런 PR이지만 다른 이가 열었다.
 * notDraft = 초안으로 바꾸지 못한 까닭
 */
export interface DraftState { draft?: 'hold' | 'app' | 'theirs'; notDraft?: string }

/** 이미 열린 PR(pr)을 want면 초안으로 바꾸고 지금 모습을 돌려준다. want가 아니면 읽기만 한다. 이미 올린 뒤라 GitHub에서 실패해도 던지지 않는다 */
export async function draftOf(gh: Gh, at: string, dir: string, branch: string, pr: number, want: boolean): Promise<DraftState> {
  const is = await prView(gh, at, pr, 'isDraft').then((v) => z.object({ isDraft: z.boolean() }).parse(v).isDraft).catch(() => undefined)
  try {
    // 바꾸기보다 먼저 적는다: 바뀌었는데 답만 잃었어도 앱이 그 초안을 풀지 않게. 초안이 아니면 이 표시는 아무것도 막지 않는다
    if (want) holdDraft(dir, branch, pr)
    else if (is === false) dropHold(dir)
    const r = takenRecord(dir), mine = r?.pr === pr
    if (is) return { draft: !mine || r.hold === pr ? 'hold' : r.theirs ? 'theirs' : 'app' }
    if (!want) return {}
    if (mine && r.theirs) return { notDraft: t('다른 이가 연 PR입니다', 'another author opened this pull request') }
    // 상태를 읽지 못했어도 바꿔 본다: 이미 초안이면 gh ready --undo는 아무것도 하지 않는다
    await gh(at, ['pr', 'ready', String(pr), '--undo'])
    return { draft: 'hold' }
  } catch (e) {
    return { notDraft: errText(e).trim().split('\n')[0]!.slice(0, 300) || t('까닭을 알 수 없음', 'unknown reason') }
  }
}

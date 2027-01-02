/**
 * app_submit의 draft (1/2 피드백 「app_submit」): 사용자가 초안으로 올리라고 한 PR을 초안으로 둔다. 전에는 일반 PR로만 열려 사용자가 GitHub에서 바꿨다.
 * 초안으로 두기만 하고 풀지 않는다. 푸는 것은 사용자가 GitHub에서, 또는 앱이 맡은 PR이면 합치기 바로 앞에서 한다 (appTake.ts readyToMerge)
 */
import { z } from 'zod'
import { takenRecord } from './appTake.js'
import { errText, prView } from './ghRest.js'
import { t } from './i18n.js'

type Gh = (dir: string, args: string[]) => Promise<string>
/** draft = PR이 초안이다: hold면 app_merge가 합치지 않고, app이면 앱이 맡은 PR이라 app_merge가 초안을 풀고 합친다. notDraft = 초안으로 바꾸지 못한 까닭 */
export interface DraftState { draft?: 'hold' | 'app'; notDraft?: string }

/** 이미 열린 PR(pr)을 want면 초안으로 바꾸고 지금 모습을 돌려준다. want가 아니면 읽기만 한다. 이미 올린 뒤라 실패해도 던지지 않는다 */
export async function draftOf(gh: Gh, at: string, dir: string, pr: number, want: boolean): Promise<DraftState> {
  const r = takenRecord(dir), mine = r?.pr === pr, draft = mine ? 'app' as const : 'hold' as const
  try {
    // 읽지 못해도 want면 바꿔 본다: 이미 초안이면 gh ready --undo는 아무것도 하지 않는다
    const is = await prView(gh, at, pr, 'isDraft').then((v) => z.object({ isDraft: z.boolean() }).parse(v).isDraft).catch(() => false)
    if (is) return { draft }
    if (!want) return {}
    if (mine && r.theirs) return { notDraft: t('다른 이가 연 PR입니다', 'another author opened this pull request') }
    await gh(at, ['pr', 'ready', String(pr), '--undo'])
    return { draft }
  } catch (e) {
    return { notDraft: errText(e).trim().split('\n')[0]!.slice(0, 300) || t('까닭을 알 수 없음', 'unknown reason') }
  }
}

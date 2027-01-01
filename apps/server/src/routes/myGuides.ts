// 앱에 든 지침을 내 글로 바꾸고 되돌리는 길 (명세 157, ../myGuides.ts). 공통 규칙과 같은 저장 길을 쓴다.
// 저장과 되돌리기는 화면의 사용자만 한다: 에이전트 도구의 요청은 거절한다. 이미 열린 대화의 지침은 그대로다
import type { FastifyInstance } from 'fastify'
import { missingSafety, MY_GUIDE_FILES, MY_GUIDE_IDS, type MyGuideId } from '@rw/core'
import * as C from '@rw/core/contract/settings'
import { appGuideText } from '../agentGuide.js'
import type { GuideNow } from '../agentGuideCard.js'
import { homeShort } from '../agentPaths.js'
import { parseBody, replies } from '../contract.js'
import { hashOf, localDate } from '../fsutil.js'
import { t } from '../i18n.js'
import { composeMyGuide, guideHash, myGuidePath, pickGuide, readMyGuide } from '../myGuides.js'
import { ConflictError, WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'
import { readRuleFile, ruleFileAt, ruleFileUnpublished, saveRuleFile } from './commonRules.js'
import type { RouteContext } from './context.js'

type Ctx = Pick<RouteContext, 'registry' | 'opts'>
const words = () => ({ message: 'Update my app guides', saved: t('내 글을 저장했습니다', 'Saved your text'), pushed: t('내 글을 저장하고 GitHub에 올렸습니다', 'Saved your text and pushed it to GitHub') })

/** 제안 카드가 읽고 쓰는 길 (PR 3). 카드의 hash는 내 글의 파일과 앱의 글을 함께 본다: 어느 쪽이 바뀌어도 넣지 않는다. 저장은 아래 화면의 저장과 같다 */
export function myGuideStore({ registry, opts }: Ctx): { now(id: MyGuideId): GuideNow; /** 카드로 바꿀 수 없으면 까닭을 던진다 */ check(id: MyGuideId): void; save(id: MyGuideId, body: string, hash: string): Promise<C.MyGuideSaved['published']>; safety(id: MyGuideId, body: string): string[] } {
  const read = (id: MyGuideId) => {
    const w = ruleFileAt(myGuidePath(registry.configDir, id), opts.personalDir), file = hashOf(readRuleFile(w)), app = appGuideText(id), mine = readMyGuide(registry.configDir, id)
    return { w, file, app, over: mine?.use === 'app' && !!mine.body, using: pickGuide(registry.configDir, id, app).state?.using, hash: hashOf(`${file}\n${guideHash(app)}`) }
  }
  /** 읽지 못한 내 글이 있으면 카드는 앱의 글 위에 쓴 것이다: 저장하면 사용자의 글이 사라진다 */
  const check = (id: MyGuideId) => {
    if (readMyGuide(registry.configDir, id)?.readable === false) throw new WorkbenchError(409, t('저장해 둔 내 글을 읽지 못해 바꾸지 않았습니다. 앱 문서의 에이전트 지침에서 내 글을 다시 저장하거나 기본 설정으로 되돌린 뒤 승인하세요', 'Nothing was changed: your saved text for this guide could not be read. Save it again or restore the default in App docs › Agent guidance, then approve'))
  }
  return {
    check,
    now: (id) => { const r = read(id); return { body: pickGuide(registry.configDir, id, r.app).text, hash: r.hash, locked: false, ...(r.over && { over: true }) } },
    save: async (id, body, hash) => {
      const r = read(id)
      if (r.hash !== hash) throw new ConflictError(t('그새 지침이 바뀌었습니다', 'The guide changed in the meantime'), r.hash)
      check(id)
      // 내 글을 고친 카드는 앱의 글을 보이지 않는다: 본 것으로 적지 않아야 기본 설정이 바뀌었다는 알림이 남는다
      return saveRuleFile(r.w, r.file, (before) => composeMyGuide(before, { use: 'mine', body, ...(r.using !== 'mine' && { app: guideHash(r.app) }), updated: localDate() }), words())
    },
    safety: (id, body) => missingSafety(id, appGuideText(id), body),
  }
}

export function registerMyGuides(app: FastifyInstance, { registry, opts }: Ctx): void {
  const at = (id: MyGuideId) => ruleFileAt(myGuidePath(registry.configDir, id), opts.personalDir)
  const view = async (id: MyGuideId): Promise<C.MyGuideView> => {
    const w = at(id), text = appGuideText(id), mine = readMyGuide(registry.configDir, id), state = pickGuide(registry.configDir, id, text).state
    return {
      id, source: MY_GUIDE_FILES[id], app: text, appHash: guideHash(text), file: homeShort(w.abs), hash: hashOf(readRuleFile(w)),
      mine: mine && state ? { ...state, body: mine.body, updated: mine.updated, unpublished: await ruleFileUnpublished(w) } : null,
    }
  }
  /** 화면의 사용자가 보낸, 목록에 있는 글인가 */
  const guideOf = (req: { headers: Record<string, string | string[] | undefined>; params: { id: string } }): MyGuideId => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('앱의 지침은 사용자가 화면에서만 바꾸고 되돌립니다', 'Only you can change or restore the app guides, on the screen'))
    const id = MY_GUIDE_IDS.find((x) => x === req.params.id)
    if (!id) throw new WorkbenchError(404, t(`바꿀 수 있는 지침이 아닙니다: ${req.params.id}`, `Not a guide you can change: ${req.params.id}`))
    return id
  }
  const url = '/api/settings/my-guides'

  app.get(url, replies(C.MyGuides), async (): Promise<C.MyGuides> => ({ guides: await Promise.all(MY_GUIDE_IDS.map(view)) }))
  app.put<{ Params: { id: string } }>(`${url}/:id`, replies(C.MyGuideSaved), async (req): Promise<C.MyGuideSaved> => {
    const id = guideOf(req), { body, baseHash, appHash } = parseBody(C.MyGuideBody, req.body)
    if (!body.trim()) throw new WorkbenchError(400, t('빈 글은 저장하지 않습니다', 'An empty text is not saved'))
    const published = await saveRuleFile(at(id), baseHash, (before) => composeMyGuide(before, { use: 'mine', body, app: appHash, updated: localDate() }), words())
    return { guide: await view(id), published }
  })
  app.post<{ Params: { id: string } }>(`${url}/:id/use`, replies(C.MyGuideSaved), async (req): Promise<C.MyGuideSaved> => {
    const id = guideOf(req), { use, baseHash, appHash } = parseBody(C.MyGuideUseBody, req.body)
    const published = await saveRuleFile(at(id), baseHash, (before) => {
      if (!before) throw new WorkbenchError(404, t('저장한 내 글이 없습니다', 'You have no saved text for this guide'))
      return composeMyGuide(before, { use, app: appHash })
    }, words())
    return { guide: await view(id), published }
  })
}

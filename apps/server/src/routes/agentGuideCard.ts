// 지침 제안 카드의 길 (명세 126 2단계, ../agentGuideCard.ts). guide_propose는 카드를 열 뿐 파일은 그대로다. 승인은 화면의 사용자만 하고, 이때 처음 파일에 들어간다
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID, myGuideOfFile } from '@rw/core'
import { APP_RID, CENTRAL_RID, ChatOne, FeedbackCardAsked } from '@rw/core/contract/agentChats'
import { GuideCardAnswerBody, GuideCardAskBody } from '@rw/core/contract/agentGuideCard'
import type { FeedbackCardChats } from '../agentFeedbackCardChats.js'
import type { GuideDoor } from '../agentGuideCard.js'
import { parseBody, replies } from '../contract.js'
import { assertNewGuide, createGuide, decisionToReplace, guideOrNew, writeGuide } from '../guideFiles.js'
import { t } from '../i18n.js'
import { assertLibraryGuide, readLibraryGuide, shapeLibraryEdits, writeLibraryGuide } from '../libraryGuides.js'
import { fromDevice } from '../serverRelay.js'
import { WorkbenchError } from '../workbench.js'
import { byUser } from './claudeAccounts.js'
import { commonRulesStore } from './commonRules.js'
import { myGuideStore } from './myGuides.js'
import type { RouteContext } from './context.js'

export function registerAgentGuideCard(app: FastifyInstance, chats: FeedbackCardChats, ctx: Pick<RouteContext, 'registry' | 'opts' | 'wbOf' | 'appDocDoor'>): void {
  const common = commonRulesStore(ctx), mine = myGuideStore(ctx)
  const docs = (): GuideDoor => {
    if (!ctx.appDocDoor) throw new WorkbenchError(403, t('이 앱은 앱 저장소에 PR을 열지 않아 앱 문서를 제안할 수 없습니다', 'This app does not open PRs in the app repository, so app documents cannot be proposed'))
    return ctx.appDocDoor
  }
  /** 프로젝트의 지침은 그 저장소의 파일, 공통 규칙은 설정과 같은 저장 길, 앱 문서는 앱 문서 화면과 같은 길(PR)로, 라이브러리의 글은 라이브러리 폴더에(libraryGuides.ts), 앱에 든 지침은 설정의 내 글로 넣는다 */
  const door: GuideDoor = {
    safety: (file, body) => { const id = myGuideOfFile(file); return id ? mine.safety(id, body) : [] },
    check: async (rid, file, body, baseHash) => {
      const id = myGuideOfFile(file)
      if (id) return mine.check(id)
      if (rid === LIBRARY_RID) assertLibraryGuide(file, body)
      else if (rid === APP_RID) await docs().check?.(rid, file, body, baseHash)
      else if (rid !== CENTRAL_RID && guideOrNew(ctx.wbOf(rid), file).fresh) assertNewGuide(body)
    },
    shape: (rid, file, edits) => (rid === LIBRARY_RID && !myGuideOfFile(file) ? shapeLibraryEdits(file, edits) : edits),
    replaced: async (rid, file) => decisionToReplace(ctx.wbOf(rid), file),
    read: async (rid, file) => {
      const id = myGuideOfFile(file)
      if (id) return mine.now(id)
      if (rid === LIBRARY_RID) return readLibraryGuide(ctx.registry.libraryPath, file)
      if (rid === APP_RID) return docs().read(rid, file)
      if (rid !== CENTRAL_RID) return guideOrNew(ctx.wbOf(rid), file)
      const v = await common.view()
      return { body: v.body, hash: v.hash, locked: false }
    },
    write: async (rid, file, body, baseHash, replaces) => {
      const id = myGuideOfFile(file)
      if (id) { const p = await mine.save(id, body, baseHash); return { unpushed: !!p && !p.pushed } }
      if (rid === LIBRARY_RID) { writeLibraryGuide(ctx.registry.libraryPath, file, body, baseHash); return {} }
      if (rid === APP_RID) return docs().write(rid, file, body, baseHash)
      if (rid !== CENTRAL_RID) {
        const wb = ctx.wbOf(rid)
        if (guideOrNew(wb, file).fresh) createGuide(wb, file, body, replaces)
        else writeGuide(wb, file, body, baseHash, true)
        return {}
      }
      const { published } = await common.save(body, baseHash)
      return { unpushed: !!published && !published.pushed }
    },
  }
  app.post('/api/agent-central/guide/add', replies(FeedbackCardAsked), async (req): Promise<FeedbackCardAsked> => chats.guideCardAsk(parseBody(GuideCardAskBody, req.body), door))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/guide-card', replies(ChatOne), async (req): Promise<ChatOne> => {
    // 이 컴퓨터의 화면이거나, 다른 컴퓨터의 앱이 거기서 화면인지 보고(chatPlace.ts) 기기 열쇠로 넘긴 것
    if (!byUser(req, { device: fromDevice(ctx.opts) })) throw new WorkbenchError(403, t('지침 제안 카드는 사용자가 그 대화의 카드에서 직접 답합니다', 'Only the user answers a guidance card, on the card in that conversation'))
    return { chat: await chats.guideCardAnswer(req.params.id, parseBody(GuideCardAnswerBody, req.body), door) }
  })
}

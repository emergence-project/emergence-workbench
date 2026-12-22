/**
 * 기계 검증 확장의 서버 쪽 (명세 123): 프로젝트의 블록과 그 상태를 한 목록으로 주고(list.ts), 블록 하나를 새 대화에 맡긴다(handOver.ts).
 * 블록의 정본은 노트의 Markdown, 상태의 정본은 작업의 주장과 판정이다. 이 확장은 자기 파일을 두지 않는다.
 */
import { TaskOne } from '@rw/core/contract/tasks'
import { ApprovedQuery, ApprovedTexts, HandBlockBody, VerificationList } from '@rw/core/contract/verification'
import { VERIFICATION_MANIFEST } from '@rw/core/plugins/verification'
import { parseBody, replies } from '../../contract.js'
import { t } from '../../i18n.js'
import { WorkbenchError } from '../../workbench.js'
import type { ServerPlugin } from '../index.js'
import { approvedTexts } from './approved.js'
import { verificationList } from './list.js'

export const verificationPlugin: ServerPlugin = {
  manifest: VERIFICATION_MANIFEST,
  routes: (app, ctx) => {
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification', replies(VerificationList), async (req) => {
      const concepts = ctx.conceptIndex()
      await concepts?.ready()
      return verificationList(ctx.wbOf(req.params.rid), ctx.registry.libraryPath, concepts)
    })
    app.get<{ Params: { rid: string } }>('/api/researches/:rid/verification/approved', replies(ApprovedTexts), async (req) => {
      const { task, claim } = parseBody(ApprovedQuery, req.query)
      return approvedTexts(ctx.wbOf(req.params.rid), ctx.registry.libraryPath, task, claim)
    })
    app.post<{ Params: { rid: string } }>('/api/researches/:rid/verification/hand-over', replies(TaskOne), async (req) => {
      if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('블록을 맡기는 것은 사용자만 합니다', 'Only the user hands over a block'))
      // 대화를 여는 코드는 플러그인 등록부를 부른다: 등록할 때 부르면 서로 물리므로 맡길 때 불러온다
      const { handBlock } = await import('./handOver.js')
      const place = { lib: ctx.registry.libraryPath, wbOf: ctx.wbOf, recordsRoot: ctx.recordsRoot }
      return { task: await handBlock(place, req.params.rid, parseBody(HandBlockBody, req.body), ctx.agentChats) }
    })
  },
}

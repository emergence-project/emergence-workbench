// 홈 「한 일 달력」 아래의 메모 (12/1, looseMemos.ts): 어디에도 속하지 않는 앱 메모 한 목록. 피드백 폴더 안 memos/에 둔다
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/memos'
import { addComment } from '../comments.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { addMemo, deleteMemo, editMemo, listMemos, markMemoMoved, MEMO_DIR, readMemo } from '../looseMemos.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

/**
 * 메모가 쓰는 피드백 쪽 (피드백은 울타리를 둔 확장이라 이음매 app.ts가 넘긴다: docs/rules/registry.json feedback-fence).
 * dir = 피드백 폴더, written = 피드백 폴더를 고친 뒤(저절로 올리기), toFeedback = 사용자가 남긴 피드백과 같은 길로 「제안」을 적고 그 키
 */
export interface MemoFeedback { dir: string; written(): void; toFeedback(text: string): string }

export function registerMemos(app: FastifyInstance, ctx: RouteContext, feedback?: MemoFeedback): void {
  const dir = feedback ? path.join(feedback.dir, MEMO_DIR) : undefined
  const list = (): C.Memos => ({ on: !!dir, memos: dir ? listMemos(dir) : [] })
  const need = (): string => {
    if (!dir) throw new WorkbenchError(404, t('메모를 둘 피드백 폴더가 없습니다', 'There is no feedback folder to keep memos in'))
    return dir
  }
  // 고친 뒤: 피드백 폴더를 올리기에 걸고(개인 저장소면 다른 맥이 받는다), 다른 창에 알린다(피드백 알림이 메모 목록도 다시 받는다)
  const saved = () => { feedback?.written(); ctx.broadcast({ type: 'feedback', research: null }); return list() }

  app.get('/api/memos', replies(C.Memos), async (): Promise<C.Memos> => list())

  app.post('/api/memos', replies(C.MemoSaved), async (req): Promise<C.Memos> => {
    const b = parseBody(C.NewMemoBody, req.body)
    addMemo(need(), b.text, undefined, b.agent)
    return saved()
  })

  app.patch<{ Params: { id: string } }>('/api/memos/:id', replies(C.MemoSaved), async (req): Promise<C.Memos> => {
    const b = parseBody(C.EditMemoBody, req.body)
    editMemo(need(), req.params.id, b)
    return saved()
  })

  app.delete<{ Params: { id: string }; Querystring: { baseHash?: string } }>('/api/memos/:id', replies(C.MemoSaved), async (req): Promise<C.Memos> => {
    const baseHash = req.query.baseHash
    if (typeof baseHash !== 'string' || !baseHash) throw new WorkbenchError(400, t('baseHash가 필요함', 'baseHash is required'))
    deleteMemo(need(), req.params.id, baseHash)
    return saved()
  })

  /** 피드백 「제안」으로 옮기기: 사용자가 직접 누른 것이라 사용자가 남긴 피드백과 같은 길로 적는다. 옮긴 메모는 목록에서 빠진다 */
  app.post<{ Params: { id: string } }>('/api/memos/:id/feedback', replies(C.MemoMoved), async (req): Promise<C.MemoMoved> => {
    const b = parseBody(C.MemoBaseBody, req.body)
    const memo = readMemo(need(), req.params.id, b.baseHash)
    const key = feedback!.toFeedback(memo.text)
    markMemoMoved(need(), memo.id, key)
    return { key, list: saved() }
  })

  /**
   * 프로젝트의 기록으로 옮기기 (1/1 사용자 결정): 프로젝트 전체 기록에 「메모」로 적고 이 목록에서 뺀다.
   * 기록을 먼저 적는다: 적지 못하면 메모가 그대로 남는다. 글에 @로 부른 에이전트가 있어도 메모로만 둔다(옮기기는 묻는 일이 아니다).
   * 주소가 프로젝트 아래에 있어 다른 기록 쓰기처럼 저절로 올라간다 (routes/recordsPublish.ts)
   */
  app.post<{ Params: { rid: string; id: string } }>('/api/researches/:rid/memos/:id', replies(C.MemoToProject), async (req): Promise<C.MemoToProject> => {
    const { rid, id } = req.params
    const b = parseBody(C.MemoBaseBody, req.body)
    const memo = readMemo(need(), id, b.baseHash)
    const wb = ctx.wbOf(rid), title = wb.readResearch().title
    const { entry } = addComment(wb.root, 'project', { kind: '메모', title, text: memo.text })
    markMemoMoved(need(), memo.id, `${rid}/${entry.id}`, '기록')
    return { title, record: entry.id, list: saved() }
  })
}

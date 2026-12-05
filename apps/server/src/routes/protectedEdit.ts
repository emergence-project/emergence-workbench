// 보호 경로 목록 (12/4 D3)과 설정에서 고치기 (12/5 할 일 33, protectedEdit.ts)
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/about'
import type { AppWork } from '../appWorktree.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { protectedEditor, runningGroups } from '../protectedEdit.js'
import { readProtectedList } from '../protectedList.js'
import { WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'

export function registerProtectedEdit(app: FastifyInstance, configDir: string, work: AppWork | undefined): void {
  const editor = work && protectedEditor(configDir, work)
  /** 쓰는 길은 화면의 사용자만: 에이전트가 제 보호를 풀거나 허락 줄을 지어내지 못하게 (MCP 입구의 요청은 x-rw-agent가 붙는다) */
  const user = (req: FastifyRequest) => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('보호 경로는 사용자가 설정 화면에서만 고칩니다', 'Only you can change the protected paths, in Settings'))
    if (!editor) throw new WorkbenchError(404, t('이 앱은 앱 저장소에 PR을 열지 않습니다', 'This app does not open PRs in the app repository'))
    return editor
  }
  // 앱 고치기 대화의 판정이 쓰는 목록과 같은 함수로 읽는다
  app.get('/api/agent-guide/protected', replies(C.ProtectedList), async (): Promise<C.ProtectedList> => ({ paths: readProtectedList(), groups: runningGroups(), editable: !!editor }))
  app.get('/api/agent-guide/protected/edit', replies(C.ProtectedEdit), async (): Promise<C.ProtectedEdit> => (editor ? editor.status() : { edit: null }))
  app.put('/api/agent-guide/protected/edit', replies(C.ProtectedEdit), async (req): Promise<C.ProtectedEdit> => user(req).save(parseBody(C.ProtectedEditBody, req.body).groups))
  app.post('/api/agent-guide/protected/merge', replies(C.ProtectedEdit), async (req): Promise<C.ProtectedEdit> => user(req).merge(parseBody(C.ProtectedMergeBody, req.body).head))
  app.delete('/api/agent-guide/protected/edit', replies(C.ProtectedEdit), async (req): Promise<C.ProtectedEdit> => user(req).dismiss())
}

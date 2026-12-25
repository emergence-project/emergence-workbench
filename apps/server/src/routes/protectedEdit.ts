// 보호 경로 목록 (12/4 D3)과 설정에서 고치기 (12/5 할 일 33, protectedEdit.ts)
import os from 'node:os'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/about'
import type { AppWork } from '../appWorktree.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { appFile } from '../agentPaths.js'
import { chooseFolder } from '../materials.js'
import { listPathOf, protectedEditor, runningGroups } from '../protectedEdit.js'
import { readProtectedList } from '../protectedList.js'
import { WorkbenchError } from '../workbench.js'
import { fromScreen } from './claudeAccounts.js'

export function registerProtectedEdit(app: FastifyInstance, configDir: string, work: AppWork | undefined): void {
  const editor = work && protectedEditor(configDir, work)
  /** 쓰는 길은 화면의 사용자만: MCP 입구의 요청(x-rw-agent)은 거절한다. 머리는 사용자가 눌렀다는 증거가 아니다(격리 밖의 스크립트는 흉내 낼 수 있다): 그래서 앱은 PR만 열고 합치지 않는다 */
  const user = (req: FastifyRequest) => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('잠긴 글 목록은 사용자가 앱 문서 화면에서만 고칩니다', 'Only you can change the locked texts, on the App docs screen'))
    if (!editor) throw new WorkbenchError(404, t('이 앱은 앱 저장소에 PR을 열지 않습니다', 'This app does not open PRs in the app repository'))
    return editor
  }
  // 앱 고치기 대화의 판정이 쓰는 목록과 같은 함수로 읽는다
  app.get('/api/agent-guide/protected', replies(C.ProtectedList), async (): Promise<C.ProtectedList> => ({ paths: readProtectedList(), groups: runningGroups(), editable: !!editor }))
  app.get('/api/agent-guide/protected/edit', replies(C.ProtectedEdit), async (): Promise<C.ProtectedEdit> => (editor ? editor.status() : { edit: null }))
  app.put('/api/agent-guide/protected/edit', replies(C.ProtectedEdit), async (req): Promise<C.ProtectedEdit> => { const b = parseBody(C.ProtectedEditBody, req.body); return user(req).save(b.groups, b.labels) })
  /** 경로 고르기 (12/8): 맥은 Finder, 윈도우는 탐색기의 폴더 고르기 창을 앱 저장소에서 연다 */
  app.post('/api/agent-guide/protected/pick', replies(C.ProtectedPicked), async (req): Promise<C.ProtectedPicked> => {
    user(req)
    const root = appFile('')
    const picked = await chooseFolder(t('보호할 폴더를 고르세요 (앱 저장소나 홈 폴더 안)', 'Choose a folder to protect (inside the app repository or your home folder)'), root)
    if (picked === null) return { path: null }
    const p = listPathOf(picked, root, os.homedir())
    if (!p) throw new WorkbenchError(400, t(`앱 저장소나 홈 폴더 안의 폴더만 고를 수 있습니다: ${picked}`, `Only folders inside the app repository or your home folder: ${picked}`))
    return { path: p }
  })
  app.delete('/api/agent-guide/protected/edit', replies(C.ProtectedEdit), async (req): Promise<C.ProtectedEdit> => user(req).dismiss())
}

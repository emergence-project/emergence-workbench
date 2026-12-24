// 앱 문서 화면의 읽기 (명세 133 PR 2a, appDocs.ts). 쓰는 길은 없다
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/appDocs'
import { outsideApp } from '../adminApp.js'
import { appDocsReader } from '../appDocs.js'
import { appFile } from '../agentPaths.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { realGh, type RepoGh } from '../repoStatus.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

/** gh는 실사용 앱(appRepo)만 부른다: 예제 모드와 시험은 GitHub에 묻지 않는다 */
export function registerAppDocs(app: FastifyInstance, { opts, registry }: RouteContext, gh: RepoGh | undefined = opts.appRepo && realGh): void {
  const repo = opts.appRepo ?? opts.aboutRepo
  const docs = appDocsReader({ root: repo?.root ?? appFile(''), admin: !!repo && !outsideApp(opts), work: () => registry.workFolder, chats: path.join(opts.configDir, 'agent-worktrees'), gh })
  const missing = () => new WorkbenchError(404, t('앱 문서에 없는 글입니다', 'Not in the app documents'))

  app.get('/api/app-docs', replies(C.AppDocs), async (): Promise<C.AppDocs> => docs.list())
  app.get('/api/app-docs/tree', replies(C.AppDocsTree), async (): Promise<C.AppDocsTree> => {
    const tree = await docs.tree()
    if (!tree) throw missing()
    return tree
  })
  app.get('/api/app-docs/file', replies(C.AppDocFile), async (req): Promise<C.AppDocFile> => {
    const q = parseBody(C.AppDocFileQuery, req.query)
    const file = await docs.file(q.path, q.from)
    if (!file) throw missing()
    return file
  })
}

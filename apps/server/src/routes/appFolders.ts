// 앱 폴더와 작업 폴더 (설정 › 앱 기본정보, workFolder.ts, 12/1 이슈 #880)
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as A from '@rw/core/contract/app'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { startRoot, workFolderOf, workFolderReason } from '../workFolder.js'
import type { RouteContext } from './context.js'

/** 예제 모드가 보이는 지어낸 앱 폴더 (그림에 만든 컴퓨터의 경로가 찍히지 않게). 예제 모드는 앱 저장소 없이 돌아 작업 폴더를 적어도 대화 · 터미널에는 쓰지 않는다 */
const SAMPLE_APP = '~/.local/share/research-workspace/app'

/** 적은 경로를 절대 경로로: 앞뒤 빈칸을 떼고 맨 앞 ~를 홈으로 */
const typed = (raw: string): string => {
  const s = raw.trim()
  return s === '~' ? os.homedir() : s.startsWith('~/') ? path.join(os.homedir(), s.slice(2)) : s
}

export function registerAppFolders(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, opts } = ctx
  const view = (): A.AppFolders => {
    const appRoot = opts.appRepo?.root
    if (!appRoot && !opts.sandbox) return { app: null, work: null, start: null, editable: false }
    const w = workFolderOf(registry.workFolder, appRoot)
    const shown = appRoot ?? SAMPLE_APP
    return {
      app: shown,
      work: w && (w.ok ? { path: w.path, ok: true } : { path: w.path, ok: false, why: w.why, reason: workFolderReason(w.why) }),
      start: (appRoot ? startRoot(appRoot, registry.workFolder) : w?.ok ? w.path : undefined) ?? shown,
      editable: true,
    }
  }
  app.get('/api/app/folders', replies(A.AppFolders), async (): Promise<A.AppFolders> => view())
  app.put('/api/app/folders/work', replies(A.AppFolders), async (req): Promise<A.AppFolders> => {
    if (!opts.appRepo && !opts.sandbox) throw new WorkbenchError(400, t('작업 폴더는 저장소에서 돌리는 앱에서만 정합니다', 'A work folder can be set only when the app runs from its repository'))
    const dir = typed(parseBody(A.WorkFolderBody, req.body).path)
    if (dir) {
      if (!path.isAbsolute(dir)) throw new WorkbenchError(400, t('절대 경로로 적어 주세요', 'Enter an absolute path'))
      // 지금 쓸 수 없는 폴더는 적지 않는다 (적어 둔 뒤 없어진 폴더는 view가 까닭과 함께 보인다)
      const w = workFolderOf(dir, opts.appRepo?.root)
      if (w && !w.ok) throw new WorkbenchError(400, t(`작업 폴더로 쓸 수 없습니다: ${workFolderReason(w.why)}`, `Cannot use this as the work folder: ${workFolderReason(w.why)}`))
      registry.setWorkFolder(w?.ok ? w.path : dir)
    } else registry.setWorkFolder('')
    return view()
  })
}

// 앱이 쌓은 것의 크기 (설정 › 저장 공간, storageUse.ts)와 정리 · 앱 휴지통 (명세 93, storageTidy.ts). 바꾸는 것은 화면의 사용자만 한다
import os from 'node:os'
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import * as C from '@rw/core/contract/storage'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { StorageTidy } from '../storageTidy.js'
import type { TidyPlaces } from '../storageUnits.js'
import { StorageMeter, type StoragePlaces } from '../storageUse.js'
import { WorkbenchError } from '../workbench.js'
import type { RouteContext } from './context.js'

const userOnly = (req: FastifyRequest) => { if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('저장 공간 정리는 사용자가 화면에서 합니다', 'The user tidies storage on the screen')) }

export function registerStorage(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, opts, wbOf, recordsRoot } = ctx
  const meter = new StorageMeter()
  app.addHook('onClose', async () => meter.close())
  // 예제 모드는 이 컴퓨터의 실제 캐시와 기록 파일을 세지 않는다
  const home = opts.sandbox ? {} : { home: opts.agentHome ?? os.homedir() }
  const tidyPlaces = (): TidyPlaces => {
    const lib = registry.libraryPath, name = t('지식 라이브러리', 'Knowledge library')
    const projects = registry.list().flatMap((r) => { try { return [{ rid: r.id, place: r.title, wb: wbOf(r.id) }] } catch { return [] } })
    // 지식 라이브러리는 기록이 .workbench/에, 노트 휴지통이 workbench/에 있다
    const libraries = lib ? [recordsRoot(LIBRARY_RID), path.join(lib, 'workbench')] : []
    const all: TidyPlaces['workbenches'] = [...projects.map(({ rid, place, wb }) => ({ root: wb.root, place, project: { rid, wb } })), ...libraries.map((root) => ({ root, place: name }))]
    return {
      configDir: registry.configDir, libraryPath: lib, ...home, registry, chats: ctx.agentChats,
      workbenches: all.filter((w, i) => all.findIndex((x) => x.root === w.root) === i),
      records: [...projects.map(({ rid, place, wb }) => ({ rid, place, root: wb.root })), ...(lib ? [{ rid: LIBRARY_RID, place: name, root: recordsRoot(LIBRARY_RID) }] : [])],
    }
  }
  const places = (): StoragePlaces => { const at = tidyPlaces(); return { configDir: at.configDir, workbenches: at.workbenches.map((w) => w.root), libraryPath: at.libraryPath, ...home } }
  const tidy = new StorageTidy(tidyPlaces, { configDir: registry.configDir })
  /** 바꾼 뒤에는 크기를 새로 센다 (일부만 되고 실패해도) */
  const change = async <T>(req: FastifyRequest, work: () => Promise<T>): Promise<T> => { userOnly(req); try { return await work() } finally { meter.forget() } }

  app.get('/api/storage', replies(C.StorageUse), async (): Promise<C.StorageUse> => ({ rows: await meter.use(places) }))
  app.get<{ Querystring: { kind?: string } }>('/api/storage/tidy', replies(C.TidyList), async (req): Promise<C.TidyList> => {
    const kind = C.TidyKind.optional().safeParse(req.query.kind)
    if (!kind.success) throw new WorkbenchError(400, t('없는 묶음', 'No such group'))
    return { groups: await tidy.list(kind.data) }
  })
  app.post('/api/storage/tidy', replies(C.TidyDone), async (req): Promise<C.TidyDone> => change(req, () => tidy.tidy(parseBody(C.TidyBody, req.body))))
  app.get('/api/storage/trash', replies(C.AppTrash), async (): Promise<C.AppTrash> => tidy.trashed())
  app.post('/api/storage/trash/restore', replies(C.AppTrash), async (req): Promise<C.AppTrash> => change(req, () => tidy.restore(parseBody(C.AppTrashRestoreBody, req.body).id)))
  app.post('/api/storage/trash/empty', replies(C.AppTrash), async (req): Promise<C.AppTrash> => change(req, () => tidy.empty(parseBody(C.AppTrashEmptyBody, req.body).ids)))
}

// 앱이 쌓은 것의 크기 (설정 › 저장 공간, storageUse.ts). 읽기만 한다
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID } from '@rw/core'
import * as C from '@rw/core/contract/storage'
import { replies } from '../contract.js'
import { storageUse } from '../storageUse.js'
import type { RouteContext } from './context.js'

export function registerStorage(app: FastifyInstance, { registry, wbOf, recordsRoot }: RouteContext): void {
  app.get('/api/storage', replies(C.StorageUse), async (): Promise<C.StorageUse> => {
    const lib = registry.libraryPath
    // 지식 라이브러리는 기록이 .workbench/에, 노트 휴지통이 workbench/에 있다
    const libraries = lib ? [recordsRoot(LIBRARY_RID), path.join(lib, 'workbench')] : []
    const projects = registry.list().flatMap((r) => { try { return [wbOf(r.id).root] } catch { return [] } })
    return { rows: await storageUse({ configDir: registry.configDir, workbenches: [...new Set([...projects, ...libraries])], libraryPath: lib }) }
  })
}

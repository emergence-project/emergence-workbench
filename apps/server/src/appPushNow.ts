// 앱을 연 뒤에 바뀐 올릴 권한 (명세 141 PR 3): 다시 물어 화면에 알리고, 권한이 없어졌으면 앱을 고치는 새 작업 폴더를 열지 않는다
import type { FastifyInstance } from 'fastify'
import { APP_RID } from '@rw/core/contract/agentChats'
import { pushLocked } from './adminApp.js'
import type { AppPush } from './appPush.js'
import type { AppWork } from './appWorktree.js'
import { t } from './i18n.js'
import type { WorkbenchEvent } from './watcher.js'
import { WorkbenchError } from './workbench.js'

/** 앱 문서의 저장 · 승인도 작업 폴더를 여는 것부터라 여기서 까닭을 듣는다 */
export const workWithPush = (work: AppWork, o: { appPush?: AppPush | null }): AppWork => ({ ...work, prepare: async (id) => {
  if (pushLocked(o)) throw new WorkbenchError(403, t('이 컴퓨터의 GitHub 계정에 앱 저장소에 올릴 권한이 없어 앱을 고칠 수 없습니다', 'This computer’s GitHub account cannot push to the app repository, so the app cannot be changed here'))
  return work.prepare(id)
} })

/** 서버가 열린 뒤 다시 묻는다. 바뀌었으면 관리자 칸 · 앱 고치기 자리 · 기능 목록을 화면이 다시 읽게 한다 */
export function askPushAgain(app: FastifyInstance, again: () => Promise<boolean>, broadcast: (e: WorkbenchEvent) => void): void {
  app.addHook('onListen', () => {
    void again().then((changed) => {
      if (!changed) return
      broadcast({ type: 'research', research: APP_RID })
      broadcast({ type: 'agent-chat', research: APP_RID, id: '' })
      broadcast({ type: 'plugins', research: null })
    }, (e: unknown) => app.log.warn({ err: e }, '올릴 권한을 다시 묻지 못함'))
  })
}

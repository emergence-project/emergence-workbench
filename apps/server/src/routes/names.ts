// 이름 사전 (소개 › 참조 › 이름 사전, STATUS 할 일 16): docs/names.yaml을 읽어 돌려준다. 읽기만
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/names'
import { appFile } from '../agentPaths.js'
import { replies } from '../contract.js'
import { NAMES_FILE, readNames } from '../names.js'

/** 읽는 자리는 소개 절과 같은 앱 폴더(appFile): 내려받은 앱에는 bundle-app.mjs가 복사한다 */
export function registerNames(app: FastifyInstance): void {
  app.get('/api/names', replies(C.NamesView), async (): Promise<C.NamesView> => {
    // 파일이 틀리면 표가 까닭을 보이게 한다 (서버 오류로 끝내지 않는다)
    try {
      return { names: readNames(appFile(''))?.names ?? [] }
    } catch (e) {
      return { names: [], error: `${NAMES_FILE}: ${e instanceof Error ? e.message : String(e)}` }
    }
  })
}

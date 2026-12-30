// 설정 › 에이전트 › 에이전트 계정의 에이전트 표 (12/14 사용자 결정 「에이전트 추가 · 삭제」): 사용자가 ACP 에이전트를 더하고 지우고 연결을 확인한다.
// 실행할 명령을 정하는 일이라 사람만 화면에서 한다: 에이전트 입구(x-rw-agent)는 403이고, 대화의 루프백 curl은 GET만 열려 있다 (agentLoopback.ts).
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import { Ok } from '@rw/core/contract/research'
import { acpProbe } from '../agentAcp.js'
import { acpBin, customSpec } from '../agentKinds.js'
import { addCustomAcp, KNOWN_ACP, readCustomAcp, removeCustomAcp, setCustomChecked } from '../acpCustom.js'
import { parseBody, replies } from '../contract.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'

const humanOnly = (req: FastifyRequest) => {
  if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('에이전트 목록은 사용자가 설정 화면에서 더하고 지웁니다. 에이전트 도구로는 하지 못합니다', 'Agents are added and removed by the user in Settings. An agent tool cannot do it'))
}

/** sample: 예제 모드 · 시험. 「이 컴퓨터에서 찾음」은 이 컴퓨터를 보지 않고 알려진 것을 다 보이고, 「연결 확인」은 늘 연결됨이다 (그림이 컴퓨터마다 같게) */
export function registerAcpAgents(app: FastifyInstance, configDir: string, sample: boolean): void {
  app.get('/api/acp-agents/found', replies(C.AcpAgentFound), async (): Promise<C.AcpAgentFound> => {
    const added = readCustomAcp(configDir)
    const found = KNOWN_ACP.filter((k) => !added.some((a) => a.command === k.command || a.name.toLowerCase() === k.name.toLowerCase()))
      .filter((k) => sample || !!acpBin(customSpec({ id: `x-${k.name}`, ...k })))
    return { supported: KNOWN_ACP.map(k => k.name), found: found.map((k) => ({ ...k, args: [...k.args] })) }
  })

  app.post('/api/acp-agents', replies(Ok), async (req): Promise<{ ok: true }> => {
    humanOnly(req)
    addCustomAcp(configDir, parseBody(C.AcpAgentAddBody, req.body))
    return { ok: true }
  })

  app.delete<{ Params: { id: string } }>('/api/acp-agents/:id', replies(Ok), async (req): Promise<{ ok: true }> => {
    humanOnly(req)
    removeCustomAcp(configDir, req.params.id)
    return { ok: true }
  })

  /** 연결 확인: 띄워서 initialize · session/new까지 해 보고 결과를 그 줄에 남긴다 */
  app.post<{ Params: { id: string } }>('/api/acp-agents/:id/check', replies(C.AcpCheck), async (req): Promise<C.AcpCheck> => {
    humanOnly(req)
    const c = readCustomAcp(configDir).find((x) => x.id === req.params.id)
    if (!c) throw new WorkbenchError(404, t('그 에이전트가 목록에 없습니다', 'That agent is not in the list'))
    // 예제 모드는 이 컴퓨터의 CLI를 띄우지 않는다
    const r = sample ? { state: 'ok' as const, error: undefined } : await acpProbe(customSpec(c), configDir)
    const checked: C.AcpCheck = { at: new Date().toISOString(), state: r.state, ...(r.error && { error: r.error }) }
    setCustomChecked(configDir, c.id, checked)
    return checked
  })
}


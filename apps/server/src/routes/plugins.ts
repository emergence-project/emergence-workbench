// 설정 › 기능: 내장 플러그인 켜기 · 끄기 (2026-11-27 사용자 결정 "실험 기능을 플러그인으로, 컴퓨터마다", 화면의 말은 11/28 「켜기 · 끄기」).
// 설치 상태는 이 컴퓨터의 config.yaml `plugins:`에만 적는다. 제거는 등록을 건너뛸 뿐 연구 파일은 지우지 않는다.
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/plugins'
import { changePlugin, pluginInstalled, requiredBy } from '@rw/core'
import { parseBody, replies } from '../contract.js'
import { WorkbenchError } from '../workbench.js'
import { SERVER_PLUGINS, setPluginStates } from '../plugins/index.js'
import { pluginTools } from '../pluginTools.js'
import { t } from '../i18n.js'
import { writeStatusFor } from '../agentStatus.js'
import type { RouteContext } from './context.js'

export function registerPlugins(app: FastifyInstance, ctx: RouteContext): void {
  const list = () => ctx.opts.plugins ?? SERVER_PLUGINS
  const manifests = () => list().map((p) => p.manifest)
  const view = (): C.PluginsView => {
    const states = ctx.registry.plugins
    return {
      plugins: manifests().map((m) => {
        // 「언제 바꿨나」는 적은 것만: 옛 설치에서 켜진 것으로 본 줄(12/2)은 「기본으로 켜짐」 그대로
        const saved = ctx.registry.pluginsSaved[m.id]
        return {
          id: m.id, name: m.name, summary: m.summary, stage: m.stage,
          ...(m.rule && { rule: m.rule }),
          installed: pluginInstalled(m, states),
          ...(saved && { at: saved.at }),
          requires: m.requires ?? [],
          requiredBy: requiredBy(manifests(), states, m.id),
          keeps: m.keeps ?? [],
          version: m.version,
          ...(m.minApp && { minApp: m.minApp }),
          reads: m.reads ?? [],
          writes: m.writes ?? [],
          ...(m.about && { about: m.about }),
          places: m.contributes?.places ?? [],
          settings: m.contributes?.settings ?? [],
          tools: pluginTools(list().find((p) => p.manifest.id === m.id)),
        }
      }),
    }
  }
  app.get('/api/plugins', replies(C.PluginsView), async (): Promise<C.PluginsView> => view())
  app.put<{ Params: { id: string } }>('/api/plugins/:id', replies(C.PluginsView), async (req): Promise<C.PluginsView> => {
    const { installed } = parseBody(C.PluginBody, req.body)
    const r = changePlugin(manifests(), ctx.registry.plugins, req.params.id, installed, new Date().toISOString())
    if (!r.ok && r.reason === 'unknown') throw new WorkbenchError(404, t(`없는 기능입니다: ${r.id}`, `No such feature: ${r.id}`))
    if (!r.ok) throw new WorkbenchError(409, t(`켜져 있는 ${r.by.join(', ')}이(가) 이 기능을 씁니다. 그것을 먼저 끄세요`, `${r.by.join(', ')} uses this feature. Turn it off first`))
    // 바꾼 줄만 적은 것에 더해 저장한다: 옛 설치에서 켜진 것으로 본 다른 줄(12/2)을 파일에 쓰지 않는다
    setPluginStates(ctx.registry.setPlugins({ ...ctx.registry.pluginsSaved, ...Object.fromEntries(r.changed.map((id) => [id, r.states[id]!])) }), list())
    // 열린 화면이 사이드바 · 내 차례 · 알림을 다시 그리게 한다
    ctx.broadcast({ type: 'plugins', research: null })
    // 에이전트가 먼저 읽는 STATUS.md의 플러그인 절(흐름)도 바로 맞춘다. 그러지 않으면 그 프로젝트의 파일이 바뀔 때까지 옛 절이 남는다
    for (const rid of ctx.registry.ids()) void Promise.resolve().then(() => writeStatusFor(ctx.registry, rid)).catch(() => { /* 다음 변경 때 다시 */ })
    return view()
  })
}

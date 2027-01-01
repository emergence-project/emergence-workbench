// 설정 › 기능: 내장 플러그인 켜기 · 끄기 (2026-11-27 사용자 결정 "실험 기능을 플러그인으로, 컴퓨터마다", 화면의 말은 11/28 「켜기 · 끄기」).
// 설치 상태는 이 컴퓨터의 config.yaml `plugins:`에만 적는다. 제거는 등록을 건너뛸 뿐 연구 파일은 지우지 않는다.
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/plugins'
import { LATER_IN_PUBLIC, changePlugin, groupRoomOn, pluginInstalled, requiredBy } from '@rw/core'
import { parseBody, replies } from '../contract.js'
import { WorkbenchError } from '../workbench.js'
import { SERVER_PLUGINS, setPluginStates } from '../plugins/index.js'
import { pluginTools } from '../pluginTools.js'
import { t } from '../i18n.js'
import { writeStatusFor } from '../agentStatus.js'
import type { RouteContext } from './context.js'
import { outsideApp } from '../adminApp.js'

export function registerPlugins(app: FastifyInstance, ctx: RouteContext): void {
  const list = () => ctx.opts.plugins ?? SERVER_PLUGINS
  const manifests = () => list().map((p) => p.manifest)
  /** 공개판: 바깥 앱 (관리자 앱이 아님, 화면 admin.ts와 같은 판별). 실험(LATER_IN_PUBLIC)을 켜지 못한다 */
  const later = () => outsideApp(ctx.opts)
  const view = (): C.PluginsView => {
    const states = ctx.registry.plugins
    return {
      plugins: manifests().map((m) => {
        // 「언제 바꿨나」는 적은 것만: 옛 설치에서 켜진 것으로 본 줄(12/2)은 「기본으로 켜짐」 그대로
        const saved = ctx.registry.pluginsSaved[m.id]
        return {
          id: m.id, name: m.name, summary: m.summary, stage: m.stage,
          ...(m.risks && { risks: m.risks }), ...(m.setup && { setup: m.setup }),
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
      later: later(),
      groupRoom: groupRoomOn(states),
    }
  }
  app.get('/api/plugins', replies(C.PluginsView), async (): Promise<C.PluginsView> => view())
  app.put<{ Params: { id: string } }>('/api/plugins/:id', replies(C.PluginsView), async (req): Promise<C.PluginsView> => {
    // 에이전트는 중앙의 설정 제안 카드로만 제안한다 (명세 139)
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('확장은 사용자가 화면에서만 켜고 끕니다', 'Only the user turns extensions on or off, on the screen'))
    const { installed } = parseBody(C.PluginBody, req.body)
    if (installed && later() && LATER_IN_PUBLIC.includes(req.params.id)) throw new WorkbenchError(403, t('추후 배포 예정인 기능이라 이 판에서는 켤 수 없습니다', 'This feature comes in a later release and cannot be turned on in this build'))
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

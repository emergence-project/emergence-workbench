/**
 * 설정 › 기능의 계약 (내장 플러그인 설치 · 제거, 서버 routes/plugins.ts · 화면 api/plugins.ts).
 * 이름표는 @rw/core의 plugins/manifest.ts, 설치 상태는 이 컴퓨터의 config.yaml `plugins:`.
 */
import { z } from 'zod'
import { PLUGIN_PLACES, PLUGIN_SCOPES, PLUGIN_SETTING_KINDS, PLUGIN_STAGES } from '../plugins/manifest.js'

const Text = z.object({ ko: z.string(), en: z.string() }).strict()

export const PluginRow = z.object({
  id: z.string(),
  name: Text,
  summary: Text,
  /** 켜기 전에 알아야 할 위험 · 켜기 전에 설치할 것이 있음 (이름표의 선언) */
  risks: z.array(Text).optional(),
  setup: z.literal(true).optional(),
  stage: z.enum(PLUGIN_STAGES),
  /** 규칙 목록(소개 › 실험)의 그 줄 id */
  rule: z.string().optional(),
  installed: z.boolean(),
  /** 설치 상태를 마지막으로 바꾼 때. 바꾼 적이 없으면 없다(기본값) */
  at: z.string().optional(),
  requires: z.array(z.string()),
  /** 설치된 다른 플러그인이 이것을 필요로 하면 그 id들 (제거 버튼을 잠근다) */
  requiredBy: z.array(z.string()),
  keeps: z.array(z.string()),
  version: z.string(),
  minApp: z.string().optional(),
  reads: z.array(Text),
  writes: z.array(Text),
  /** 소개에서 이 기능을 설명하는 절 */
  about: z.object({ part: z.string(), anchor: z.string().optional() }).strict().optional(),
  /** 나타나는 곳 (이름표의 선언) */
  places: z.array(z.object({ where: z.enum(PLUGIN_PLACES), scope: z.enum(PLUGIN_SCOPES).optional(), label: Text }).strict()),
  /** 설정 칸 (이름표의 선언. 그리기와 저장은 다음 단계) */
  settings: z.array(z.object({ key: z.string(), label: Text, kind: z.enum(PLUGIN_SETTING_KINDS) }).strict()),
  /** 에이전트 도구: 서버가 이 플러그인의 등록에서 읽은 이름 · 설명 · 읽기만 하는지 */
  tools: z.array(z.object({ name: z.string(), summary: z.string(), readOnly: z.boolean() }).strict()),
}).strict()

/**
 * GET /plugins, PUT /plugins/:id. later = 이 판에서 켤 수 없는 실험이 있다(공개판, 12/2 「추후 배포 예정」): 설정 › 기능이 LATER_IN_PUBLIC의 꺼진 줄을 흐리게 보인다.
 * groupRoom = 단체방 · 토론이 켜져 있는가 (아직 플러그인이 아니라 plugins에 줄이 없다)
 */
export const PluginsView = z.object({ plugins: z.array(PluginRow), later: z.boolean(), groupRoom: z.boolean() }).strict()

// ---------- 요청 ----------
export const PluginBody = z.object({ installed: z.boolean() }).strict()

export type PluginRow = z.infer<typeof PluginRow>
export type PluginsView = z.infer<typeof PluginsView>
export type PluginBody = z.infer<typeof PluginBody>

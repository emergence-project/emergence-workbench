/**
 * 앱에 든 지침을 사용자의 글로 바꾼 것 (명세 157). 글마다 파일 하나를 개인 저장소 사본의 rules/app/<이름>.md에 둔다: 공통 규칙(rules/research.md)의 옆이다.
 * 머리말은 셋이다: use(쓰는 글) · updated(고친 날) · app(고칠 때 본 앱의 글의 hash). 되돌리기는 파일을 지우지 않고 use만 바꾼다.
 * 어느 글을 보낼지는 pickGuide 하나가 정한다: 대화의 지침(agentGuide.ts) · 양식(agentForms.ts) · 환경 화면(agentEnvironments.ts) · MCP rules가 함께 쓴다.
 * 여기서는 읽기와 글 만들기만 한다. 저장은 화면의 요청만 받는 routes/myGuides.ts가 한다.
 * 자리는 늘 앱 설정 폴더 안이다: 에이전트의 고치기 도구와 격리된 명령이 닿지 못하는 곳이다. 그래서 RW_COMMON_RULES는 따르지 않는다
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter, type MyGuideId } from '@rw/core'
import type { MyGuideState } from '@rw/core/contract/settings'
import { hashOf, localDate } from './fsutil.js'

export const myGuidePath = (configDir: string, id: MyGuideId): string => path.join(configDir, 'personal', 'rules', 'app', `${id}.md`)

/** 앞뒤 빈 줄과 줄바꿈의 꼴은 글의 차이로 보지 않는다 */
const clean = (text: string) => text.replace(/\r\n/g, '\n').trim()
export const guideHash = (text: string): string => hashOf(clean(text))

interface MyFile { use: 'mine' | 'app'; readable: boolean; body: string; app: string | null; updated: string | null }

function parse(raw: string): MyFile {
  const f = frontMatter(raw)
  let head: unknown
  try { head = f && YAML.parse(f.yaml) } catch { /* 읽지 못한 머리말 */ }
  const get = (k: string): unknown => (head && typeof head === 'object' ? Reflect.get(head, k) : undefined)
  const str = (v: unknown) => (typeof v === 'string' ? v : v instanceof Date ? localDate(v) : null)
  const use = get('use')
  // 쓰는 글을 읽지 못하면 내 글을 고른 것으로 보되, 믿지 않고 앱의 글을 보낸다
  return { use: use === 'app' ? 'app' : 'mine', readable: use === 'app' || use === 'mine', body: clean(f?.body ?? raw), app: str(get('app')), updated: str(get('updated')) }
}

/** 내 글의 파일. 없으면 null, 있는데 읽지 못하면 readable: false */
export function readMyGuide(configDir: string | undefined, id: MyGuideId): MyFile | null {
  if (!configDir) return null
  try { return parse(fs.readFileSync(myGuidePath(configDir, id), 'utf8')) } catch (e) {
    if (e instanceof Error && 'code' in e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return null
    return { use: 'mine', readable: false, body: '', app: null, updated: null }
  }
}

export interface Picked { text: string; state?: MyGuideState }

/** 대화가 받을 글을 고른다. app = 지금 앱의 글. 내 글이 비었거나 읽지 못하면 앱의 글이다 */
export function pickGuide(configDir: string | undefined, id: MyGuideId, app: string): Picked {
  const f = readMyGuide(configDir, id)
  if (!f) return { text: app }
  const problem = f.use === 'app' ? null : !f.readable ? 'unreadable' : !f.body ? 'empty' : null
  const using = f.use === 'mine' && !problem ? 'mine' : 'app'
  return { text: using === 'mine' ? f.body : app, state: { use: f.use, using, problem, changed: f.app !== guideHash(app) } }
}

/** 저장할 파일: 머리말의 다른 칸은 두고 준 칸만 바꾼다. body를 주지 않으면 있던 글 그대로 */
export function composeMyGuide(before: string, o: { use: 'mine' | 'app'; body?: string; app?: string; updated?: string }): string {
  const f = frontMatter(before)
  let doc = f ? YAML.parseDocument(f.yaml) : new YAML.Document({})
  if (doc.errors.length || !YAML.isMap(doc.contents)) doc = new YAML.Document({})
  doc.set('use', o.use)
  if (o.updated) doc.set('updated', o.updated)
  if (o.app) doc.set('app', o.app)
  return `---\n${doc.toString({ lineWidth: 0 })}---\n\n${clean(o.body ?? f?.body ?? before)}\n`
}

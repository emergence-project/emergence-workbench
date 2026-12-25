/**
 * 환경마다 사용자가 더한 폴더 (명세 138 PR 1, 서버 routes/envFolders.ts). 앱이 도는 컴퓨터의 폴더이고 다른 컴퓨터와 맞추지 않는다.
 */
import { z } from 'zod'
import { CHAT_ENVS } from '../agent-kinds.js'

const Env = z.enum(CHAT_ENVS)
/** read = 읽기, write = 읽기와 수정 */
export const FolderAccess = z.enum(['read', 'write'])

/**
 * 환경의 네트워크 (명세 138 PR 2). all = 모든 사이트(처음 값). 거짓이면 sites에 적은 사이트와, packages면 패키지 관리자가 꾸러미를 받는 곳에만 묻지 않고 접속한다.
 * sites는 호스트 이름 또는 `*.example.org`
 */
export const EnvNet = z.object({ all: z.boolean(), packages: z.boolean(), sites: z.array(z.string().min(1).max(253)) }).strict()
/** 환경 하나 · 대화 하나에 적는 사이트의 수. 넘으면 자르지 않고 거절한다 */
export const SITES_MAX = 200
export type EnvNet = z.infer<typeof EnvNet>

/** 그 환경의 격리에 되풀이해 막힌 일 하나 (envBlocked.ts): 앱 도구를 만들 후보. program = 명령의 프로그램이나 도구 이름, place = 막힌 폴더 · 사이트 */
export const EnvBlocked = z.object({ program: z.string(), place: z.string(), count: z.number(), at: z.string() }).strict()
export type EnvBlocked = z.infer<typeof EnvBlocked>

/**
 * GET /settings/env-folders, 그리고 더하기 · 빼기의 답. problem = 지금 쓰이지 않는 까닭 (없어짐 · 링크로 바뀜 · 더할 수 없는 폴더가 됨). lowered = 「읽기와 수정」이지만 지금은 「읽기」로만 쓰이는 까닭.
 * walls = 그 환경의 Claude 대화에 격리가 걸려 폴더가 쓰이는가 (맥이 아니거나 격리를 껐으면 거짓)
 */
export const EnvFoldersView = z.object({
  /** 앱이 도는 컴퓨터의 홈: 화면이 이 홈만 ~로 줄인다 */ home: z.string(),
  envs: z.array(z.object({ env: Env, walls: z.boolean(), folders: z.array(z.object({ path: z.string(), access: FolderAccess, problem: z.string().optional(), lowered: z.string().optional() }).strict()), net: EnvNet, blocked: z.array(EnvBlocked) }).strict()),
  /** 추가 · 접근 바꾸기 · 제거의 답에만. covered = 이미 품은 상위 폴더가 있어 넣지 않음 (editable = 「읽기」를 골랐지만 그 상위를 따라 수정할 수 있음), merged = 목록에서 합친 하위 폴더, confirm = 합치거나 제거하면 수정할 수 있게 되는 하위 폴더라 아직 바꾸지 않음 (사용자가 확인하면 merge에 담아 다시 보낸다) */
  said: z.object({ covered: z.string().optional(), editable: z.literal(true).optional(), merged: z.array(z.string()).optional(), confirm: z.array(z.string()).optional() }).strict().optional(),
}).strict()
export type EnvFoldersView = z.infer<typeof EnvFoldersView>

/** POST /settings/env-folders. 이미 있는 폴더면 access를 바꾼다. 더할 수 없으면 400과 까닭. merge = 합쳐서 수정할 수 있게 되어도 된다고 사용자가 확인한 하위 폴더 */
export const AddFolderBody = z.object({ env: Env, path: z.string().min(1).max(4096), access: FolderAccess, merge: z.array(z.string()).optional() }).strict()
export type AddFolderBody = z.infer<typeof AddFolderBody>

/** POST /settings/env-folders/remove. path는 목록에 적힌 그대로. merge = 제거하면 수정할 수 있게 되어도 된다고 사용자가 확인한 폴더 */
export const RemoveFolderBody = z.object({ env: Env, path: z.string().min(1).max(4096), merge: z.array(z.string()).optional() }).strict()
export type RemoveFolderBody = z.infer<typeof RemoveFolderBody>

/** POST /settings/env-net: 환경 하나의 네트워크를 통째로 바꾼다. 받지 않는 사이트가 있으면 400과 까닭 */
export const EnvNetBody = EnvNet.extend({ env: Env }).strict()
export type EnvNetBody = z.infer<typeof EnvNetBody>

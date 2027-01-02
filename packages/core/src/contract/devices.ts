// 서버 › 기기 (11/20 사용자 "클로드 기기관리처럼", 시안 1단계): 이 앱을 쓰는 컴퓨터마다 한 줄.
// 컴퓨터마다 개인 저장소의 _settings/<컴퓨터>/device.yaml에 이름 · 마지막 맞춘 때 · 앱 버전 · 로그인한 계정 이름을 올리고, 다른 컴퓨터가 그것을 읽는다
import { z } from 'zod'
import { LimitWindow } from './claudeAccounts.js'

/** 그 컴퓨터에 로그인한 계정. 이름과 요금제만 (이메일 · 열쇠는 올리지 않는다) */
export const DeviceAccount = z.object({
  kind: z.enum(['github', 'claude', 'codex', 'google']),
  /** GitHub 로그인 이름, 또는 더한 Claude · Codex 계정의 이름 */
  name: z.string().optional(),
  /** 앱으로 더한 Claude · Codex 계정의 번호 (12/2: 다른 기기에서 이 계정을 뺄 때 가리킨다). 기기 기본 로그인에는 없다. 이 칸을 모르는 옛 버전은 버린다 (knownOnly) */
  id: z.string().max(100).optional(),
  plan: z.string().optional(),
  /**
   * Claude · Codex 계정의 5시간 · 이번 주 한도 (12/1 「기기별 계정을 모아 보는 한 쪽」): 서버에 1분마다 보내는 알림에만 싣고 개인 저장소의 device.yaml에는 적지 않는다.
   * 이 칸을 모르는 옛 버전은 계약 검사 앞에서 버린다 (knownOnly)
   */
  limits: z.object({ five: LimitWindow.optional(), week: LimitWindow.optional(), at: z.string() }).strict().optional(),
  /** 앱으로 더했지만 로그인하지 않은(풀린) 계정 (12/2 「다른 기기에 로그인하기」): 다른 기기 화면에서 「로그인」을 건다 */
  off: z.literal(true).optional(),
  /**
   * 로그인 중 (12/2): 로그인 주소 · Codex의 한 번 쓰는 코드 · 오류. 서버에 보내는 알림에만 싣고 개인 저장소의 device.yaml에는 적지 않는다.
   * 다른 기기 화면이 이 주소로 로그인하고, Claude는 받은 코드를 로그인 일(code)로 돌려보낸다
   */
  signing: z.object({ url: z.string().max(2000).optional(), userCode: z.string().max(40).optional(), error: z.string().max(300).optional() }).strict().optional(),
}).strict()
/** 목록에서 제거한 기기 하나: 이때(at) 뒤로 그 기기가 알리지 않았으면 줄을 숨긴다 */
export const DeviceGone = z.object({ name: z.string().min(1).max(100), at: z.string().max(40) }).strict()
/** 컴퓨터가 올리는 기기 정보 (개인 저장소의 device.yaml, 서버에 1분마다 보내는 것) */
export const DeviceRecord = z.object({
  /** 개인 저장소의 컴퓨터 폴더 이름 (호스트 이름) */
  name: z.string().min(1).max(100),
  /** 보일 이름 (맥의 컴퓨터 이름) */
  label: z.string().max(200).optional(),
  /** 마지막으로 본 때 */
  seen: z.string().max(40),
  version: z.string().max(40).optional(),
  os: z.string().max(100).optional(),
  /** 그 컴퓨터에서 앱을 쓰는 사용자 계정의 이름 (2027-01-02): 다른 기기의 터미널이 ssh로 들어갈 때 쓴다. 이 칸을 모르는 옛 버전은 버린다 (knownOnly) */
  login: z.string().max(100).optional(),
  accounts: z.array(DeviceAccount).max(30),
  /** 이 컴퓨터에서 「목록에서 제거」한 다른 기기와 그때 (2027-01-01, 서버 removedDevices.ts). 이 칸을 모르는 옛 버전은 버리고 그 줄을 그대로 보인다 */
  removed: z.array(DeviceGone).max(50).optional(),
}).strict()
/**
 * 피드백 돕기 (11/23 안 A): 서버가 아닌 맥이 켜 두면 서버의 자리가 찼을 때 넘치는 피드백을 서버가 그 맥에 맡긴다.
 * slots = 한 번에 맡는 수, busy = 지금 그 맥에서 도는 피드백 대화 수
 */
export const DeviceHelper = z.object({ slots: z.number().int().min(1).max(3), busy: z.number().int().min(0).max(50) }).strict()
/** 다른 기기에서 뺄 계정 하나 (12/2 「다른 기기 계정 빼기」): 앱으로 더한 Claude · Codex 계정만 */
export const DeviceAccountRef = z.object({ kind: z.enum(['claude', 'codex']), id: z.string().min(1).max(100) }).strict()
/**
 * 다른 기기에 거는 계정 일 (12/2 「다른 기기에 로그인하기」): 더하고 로그인 시작 · 다시 로그인 · 브라우저가 준 코드 넘기기.
 * 서버가 걸어 두었다가 그 기기의 다음 알림 답으로 한 번 보낸다 (메모리에만, 10분 뒤 거둠)
 */
export const DeviceAccountJob = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), kind: z.enum(['claude', 'codex']), name: z.string().trim().min(1).max(30), type: z.enum(['subscription', 'console']).optional() }).strict(),
  z.object({ op: z.literal('login'), kind: z.enum(['claude', 'codex']), id: z.string().min(1).max(100) }).strict(),
  z.object({ op: z.literal('code'), kind: z.enum(['claude', 'codex']), id: z.string().min(1).max(100), code: z.string().trim().min(1).max(500) }).strict(),
])
/** 새 버전을 받아 두고 다시 시작을 미루는 중 (11/29 0½단계): 기다리는 에이전트 대화 수와 언제부터 */
export const DeviceWaiting = z.object({ chats: z.number().int().min(0).max(999), since: z.string().max(40) }).strict()
/** 서버에 1분마다 보내는 알림: 기기 정보 + 피드백 돕기 (keys = 그 맥에서 도는 피드백 대화가 맡은 항목: 그 맥이 꺼지면 서버가 맡음을 푼다) */
export const DeviceBeat = DeviceRecord.extend({
  helper: DeviceHelper.extend({ keys: z.array(z.string().max(300)).max(50) }).strict().optional(),
  /** 함께 쓰는 상태의 계약 번호 (contract/sharedVersion.ts, 11/29). 이 칸이 없는 알림은 그 전 버전의 앱이다 */
  contract: z.number().int().min(1).max(9999).optional(),
  waiting: DeviceWaiting.optional(),
  /**
   * 앱으로 더한 Claude · Codex 계정 전부 (로그인이 풀린 것도, 12/2 검토): 서버가 걸어 둔 계정 빼기가 끝났는지 이것으로 본다.
   * accounts에는 로그인한 계정만 있어, 로그인이 풀린 계정을 빠진 것으로 잘못 보지 않게. 이 칸이 없는 알림(옛 버전 · 읽지 못함)으로는 끝났다고 보지 않는다
   */
  added: z.array(DeviceAccountRef).max(60).optional(),
  /** 받은 계정 일이 실패한 까닭 (12/2): 실패 뒤 10분 동안 싣는다 */
  jobError: z.string().max(300).optional(),
}).strict()
/** 앱 버전을 읽는 말로 (서버 deviceBuild.ts): 마지막 업데이트 번호 · 시각, 이 컴퓨터보다 몇 개 뒤 · 앞 */
export const DeviceBuild = z.object({ pr: z.number().int().optional(), at: z.string().max(40), behind: z.number().int(), ahead: z.number().int() }).strict()
export const Device = DeviceRecord.extend({
  /** version(커밋)을 이 컴퓨터의 앱 저장소에서 찾았을 때만. 목록을 볼 때 붙이고, 컴퓨터끼리 주고받지는 않는다 */
  build: DeviceBuild.optional(),
  /** 지금 이 화면을 연 컴퓨터 */
  this: z.boolean(),
  /** 켜져 있나: 서버에 3분 안에 알렸거나, 서버가 없으면 2시간 안에 개인 저장소와 맞췄나. 이 컴퓨터는 늘 true */
  online: z.boolean(),
  /** 서버가 실시간으로 본 값인가 (아니면 개인 저장소에 올린 마지막 값) */
  live: z.boolean().optional(),
  /** 서버 컴퓨터 */
  server: z.boolean().optional(),
  /** 로그아웃을 걸어 두었고, 그 컴퓨터의 계정이 빠진 것을 서버가 아직 보지 못했다 (서버를 다시 켜도 남는다) */
  logout: z.boolean().optional(),
  /** 피드백 돕기를 켠 맥 (서버가 본 값) */
  helper: DeviceHelper.optional(),
  /** 그 컴퓨터가 알린 계약 번호. 있으면 「지금 업데이트」를 알아듣는 버전이다 (11/29) */
  contract: z.number().int().optional(),
  /** 새 버전을 받아 두고 에이전트 대화를 기다리는 중 */
  waiting: DeviceWaiting.optional(),
  /**
   * 「지금 업데이트」의 상태 (11/29): pending = 걸어 두었고 그 컴퓨터의 다음 알림을 기다린다 (알리지 않으면 10분 뒤 거둔다),
   * sent = 알림의 답으로 한 번 전했다 (다시 전하지 않는다. 그 컴퓨터의 다음 알림 때 이 표시도 사라진다)
   */
  update: z.enum(['pending', 'sent']).optional(),
  /** 걸어 두었고 그 컴퓨터에서 아직 빠지지 않은 계정 (12/2). 그 컴퓨터가 다음에 알릴 때 받아 뺀다 */
  removing: z.array(DeviceAccountRef).max(30).optional(),
  /** 걸어 두었고 그 컴퓨터가 아직 받지 않은 계정 일 수 (12/2) */
  jobs: z.number().int().min(0).max(99).optional(),
  /** 그 컴퓨터가 알린, 받은 계정 일의 실패 까닭 (12/2) */
  jobError: z.string().max(300).optional(),
}).strict()
/** 서버 (11/20 2단계): 개인 저장소의 _settings/server.yaml에 적힌 컴퓨터. 다른 컴퓨터는 Tailscale 주소로 1분마다 알린다 */
export const DeviceServer = z.object({
  machine: z.string(),
  label: z.string().optional(),
  /** 이 컴퓨터가 서버 */
  this: z.boolean(),
  /** 이 컴퓨터가 서버에 마지막으로 닿은 때 (서버면 없음) */
  reached: z.string().optional(),
  /** 마지막으로 닿지 못한 까닭 */
  error: z.string().optional(),
}).strict()
export const Devices = z.object({
  devices: z.array(Device),
  /** 개인 저장소와 맞추는 중인가 (아니면 다른 컴퓨터가 보이지 않는다) */
  shared: z.boolean(),
  server: DeviceServer.nullable(),
}).strict()
/**
 * 서버가 받은 알림의 답: 서버가 본 기기 목록과, 이 컴퓨터를 로그아웃할지.
 * feedback = 서버가 이 맥에 맡긴 피드백 (한 대화에 묶어 시작), drop = 이 맥이 늦어 서버가 맡음을 푼 항목 (그 대화를 멈춘다)
 */
export const DeviceBeatReply = z.object({
  devices: z.array(Device), logout: z.boolean(), feedback: z.array(z.string()).optional(), drop: z.array(z.string()).optional(),
  /** 「지금 업데이트」(11/29): 받은 컴퓨터는 새 버전을 받아 대화를 기다리지 않고 다시 시작한다. 한 번만 실어 보낸다. 이 칸을 모르는 옛 버전은 버린다 */
  update: z.boolean().optional(),
  /** 이 컴퓨터에서 뺄 계정 (12/2): 받은 컴퓨터가 그 계정을 로그아웃하고 로그인 폴더를 지운다. 빠진 것을 서버가 볼 때까지 다시 보낸다. 이 칸을 모르는 옛 버전은 버린다 */
  remove: z.array(DeviceAccountRef).max(30).optional(),
  /** 이 컴퓨터가 할 계정 일 (12/2 「다른 기기에 로그인하기」). 한 번만 보낸다. 이 칸을 모르는 옛 버전은 버린다 */
  jobs: z.array(DeviceAccountJob).max(10).optional(),
  /** 서버의 계약 번호: 이 컴퓨터와 다르면 이 컴퓨터는 서버의 상태를 읽기만 한다 */
  contract: z.number().int().optional(),
}).strict()
export const DeviceLogoutBody = z.object({ name: z.string().min(1).max(100) }).strict()
/** 다른 기기의 계정 빼기를 서버에 전한다 (서버가 아닌 맥 → 서버) */
export const DeviceRemoveBody = z.object({ name: z.string().min(1).max(100), kind: z.enum(['claude', 'codex']), id: z.string().min(1).max(100) }).strict()
/** 다른 기기에 계정 일을 건다 (화면 → 이 컴퓨터, 서버가 아닌 맥 → 서버) */
export const DeviceJobBody = z.object({ name: z.string().min(1).max(100), job: DeviceAccountJob }).strict()
export const DeviceOk = z.object({ ok: z.literal(true) }).strict()

export type DeviceAccount = z.infer<typeof DeviceAccount>
export type DeviceGone = z.infer<typeof DeviceGone>
export type DeviceAccountRef = z.infer<typeof DeviceAccountRef>
export type DeviceAccountJob = z.infer<typeof DeviceAccountJob>
export type Device = z.infer<typeof Device>
export type DeviceBuild = z.infer<typeof DeviceBuild>
export type Devices = z.infer<typeof Devices>
export type DeviceRecord = z.infer<typeof DeviceRecord>
export type DeviceBeat = z.infer<typeof DeviceBeat>
export type DeviceHelper = z.infer<typeof DeviceHelper>
export type DeviceWaiting = z.infer<typeof DeviceWaiting>
export type DeviceServer = z.infer<typeof DeviceServer>
export type DeviceBeatReply = z.infer<typeof DeviceBeatReply>
export type DeviceOk = z.infer<typeof DeviceOk>

/** 대화를 서버에서 (3단계, 11/20 사용자 「A 서버에서 돌리기」 · 「그렇게하자」): 서버가 다른 컴퓨터면 대화 · 중앙은 서버에서 돌고,
 * 이 컴퓨터에서 돈 대화는 같은 목록에 「이 맥」으로 함께 보인다 (새 대화에서 「이 맥」을 고르면 이 컴퓨터에서) */
export const ChatPlace = z.object({
  /** 서버로 정한 컴퓨터 (없으면 null: 대화는 늘 이 컴퓨터에서) */
  server: z.object({ machine: z.string(), label: z.string().optional(), this: z.boolean() }).strict().nullable(),
  /** 새 대화 · 중앙을 서버에서 돌리는가 (서버가 다른 컴퓨터일 때) */
  remote: z.boolean(),
  /** 서버의 실시간 알림을 받고 있는가 */
  live: z.boolean(),
  /** 서버에 닿지 못한 까닭 */
  error: z.string().optional(),
  /** 서버와 계약 번호가 달라 이 컴퓨터는 서버의 상태를 읽기만 한다 (11/29 결정 14). older = 업데이트할 쪽 */
  readOnly: z.object({ here: z.number().int(), server: z.number().int(), older: z.enum(['here', 'server']) }).strict().optional(),
  /** 서버 화면의 주소 (서버가 다른 컴퓨터이고, 그 화면이 열쇠 없이 열릴 때만. Tailscale https 주소). 상단바 「서버 화면 열기」와 데스크톱 창이 창 안에서 열어도 되는 주소 (1단계, 11/30) */
  url: z.string().optional(),
  /** 서버에 닿는지 안다: 앱 서버가 켜진 뒤 첫 연결 시도가 끝났고, 닿았으면 서버 화면이 열리는지도 따져 봤다. 모르는 동안 화면은 연결 표시를 보이지 않는다 */
  checked: z.boolean(),
  /** 이어졌던 서버 알림이 끊겨 1분 안에서 다시 잇는 중 (그동안 「오프라인 사본」을 보이지 않는다) */
  reconnecting: z.literal(true).optional(),
  /** 이 컴퓨터 설정 「닿으면 서버 화면으로 열기」: 창을 연 뒤 서버에 닿아 있으면 한 번 서버 화면으로 넘어간다 (config.yaml openServer) */
  open: z.boolean(),
}).strict()
export type ChatPlace = z.infer<typeof ChatPlace>
/** POST /chat-place/go: 서버 화면을 열 주소 */
export const ChatPlaceGo = z.object({ url: z.string() }).strict()
export type ChatPlaceGo = z.infer<typeof ChatPlaceGo>
/** PUT /api/chat-place/open */
export const ChatPlaceOpenBody = z.object({ on: z.boolean() }).strict()

/**
 * 설정 › 고급 › 「여러 기기로 쓰기」 (12/2 공개 배포 준비): 꺼져 있으면 서버 맥 · 폰에서 보기 · 기기 관리 · 다른 기기의 계정 · 다른 컴퓨터의 프로젝트 ·
 * 새 대화의 「대화 도는 곳」 · 상단바 서버 표시가 화면에 보이지 않는다. 이 컴퓨터의 config.yaml `multiDevice:` (서버 routes/multiDevice.ts)
 */
export const MultiDevice = z.object({
  on: z.boolean(),
  /** 끌 수 없는 까닭: server = 서버를 정해 두었다(대화 · 기기 알림이 서버로 간다), phone = 폰에서 보기가 켜져 있다 */
  locked: z.enum(['server', 'phone']).optional(),
  /** 서버로 정한 컴퓨터의 이름 (정해 두었을 때) */
  server: z.string().optional(),
  /** 「전원에 연결되어 있으면 잠자지 않기」 (12/29, 서버 keepAwake.ts). 이 스위치가 듣는 맥에서 켜져 있을 때만 있다 */
  awake: z.boolean().optional(),
}).strict()
export type MultiDevice = z.infer<typeof MultiDevice>
/** PUT /api/multi-device: 바꿀 것만 보낸다 */
export const MultiDeviceBody = z.object({ on: z.boolean().optional(), awake: z.boolean().optional() }).strict()

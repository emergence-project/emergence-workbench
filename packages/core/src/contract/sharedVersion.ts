// 함께 쓰는 상태의 계약 버전 (2026-11-29 결정 14 「버전이 다르면 읽기만 + 업데이트 안내」).
// 서버로 정한 컴퓨터 한 곳에 두고 여러 기기가 읽고 쓰는 상태(에이전트 대화 · 중앙 · 방 · 피드백 맡기기 · 함께 쓰는 설정)의 모양을 가리킨다.
// 기기와 서버의 이 번호가 다르면 그 기기는 서버의 상태를 읽기만 한다: 옛 버전이 모르는 칸을 지우거나 새 버전이 옛 서버가 모르는 칸을 써서 상태가 깨지지 않게.

/**
 * 지금 계약 번호. 옛 버전의 앱이 읽거나 쓰면 깨지게 함께 쓰는 상태의 모양을 바꿀 때만 1 올린다
 * (칸을 더해도 옛 버전이 그대로 읽고 쓸 수 있으면 올리지 않는다). 번호를 올린 PR이 합쳐지면 서버와 기기가
 * 모두 새 버전이 될 때까지 옛 쪽 기기는 읽기만 하므로, 올린 까닭을 PR 설명에 적는다
 */
export const SHARED_CONTRACT = 4
// 2 (12/1 대화 종류별 설정): 함께 쓰는 설정에 kinds(대화 종류마다 시작 권한 · 모델 · 노력)를 더했다. 옛 서버는 그 칸을 조용히 버려(normalizeAgentSettings)
//   「서버와 맞춤」을 켠 맥의 고침이 저장된 것처럼 보이고 서버 대화에는 먹지 않는다. 계정 장부의 대화 종류에도 하위 · 기록을 더했다
// 3 (12/26 명세 138, 에이전트 설정을 하나로): 함께 쓰는 설정에 start(새 설치의 시작 권한)를 더했고, 모델 · 노력 · 계정은 기본 하나만, Codex · Gemini의 상한은 두 칸 가운데 좁은 쪽만 쓴다.
//   앞 버전의 기기가 종류마다 고른 값이나 한쪽 상한만 넓힌 값은 새 서버에서 저장된 것처럼 보이고 먹지 않는다. 앞 버전의 서버는 새 기기가 보낸 start를 조용히 버린다
// 4 (12/29 명세 168, 어느 에이전트나 검토자): 함께 쓰는 설정에 reviewBy(자동 검토의 검토자)를 더했다. 앞 버전의 서버는 그 칸을 조용히 버리고, 앞 버전의 기기가 고른 검토자(per.role)는 reviewBy가 있는 서버에서 먹지 않는다

/** 번호를 모르는 쪽(이 칸이 생기기 전의 앱)은 1로 본다: 번호를 처음 넣은 버전과 그 전 버전은 모양이 같다 */
export function contractOf(v: unknown): number {
  const n = typeof v === 'string' && /^\d{1,4}$/.test(v) ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : 1
}

/** 계약이 다를 때 어느 쪽을 업데이트해야 하나: 번호가 낮은 쪽 */
export type ContractGap = { here: number; server: number; older: 'here' | 'server' }
export function contractGap(here: unknown, server: unknown): ContractGap | null {
  const h = contractOf(here), s = contractOf(server)
  return h === s ? null : { here: h, server: s, older: h < s ? 'here' : 'server' }
}

// 설정 › 고급 › 「여러 기기로 쓰기」 (12/2 공개 배포 준비, 사용자 결정 「기본은 맥 한 대 혼자 쓰기」):
// 켜져 있는지는 이 컴퓨터의 config.yaml `multiDevice:`와 지금 상태로 정한다. 끄면 화면에서 여러 기기 칸을 감출 뿐이고,
// 기기 알림 · 대화 넘기기는 서버 설정(개인 저장소의 _settings/server.yaml)을 따른다.
// 그래서 서버를 정해 두었거나 폰에서 보기가 켜져 있으면 끌 수 없다(감춘 채로 대화가 서버에서 도는 일이 없게).
import type { MultiDevice } from '@rw/core/contract/devices'

export interface MultiDeviceFacts {
  /** config.yaml에 적은 값 (사용자가 켜고 끈 것). 없으면 undefined */
  saved: boolean | undefined
  /** 새 설치 표식(firstRun)이 있는가: 12/2부터 처음 켠 설치 (registryConfig.ts markFirstRun, 실험 기능 기본값과 같은 판별) */
  newInstall: boolean
  /** 서버로 정한 컴퓨터의 이름 (개인 저장소 사본의 _settings/server.yaml). 없으면 null */
  server: string | null
  /** 폰에서 보기(Tailscale serve)가 켜져 있는가 */
  phone: boolean
}

/**
 * 규칙: 서버를 정해 두었거나 폰에서 보기가 켜져 있으면 켜짐(끌 수 없음). 아니면 사용자가 적은 값.
 * 적은 적이 없으면 새 설치는 끔, 옛 설치(표식 없음)는 켬: 업데이트 전의 맥은 지금처럼 모든 칸이 보인다.
 * 옛 설치를 서버 · 기기 흔적으로만 가르지 않는 까닭: 개인 저장소를 아직 받지 못했거나 Tailscale 상태를 읽기 전에는 흔적이 안 보여, 쓰던 칸이 잠깐이라도 사라질 수 있다
 */
export function multiDeviceOf(f: MultiDeviceFacts): MultiDevice {
  const locked = f.server !== null ? 'server' : f.phone ? 'phone' : undefined
  return { on: !!locked || (f.saved ?? !f.newInstall), ...(locked && { locked }), ...(f.server !== null && { server: f.server }) }
}

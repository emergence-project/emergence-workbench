// 설정 › 고급 › 「여러 기기로 쓰기」 (12/2 공개 배포 준비, 사용자 결정 「기본은 맥 한 대 혼자 쓰기」):
// 꺼져 있으면 서버 맥 · 폰에서 보기 · 기기 관리 · 다른 기기의 계정 · 다른 컴퓨터의 프로젝트 · 새 대화의 「대화 도는 곳」 · 상단바 서버 표시가 보이지 않는다.
// 동기화(GitHub 올리기 · 받기)는 혼자 써도 필요해 그대로 둔다. 값은 이 컴퓨터의 config.yaml (서버 multiDevice.ts), 설정 쪽은 MultiDeviceSettings.tsx
import { useQuery } from '@tanstack/react-query'
import { devicesApi } from './api/devices'
import { qk } from './queries'

/** 여러 기기로 쓰기가 켜져 있는가. 읽기 전에는 false: 혼자 쓰는 맥에 여러 기기 칸이 잠깐 보였다 사라지지 않게 */
export function useMultiDevice(): boolean {
  return useQuery({ queryKey: qk.multiDevice, queryFn: devicesApi.multiDevice, staleTime: Infinity }).data?.on ?? false
}

// 관리자 앱인지 가른다 (11/13 사용자 "관리자가 아니면 비활성화"). 피드백 울타리 밖에 두어 실험 · 연구 목록 라우트가 피드백 파일을 부르지 않게 한다.

/** 관리자 앱이 아닌 앱인가: 중계로 보내거나(옛 판별) 개인 저장소 없이 쓰는 앱(server.ts outside, 12/12). 앱 고치기 · 실험 · 화면의 admin이 이것으로 갈린다 */
export const outsideApp = (o: { outside?: boolean; feedbackRelay?: string }): boolean => !!o.outside || !!o.feedbackRelay

// 관리자 앱인지 가른다 (11/13 사용자 "관리자가 아니면 비활성화"). 피드백 울타리 밖에 두어 실험 · 연구 목록 라우트가 피드백 파일을 부르지 않게 한다.

/**
 * 관리자 앱이 아닌 앱인가: 개인 저장소 없이 쓰거나(server.ts outside, 12/12),
 * 앱 저장소에 올릴 권한이 없는 앱(appPush.ts, 12/12 「올릴 권한 있으면 켜기」). 앱 고치기 · 실험 · 화면의 admin이 이것으로 갈린다.
 * 올릴 권한은 앱을 연 뒤에 바뀔 수 있다 (appPush.ts appPushAtStart, 명세 141): 켤 때 한 번 정해 두지 말고 쓸 때마다 부른다
 */
export const outsideApp = (o: { outside?: boolean; appPush?: { push: boolean } | null }): boolean => !!o.outside || o.appPush?.push === false

/** 지금은 앱 저장소에 올릴 권한이 없는가 (켤 때 있던 것이 없어진 경우도) */
export const pushLocked = (o: { appPush?: { push: boolean } | null }): boolean => o.appPush?.push === false

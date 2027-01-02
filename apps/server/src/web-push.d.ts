/** web-push에서 쓰는 것만 (라이브러리에 타입이 없다). 쓰는 곳은 phoneAlerts.ts 하나. 실제 모양과 맞는지는 phoneAlerts.test.ts의 「실제 라이브러리로 보내기」가 본다 */
declare module 'web-push' {
  interface Sent { statusCode: number }
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string }
  export function sendNotification(
    sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string,
    options: { vapidDetails: { subject: string; publicKey: string; privateKey: string }; TTL: number; urgency: 'high' | 'normal'; topic?: string; timeout?: number },
  ): Promise<Sent>
}

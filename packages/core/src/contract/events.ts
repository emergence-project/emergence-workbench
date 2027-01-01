/** 실시간 알림(/api/events)이 살아 있는지 화면이 묻는 말과 서버의 답. 알림(JSON)과 섞이지 않는 글자 그대로다 */
export const EVENTS_PING = 'ping'
export const EVENTS_PONG = 'pong'
/** 사용자가 이 기기의 연결을 끊어 서버가 닫았다 (명세 187). 웹소켓의 닫는 번호 */
export const EVENTS_CUT = 4001

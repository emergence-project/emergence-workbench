/**
 * 시스템 앱으로 여는 파일 종류: 문서·그림·글·웹 쪽만 (웹 쪽은 브라우저가 연다, 12/22 사용자 결정). 받은(clone) 저장소의 .command·.app·스크립트는 열지(실행하지) 않는다.
 * 서버(materials.ts openWithSystem)가 이것으로 거절하고, 화면은 거절할 파일에 「맥 앱으로 열기」를 보이지 않는다
 */
export const APP_OPENABLE = /\.(pdf|key|pages|numbers|pptx?|docx?|xlsx?|png|jpe?g|gif|svg|webp|tiff?|eps|ai|txt|md|csv|tex|bib|html?)$/i

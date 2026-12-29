/**
 * 시스템 앱으로 여는 파일 종류: 문서·그림·글·웹 쪽만 (웹 쪽은 브라우저가 연다, 12/22 사용자 결정). 받은(clone) 저장소의 .command·.app·스크립트는 열지(실행하지) 않는다.
 * 자료 파일(tsv · json · h5 …)과 tikz · ipynb도 연다 (명세 163). 코드(.py · .js)는 연결된 앱에 따라 실행될 수 있어 열지 않는다.
 * 서버(materials.ts openWithSystem)가 이것으로 거절하고, 화면은 거절할 파일에 「맥 앱으로 열기」를 보이지 않는다
 */
export const APP_OPENABLE = /\.(pdf|key|pages|numbers|pptx?|docx?|xlsx?|png|jpe?g|gif|svg|webp|tiff?|eps|ai|txt|md|csv|tex|tikz|bib|html?|tsv|jsonl?|h5|hdf5|nc|parquet|npz|npy|ipynb)$/i

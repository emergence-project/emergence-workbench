// 편집기에 글이 들어올 때까지 기다린다 (편집기 틀만 먼저 그려진다)
const EDITOR_TEXT = '[data-ui="LaTeX 편집기"] .cm-line:not(:has(br:only-child))'

/** 찍을 화면: [파일 이름, 주소(#뒤), 그려졌다고 볼 부위(data-ui, '['로 시작하면 선택자), 찍기 전에 누를 부위(data-ui 또는 그 목록, 없어도 됨)] — {rid}는 예제 연구 id.
 *  이름이 `dark-`로 시작하면 다크 모드(시스템 설정 흉내)로 찍는다. --theme dark면 모든 화면을 다크로 찍는다(다크 값을 고칠 때 확인용).
 *  @typedef {[name: string, hash: string, ui?: string, click?: string | string[]]} Screen
 *  @type {Screen[]} */
export const DEFAULT_SCREENS = [
  ['home', '#/', '홈'],
  // 홈 카드 보기 (10/5 시안 5단계). 보기는 기억되므로 목록 보기(home)보다 뒤에 둔다
  // 한 일 달력 (10/27): 홈 아래의 달력까지 내려 찍는다. 구글 예제 일정에 여러 날 일정이 있다
  ['home-calendar', '#/', '한 일 달력'],
  // 달력 메모 (12/1, 12/6부터 더하는 위젯): 달력 오른쪽에 달력 메모 위젯을 둔 배치를 넣고(shots.mjs), 오늘 쓴 메모 하나를 더해 메모 목록까지 내리고 「메모 적기」로 입력란을 연다
  ['home-memos', '#/', '달력 메모', '메모 적기'],
  // 달력 · 메모 페이지 (12/26, 12/28 달력 탭): 태그가 있는 긴 메모를 에이전트가 고친 채로 더해(shots.mjs) 메모 탭, 달력 탭, 달력 옆에 연 메모, 수정하는 모습
  ['memos-page', '#/memos', '메모 본문'],
  // 「+ 태그」 메뉴와 「옮기기…」 창 (1/1). 열린 것이 다음 그림에 남지 않게 다른 화면 앞에 둔다
  ['memos-page-tag', '#/memos', '메모 태그 항목', '메모 태그 더하기'],
  ['calendar-page', '#/memos/calendar', '한 달 달력'],
  ['calendar-page-memo', '#/memos/calendar', '메모 본문', '[data-ui="그날과 메모"] [data-ui="메모 줄"]'],
  // 창은 달력 · 메모 페이지를 떠나야 닫힌다: 홈 그림 바로 앞에 둔다
  ['memos-page-move', '#/memos', '메모 옮기기 창', ['[data-ui="메모 목록"] [data-ui="메모 메뉴"]', '[role="menu"] [data-ui="메모 옮기기"]', '[data-ui="옮길 곳"]']],
  // 프로젝트 줄의 ⋯에서 진행 상태 고르기 (12/28). 열린 메뉴가 다음 홈 그림에 남지 않게 메모 페이지 사이에 둔다
  ['home-state', '#/', '더 보기 항목', '프로젝트 메뉴'],
  ['memos-page-edit', '#/memos', '메모 본문', '[data-ui="메모 수정"]'],
  ['home-cards', '#/', '프로젝트 카드', ['보기 고르기', '[role="menuitemradio"] :text-matches("^(카드|Cards)$")']],
  // 홈의 격자 위젯 (12/6): 배치 고치기를 켠 모습과 「+ 위젯」 목록, 실제로 더하고 끌고 키보드로 고쳐 본다(shots.mjs)
  ['home-layout', '#/', '위젯 고치기 줄', '배치 고치기'],
  ['home-layout-add', '#/', '위젯 더하기 목록', ['배치 고치기', '위젯 더하기']],
  ['home-layout-drag', '#/', '위젯 고치기 줄', '배치 고치기'],
  // 다섯 위젯을 모두 둔 배치(shots.mjs가 넣음)의 보기, 같은 배치를 2칸으로 접은 모습(창 870: 본문이 720보다 좁음)
  ['home-layout-custom', '#/', '답할 것'],
  ['home-fold2', '#/', '홈 위젯'],
  // 홈 「추천 논문」 위젯 (12/14 시안 1-A · 2-A): 줄마다 논문 아이콘(논문 첫 화면으로), 관심 분야 칩 옆에 프로젝트 칩
  ['home-recommend', '#/', '홈 추천 논문 위젯'],
  ['search', '#/', '검색 창', '검색 버튼'],
  // 저자의 이름으로 라이브러리의 논문 찾기 (12/26): shots.mjs가 찾을 말을 적는다
  ['search-papers', '#/', '검색 창', '검색 버튼'],
  ['project', '#/r/{rid}', '최근 손댄 노트'],
  // 왼쪽 목차 (12/8 시안 「프로젝트 목차」 안 3): 프로젝트 정보 · 에이전트 · 작업 · 기록 | 문서 | 자료 | 확장. 프로젝트 정보를 누르면 하위 줄을 펼친다
  ['project-toc', '#/r/{rid}', '프로젝트 목차'],
  ['project-toc-info', '#/r/{rid}', '프로젝트 목차', '프로젝트 정보 블록'],
  // 첫 화면 머리의 연필: 이름 · 설명 · 성격 · 분야 · 진행 상태 고치기 (5단계)
  ['project-edit', '#/r/{rid}', '프로젝트 고치기 칸', '프로젝트 고치기'],
  // 첫 화면 아래쪽: 노트 카드까지 내려 찍는다 (12/5 격자 위젯의 노트 위젯 확인)
  ['project-notes', '#/r/{rid}', '최근 손댄 노트'],
  // 노트 위젯의 「지운 노트」를 편 모습 (12/7): 지운 노트 여덟을 넣고(shots.mjs) 펴서 위젯 안에서 끝까지 내린다. 마지막 「복원」이 칸 안에 보여야 한다
  ['project-notes-trash', '#/r/{rid}', '지운 노트', '[data-ui="지운 노트"] > .ts-fold-h'],
  // 격자 위젯 첫 화면 (12/5): 배치 고치기를 켠 모습, 「+ 위젯」 목록, 기본이 아닌 배치(작업 · 주제를 빼고 기록 · 작업물 · 수정 검토를 더함, 노트는 목록 보기)
  ['project-layout', '#/r/{rid}', '위젯 고치기 줄', '배치 고치기'],
  ['project-layout-add', '#/r/{rid}', '위젯 더하기 목록', ['배치 고치기', '위젯 더하기']],
  ['project-layout-custom', '#/r/{rid}', '기록 위젯'],
  // 배치 고치기를 실제로 해 본다 (12/5): ⋮⋮로 끌어 옮기기 · 모서리로 크기 · 키보드, 저장된 ui.layouts를 다시 읽어 맞는지 본다(shots.mjs)
  ['project-layout-drag', '#/r/{rid}', '위젯 고치기 줄', '배치 고치기'],
  // 본문이 720px보다 좁으면 2칸으로 접는다 (창 폭을 줄여 찍는다)
  ['project-fold2', '#/r/{rid}', '첫 화면 위젯'],
  // 카드 한 줄이 위젯의 최대 높이보다 큰 폭 (12/30 피드백): 주제 카드 아래에 위젯 여백이 남아야 한다
  ['project-cards-row', '#/r/{rid}', '주제 카드 목록'],
  // 넓은 본문 5칸 (12/6): 창 1600이면 본문이 964px 이상이라 소개 · 할 일 / 주제 · 확인할 것 / 노트. 주제 위젯 목록 보기는 4칸에서
  ['project-wide', '#/r/{rid}', '첫 화면 위젯'],
  ['project-topics-list', '#/r/{rid}', '주제 목록'],
  // 주제 화면 (10/5 시안 3단계): 노트 카드 격자, 주제 고치기 창, 주제 없는 노트("노트들")
  ['topic', '#/r/{rid}/t/coloring', '노트 카드 목록'],
  ['topic-edit', '#/r/{rid}/t/coloring', '주제 고치기 창', '주제 고치기'],
  // 주제 옮기기 (12/29 안 가): 다른 프로젝트를 고른 모습. 함께 옮기는 것과 남는 것이 보여야 한다
  ['topic-move', '#/r/{rid}/t/kempe', '[data-ui="옮기면 바뀌는 것"] .mv-sec', ['주제 옮기기', '[data-ui="옮길 곳"]:not([disabled])']],
  ['loose-notes','#/r/{rid}/t/__loose', '노트 카드 목록'],
  ['notes', '#/r/{rid}/notes', '원고 목록'],
  // 기록 화면 (명세 108, 12/28 카드 격자 하나): 머릿줄(노트 고르기 · 모두 · 내 차례 · 필터 · 선택), 검토할 문서, 카드 격자, 접힌 완료, 입력란. 옛 주소 todo · log도 같은 화면을 연다
  ['records', '#/r/{rid}/records', '작업 기록 목록'],
  // 내 차례만 고른 모습
  ['records-turn', '#/r/{rid}/records', '작업 기록 목록', '[data-ui="기록 탭"][data-ui-item="turn"]'],
  // 프로젝트 정보의 네 쪽 (10/16): 개요 · 현황 · 규칙 · 저장소
  ['info', '#/r/{rid}/info', '노트 정보'],
  ['info-status', '#/r/{rid}/status', '최근 기록'],
  // 모든 저장소 (10/31, 명세 161부터 설정 › 동기화의 「프로젝트 저장소」 절): 프로젝트마다 GitHub와 같은지 · 동기화하기. 옛 주소가 그 절까지 내린다
  ['repos', '#/repos', '저장소 줄'],
  // 개인 저장소 줄 (2027-01-02): 커밋이 앞서도 글이 같으면 「같음」 (account-sync.mjs가 답을 지어낸다)
  ['repos-personal', '#/repos', '[data-ui-item="개인 저장소"]'],
  // 프로젝트 하나의 저장소 (12/23): 에이전트 왼쪽 사이드바의 「저장소」 줄이 여는 가운데 화면
  ['agent-repo', '#/agent/repo/{rid}', '저장소 줄'],
  // 규칙과 운영 (명세 158): 승인해야 바뀌는 글과 에이전트가 바로 고치는 글의 두 단. 폰도 찍는다
  ['info-agents', '#/r/{rid}/agents', '글 줄'],
  // 지침 파일 탭 (명세 126): 규칙 아래 파일 줄 · 잠그기 · 연필, 연필을 누른 원문
  ['guide-file', '#/r/{rid}/f/workbench%2Frules%2Fwriting-style.md', '지침 잠금'],
  ['guide-file-edit', '#/r/{rid}/f/workbench%2Frules%2Fwriting-style.md', '지침 원문', '[data-ui="지침 고치기"]'],
  // 파일 탭 (12/27): 글 파일을 연필로 그 자리에서 고친다
  ['repo-file', '#/r/{rid}/f/workbench%2Fresearch.yaml', '파일 고치기'],
  ['repo-file-edit', '#/r/{rid}/f/workbench%2Fresearch.yaml', '파일 고치는 칸', '[data-ui="파일 고치기"]'],
  // 저장소 쪽 (10/28: 저장소와 파일을 합침, 나무는 왼쪽 사이드바 목차 탭). info-repo는 「자세히」를 펼친 모습
  ['info-repo', '#/r/{rid}/repo', '저장소 정보', '[data-ui="저장소 상태 줄"] > .btn'],
  ['info-files', '#/r/{rid}/files', '파일 나무'],
  ['map', '#/r/{rid}/map', '지도'],
  // 작업 목록의 「＋ 작업 추가」가 여는 맡기기 창, 작업 목록, 보고서
  ['task-dialog', '#/r/{rid}/tasks', '맡기기 창', '[data-ui="작업 추가"]'],
  // 작업 목록 (명세 108): 카드 보기, 내 차례부터. 예제의 옛 형식 작업 여섯
  ['task-list', '#/r/{rid}/tasks', '작업 목록'],
  ['task-report', '#/r/{rid}/k/2026-10-05-list-coloring-bound', '다음 지시'],
  ['tex-note', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-chains%2Fmain.tex', EDITOR_TEXT],
  ['chapter', '#/r/{rid}/w/docs%2Fnote%2Fchapters%2F02-five-color.tex', EDITOR_TEXT],
  ['chapter-cited', '#/r/{rid}/w/docs%2Fnote%2Fchapters%2F02-five-color.tex', '인용한 논문', '인용한 논문'],
  ['statement', '#/r/{rid}/s/five-color', '진술 머리'],
  // Markdown + KaTeX 노트 (10/4 결정): 읽기, 고치기
  ['research-note', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '노트 본문'],
  ['research-note-edit', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '개념노트 편집기', '고치기'],
  // 노트 본문의 그림을 누르면 겹창으로 크게 (10/15 B′): 라이브러리 그림이면 "작업물 화면에서 열기"
  ['figure-zoom', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '그림 크게 보기', '[data-ui="노트 본문"] :is(figure.md-fig[data-fig-id] img, img.ob-fig[data-fig-id])'],
  ['aux-note', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '노트 본문'],
  // 노트 블록 (명세 123): 정의와 정리 블록까지 내려 찍는다(shots.mjs). 고치는 화면은 커서가 없는 블록을 읽기 화면처럼 그린다
  ['note-blocks', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '[data-ui="노트 본문"] .nb'],
  ['note-blocks-menu', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '[data-ui="블록 메뉴 항목"]', '[data-n="1"] [data-ui="블록 메뉴"]'],
  ['note-blocks-edit', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '개념노트 편집기', '고치기'],
  // 다른 노트의 정리를 끼워 넣은 블록: 띠에 원래 노트 이름
  ['note-blocks-embed', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '[data-ui="노트 본문"] .nb[data-embed]'],
  // 노트 화면 (10/5 시안): 오른쪽 사이드바 정보를 연 모습
  // 11/30 문서 정보 칸 한 양식: 기본정보(종류 · 상태 · 요약 · 파일)와 노트만의 절. 고친 때는 예제가 git이 된 뒤(note-info-changed)
  ['note-info', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '노트 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 오른쪽 사이드바 정보에서 설명을 고치는 모습 (10/5 피드백 "문서 정보 수정의 디자인")
  ['note-info-edit', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '노트 정보', '[data-ui="정보 고치기"]'],
  // 고치는 중의 노트 머리: 제목이 이름 칸이 된다 (10/5 피드백 "제목 영역 편집")
  ['note-title-edit', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '노트 이름', '고치기'],
  // 지식 첫 화면 (라이브러리 L1, 10/6): 최근 노트 · 점검 · 통계 · 라이브러리 정보, "개념노트 만들기" 메뉴. 지도는 지식 안의 페이지(사이드바 "지도" 줄)
  ['knowledge', '#/library', '통계 줄'],
  ['knowledge-list', '#/library/list', '지식 목록 줄'],
  // 프로젝트 공통지식만 모은 「프로젝트」 탭 (명세 165)
  ['knowledge-projects', '#/library/list?scope=shared', '지식 목록 줄'],
  ['knowledge-list-filtered', '#/library/list?subject=Mathematics', '분류 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 지식 목록의 카드 보기 (12/5 목록 페이지 부품): 최근 노트와 같은 문서 카드, 머리줄 오른쪽 「정렬」 상자. 보기가 기억되므로 표를 찍은 뒤에 둔다
  ['knowledge-list-cards', '#/library/list', '지식 카드', '[data-ui="보기 전환"] button:text-matches("^(카드|Cards)")'],
  // 지식 지도 (11/28 점 그래프): 전체 지도 · 초점 보기(오른쪽 미리 보기)
  ['knowledge-map', '#/library/map', '지식 지도 그림'],
  ['knowledge-map-focus', '#/library/map/planargraph', '지식 지도 미리 보기 내용', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['knowledge-make', '#/library', '개념노트 만들기 메뉴', '개념노트 만들기'],
  // 라이브러리 첫 화면의 격자 위젯 (12/6): 넓은 창(1600, 본문이 4칸)에서 배치 고치기를 켠 모습과 「+ 위젯」 목록, 실제로 끌고 키보드로 고쳐 본다(shots.mjs)
  ['knowledge-layout', '#/library', '위젯 고치기 줄', '배치 고치기'],
  ['knowledge-layout-add', '#/library', '위젯 더하기 목록', ['배치 고치기', '위젯 더하기']],
  ['knowledge-layout-drag', '#/library', '위젯 고치기 줄', '배치 고치기'],
  ['knowledge-note', '#/library/t/planargraph', '개념노트', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 오른쪽 사이드바의 경계를 끌어 넓힌 모습 (12/27): 넓은 창(1600)에서 실제로 끌고 두 번 눌러 폭을 재고, 다시 넓힌 채 찍는다(shots.mjs)
  ['knowledge-note-wide-side', '#/library/t/planargraph', '개념노트', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['knowledge-edit', '#/library/t/planargraph', '개념노트 편집기', '고치기'],
  // 노트 옮기기 (12/28 안 B): ⋯ › 「옮기기…」에서 업무 프로젝트를 고른 모습. 다른 프로젝트에 있는 링크를 고칠 노트와 함께 옮기는 것이 보여야 한다
  ['knowledge-move', '#/library/t/planargraph', '[data-ui="옮기면 바뀌는 것"] .mv-place', ['[data-ui="개념노트"] [data-ui="더 보기 메뉴"]', '노트 옮기기', '[data-ui="옮길 곳"]:has(:text-matches("센서|sensor", "i"))']],
  // 반대로 연구노트를 지식 라이브러리로 (12/28): 맨 위 「지금 → 옮긴 뒤」가 두 방향 모두 읽혀야 한다
  ['note-move', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '[data-ui="옮기면 바뀌는 것"] .mv-sec', ['[data-ui="원고 장"] [data-ui="더 보기 메뉴"]', '노트 옮기기', '[data-ui="옮길 곳"][data-ui-item="s:"]']],
  // 아직 없는 개념노트 (11/30 결정 2 B): 예제 Discharging method가 링크한 [[Planar map coloring]]. 제목 · 「아직 없는 노트」 · 가리키는 곳 · 만들기 · 비슷한 노트 (다크는 --theme dark로)
  ['knowledge-missing', '#/library/t/Planar%20map%20coloring', '비슷한 노트 줄'],
  // 개념노트 정보 칸 (11/30 문서 정보 칸 한 양식): 기본정보와 개념노트만의 절(다크), 연필을 켜 확인 고르기 · 잠그기가 열린 모습. 앞 화면(knowledge-edit)의 편집기가 남지 않게 다른 주소 뒤에
  ['dark-knowledge-note', '#/library/t/planargraph', '노트 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['knowledge-info-edit', '#/library/t/planargraph', '고치기 잠금', '+정보 고치기'],
  // 개념노트의 내 문단에 대한 제안 (12/1 「개념노트 초안 검토」 시안 ③): 오른쪽 「수정 검토」 칸을 열면 본문에 뺀 글 · 넣은 글과 「제안 n」 태그가 보이고(12/27),
  // 태그를 누르면 칸의 그 제안으로 간다. 지식의 수정 검토에 모인 카드, 첫 화면 점검의 수정 검토 줄 (다크는 --theme dark로).
  // 제안은 이 컴퓨터의 설정 폴더에 있어 예제 파일로 넣지 못하므로 목록 응답을 가로채 보인다 (fixtures/knowledge/agent-suggestions.json, shots.mjs)
  ['knowledge-suggestion-pane', '#/library/t/graphcoloring', '제안 표시', ['[data-ui="오른쪽 레일"] button[data-mode="review"]', '제안 표시']],
  // 보고 있는 제안 하나만 펼치고 나머지는 제목 한 줄 (12/28): 끝의 성질 제안을 눌러 펼친 모습
  ['knowledge-suggestion-parts', '#/library/t/graphcoloring', '접힌 제안', ['[data-ui="오른쪽 레일"] button[data-mode="review"]', '[data-ui="접힌 제안"][data-ui-item="Greedy bound"]']],
  // 에이전트가 답을 쓰는 동안 본문에서 직접 고친 글 (12/28): 「저장하고 승인」이 켜져 있고 답을 볼 곳을 알린다 (shots.mjs가 글을 더 적는다)
  ['knowledge-suggestion-answering', '#/library/t/graphcoloring', '본문에서 수정', ['[data-ui="오른쪽 레일"] button[data-mode="review"]', '고치기 버튼']],
  ['knowledge-suggestion-review', '#/review', '제안'],
  ['knowledge-suggestion-check', '#/library', '점검 줄'],
  // 공부 현황 (12/29): 최근 주제 셋 · 다른 주제 · 모든 주제. 예제에 적힌 날은 찍는 날에 맞춰 옮겨 보인다 (study-days.mjs)
  ['study-home', '#/library/study', '공부 현황'],
  // 본문이 약 680px일 때의 「모든 주제」 (12/31 피드백): 「최근 7일」의 네모가 옆 칸을 넘지 않는다
  ['study-home-narrow', '#/library/study', '최근 7일'],
  // 주제 목록과 주제 하나 (명세 181): 위의 칸, 왼쪽 목차, 오른쪽은 장 · 설명 · 자료 · 읽을 것과 할 일
  // 주제 카드의 ⋯: 수정 · 보관 · 삭제 (12/31)
  ['study-menu', '#/library/study', '공부 주제 보관', '[data-ui="공부 주제 카드"] [data-ui="공부 주제 메뉴"]'],
  ['study-list', '#/library/study/list', '공부 주제 블럭'],
  ['study-recent', '#/library/study', '공부 최근 주제 줄', '공부 목록 줄'],
  ['study', '#/library/study/graph-theory/3', '장 노트'],
  // 학습 목표의 마크다운: 굵게 · 코드 · 링크 · 코드 블록 · 표 · 큰 수식 (2027-01-01 피드백)
  ['study-markdown', '#/library/study/graph-theory/1', '주제 학습 목표'],
  // 장의 작업물 (명세 181 PR 3)과 더하는 창
  ['study-outputs', '#/library/study/graph-theory/3', '장 작업물 제거', '[data-ui="주제 작업물"] [data-ui="작업물 메뉴"]'],
  ['study-output-add', '#/library/study/graph-theory/3', '추가할 작업물', ['[data-ui="공부 노트와 작업물"] .st-sec-h button', '작업물 고르기']],
  // 주제가 가진 파일 (2027-01-01 사용자 결정): 올리는 단추가 있는 줄과, 공부 안에서 연 파일
  ['study-file-add', '#/library/study/graph-theory/3', '파일 올리기', '[data-ui="공부 노트와 작업물"] .st-sec-h button'],
  ['study-file', '#/library/study/graph-theory/file/2026-12-20-coloring-slides', '작업물 탭'],
  ['study-read-add', '#/library/study/graph-theory/plan', '추가할 노트 줄', ['[data-ui="주제 읽을 것"] .st-sec-h button', '[data-ui="읽을 것 추가 창"] .segmented button:last-child']],
  ['study-add-to', '#/r/{rid}/outputs/2026-12-01-color-swaps', '공부에 추가 창', ['[data-ui="작업물 탭"] [data-ui="막대 메뉴"]', '공부에 추가']],
  // 고른 글의 「받을 대화」가 관련도 순서 (2027-01-01 피드백, study-asks.mjs가 대화를 넣고 글을 고른다)
  ['study-select-chats', '#/library/study/graph-theory', '공부 목차', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  ['study-about','#/library/study/graph-theory/about', '설명 고치기'],
  ['study-refs', '#/library/study/graph-theory/refs', '참고 자료 줄'],
  // 1440 화면에서 양쪽 패널을 열어도 공부 현황의 큰 카드 셋이 한 줄이다 (12/31, shots.mjs가 창을 넓힌다)
  ['study-home-panels', '#/library/study', '공부 현황', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 문제와 복습 (명세 181 PR 4): 목록 · 문제 하나 · 노트 하나 · 문제 추가
  ['study-quiz', '#/library/study/graph-theory/quiz', '문제 묶음 줄'],
  ['study-solve', '#/library/study/graph-theory/quiz', '공부 문제', '문제 풀기 시작'],
  ['study-review', '#/library/study/graph-theory/quiz', '복습 노트', '복습 시작'],
  ['study-problem-add', '#/library/study/graph-theory/quiz', '문제 고치는 창', '문제 더하기'],
  ['study-plan', '#/library/study/graph-theory/plan', '주제 할 일'],
  ['study-folded', '#/library/study/graph-theory/3', '접은 위 칸', '위 칸 접기'],
  ['study-edit', '#/library/study/graph-theory', '장 고치기 줄', '목차 고치기'],
  // 저장이 충돌한 목차의 병합 편집기 (merge-sample.mjs가 초안과 다른 곳의 수정을 넣는다)
  ['study-merge', '#/library/study/graph-theory', '병합 비교', ['목차 고치기', '[data-ui="목차 고치기 창"] .btn.primary']],
  ['study-new', '#/library/study', '주제 추가 창', '공부 주제 더하기'],
  // 에이전트와 정하는 새 주제의 초안과 목차 조율 (명세 181 PR 2, study-asks.mjs가 안을 넣는다)
  ['study-draft', '#/library/study/_new/{done}', '이대로 만들기'],
  ['study-adjust', '#/library/study/graph-theory/outline', '제안 적용'],
  // 공부 노트 (명세 175): 공부 안에서 연 노트, 분류를 고른 「노트 옮기기」 창. 다듬는 중인 노트가 든 장은 위의 study
  ['study-note', '#/library/study/graph-theory/note/kempe-swap', '[data-ui="공부 노트 표시"]'],
  ['study-note-move', '#/library/study/graph-theory/note/kempe-swap', '[data-ui="노트 옮기기 확인"]:not([disabled])', ['[data-ui="개념노트"] [data-ui="더 보기 메뉴"]', '노트 옮기기', '[data-ui="옮길 곳"][data-ui-item^="s:"]']],
  // 에이전트 고침 검토 (10/8): 예제 연구노트에 고침을 넣고 찍은 뒤 되돌린다 (agent-edits.mjs)
  // 노트마다 모은 제안 (12/28 시안, 명세 156 PR 4): 펼친 노트의 전체 글과 바뀐 곳
  ['review', '#/r/{rid}/edits', '바뀌지 않은 글'],
  // 댓글 (10/14, 12/28): 첫 제안에 질문과 답을 넣고(agent-edits.mjs) 「ㄴ」로 펼친 모습
  ['review-talk', '#/r/{rid}/edits', '제안 의견 칸', '답변 펼치기'],
  // 노트의 ⋯ 메뉴 (12/28): 원문
  ['review-more', '#/r/{rid}/edits', '[data-ui="더 보기 항목"]', '[data-ui="검토할 노트"] > .rvn-head [data-ui="더 보기 메뉴"]'],
  // 읽는 노트의 본문과 오른쪽 「수정 검토」 칸 (12/27 시안): 본문에 넣은 글 · 뺀 글과 「제안 n」 태그, 칸에 같은 번호의 목록. 첫 제안의 답변을 펼친 모습
  ['review-side', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '제안 표시', ['[data-ui="오른쪽 레일"] button[data-mode="review"]', '답변 펼치기', '제안 표시']],
  // 본문에서 바로 고치기 (12/27): 칸의 「수정」을 누르면 그 문단이 제자리에서 편집기가 된다
  ['review-side-edit', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '본문에서 수정', ['[data-ui="오른쪽 레일"] button[data-mode="review"]', '고치기 버튼']],
  // 통째로 다시 쓴 긴 문단 (12/28 피드백): 칸에서도 이전 글과 새 글이 끝까지 보인다
  ['review-side-long', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '제안 표시', ['[data-ui="오른쪽 레일"] button[data-mode="review"]', '제안 표시']],
  // 개념노트에 이미 들어간 제안의 댓글 (12/28): 물음과 답을 「ㄴ」로 펼친 모습
  ['review-side-concept', '#/r/{rid}/c/graph-coloring', '제안 표시', ['[data-ui="오른쪽 레일"] button[data-mode="review"]', '답변 펼치기', '제안 표시']],
  // 피드백 모드로 제안의 답을 누른 모습 (11/23 15:21): 위치가 「작업 화면 › 패널 › …」(예전에는 사이드바로 보였다)
  ['feedback-mode-pane','#/r/{rid}/edits', '[data-feedback-ui].fb-pop', ['답변 펼치기', '[data-feedback-ui].fb-toggle', '![data-ui="제안"] [data-ui="에이전트 글"]', '[data-ui="보낼 곳 메뉴"] [role="menuitem"]']],
  // 피드백 (12/2 「이대로 만들기」): 처음은 차례 칩 「내 차례」. 맨 위 내 차례 항목을 펼쳐 보고서와 대화를 찍는다 (fixtures/sandbox-feedback).
  // 같은 주소의 다음 화면들은 앞 화면의 차례 칩을 이어받으니(펼친 줄은 접힌다, 12/26), 다른 차례의 줄을 누를 때는 칩에서 그 차례를 먼저 고른다 (모두 1 · 내 차례 2 · 에이전트 차례 3 · 끝남 4)
  ['feedback', '#/feedback', '주고받은 기록', ['[data-ui="피드백 줄"]:not([data-ui-item^="2026-11-30 09:12"])']],
  // 중앙 대화가 사용자의 말로 남긴 항목 (11/30): 「중앙 대화가 남김」 태그와 앱이 묻는 확인 물음, 진행 · 논의 · 중단 입력란
  ['feedback-central', '#/feedback', '물음', ['[data-ui="피드백 줄"][data-ui-item^="2026-11-30 09:12"]']],
  // 대화에서 사용자와 함께 끝낸 처리 (12/1): 보고서 머리에 「대화에서 확인함」 태그, 주 버튼 없이 「의견 보내기」만. 끝남은 차례 칩에서 고른다
  ['feedback-confirmed', '#/feedback', '대화에서 확인함', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(4)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:10"]']],
  // 전후 그림 크게 보기 (10/13): 그림이 있는 항목을 펼쳐 전 그림을 누른 모습. 11/23부터 시안과 한 창: 위 줄에 전 · 후 · 시안, 오른쪽에 대화와 답 칸
  ['feedback-gallery', '#/feedback', '전후 그림', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 09:30"]', '[data-ui="전후 그림"] button']],
  // 고친 이력을 편 모습 (11/30 피드백 「외부 링크도 정상작동하게」): 지난 처리 글의 주소(https://…)가 링크로 보인다.
  ['feedback-revised', '#/feedback', '고친 이력', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 09:30"]', '[data-ui="고친 이력"] > summary']],
  // 보고서 = 작업 명세 (12/2 PR1b): 완료 조건 · 범위 · 작업 정보를 쓴 진행 승인 보고서를 연필로 고치는 모습(같은 표에서 밑줄 친 칸)
  ['feedback-spec-edit', '#/feedback', '고치는 중 안내', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 16:00"]', '보고서 수정']],
  // 만드는 중: 완료 조건 일부가 「PR에서 통과」, 사용자가 고친 값(「내가 고침」)과 대화의 「수정 · 보고서를 고침」 변경사항
  ['feedback-building', '#/feedback', '완료 조건', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 15:00"]', '[data-ui="보고서를 고친 글"] .kcard-thread-line']],
  // 일부 반영 (12/23): 완료 조건 셋 가운데 둘만 통과. 상태에 「일부 반영 2/3」, 버튼은 「통과한 2개 승인」과 「남은 1개 진행」 (12/26)
  ['feedback-partly-done', '#/feedback', '완료 조건', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 09:45"]']],
  // 통과한 조건만 승인한 뒤 (12/26): 승인한 줄에 ✓와 「승인함」, 나머지에 「남음」, 항목은 열린 채
  ['feedback-partly-approved', '#/feedback', '완료 조건', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 09:45"]', '[data-ui="통과한 조건 승인"]']],
  // 「내가 확인」 (12/28): 남은 조건이 사용자가 볼 것뿐이라 「반영 확인」이고 버튼은 「확인 · 닫기」
  ['feedback-user-check', '#/feedback', '완료 조건', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 10:50"]']],
  // 옛 양식 (완료 조건 · 범위가 없는 처리 기록): 표 아래 점선 상자
  ['feedback-legacy', '#/feedback', '옛 양식', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]']],
  // 에이전트 제안 (12/2): 가운데 갈래 「에이전트 제안」, 올림 칩에서 맨 위 보고를 펼친 보고서와 대화, 그리고 거름 칩에서 고른 거른 것(줄마다 까닭 · 복원) (fixtures/sandbox-feedback/reports · screening)
  ['feedback-proposals', '#/feedback', '에이전트 보고서', ['[data-ui="피드백 갈래"] [role="radio"]:nth-child(2)', '[data-ui="제안 줄"]']],
  ['feedback-proposals-dropped', '#/feedback', '복원', ['[data-ui="피드백 갈래"] [role="radio"]:nth-child(2)', '제안 검수', '[data-ui="제안 검수 고르기"] [role="menuitemradio"]:nth-child(4)']],
  // 좁은 폭의 제안 표 (12/26): 「분야」 · 「유형」을 접고 「내용」은 남는다. 창 폭과 접은 칸 검사는 shots.mjs
  ['feedback-proposals-narrow', '#/feedback', '복원', ['[data-ui="피드백 갈래"] [role="radio"]:nth-child(2)', '제안 검수', '[data-ui="제안 검수 고르기"] [role="menuitemradio"]:nth-child(4)']],
  // 에이전트 대화 (10/21): 예제 실행기(agentSample.ts)가 계획 승인을 묻는 대화(계획 먼저)를 찍기 전에 만든다 (shots.mjs, {chat}). 오른쪽 사이드바 자리의 패널은 상단바 반짝이
  ['agent', '#/agent/{chat}', '계획 카드'],
  // 오른쪽 사이드바 세 칸 (11/30 「구조 통일」): 보통 대화의 작업 현황 (할 일 단계 · 답할 카드)
  ['agent-work', '#/agent/{chat}', '작업 현황 할 일', '작업 현황 칸 버튼'],
  // 작업 현황 「작업 목록」 (12/24 명세 127 PR 2, 12/25 이름을 바꿈): 에이전트가 적은 작업 셋(시작 전 하나는 「나머지 1개 ›」에 접힘), 첫 줄을 펼쳐 내 말 · 완료 조건 · 건드릴 영역
  ['agent-work-note', '#/agent/{chat}', '작업 설명 자세히', ['작업 현황 칸 버튼', '작업 설명 줄 펼치기']],
  // 같은 화면을 창 폭 1100px에서 (오른쪽 칸이 300px쯤으로 좁아진다, 명세 127 C8). 접힌 「내 말」도 펼친다 (12/26)
  ['agent-work-note-narrow', '#/agent/{chat}', '작업 설명 자세히', ['작업 현황 칸 버튼', '작업 설명 줄 펼치기', '작업 설명 내 말 보기']],
  // 작업 아래의 「정리 전」 줄: 같은 왼쪽에 놓이고, 그 사이에서 선이 점으로 끊긴다 (2027-01-01 시안). 응답에 아직 정리하지 않은 말 둘을 넣는다 (shots.mjs)
  ['agent-work-loose', '#/agent/{chat}', '작업 설명 정리 전', '작업 현황 칸 버튼'],
  // 작업 현황 「백그라운드 n」 (11/30 안 A): 허락을 기다리는 하위 에이전트(답하기) · 도는 명령(×) · 끝난 하위 에이전트(결과 한 줄). 끝난 대화의 응답에 일 셋과 카드를 넣는다 (shots.mjs)
  ['agent-jobs', '#/agent/{done}', '작업 현황 백그라운드', '작업 현황 칸 버튼'],
  // 이 컴퓨터에 없는 프로젝트의 다른 컴퓨터 대화 (12/27 피드백): 이어 하기 단추 대신 까닭. 끝난 대화의 응답만 바꾼다 (shots.mjs)
  ['agent-foreign-blocked', '#/agent/{done}', '다른 컴퓨터 대화'],
  // 앱이 다시 켜지며 끊긴 명령 (11/30 「앱 다시 시작 · 반영 대기」): 끝난 대화의 끝에 결과 없이 끊긴 명령 둘과 멈춤 줄을 넣는다 (shots.mjs)
  ['agent-restarted', '#/agent/{done}', '끊긴 명령'],
  // 한도에 걸려 다른 에이전트에 넘긴 대화 (명세 137): 넘김 상태 · 이어서 하는 대화 링크 · 묻지 않고 남겨 둔 카드 (shots.mjs)
  ['agent-handed', '#/agent/{done}', '넘겨받은 대화로', '이 대화 칸 버튼'],
  // 피드백에서 시작한 대화의 기본정보 (12/28 피드백): 「연 곳」에 그 피드백의 기호와 제목. 앱 고치기 대화의 응답만 바꾼다 (shots.mjs)
  ['agent-origin-feedback', '#/agent/{appchat}', '연 곳 열기', '이 대화 칸 버튼'],
  // 노트를 고치고 끝난 대화와 바뀐 곳 패널 (#232). 오른쪽 사이드바 머리줄의 변경사항 단추를 눌러 연다 (11/23, 11/29 머리줄)
  ['agent-changes', '#/agent/{done}', '바뀐 곳', '변경사항 칸 버튼'],
  // 레일의 검토 칸 (2027-01-01 사용자 결정, 그 전에는 변경사항 맨 아래)과, 마지막 검토자까지 풀어 「검토하기」가 잠긴 모습 (12/31). Codex가 깔린 것으로 바꾼다 (shots.mjs)
  ['agent-review-pane', '#/agent/{done}', '[data-ui="검토 칸"] [data-ui="검토하기"]', '검토 칸 버튼'],
  ['agent-review-none', '#/agent/{done}', '[data-ui="검토하기"]:disabled', ['검토 칸 버튼','[data-ui="검토자 고르기"] input:checked']],
  // 덮어쓴 파일 (12/26): 앱이 남긴 사본 둘(write-copies.mjs)과 하나를 복원한 뒤(되돌리기 알림 · 「복원 전」 줄)
  ['agent-overwritten', '#/agent/{done}', '덮어쓴 파일', '변경사항 칸 버튼'],
  ['agent-overwritten-restored', '#/agent/{done}', '덮어쓴 파일', ['변경사항 칸 버튼', '[data-ui="덮어쓴 파일 줄"]:nth-of-type(2) [data-ui="덮어쓴 파일 복원"]']],
  // 앱 고치기 대화 (2단계 10/21): 작업 폴더에서 파일 하나를 고치고 PR을 연 대화 (shots.mjs, {appchat})
  ['agent-app', '#/agent/{appchat}', '대화 헤더'],
  // 끝난 차례의 고친 파일: 답 아래 「ㄴ 변경사항 n ›」을 펼친 모습 (12/26)
  ['agent-app-edits', '#/agent/{appchat}', '차례의 변경사항', ['[data-ui="차례의 변경사항"] .kcard-thread-line']],
  // 답 없이 끊긴 차례의 안내 말풍선 (12/27): 재시작으로 끊긴 차례, 묻기만 한 차례, 비정상으로 끝난 차례 (chat-stopped.mjs)
  ['agent-app-stopped', '#/agent/{appchat}', '끊긴 차례'],
  // 콘솔 계정으로 도는 앱 고치기 대화의 「이 대화」 칸 (11/30): 기본정보의 콘솔 지출 막대 · 「API로 청구됨」
  ['agent-app-console', '#/agent/{appchat}', '콘솔 지출', '이 대화 칸 버튼'],
  // 크게 본 시안 옆의 그 대화 (11/23 피드백 "아티팩트처럼 바로 지시", 12/18 그림 + 대화): 예제 실행기가 남긴 시안을 눌러 연 모습. 오른쪽에 대화 그대로, 그림 위에 알약 막대
  ['agent-mockup-say', '#/agent/{appchat}', '그림 대화', ['[data-ui="시안"] .ac-mockup-pic']],
  // 크게 보기 옆 대화의 도구 (2027-01-01): 위 줄의 단추로 고른 「링크」 칸이 대화를 덮은 모습
  ['agent-mockup-tools', '#/agent/{appchat}', '대화 도구 칸', ['[data-ui="시안"] .ac-mockup-pic', '대화 도구 단추', '[data-ui="대화 도구"] [data-mode="links"]']],
  // 댓글로 고른 영역의 그림 (12/28 피드백): 하나는 보낸 말풍선에, 하나는 모아서 입력란에 번호와 함께 (comment-crop.mjs)
  ['agent-mockup-crop', '#/agent/{appchat}', '댓글의 영역', ['[data-ui="시안"] .ac-mockup-pic']],
  // 정보 칸에서 크게 본 작업물의 「수정」 (12/27 피드백): 막대에 보기 · 수정 · 저장, 글이 창 가장자리까지
  ['output-viewer-edit', '#/r/{rid}/outputs/2026-11-30-kempe-sec2', '작업물 원본 글', ['[data-ui="오른쪽 레일"] button[data-mode="info"]', '작업물 크게 보기', '[data-ui="그림 크게 보기"] [data-ui="작업물 편집"]']],
  // 정보 칸에서 크게 본 그림의 「댓글」 (12/28 피드백): 그림 한 곳을 눌러 댓글 칸을 연 모습
  ['output-viewer-comment', '#/r/{rid}/outputs/2026-11-27-euler-check', '댓글 칸', ['[data-ui="오른쪽 레일"] button[data-mode="info"]', '작업물 크게 보기', '[data-ui="그림 크게 보기"] [data-ui="댓글"]', '[data-ui="그림 크게 보기"] [data-ui="찍은 위치"]']],
  // 대화에서 크게 본 코드 파일 (12/27 피드백 "창이 딱 안맞아"): 바탕이 창 가장자리까지 찬다
  ['agent-file-view', '#/agent/{appchat}', '코드 보기', ['[data-pic$="menu.css"]']],
  // 크게 본 피드백 시안 (11/23 피드백 "논의는 오른쪽에 그림은 왼쪽"): (앞 화면과 주소가 달라야 새로 열린다) 결정을 묻는 항목의 시안을 눌러 「논의」 글칸을 연 모습. 전후 그림과 같은 창
  // 12/18 그림 + 대화부터 논의 글칸은 늘 열려 있고(↑ = 논의), 그림 위 알약 막대의 「댓글」을 켠 모습
  ['feedback-mockup-decide', '#/feedback', '시안 결정', ['[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]', '[data-ui="피드백 시안"] .ac-mockup-pic', '[data-ui="그림 크게 보기"] [data-ui="댓글"]']],
  // 시안 고르기 (1/1 피드백 "제목과 목록 방식으로"): 제목을 눌러 펼친 목록(앞 판도 편 것)과, 그림 왼쪽에 고정한 목록 (shots.mjs가 고정을 푼다)
  ['feedback-mockup-list', '#/feedback', '시안 목록', ['[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]', '[data-ui="피드백 시안"] .ac-mockup-pic', '크게 보기 고르기', '앞 판 시안']],
  ['feedback-mockup-pinned', '#/feedback', '시안 목록', ['[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]', '[data-ui="피드백 시안"] .ac-mockup-pic', '크게 보기 고르기', '시안 목록 고정']],
  // 크게 본 시안 옆 대화에서 고른 글의 메뉴 (12/27 피드백): 창 뒤에 가리지 않고 하나만 뜬다 (shots.mjs가 창 안의 답을 끌어 고른다)
  ['agent-mockup-select', '#/agent/{appchat}', '고른 글 메뉴', ['[data-ui="시안"] .ac-mockup-pic']],
  // 오른쪽 레일의 「>_」로 오른쪽 사이드바를 터미널로 바꾸고, 머리줄의 「열린 터미널」 목록을 편 모습 (11/19 B1, 12/27부터 레일 · 목록)
  // 셸이 끝난 빈 터미널 (12/28): 새 창에서 터미널을 열고 shots.mjs가 exit를 친다. 가운데 「>_」가 선으로 보여야 한다. 셸을 끝내므로 agent-terminal보다 앞에 둔다
  ['agent-terminal-ended','#/agent/{done}', '터미널 칸', '터미널 버튼'],
  ['agent-terminal', '#/agent/{done}', '터미널 칸', ['터미널 버튼', '열린 터미널']],
  // 대화가 넣은 명령이 끝나 결과를 읽은 모습: 대화의 「결과」를 펼치고, 터미널 머리줄에 「결과 보냄」 (1/1, terminal-result.mjs). 셸을 지어내므로 진짜 셸을 찍는 두 화면 뒤에 둔다
  ['agent-terminal-result', '#/agent/{done}', '터미널 결과 보내기', ['터미널 버튼', '터미널 결과 펼치기']],
  // Codex 검토 카드 (11/9): 끝난 대화에 붙은 검토 (shots.mjs가 검토를 부른다).
  // 앞의 터미널 화면들과 주소가 같아 터미널 칸이 남을 수 있으므로 「이 대화」 칸으로 돌아오고, 카드가 보이게 내린다 (shots.mjs)
  ['agent-review', '#/agent/{done}', '검토 카드', '이 대화 칸 버튼'],
  // 답한 계획 · 허락 카드 (12/1 「카드 통일」 가-2a): 카드 틀의 접힌 한 줄(.is-line). 끝난 대화 위쪽의 답한 카드가 보이게 내린다 (shots.mjs)
  ['agent-ask-done', '#/agent/{done}', '.ac-card.done'],
  // 에이전트 답 말풍선 (12/2 사용자 결정 시안 E 안 A 「테두리 카드」): 끝난 차례의 마지막 도구 뒤 글 하나의 카드(인용 · 표 · 저장소 경로 · 앱 안 링크), 아래 줄에 늘 보이는 「복사」와 차례 끝.
  // 과정을 펼치면 마지막 도구 앞 글이 「중간 보고」로 로그 줄 아래에 있다. 다크 · 오른쪽 사이드바 패널 · 폰 폭도 찍는다
  ['agent-answer', '#/agent/{done}', '에이전트 답'],
  // 대화 안 작업물 카드 (12/8, 12/2 시안 F 4차): 이 대화가 건넨 그림 · 표 둘(shots.mjs가 그 대화 이름으로 건네고 찍은 뒤 지운다)이 답 말풍선 안에 작은 정사각 카드로
  ['agent-output-card', '#/agent/{done}', '대화 작업물'],
  // 카드를 누르면 화면을 옮기지 않고 그 대화를 옆에 둔 채 크게 (명세 124)
  ['agent-output-big', '#/agent/{done}', '크게 보기 본문', '[data-ui="대화 작업물"] [data-ui="작업물 카드"]'],
  // 레일의 링크 칸 (12/28): 고친 노트와 건넨 작업물. 그 노트의 링크 칸에는 거꾸로 이 대화가 있다
  ['agent-output-links', '#/agent/{done}', '관련 작업물', '링크 칸 버튼'],
  // 앱을 고치는 대화의 링크 칸 「PR」 (2027-01-01 시안 pr-links-f): 만든 것과 말한 것, 「ㄴ」으로 이은 명세, 제목을 모르는 번호 (PR 목록은 shots.mjs가 끼운다)
  ['agent-pr-links', '#/agent/{appchat}', '관련 PR', ['링크 칸 버튼', 'PR 링크 보기']],
  // 레일의 기록 칸 (12/28): 기록의 질문에서 시작한 대화가 남긴 기록(내 차례 먼저)과 맡은 기록. 맡은 기록은 펼쳐 이전 댓글 접기를, 대화에는 「기록에서」를 보인다 (shots.mjs가 기록을 넣고 지운다)
  ['agent-records', '#/agent/{recordchat}', '이전 댓글 더 보기', ['기록 칸 버튼', '[data-ui="맡은 기록"] [data-ui="기록 펼치기"]']],
  ['note-related-chats', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '관련 대화', '[data-ui="오른쪽 레일"] button[data-mode="links"]'],
  // 노트의 오른쪽 레일은 연구노트 · 개념노트 · 문헌노트가 같다 (12/28): 링크 칸과 인용한 논문 칸
  ['concept-links', '#/r/{rid}/c/graph-coloring', '[data-ui="오른쪽 사이드바"] [data-ui="링크"]', '[data-ui="오른쪽 레일"] button[data-mode="links"]'],
  ['concept-cites', '#/r/{rid}/c/graph-coloring', '[data-ui="오른쪽 사이드바"] [data-ui="인용한 논문"]', '[data-ui="오른쪽 레일"] button[data-mode="cites"]'],
  ['paper-note-info', '#/r/{rid}/p/ipsumListColoringPlanar2015', '문헌노트 절', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['paper-note-links', '#/r/{rid}/p/ipsumListColoringPlanar2015', '[data-ui="오른쪽 사이드바"] [data-ui="링크"]', '[data-ui="오른쪽 레일"] button[data-mode="links"]'],
  ['paper-note-cites', '#/r/{rid}/p/ipsumListColoringPlanar2015', '[data-ui="오른쪽 사이드바"] [data-ui="인용한 논문"]', '[data-ui="오른쪽 레일"] button[data-mode="cites"]'],
  ['paper-note-records', '#/r/{rid}/p/ipsumListColoringPlanar2015', '문헌노트', '[data-ui="오른쪽 레일"] button[data-mode="records"]'],
  ['agent-answer-steps', '#/agent/{done}', '중간 보고', '과정 표시'],
  ['dark-agent-answer', '#/agent/{done}', '에이전트 답'],
  // 과정의 도구 줄까지 펼침: 도구가 하는 일의 이름 (12/27 시안 A, ToolName.tsx). 앞 그림이 펼쳐 둔 과정을 다시 접지 않게 닫힌 것만 누른다
  ['agent-tool-names', '#/agent/{done}', '도구 줄', ['[data-ui="과정 표시"][aria-expanded="false"]', '도구 줄 펼치기']],
  // 확인하지 않은 대화 (11/16 피드백): 본 기록을 비우고 계획 대화를 열어, 끝난 두 대화의 줄 앞 주황 점 · 「내 차례 3」 · 레일 배지 (shots.mjs가 비운다)
  ['agent-unseen', '#/agent/{chat}', '대화 목록'],
  // 맡은 글의 이름이 긴 대화 줄 (12/27 피드백): 고친 줄 수 · 시각과 오른쪽 링크가 겹치지 않는지. shots.mjs가 목록의 답에 긴 이름을 넣고 자리를 잰다
  ['agent-line-link', '#/agent/{appchat}', '.ac-line-link'],
  // 대화 목록 쪽의 보관함 (12/16 사용자 결정): 사이드바 「대화 목록」 줄로 연 가운데 쪽에서 머리줄의 보관함 아이콘을 켠 모양, 제목 「보관함 n」 (shots.mjs가 끝난 대화 하나를 보관했다가 되돌린다)
  ['agent-archive', '#/agent/chats', '대화 목록 쪽'],
  // 보관함의 여러 개 복원 · 지우기 (12/16): 머리줄 고르기 아이콘을 켜면 머리줄이 「n개 선택 · 복원 · 지우기 · 선택 취소」로 바뀐다
  ['agent-archive-pick', '#/agent/chats', '대화 목록 쪽', ['[data-ui="대화 목록 머리줄"] [data-ui="대화 여러 개 고르기"]', '[data-ui="대화 목록 쪽"] [data-ui="대화 줄"]:not([disabled])']],
  // 대화 여러 개 고르기 (12/16): 대화 목록 쪽(진행 중)에서 고르기를 켜고 고를 수 있는 첫 대화를 고른 모습. 머리줄이 「n개 선택 · 보관 · 선택 취소」로, 주 대화는 고르지 못한다
  ['agent-pick-several', '#/agent/chats', '대화 목록 쪽', ['[data-ui="대화 목록 머리줄"] [data-ui="대화 여러 개 고르기"]', '[data-ui="대화 목록 쪽"] [data-ui="대화 줄"]:not([disabled])']],
  // 앱 고치기 대화에서 크게 본 코드 파일의 「수정」 (12/27 피드백): 막대에 보기 · 수정 · 저장 (앞뒤 화면과 주소가 달라야 새로 열린다)
  ['agent-file-edit', '#/agent/{appchat}', '파일 고치는 칸', ['[data-pic$="menu.css"]', '[data-ui="그림 크게 보기"] [data-ui="파일 글 수정"]']],
  // 백그라운드 명령이 도는 대화 (11/20 피드백 23:34): 끝난 대화에 명령 2개를 붙여(shots.mjs가 응답을 바꾼다) 머리 「작업 중 · 백그라운드 명령 2개」 · 목록 작업 중 묶음 · 끝 줄
  ['agent-background', '#/agent/{done}', '[data-ui="에이전트 대화"]'],
  ['agent-ask-dock', '#/agent/{done}', '답할 카드'],
  // 지침 제안 카드 (명세 126): 에이전트가 바꾸자는 잠긴 지침의 바뀐 줄 · 거절 · 승인 (shots.mjs가 대화 응답만 바꾼다)
  ['agent-guide-card', '#/agent/{done}', '지침 제안 카드'],
  // 같은 카드 (12/28 시안 guide-card-plain-edit): 「수정」으로 고치는 중 · 「의견 쓰기」를 연 것 · 옛 결정을 대신하는 새 결정 · 새 결정을 고치는 중
  ['agent-guide-card-edit', '#/agent/{done}', '제안한 글 고치기', ['제안한 글 수정']],
  ['agent-guide-card-say', '#/agent/{done}', '카드 의견 글', ['의견 쓰기']],
  ['agent-guide-card-new', '#/agent/{done}', '대체할 결정'],
  ['agent-guide-card-new-edit', '#/agent/{done}', '제안한 글 고치기', ['제안한 글 수정']],
  // 같은 글의 새 카드가 대신한 옛 카드 (피드백 12/29 17:35): 옛 카드는 「새 카드로 바뀜」 한 줄, 답할 카드는 새 카드 하나
  ['agent-guide-card-replaced', '#/agent/{done}', '지침 제안 카드'],
  // 앱 고치기 대화의 같은 카드 (12/27): 에이전트가 바꾸자는 앱 문서의 줄
  ['agent-guide-doc', '#/agent/{appchat}', '지침 제안 카드'],
  // 그 카드를 승인한 뒤 (피드백 1/2 01:21): 카드 아래에 남은 에이전트의 글 다음에 승인한 때와 진행 한 줄
  ['agent-guide-doc-done', '#/agent/{appchat}', '지침 제안의 답'],
  // 질문 카드 (피드백 12/23 17:00): 첫 질문을 고르고 둘째 질문에 직접 쓴 모습. 머리줄의 닫기 ×, 아래의 건너뛰기 · 켜진 보내기. 위에는 하나를 건너뛴 답한 카드 (shots.mjs)
  ['agent-ask-question', '#/agent/{done}', '답할 카드', ['질문 선택지', '질문 직접 쓰기']],
  // 무거운 허락 카드 (12/9 할 일 31): 되돌릴 수 없는 일(노트 지우기)은 「사용자는 <대상>을 허용합니다」를 쳐서 허락한다. 위에는 친 문장이 남은 답한 카드(강제 올리기) (shots.mjs)
  ['agent-ask-heavy', '#/agent/{done}', '답할 카드'],
  // 보호 경로 카드 (12/27 시안 protected-once): 한 번 허락 옆에 PR을 합칠 때까지 그 파일을 묻지 않는 단추 (shots.mjs)
  ['agent-ask-protected', '#/agent/{done}', '답할 카드'],
  // PR 댓글 카드 (2027-01-02 시안 pr-comment-a-press): 받는 PR과 글 전문, 「댓글 올리기」 한 번 (shots.mjs)
  ['agent-ask-comment', '#/agent/{done}', '답할 카드'],
  // 확정 카드 (12/23 명세 95): 비공개 저장소(설명 없는 커밋 하나) · 브랜치만 올리기(12/31, 열린 PR 있음) · 공개 저장소(문장을 쳐야 켜짐) · 답한 뒤의 줄 (shots.mjs)
  ['agent-confirm-card', '#/agent/{done}', '확정할 것'],
  ['agent-confirm-push', '#/agent/{done}', '확정할 것'],
  ['agent-confirm-public', '#/agent/{done}', '확정할 것'],
  ['agent-confirm-done', '#/agent/{done}', '확정 카드'],
  // 프로젝트 정보 제안 카드 (12/23 피드백 09:12, 12/26 변경 전 | 변경 후): 바꿀 칸 · 「수정」이 연 수정 창(제안한 값) · 답한 뒤의 줄 (shots.mjs)
  ['agent-info-card', '#/agent/{done}', '바꿀 프로젝트 정보'],
  ['agent-info-edit', '#/agent/{done}', '프로젝트 고치기 칸', ['프로젝트 정보 수정하기 버튼']],
  ['agent-info-done', '#/agent/{done}', '프로젝트 정보 카드'],
  // 주제 제안 카드 (12/25 피드백 18:59): 변경 후 · 변경 전 · 설명 1,000자 · 「수정」이 연 주제 수정 창(제안한 값) · 답한 뒤의 줄 (shots.mjs)
  ['agent-topic-card', '#/agent/{done}', '바꿀 주제'],
  ['agent-topic-before', '#/agent/{done}', '바꿀 주제', ['변경 전 보기']],
  ['agent-topic-long', '#/agent/{done}', '바꿀 주제'],
  ['agent-topic-edit', '#/agent/{done}', '주제 설명', ['주제 수정하기 버튼']],
  ['agent-topic-done', '#/agent/{done}', '주제 제안 카드'],
  // 작업 제안 카드 (12/26 피드백 19:15): 물음이 있는 카드 · 가장 짧은 카드 · 물음을 눌러 연 「수정」 창(커서가 그 칸에) · 답한 뒤의 줄 (shots.mjs)
  ['agent-task-card', '#/agent/{done}', '제안한 작업'],
  ['agent-task-short', '#/agent/{done}', '제안한 작업'],
  ['agent-task-edit', '#/agent/{done}', '작업 칸의 물음', ['작업 물음에 답하기']],
  ['agent-task-done', '#/agent/{done}', '작업 제안 카드'],
  // 설정 제안 카드 (명세 139): 승인 · 돈이 들 수 있는 계정(설정 열기만) · 제안한 뒤 바뀜 · 화면만 여는 설정 · 답한 뒤의 줄 (shots.mjs)
  ['agent-setting-card', '#/agent/{done}', '변경할 설정'],
  ['agent-setting-cost', '#/agent/{done}', '변경할 설정'],
  ['agent-setting-moved', '#/agent/{done}', '설정 카드 경고', ['설정 승인 버튼']],
  ['agent-setting-screen', '#/agent/{done}', '변경할 설정'],
  ['agent-setting-extension', '#/agent/{done}', '설정 카드 경고'],
  ['agent-setting-auto', '#/agent/{done}', '설정 카드 경고'],
  ['agent-setting-look', '#/agent/{done}', '설정 변경 전'],
  ['agent-setting-done', '#/agent/{done}', '설정 제안 카드'],
  // 에이전트가 옮긴 노트의 줄 (12/28): 바뀐 노트를 펼친 줄과 되돌린 줄 (shots.mjs)
  ['agent-moved', '#/agent/{done}', '옮긴 노트', ['옮기며 바뀐 노트']],
  // 에이전트가 부품으로 조립한 카드 (명세 176): 글 · 작업물의 그림 (shots.mjs)
  ['agent-screen-card', '#/agent/{done}', '조립한 카드'],
  ['agent-screen-big', '#/agent/{done}', '조립한 장', ['조립한 카드 크게 보기']],
  ['agent-screen-quiz', '#/agent/{done}', '문제'],
  // 폴더 · 사이트를 청하는 카드 (명세 138): 폴더 · 사이트 · 답한 뒤의 줄 (shots.mjs)
  ['agent-env-folder', '#/agent/{done}', '청한 폴더나 사이트'],
  ['agent-env-site', '#/agent/{done}', '청한 폴더나 사이트'],
  ['agent-env-done', '#/agent/{done}', '폴더 · 사이트 카드'],
  // 돈이 드는 계정으로 바꾸자는 카드 (명세 140)
  ['agent-account-card', '#/agent/{done}', '바꿀 계정'],
  ['agent-account-card-extra', '#/agent/{done}', '바꿀 계정'],
  ['agent-account-card-pick', '#/agent/{done}', '바꿀 계정'],
  ['agent-account-card-done', '#/agent/{done}', '돈 드는 계정 카드'],
  // 검수 대화의 받기 카드 (12/27): 묻는 카드 · 답한 뒤의 줄
  ['agent-accept-card', '#/agent/{done}', '받을 보고'],
  ['agent-accept-card-done', '#/agent/{done}', '받기 카드'],
  // 새 대화의 프로젝트 고르기 (11/8 14:16 제안): 입력란 아래 알약 버튼의 메뉴(찾기 · 여럿 고르는 프로젝트 목록 · 고칠 곳 안내, 11/19)
  ['agent-new', '#/agent', '대화 프로젝트 고르기 항목', ['대화 프로젝트 고르기']],
  // 권한 메뉴 (11/26): Claude의 모드 메뉴와 같은 순서 (자동 · 묻기 · 편집 자동 · 계획, 그다음 읽기 전용. 이름은 12/1 「단계 하나를 고르게」로 바꿈)
  ['agent-trust', '#/agent', '맡기는 정도 항목', ['맡기는 정도']],
  // 「대화 도는 곳」 (12/2 시안 c1): 여러 기기로 쓰기를 켜고 서버가 다른 맥이면 입력란 아이콘 줄의 모델 앞 단추 (답만 바꿔 찍는다). 좁은 패널은 아이콘만
  ['agent-new-place', '#/agent', '대화 도는 곳 고르기 항목', ['대화 도는 곳 고르기']],
  // 앱을 고치는 새 대화의 「대화 도는 곳」에 있는 클라우드 (12/28 시안 cloud-term-1, 명세 154). 예제는 Claude Code에 로그인한 것으로 답한다
  ['agent-cloud-place', '#/agent', '대화 도는 곳 고르기 항목', ['대화 프로젝트 고르기', '[data-ui="대화 프로젝트 고르기 항목"] button:text-matches("워크벤치 전체|Fix the app")', '대화 도는 곳 고르기']],
  // 기다리는 앱 고치기 대화의 카드, 터미널에서 Enter를 기다림(12/28 시안 cloud-term-2), 클라우드에서 일하는 중, 결과가 온 뒤 (cloud-chat.mjs)
  ['agent-cloud-enter', '#/agent/{appchat}', 'Enter 기다림 카드'],
  ['agent-cloud-queued', '#/agent/{appchat}', '클라우드에서 하기 항목', ['클라우드에서 하기']],
  // 하던 앱 고치기 대화를 클라우드로 올리기 (명세 167): 메뉴, 묻는 창, 정리하는 중, 정리를 마치고 Enter를 기다림
  ['agent-cloud-lift', '#/agent/{appchat}', '클라우드로 올리기', ['대화 더 보기']],
  ['agent-cloud-lift-ask', '#/agent/{appchat}', '확인 창', ['대화 더 보기', '클라우드로 올리기']],
  ['agent-cloud-tidy', '#/agent/{appchat}', '올리기 전 정리 카드'],
  ['agent-cloud-lifted', '#/agent/{appchat}', 'Enter 기다림 카드'],
  ['agent-cloud-working', '#/agent/{appchat}', '클라우드 진행 카드', '이 대화 칸 버튼'],
  // 클라우드가 물음 · 15분 넘게 PR이 없음 (12/28 시안 cloud-progress-2 · 3)
  ['agent-cloud-question', '#/agent/{appchat}', '클라우드 소식'],
  ['agent-cloud-no-pr', '#/agent/{appchat}', 'GitHub App 설치'],
  ['agent-cloud-result', '#/agent/{appchat}', '클라우드 결과 카드'],
  // 사이드바를 닫은 에이전트 화면 (같은 제안 안 A): 새 대화 아래 최근 대화 (shots.mjs가 찍기 전에 닫고 뒤에 되돌린다)
  ['agent-recent', '#/agent', '최근 대화'],
  ['agent-panel', '#/r/{rid}', '에이전트 패널', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  // 에이전트 고르기 (10/30 Codex · Gemini): 새 대화의 모델 메뉴 맨 위 에이전트 줄 (예제 맥에는 Codex · Gemini가 없어 「설치 안 됨」)
  ['agent-pick', '#/r/{rid}', '모델 고르기 항목', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '모델 고르기']],
  ['agent-panel-place', '#/r/{rid}', '대화 도는 곳 고르기 항목', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '대화 도는 곳 고르기']],
  // 입력란 ＋ 메뉴 (12/2 Claude 데스크톱처럼 단순하게, 12/26 시안 A 세 묶음): 파일 · 그림과 노트 · 프로젝트 파일 ─ 지금 화면 ─ 명령 · 스킬
  ['agent-attach', '#/r/{rid}', '붙이기 버튼 항목', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '붙이기 버튼']],
  // 그림 파일을 끌고 들어온 입력란 (12/2): 놓을 곳 표시. shots.mjs가 끌기 사건을 보낸다
  ['agent-drop', '#/agent', '파일 놓을 곳'],
  // 그림 첨부 카드 (12/2 피드백 「그림 첨부가 너무 작다」): 입력란에 그림을 놓은 뒤의 정사각 작은 그림 · 오른쪽 위 ×
  ['agent-image-chip', '#/agent', '[data-ui="첨부 칩"] img'],
  // 새 대화에서 펼친 첨부 칩 (12/28 피드백 「박스가 영역 밖으로」): 입력란 위에 자리가 없어 아래로 열린다
  ['agent-image-peek', '#/agent', '[data-ui="첨부 펼침"] img'],
  // 이 컴퓨터의 파일 첨부 (12/26): 종류 · 크기와 이름이 보이는 타일 둘
  ['agent-file-chip', '#/agent', '[data-ui="첨부 칩"] .ac-tile-kind'],
  // 화면 요소 하나 = 칩 하나(작은 그림 + 이름), 칩을 누르면 위에 그림 · 경로 · 전문 (11/30 시안 1절 안 B)
  // 화면 고르기(입력란의 핀 아이콘) → 고른 자리 옆 보낼 곳 메뉴 (11/30 시안 2절 안 A)
  ['agent-pick-send', '#/r/{rid}', '보낼 곳 메뉴', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '화면 고르기', '!주제 카드']],
  ['agent-element-chip', '#/r/{rid}', '[data-ui="첨부 펼침"] img', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '화면 고르기', '!주제 카드', '[data-ui="보낼 곳 메뉴"] [role="menuitem"]', '[data-ui="첨부 칩"] .ac-tile-open, [data-ui="첨부 칩"] .ac-thumb-open']],
  // 노트 본문에서 글을 끌어 고른 메뉴 (12/26): 4색 · 대화에 첨부 · 기록 (shots.mjs가 본문 한 줄을 끌어 고른다). 이어서 두 단추가 여는 칸
  ['note-select', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '기록 남기기'],
  ['note-select-attach', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '고른 글 첨부 칸'],
  // 붙인 칩을 눌러 적은 말을 고치는 칸, 오른쪽 위 × (12/28)
  ['note-select-peek', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '첨부에 적은 말'],
  // 기록 칸에서 @를 친 목록 (12/27): 에이전트 | 글에 넣을 링크
  ['note-select-at', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '붙이기 메뉴'],
  ['note-select-record', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '부를 에이전트'],
  // 오른쪽 사이드바를 가장 좁게 했을 때의 첨부 타일 (12/28 피드백): 입력란 안에서 줄어든다
  ['note-select-narrow', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '[data-ui="첨부 칩"].has-note'],
  // 이름표가 붙은 제목에 단 기록 (12/28): 노란 표시는 그 제목에만 있다 (shots.mjs가 기록을 넣는다)
  ['note-heading-record', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '[data-record-id="c-20261228-2128"]'],
  // 프로젝트의 대화에서 고른 글의 「기록」 칸 (12/26): 색 동그라미가 없다 (shots.mjs가 마지막 답을 끌어 고른다)
  ['chat-select-record', '#/agent/{done}', '고른 글 기록 칸'],
  // 나란히 (#233): 끝난 대화를 연 패널의 머리줄에서 노트 옆 칸의 탭으로. 작업 화면 아래 자리는 11/28에 없앰
  ['agent-panel-chat', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '에이전트 패널', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  // 오른쪽에 연 대화의 도구 (2027-01-01 시안 tools-top): 머리줄 단추로 펼친 모습과, 고른 칸에서 다시 펼친 모습
  ['agent-panel-tools', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '대화 도구', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '대화 도구 단추']],
  ['agent-panel-tool-pane', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '대화 도구 칸', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '대화 도구 단추', '[data-ui="대화 도구"] [data-mode="links"]']],
  // 일하는 중인 대화 (12/26 시안 A): 입력란 위의 「작업 중」 줄. 대화를 위로 올린 모습 (shots.mjs가 대화 응답만 바꾼다)
  ['agent-panel-working', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '작업 중 줄', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  ['agent-panel-answer', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '[data-ui="에이전트 패널"] [data-ui="에이전트 답"]', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  // 답 아래 「ㄴ 노트 n」의 링크를 에이전트 화면에서 누른 모습 (12/28 피드백): 가운데에 그 노트, 제안이 기다리므로 오른쪽에 「수정 검토」 칸 (shots.mjs가 그 노트의 제안 하나를 가로채 넣는다)
  ['agent-note-open', '#/agent/{done}', '[data-ui="제안"]', '고친 노트 링크'],
  // 도는 차례의 제안 카드 (12/28): −/+ 글을 붙인 상자 하나와 그 아래 「ㄴ」로 달린 「댓글」 입력란 (shots.mjs가 도는 차례의 노트 고침 줄과 제안 하나를 가로채 넣는다)
  ['agent-panel-suggestion', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '제안 의견 칸', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '[data-ui="에이전트 패널"] [data-ui="노트 고침 줄"] [data-ui="바뀐 곳 보기"]', '[data-ui="에이전트 패널"] [data-ui="제안 의견"]']],
  // 사이드바 대화의 검토 (11/30 화면 결정 2b A): 머리의 검토 아이콘을 누른 작은 메뉴(검토자 체크 · 검토하기 · 지난 검토 n)
  ['agent-panel-review', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '더 보기 항목', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '[data-ui="대화 헤더"] [data-ui="검토 버튼"]']],
  ['agent-beside', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '[data-ui="에이전트 대화"]', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '[data-ui="에이전트 패널"] [data-ui="대화 더 보기"]', '대화 자리']],
  // 레일 맨 아래의 터미널 (2027-01-01 시안 head-rail): 셸은 대화가 아니라 프로젝트의 것
  ['project-terminal', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '[data-ui="오른쪽 사이드바"] [data-ui="터미널"]', '[data-ui="오른쪽 레일"] button[data-mode="terminal"]'],
  // 중앙 대화 (11/16 "중앙 에이전트"): 처음 말하는 화면, 그리고 하위 대화 둘(앱 고치기 · 프로젝트 작성)을 연 중앙 (shots.mjs, {central})
  // 에이전트 › 작업물 (12/8, 12/2 시안 F 안 A): 대화 목록 중앙 아래 「작업물 · 기다림 n」 줄과 받은편지함(모든 프로젝트의 기다림 카드를 프로젝트 → 건넨 대화로 묶음, 12/20 시안 A2). 둘째는 카드 ⋯ 「정보 보기」로 오른쪽 정보 칸(곳 · 판)을 연 모습
  ['agent-outputs', '#/agent/outputs', '[data-ui="작업물 받은편지함"] [data-ui="작업물 카드"]'],
  ['agent-outputs-info', '#/agent/outputs', '작업물 판', ['[data-ui="작업물 받은편지함"] [data-ui="작업물 카드"] [data-ui="작업물 메뉴"]', '작업물 정보 보기']],
  ['agent-central-start', '#/agent/central', '중앙 시작'],
  ['agent-central', '#/agent/{central}', '작업 현황', '작업 현황 칸 버튼'],
  // 작업 목록의 「나머지 2개 ›」를 펼친 모습 (12/26 피드백): 시작 전 작업이 모두 보이고 단추는 「접기 ⌄」. 맡은 대화가 둘인 작업의 상자도 편다 (12/27). 첫 작업은 줄도 펼친다
  ['agent-central-work-rest', '#/agent/{central}', '[data-ui="작업 목록 나머지"][aria-expanded="true"]', ['작업 현황 칸 버튼', '작업 목록 나머지', '작업 목록 맡은 대화 펼치기', '작업 설명 줄 펼치기']],
  // 작업 현황에서 하위 대화의 허락에 바로 답하기 (12/1 안 A): 내 차례 줄 아래에 그 대화의 허락 카드(명령 · 네 · 늘 · 아니요). 꼭 매번 묻는 것(푸시)에는 「늘」이 없다.
  // 하위 대화 둘이 허락을 기다리는 것처럼 중앙 상태와 그 대화의 응답만 바꾼다 (shots.mjs)
  ['agent-central-ask', '#/agent/{central}', '작업 현황 허락 답하기', '+작업 현황 칸 버튼'],
  // 중앙이 연 하위 대화 (11/30 사용자 결정 시안 C-B-B): 중앙이 전한 말(왼쪽 같은 말풍선 「중앙이 전함」)과 사용자만 답하는 시안 카드 · 계획 카드
  ['agent-kid-mockup', '#/agent/{kidapp}', '시안 카드'],
  ['agent-kid-plan', '#/agent/{kidplan}', '중앙이 전함'],
  // 중앙의 「단체방 · 토론」 칸 (12/31 피드백: 방 사람 줄과 「이 대화」의 참가와 권한을 확장 칸으로): 참가와 권한(에이전트 관리) · 방 규칙 · 토론 기록
  ['agent-central-info', '#/agent/{central}', '에이전트 관리', '단체방 칸 버튼'],
  // 같은 화면에서 Codex의 권한 알약에 마우스를 올린 모습 (12/26, shots.mjs)
  ['agent-central-info-tip', '#/agent/{central}', '에이전트 관리', '단체방 칸 버튼'],
  // 입력란에서 @로 Codex를 고른 직후 (12/31 피드백, shots.mjs): 이름이 지난번 모델 · 노력 그대로 칩이 되고, 메뉴는 열리지 않는다
  ['agent-central-info-call', '#/agent/{central}', '에이전트 관리', '단체방 칸 버튼'],
  // 중앙 새로 시작 (11/30): 「이 대화」 › 모델 · 컨텍스트의 「새로 시작」을 눌러 연 넘길 요약 창 (찍은 뒤 Esc로 닫는다, shots.mjs)
  ['agent-central-fresh', '#/agent/{central}', '[data-ui="넘길 요약"]:not([disabled])', ['이 대화 칸 버튼', '중앙 새로 시작']],
  // 중앙이 길어졌다는 띠 (11/30): 요약 2번 · 142k / 167k인 것처럼 중앙 응답을 바꾸고(shots.mjs), 띠의 「컨텍스트 보기 ›」로 「이 대화」의 모델 · 컨텍스트를 연 모습
  ['agent-central-long', '#/agent/{central}', '중앙이 길어짐', '컨텍스트 보기'],
  // 중앙이 대신 답한 허락의 「자동: …」 줄 (12/27 피드백 01:44): $ · 백틱 · 대화 번호가 든 명령이 코드로 원문 그대로 보인다 (shots.mjs가 중앙 응답에 그 줄을 더함)
  ['agent-central-auto', '#/agent/{central}', '[data-ui="에이전트 글"] .memo-code:has-text("TMPDIR")'],
  // 방에 부른 Gemini가 키가 없어 답하지 못한 줄과 「API 키에서 키 넣기 ›」 (12/28 피드백, shots.mjs가 중앙 응답에 그 줄을 더함)
  ['agent-central-member-key', '#/agent/{central}', '답 못 한 까닭 고치기'],
  // 방장이 긴 물음으로 부른 참가자의 답 (12/28 피드백): 머리줄에서 물음만 줄고 이름 · 권한 · 모델은 겹치지 않는다 (shots.mjs가 중앙 응답에 답을 더함)
  ['agent-central-asked', '#/agent/{central}', '방장의 물음'],
  // 라이브러리 대화의 입력란 위 띠 (12/28 피드백): 올리지 않은 커밋과 「올리기」, 합치지 못한 까닭과 「에이전트에게 맡기기」 (shots.mjs가 대화의 자리와 라이브러리 답을 가로챈다)
  ['agent-library-push', '#/agent/{kidplan}', '라이브러리 올리기 띠'],
  ['agent-library-untangle', '#/agent/{kidplan}', '에이전트에게 맡기기', '[data-ui="라이브러리 올리기 띠"] [data-ui="합치기"]'],
  // 컨텍스트 항목별 (12/2 사용자 결정, 시안 J 안 a): 끝난 Claude 대화의 「이 대화」 › 모델 · 컨텍스트, MCP 도구 펼침 (예제 실행기의 항목별 몫, shots.mjs가 내리고 펼침)
  ['agent-context', '#/agent/{done}', '컨텍스트 항목별', '+이 대화 칸 버튼'],
  // Codex 대화는 쓴 양 / 창과 막대 하나만 (ACP usage_update뿐). 같은 대화를 Codex 대화처럼 바꿔 찍는다 (shots.mjs)
  ['agent-codex-context', '#/agent/{done}', '컨텍스트 막대', '+이 대화 칸 버튼'],
  // Codex 대화의 /usage 카드 (12/28): Codex 계정의 요금제 · 한도 · 「이 대화」. 예제에는 Codex 로그인이 없어 shots.mjs가 카드를 더한다
  ['agent-codex-usage', '#/agent/{done}', '[data-ui="사용량"]:has-text("Codex")'],
  // Codex 대화를 다시 열 때의 모델 경고 (12/28 피드백): 답변과 따로 옅은 한 줄. shots.mjs가 그 줄을 더한다
  ['agent-codex-notice', '#/agent/{done}', '에이전트 프로그램 알림'],
  ['agent-central-more', '#/agent/{central}', '이 대화 기본정보', '이 대화 칸 버튼'],
  // 중앙 대화 머리줄 ⋯ (12/1 사용자 결정): 보관 대신 「새로 시작」 하나 (제목 바꾸기 · 새로 시작 · 삭제)
  ['agent-central-menu', '#/agent/{central}', '대화 더 보기 항목', '대화 더 보기'],
  ['agent-central-changes', '#/agent/{central}', '[data-ui="작업 상태"]', '변경사항 칸 버튼'],
  // 다른 컴퓨터의 중앙 대화 (12/27 피드백): 이어 하기 대신 까닭과 「지금 중앙으로」. 대화 응답만 바꿔 찍는다 (shots.mjs)
  // 앱 밖 에이전트가 전한 말과 그 말로 시작하는 일의 허락 카드 (명세 195 PR 3)
  ['agent-outside-card', '#/agent/shot-outside-central', '앱 밖 에이전트 허락 카드'],
  ['agent-central-other', '#/agent/shot-other-central', '지금 중앙으로'],
  // 검토 카드의 받을 대화 고르기 (12/1, 12/8부터 고르면 바로 넘김): 넘기기 옆 ▾ 메뉴에 이 대화(기본) · 다른 열린 대화 · 중앙. 중앙이 생긴 뒤에 찍고, 카드까지 내린 뒤 메뉴를 연다 (shots.mjs)
  ['agent-review-pass', '#/agent/{done}', '검토 카드'],
  // 피드백 카드 (12/1 「올리기 전에 그 대화에서 카드로 묻기」): 중앙이 남기려는 피드백을 입력란 위 카드로 묻는 모습, 「수정하기」로 연 고치기 칸, 답한 뒤 접힌 한 줄.
  // 중앙 대화 응답에 카드를 넣어 찍는다 (shots.mjs: 예제의 피드백 파일 · 알림 종 그림을 바꾸지 않게)
  ['agent-feedback-card', '#/agent/{central}', '피드백 올리기 버튼'],
  ['agent-feedback-card-edit', '#/agent/{central}', '피드백 카드 본문', '피드백 수정하기 버튼'],
  ['agent-feedback-card-done', '#/agent/{central}', '올린 피드백 보기'],
  // 토론 (11/20): 단계 띠 · 이름을 가린 답 A · B · 입장 바꿈 · 정리, 오른쪽 토론 설정 (shots.mjs, {debate})
  ['agent-debate', '#/agent/{debate}', '토론 설정', '토론 칸 버튼'],
  ['agent-debate-work', '#/agent/{debate}', '토론 단계 목록', '작업 현황 칸 버튼'],
  // 상단바 알림 종 (11/20 시안 4절 안 B): 누르면 지난 7일 알림 (반영됨 · 에이전트 · 피드백 · 오류)
  // 새 소식 맨 위는 반영 대기 새 버전 줄 (11/30, shots.mjs가 /api/app/status를 가로챔)
  ['notice-bell', '#/agent', '알림 목록', '알림 종'],
  // 종의 「모두 보기 ›」가 여는 「내 차례」 (2027-01-01 시안 A): 같은 곳 · 같은 종류가 4개부터 한 줄. 둘째는 앱 문서 한 갈래를 편 모습
  ['turns', '#/turns', '내 차례 접힌 줄'],
  ['turns-open', '#/turns', '내 차례 펼친 줄', '[data-ui="내 차례 접힌 줄"][data-ui-item^="doc:"] .ph-fold-row'],
  // 카드 안에서 답하기 (2027-01-01): 글로 묻는 대화 카드의 「ㄴ 답하기」를 편 모습 (물음이 첨부로 붙는다)
  ['turns-reply', '#/turns', '첨부 칩', '[data-ui="내 차례 카드"]:has(.ph-chat-name) [data-ui="내 차례 답하기"]'],
  // 막힌 자동 업데이트 (12/1 막힘 알림): 답할 것 맨 위 한 줄, 누르면 가는 설정 › 앱 기본정보의 까닭 · 파일 목록 (shots.mjs가 /api/app/status를 가로챔)
  ['notice-update-blocked', '#/agent', '알림 목록', '알림 종'],
  // 다시 볼 날이 된 실험 (12/1 「둘 다 해도 돼」): 새 소식의 한 줄(종류 「실험」), 그 줄로 간 소개 › 실험의 펼친 줄(그대로 두기 · 나중에 다시). shots.mjs가 /api/rules를 가로채 토론 대화 줄만 날이 된 것으로
  ['notice-review', '#/agent', '알림 목록', '알림 종'],
  ['about-research-review', '#/agent', '[id="rule-debate-chat"]', ['알림 종', '[role="menuitem"]:has-text("다시 볼 때가 됐습니다")']],
  ['settings-update-blocked', '#/settings/update', '업데이트 막는 파일'],
  // 앱 폴더와 작업 폴더 (12/1 이슈 #880): 설정 › 앱 기본정보의 작업 폴더 줄과 연필로 여는 고치기 창 (예제는 지어낸 앱 폴더)
  ['settings-work-folder', '#/settings/update', '작업 폴더 창', '작업 폴더 수정'],
  // 어느 화면에서나 오른쪽 사이드바의 에이전트 (11/16): 설정 화면에서 사이드바를 열면 맨 위 「중앙」, 최근 대화, 중앙에게 말하는 입력란.
  // 소개는 11/24부터 자기 오른쪽 사이드바(이력 · 수정 | 에이전트)라 설정에서 찍는다
  ['agent-side', '#/settings', '에이전트 사이드바', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  // 사이드바에서 연 중앙 대화의 머리줄 (12/31 피드백: 「프로젝트 만들기」 단추를 뺌). 중앙이 생긴 뒤에 찍는다
  ['agent-side-central', '#/settings', '[data-ui="에이전트 패널"] [data-ui="대화 줄들"]', ['[data-ui="오른쪽 레일"] button[data-mode="agent"]', '중앙 대화 줄']],
  // 오른쪽 사이드바 입력란의 보낼 곳 칩 메뉴 (11/30 시안 3절 안 A: 중앙에게 · 이 화면에서 새 대화)
  ['agent-side-dest', '#/settings', '보낼 곳 항목', ['[data-ui="오른쪽 레일"] button[data-mode="agent"]', '보낼 곳']],
  // 모든 화면의 같은 레일 (12/27): 고른 것이 없는 화면의 정보(그 화면의 설명)와 대화를 연 화면의 에이전트 칸
  ['screen-info', '#/settings', '화면 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['home-info', '#/', '화면 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['agent-chat-side', '#/agent/{done}', '에이전트 사이드바', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  // 자기 오른쪽 사이드바가 있는 지식 첫 화면: 사이드바 맨 위 「정보 | 에이전트」에서 에이전트
  ['knowledge-agent', '#/library', '에이전트 사이드바', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  // 피드백 맡기기 (2단계 나): 수정 요청이 온 항목을 앱 고치기 대화에 맡겨 처리한 뒤, 그 항목의 진행 줄 (shots.mjs가 맡기고 처리 기록을 적는다)
  ['feedback-agent', '#/feedback', '에이전트 진행', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 10:15"]']],
  // 다른 PR을 기다리는 피드백 (명세 145): 앞 화면의 대화가 연 PR을 다른 항목이 기다린다 (shots.mjs가 처리 기록을 적는다)
  ['feedback-wait', '#/feedback', '합치기 요청', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 13:05"]']],
  // 앱을 고치는 대화의 링크 보기 (명세 155): 맡은 피드백과, 이 대화의 PR을 기다리는(만듦) 피드백. 앞 화면 feedback-wait의 보고서에는 거꾸로 이 대화가 「관련 대화」로 있다
  ['agent-feedback-links', '#/agent/{fbchat}', '관련 피드백', '링크 칸 버튼'],
  // 차례 메뉴의 「기다림」 줄 (12/27): 앞 화면이 적은 기다리는 항목이 있을 때만 보인다
  ['feedback-wait-turn', '#/feedback', '피드백 차례 고르기', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '피드백 차례']],
  // 맡은 대화가 일하는 동안의 보고서 (12/26): 「이대로 진행」은 흐리고 왼쪽 안내가 까닭을 말한다. 아래 대화 입력란은 그대로
  ['feedback-working', '#/feedback', '이대로 진행', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 14:30"]']],
  // 앱 문서 (12/24 명세 133 PR 2a): 문서 홈 · 탭마다의 첫 화면 · 글 한 장 · 모든 파일. 글은 지어낸 예제다 (scripts/shots/app-docs.mjs)
  ['docs-home', '#/docs', '승인할 글'],
  // 개발 현황 · 할 일 · 물음 한 장 (PR 2b)
  ['docs-status', '#/docs/status', '개발 현황 갈래'],
  // 맡긴 명세 (명세 137 PR 2): 시작하기 전, 도는 중과 끝난 뒤의 보고. 답은 app-docs.mjs entrustReply
  ['docs-entrust-start', '#/docs/status', '끝나는 때'],
  ['docs-entrust-run', '#/docs/status', '맡긴 명세 지금'],
  ['docs-entrust-wait', '#/docs/status', '맡긴 명세 지금'],
  ['docs-entrust-check', '#/docs/status', '맡긴 명세의 보고'],
  ['docs-entrust-report', '#/docs/status', '맡긴 명세의 보고'],
  ['docs-status-text', '#/docs/status', '받는 글 원문', '[data-ui="에이전트가 받는 글"] button'],
  // 앱 이력 (12/27): 앱이 적은 오류의 표와 줄을 눌러 본 글. 답은 app-docs.mjs historyReply
  ['docs-history', '#/docs/history', '앱 오류의 글', '[data-ui="앱 오류 줄"]'],
  ['docs-history-activity', '#/docs/history', '앱 활동 이력', '[data-ui="앱 이력 고르기"] button:nth-child(2)'],
  ['docs-todo', '#/docs/todo/21', '할 일 글'],
  ['docs-ask', '#/docs/ask/.agents%2Fspecs%2F14-list-export.md%23Q1', '선택지 고르기'],
  // 고르기는 표시만 한다 (피드백 2026-12-27 14:08): 셋 이상은 고른 것만 자세히, 여럿 고르기는 체크 칸, 질문은 누르면 나오는 입력란
  ['docs-ask-open', '#/docs/ask/.agents%2Fspecs%2F14-list-export.md%23Q2', '선택지 고르기', '[data-ui="선택지 고르기"]:nth-of-type(1):not(.on)'],
  ['docs-ask-multi', '#/docs/ask/.agents%2Fspecs%2F14-list-export.md%23Q3', '선택지 고르기', ['[data-ui="선택지 고르기"]:nth-of-type(1):not(.on)', '[data-ui="선택지 고르기"]:nth-of-type(2):not(.on)']],
  // 직접 쓴 답은 공개되지 않는다는 줄 (12/31)
  ['docs-ask-own', '#/docs/ask/.agents%2Fspecs%2F14-list-export.md%23Q1', '직접 쓰기', '[data-ui="직접 쓰기"]'],
  ['docs-ask-talk', '#/docs/ask/.agents%2Fspecs%2F14-list-export.md%23Q1', '질문 쓰기', '[data-ui="에이전트에게 질문"]'],
  ['docs-specs', '#/docs/specs', '명세 상자'],
  ['docs-specs-agent', '#/docs/specs', '맡은 에이전트 묶음', '[data-ui="정렬"]=agent'],
  ['docs-goals', '#/docs/goals', '목표 상자', '[data-ui="딸린 명세"]'],
  ['docs-decisions', '#/docs/decisions', '기능마다 정한 것'],
  // 에이전트 지침 (명세 133 PR 3): 첫 화면 · 환경 · 원문 전체 · 묶음 · 결정을 이은 글 · 잠긴 글 목록 · 옛 설정 주소와 옛 소개 주소
  ['docs-guides', '#/docs/guides', '환경 app'],
  ['agent-guide-env', '#/docs/guides/app', '앱 도구', ['[data-ui="받는 글 묶음 rules"]', '[data-ui="앱이 넣는 글 묶음"]']],
  ['agent-guide-whole', '#/docs/guides/central', '받는 원문 전체', '[data-ui="원문 전체"]'],
  ['agent-guide-rules', '#/docs/guides/rules', '지침 묶음'],
  ['agent-guide-rule', '#/docs/doc/.agents%2Frules%2Fworking.md', '지침의 결정'],
  ['agent-guide-forms', '#/docs/guides/forms', '지침 묶음'],
  ['agent-guide-form', '#/docs/doc/.agents%2Fforms%2Fanswer.md', '잠금 스위치', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['agent-guide-about', '#/about/agents/agent-guides', '결정'],
  ['agent-guide-locks', '#/docs/guides/locks', '보호 경로 더하기', '[data-ui="보호 경로 고치기"]'],
  ['agent-guide-old-settings', '#/settings/agents/guides', '환경 app'],
  ['agent-guide-old-about', '#/about/building/generated-commands', '지침의 결정'],
  ['docs-standards', '#/docs/standards', '글 상자'],
  ['docs-notes', '#/docs/notes', '달'],
  ['docs-spec', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '지금 어디까지'],
  ['docs-spec-parts', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '지금 어디까지', '[data-ui="명세의 칸"][data-ui-item="변경"] [data-ui="칸 펼치기"]'],
  ['docs-spec-before', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '자세한 내용'],
  // 선택지가 많은 물음은 찾기와 추천 · 앞의 것 여덟만, 답한 물음은 답 한 줄 (명세 177)
  ['docs-ask-many', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '선택지 찾기', '[data-ui="물음 카드"]:last-child [data-ui="물음 줄"]'],
  ['docs-ask-change', '#/docs/doc/.agents%2Fspecs%2F18-row-height.md', '바꾸지 않기', '[data-ui="답 바꾸기"]'],
  ['docs-spec-answer', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '답 쓰기', '[data-ui="직접 쓰기"]'],
  ['docs-approve-again','#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '승인할 내용'],
  // 변경사항을 연 단추가 그 자리에서 「글로 돌아가기」가 된다 (피드백 2027-01-01 11:57). 뒤의 것은 다시 눌러 돌아온 글
  ['docs-approved-changes', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '바뀐 곳 화면', '[data-ui="바뀐 곳 보기"]'],
  ['docs-approved-changes-back', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '승인할 내용', ['[data-ui="바뀐 곳 보기"]', '[data-ui="바뀐 곳 보기"]']],
  ['docs-spec-unit','#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '물을 대화', ['진행 줄 펼치기', '[data-ui="진행 줄"][data-ui-item="wait"] [data-ui="진행 줄 펼치기"]', '[data-ui="진행 줄"][data-ui-item="wait"] [data-ui="에이전트에게 묻기"]']],
  ['docs-spec-check', '#/docs/doc/.agents%2Fspecs%2F11-empty-states.md', '확인 항목'],
  // 완료의 확인 (명세 133 PR 2c): 「아님」의 이유를 적는 칸, 완료한 명세를 다시 여는 조건
  ['docs-spec-no', '#/docs/doc/.agents%2Fspecs%2F11-empty-states.md', '아님 이유', '[data-ui="아님"]'],
  ['docs-spec-reopen', '#/docs/doc/.agents%2Fspecs%2Farchive%2F9-first-list.md', '다시 열 조건', '[data-ui="다시 열기"]'],
  ['docs-path-menu', '#/docs/doc/AGENTS.md', '파일 줄 메뉴 항목', ['[data-ui="오른쪽 레일"] button[data-mode="info"]', '[data-ui="파일"] [data-ui="파일 줄 메뉴"]']],
  // 승인한 명세의 진행과 판단 (명세 133 PR 7): 정할 것 · 진행 · 에이전트가 정한 것, 다르게 정하기
  ['docs-spec-course', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '다르게 정할 말', ['[data-ui="에이전트의 판단"] summary', '[data-ui="다르게 정하기"]']],
  // 진행 줄의 「에이전트에게 묻기」 › 「새 앱 개발 대화」는 오른쪽 에이전트 칸에서 열린다 (12/27 피드백). 하단 시트에는 「에이전트 패널」이 없다
  ['docs-spec-unit-ask', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '에이전트 패널', ['[data-ui="진행 줄"][data-ui-item="wait"] [data-ui="진행 줄 펼치기"]', '에이전트에게 묻기', '앱 개발 대화로 묻기']],
  // 같은 메뉴의 「중앙」: 고른 줄이 붙은 중앙의 입력란 (12/31 피드백)
  ['docs-spec-unit-central', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '첨부 칩', ['[data-ui="진행 줄"][data-ui-item="wait"] [data-ui="진행 줄 펼치기"]', '에이전트에게 묻기', '중앙에 묻기']],
  // 글 옆의 「에이전트 대화」 (명세 133 PR 4): 맡은 앱 안 대화, 맡은 이가 없으면 이 글을 붙인 새 대화, 앱 밖이 맡은 멈춘 명세
  ['docs-spec-chat', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '에이전트 패널', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  ['docs-spec-new', '#/docs/doc/.agents%2Fspecs%2F14-list-export.md', '새 대화', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  ['docs-spec-outside', '#/docs/doc/.agents%2Fspecs%2F15-list-keys.md', '앱 밖이 맡음', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  // 「맡은 명세」 링크처럼 경로만 적힌 주소: main에 없으면 PR의 초안이 열린다 (12/28)
  ['docs-spec-draft-link', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '초안 알림'],
  // 아직 승인할 수 없는 초안: 까닭과 다음에 할 일 (2027-01-02 피드백)
  ['docs-spec-draft-link-wait', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md?from=chat%3Asample-chat','승인 전 안내'],
  ['docs-about-chat','#/about/settings/app-docs', '에이전트 패널', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  // 오른쪽 칸의 보기는 기억된다: 뒤 화면을 위해 「정보」로 되돌리며 끝낸다
  ['docs-spec-info', '#/docs/doc/.agents%2Fspecs%2F15-list-keys.md', '속성', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 고치기와 승인 (명세 133 PR 5): 승인할 명세, 직접 고치기, 속성, 말로 먼저, 잠긴 글을 직접
  ['docs-approve', '#/docs/doc/.agents%2Fspecs%2F18-row-height.md', '승인'],
  ['docs-edit', '#/docs/doc/.agents%2Fgoals%2F2026-12-01-fast-lists.md', '편집 보기', '[data-ui="고치기"]'],
  // 고치기와 묻기 (12/27 통일안): 글을 고르면 메뉴, 「수정」은 그 칸만, 빈 칸은 「쓰기」, 「정할 것」의 물음 더하기, 연필은 글 전체. 내 수정은 사이드바에
  ['docs-spec-pick', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '고른 글 수정', ['~[data-ui="명세의 칸"][data-ui-item="변경"] .ob-md p']],
  ['docs-spec-edit', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '칸 편집기', ['~[data-ui="명세의 칸"][data-ui-item="변경"] .ob-md p', '고른 글 수정', '[data-ui="오른쪽 레일"] button[data-mode="review"]']],
  ['docs-spec-write', '#/docs/doc/.agents%2Fspecs%2F14-list-export.md', '칸 편집기', '[data-ui="빈 칸 쓰기"]'],
  // 주소가 앞 그림과 같으면 편집기가 열린 채 이어지므로, 같은 명세의 두 그림 사이에 다른 글을 둔다
  ['docs-spec-whole', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '내 수정', ['[data-ui="고치기"]', '[data-ui="오른쪽 레일"] button[data-mode="review"]']],
  ['docs-pick-edit', '#/docs/doc/.agents%2Frules%2Fworking.md', '칸 편집기', ['~[data-ui="앱 문서 본문"] .ob-md p', '고른 글 수정']],
  ['docs-spec-question', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '칸 편집기', ['~[data-ui="펼친 물음"] .ob-md p', '고른 글 수정', '물음 더하기']],
  ['docs-front', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '글 저장', '[data-ui="속성 고치기"]'],
  ['docs-edit-locked', '#/docs/doc/.agents%2Frules%2Fworking.md', '저장 안내', '[data-ui="고치기"]'],
  ['docs-files', '#/docs/doc/.agents%2Fdecisions.md', '파일 나무', '[data-ui="모든 파일 보기"]'],
  ['docs-area', '#/docs/area/%EB%85%B8%ED%8A%B8?tab=specs', '영역의 명세', '[data-ui="왼쪽 사이드바 갈래"] .side-head-views [role="tab"]:nth-child(1)'],
  ['dark-docs-specs', '#/docs/specs', '명세 상자'],
  // 다른 에이전트가 「확인 못 함」으로 답한 조건 (명세 137)
  ['docs-check-unsure', '#/docs/doc/.agents%2Fspecs%2F11-empty-states.md', '확인 못 함', '[data-ui="확인 항목"] button'],
  // 고친 것이 있는 목록은 새로 받아야 해서 다시 연다 (shots.mjs). 바로 뒤의 docs-offline도 다시 열어 목록을 되돌린다
  ['docs-words-done', '#/docs/doc/AGENTS.md', '바뀌는 곳', '[data-ui="고친 글 보기"]'],
  ['docs-home-stuck', '#/docs', '막힌 PR'],
  ['docs-goal', '#/docs/doc/.agents%2Fgoals%2F2026-12-01-fast-lists.md', '목표의 조건'],
  ['docs-goal-bundle', '#/docs/doc/.agents%2Fgoals%2F2026-12-01-fast-lists.md', '펼친 명세', '[data-ui="할 명세"]:nth-child(2) [data-ui="명세 펼치기"]'],
  // 맡긴 명세를 모두 한 뒤 목표의 쪽에 남는 보고 (명세 143 PR 3)
  ['docs-goal-report', '#/docs/doc/.agents%2Fgoals%2F2026-12-01-fast-lists.md', '목표의 보고'],
  ['docs-goal-empty', '#/docs/doc/.agents%2Fgoals%2F2026-12-29-quiet-notices.md', '배경과 이유'],
  ['docs-goal-ended', '#/docs/doc/.agents%2Fgoals%2Farchive%2F2026-11-10-note-folders.md', '왜 바꿨나'],
  ['docs-doc-stuck', '#/docs/doc/.agents%2Fgoals%2F2026-12-01-fast-lists.md', '막힌 PR'],
  ['docs-doc-merged', '#/docs/doc/.agents%2Fgoals%2F2026-12-01-fast-lists.md', '합침'],
  // 「잠금」 스위치: GitHub에서 합치기를 기다리는 풀기, 막힌 풀기 (켜고 끌 수 있는 글은 agent-guide-form)
  ['docs-lock-wait-stuck', '#/docs/doc/.agents%2Fforms%2Fanswer.md', '잠금 PR'],
  ['docs-lock-stuck', '#/docs/doc/.agents%2Fforms%2Fanswer.md', '다시 보내기'],
  ['docs-offline', '#/docs/specs', '받지 못함'],
  // 관리자 앱이 아니면 앱 소개와, 앱을 쓰는 대화의 지침만 보인다 (12/28)
  ['docs-reader', '#/docs', '앱 소개 묶음'],
  ['docs-reader-guides', '#/docs/guides', '환경 central', '[data-ui="프로젝트 규칙 묶음"]'],
  ['docs-reader-guide-env', '#/docs/guides/central', '내 글 수정'],
  // 앱의 글을 내 글로 (명세 157): 펼친 글 · 고치는 칸
  ['docs-reader-guide-open', '#/docs/guides/project', '받는 글', '[data-ui="바꿀 수 있는 글"] .kcard-title'],
  ['docs-reader-guide-edit', '#/docs/guides/library', '지침 고치기', '[data-ui="지침 수정"]'],
  // 앱 개발의 지침 화면은 없으니 지침을 설명하는 소개의 글로 간다
  ['docs-reader-guides-app', '#/docs/guides/rules', '확인 전'],
  ['about', '#/about', '앱 소개 묶음'],
  // 소개 쪽 하나의 글들 (옛 소개 목록의 절 자리)
  ['about-page', '#/docs/about/f-project', '글 상자'],
  // 피드백 대화의 태그 표 (10/14): 태그 설명 줄 끝 ?가 여는 절 (10/15부터 기호와 의미 쪽)
  ['about-tags', '#/about/symbols/tags', '대화 태그'],
  // 소개 › 프로젝트 화면 쪽의 흐름 절 (절 제목 옆 "업데이트 #n")
  ['about-flow', '#/about/ext-features/flow', '흐름'],
  // 부품 견본 (12/5): 공용 컴포넌트의 실제 모양
  ['about-parts', '#/about/design/parts', '부품 견본'],
  // 상태별 모양 (12/5): 가리킬 때 · 누를 때 · 초점 · 못 누름을 밝게 · 어둡게 판에 멈춰 보인다
  ['about-parts-states', '#/about/design/parts', '[data-ui="상태별 모양"]'],
  // 소개 › 공통 요소 기능 › 탭과 패널 (12/7 옛 절 「화면의 짜임」을 나눠 옮김. 배치 그림은 튜토리얼 재료로)
  ['about-layout', '#/about/f-common/panes', '탭과 패널'],
  // 소개 › 구성과 용어 쪽의 용어 절: 글의 짜임 그림에 흐름 · 맡긴 일, 용어에 흐름 · 주장 · 시도 (11/19, 11/27 정의와 원칙에서 옮김)
  ['about-principles', '#/about/layout/project', '정의'],
  // 소개의 글을 열면 앱 문서 목록에서 그 쪽의 줄이 켜지고(명세 133), 목차는 연 절 문서의 이름표 줄 · 지킬 것 · 결정 (12/2 사용자 결정 「소개 목록」). 목차 보기는 기억되므로 다른 절을 연 목록으로 돌린다
  ['about-toc', '#/about/layout/project', '목차', '[data-ui="왼쪽 사이드바 갈래"] .side-head-views [role="tab"]:last-child'],
  ['about-list', '#/about/layout/structure', '앱 문서 목록', '[data-ui="왼쪽 사이드바 갈래"] .side-head-views [role="tab"]:nth-child(1)'],
  // 피드백 유형과 답 (10/21): 답의 첫 줄에 쓰는 말 표
  ['about-answers', '#/about/feedback/answers', '유형과 답'],
  // 소개 › 단축키와 파일 위치의 「다른 앱에 옮기기」 (11/19): 이식 안내서 docs/ports 목록과 소개 동기화
  ['about-ports', '#/about/reference/ports', '다른 앱에 옮기기'],
  // 소개 › 실험 (11/27 "추천대로"): 실험 표 · 에이전트 규칙 표(대상 × 방식, 결정 필요 줄만 주황으로 펼침)
  ['about-research', '#/about/research', '실험과 판정'],
  ['about-rules', '#/about/rules', '규칙 목록'],
  // 소개 › 참조 › 이름 사전 (STATUS 할 일 16): docs/names.yaml을 보이는 표
  ['about-names', '#/about/refs/names', '이름 사전'],
  // 기능 소개 절의 이식 안내서 줄 (11/19, 11/30부터 정보 칸의 「구현」 절. 오른쪽 칸을 열므로 칸 없이 찍는 소개 그림들 뒤에): 에이전트 대화 절 → docs/ports/agent-chat.md
  ['about-port-link', '#/about/agents/conversations', '이식 안내서', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 11/30 정보 칸의 기본정보(「화면 결정 모음」 8a): 기능 절(구현 파일 · MCP)과 참조 절(종류 · 확인만), 다크. 이력은 머리줄 시계를 켜야 보인다
  ['about-info', '#/about/common/edits', '소개 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['about-info-ref', '#/about/layout/structure', '소개 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  ['dark-about-info', '#/about/common/edits', '소개 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 소개 오른쪽 사이드바 (11/20 시안 2 · 3절, 11/24부터 앱 오른쪽 사이드바의 정보 갈래, 11/29부터 머리줄 「정보」와 보기 단추 이력 · 수정): 상단바 단추로 열고 이력 표의 첫 줄을 누르면 그 절로 가서 바꾼 문장에 하이라이트, 줄 아래 요약.
  // 그다음 「수정」 탭에서 개요 절의 첫 문단을 고른 모습. 사이드바와 탭이 기억되므로 소개 화면 맨 끝
  // 11/20: 카드의 「고칠 점」을 눌러 카드 바로 아래에 고칠 점 칸을 펼친 모습 (요약 줄의 💬는 커밋 본문이 있어야 보여, 얕게 받는 CI에는 없다).
  // 카드는 「전후 보기 ›」로 편다 (12/1 이력 카드. 그 전에는 날짜 글자를 눌렀다: CI에는 제목이 없어 카드 가운데가 「맞아요」라 절 전체가 확인함이 되었다)
  ['about-check-history', '#/about/f-agents', '이력 표', ['+맥락 칸 켜고 끄기', '+버전 기록', '[data-ui="이력 표"] [data-ui="전후 보기"]', '[data-ui="이력 표"] [data-ui="고칠 점"]']],
  ['about-fix', '#/about/intro', '소개 고치기', ['[data-ui="소개 사이드바 갈래"] button:is([aria-label="수정"], [aria-label="Edit"])', '[data-ui="정의"] .about-lead']],
  ['settings', '#/settings', '설정'],
  // 설정 › 화면 › 부품 모양 (12/5): 다섯 줄과 견본
  ['settings-parts-look', '#/settings/screen', '부품 모양'],
  // 혼자 쓰기 (12/2 공개 배포 준비, 새 설치의 기본): 이름이 -solo로 끝나면 「여러 기기로 쓰기」를 끈 채 찍는다 (shots.mjs). 여러 기기로 쓰기 쪽에 서버 · 기기 목록과 폰에서 보기가 없다
  ['settings-devices-solo', '#/settings/devices', '여러 기기로 쓰기'],
  ['settings-claude-accounts-solo', '#/settings/agents/accounts', '기기별 계정'],
  ['settings-accounts-solo', '#/account', '내 정보'],
  // 시작하기 (12/2): 처음 켰을 때의 세 단계 줄 카드 (지금 단계 주황 점). 단계마다의 안내 카드와 끝 화면은 pnpm test:browser의 first-run이 shots/first-run/에 찍는다
  ['start', '#/start', '시작하기 단계'],
  // 계정 (명세 161): 내 정보 · 로그인 · 캘린더와 메모. 시작 준비는 꼭 할 것이 남았을 때만 맨 위에 (-first: shots.mjs가 프로젝트 수를 0으로 바꾼다). 왼쪽 사이드바는 머리줄 「계정」과 목차 (12/1)
  ['settings-accounts', '#/account', '내 정보'],
  ['settings-accounts-first', '#/account', '첫 프로젝트'],
  // 계정 › 캘린더와 메모 (2027-01-01): 내 컴퓨터끼리 맞춘 모양과 맞추지 못한 모양 (account-sync.mjs가 답을 지어낸다)
  ['settings-account-sync', '#/account', '메모 동기화'],
  ['settings-account-sync-problem', '#/account', '메모 동기화하기'],
  // 계정 › 로그인 맨 아래 「에이전트 계정」 줄 (12/1): 계정 수 요약과 설정 › 에이전트 › 계정으로 가는 링크
  ['settings-account-agents', '#/account', '에이전트 계정 줄'],
  // 설정 › 저장 공간 (12/26): 전체 크기와 세 묶음, 그리고 파일이 많은 묶음을 아직 세는 때 (shots.mjs가 /api/storage를 가로챔)
  ['settings-storage', '#/settings/storage', '저장 공간 전체 크기'],
  ['settings-storage-counting', '#/settings/storage', '저장 공간 전체 크기'],
  // 설정 › 기기 관리 (11/20): 이 앱을 쓰는 컴퓨터 목록 (예제는 지어낸 기기 셋)
  ['settings-devices', '#/settings/devices', '기기 목록'],
  // 꺼진 기기의 ⋯ 메뉴 (2027-01-01): 로그아웃 · 목록에서 제거
  ['settings-devices-menu', '#/settings/devices', '기기 목록에서 제거', '[data-ui="기기 줄"].off [data-ui="기기 메뉴"]'],
  // 같은 목록의 폰 (2027-01-01): 서버로 정한 맥에 이어진 폰, 끊기 창, 서버에 닿지 않을 때
  ['settings-devices-phone', '#/settings/devices', '폰 줄'],
  ['settings-devices-phone-cut', '#/settings/devices', '폰 연결 끊기 창', ['[data-ui="폰 줄"] [data-ui="연결 끊기"]']],
  ['settings-devices-phone-far', '#/settings/devices', '서버의 폰'],
  // 알림 종의 「다른 컴퓨터에 새 프로젝트」 소식이 여는 절 (12/23): GitHub에 있는 것은 받기, 없는 것은 어디에 있는지
  // 종에서 누르지 않고 주소로 연다: 전체를 찍을 때는 앞 화면이 남긴 새 소식에 밀려 이 줄이 「더 보기」 뒤에 있을 수 있다
  ['settings-account-elsewhere', '#/settings/elsewhere', '다른 컴퓨터의 프로젝트'],
  // 설정 › 동기화 (12/2 공개 배포 「알림만」): 칸마다 자동 스위치와 간격. 앱 업데이트 줄은 새 설치면 처음에 꺼져 있다(알리기만)
  ['settings-sync', '#/settings/sync', '동기화'],
  // 설정 › 백업 (명세 161): 개인 저장소 · 구글 드라이브
  ['settings-backup', '#/settings/backup', '설정 동기화'],
  // 설정 › 작업물 (명세 163): 에이전트가 만드는 형식
  ['settings-formats', '#/settings/formats', '에이전트가 만드는 형식'],
  // 설정 › 라이브러리 (명세 161): 경로 줄에서 폴더를 정한다
  ['settings-library', '#/settings/library', '라이브러리 경로'],
  // 앱 안 GitHub 로그인 (11/8): 「GitHub로 로그인」을 누르면 코드와 GitHub 쪽 링크가 보인다 (예제 모드는 가짜 GitHub)
  ['settings-github-login', '#/account', 'GitHub 로그인 코드', 'GitHub로 로그인'],
  // 계정 › 구글 (11/30): 예제는 가짜 구글에 연결된 모양. RW_GOOGLE_CLIENT_ID · _SECRET(지어낸 값)을 주고 찍으면 공용 클라이언트가 든 앱을 처음 켠 모양(「구글에 연결」 + 접힌 고급 설정)
  ['settings-google', '#/account', '구글 연결'],
  // 계정 › 구글 캘린더 (11/30): 달력마다 iCal 비공개 주소를 넣는 창과 주소 찾는 법 (예제는 가짜 달력 주소 하나가 이미 들어 있다)
  ['settings-google-calendar', '#/account', '달력 주소 추가 창', '달력 주소 추가'],
  // 달력 이름 수정 창 (11/30): 달력 줄의 연필. 주소는 그대로
  ['settings-google-calendar-rename', '#/account', '달력 이름 수정 창', '달력 이름 수정'],
  ['latex', '#/settings/latex', '서식 카드'],
  // 설정 › LaTeX 맨 위 「TeX」 절 (명세 84, 12/12 고친 시안): 설치된 패키지 목록 · TeX 없음(TinyTeX 설치). shots.mjs가 /api/tex · /api/tex/packages 답을 지어낸 것으로 바꾼다 (tex.mjs)
  ['latex-tex-packages', '#/settings/latex', 'TeX 설치된 패키지'],
  ['latex-tex-none', '#/settings/latex', 'TeX'],
  // 서식 설정 맨 위의 묻는 줄: PRB 카드를 눌러 연다. 누락 있음 · 그 자리에서 설치 중 · 관리자 권한 필요(MacTeX)면 터미널 명령
  ['latex-tex-ask', '#/settings/latex', 'TeX 설치 묻기', '[data-ui="서식 카드"][data-ui-item="prb"]'],
  ['latex-tex-installing', '#/settings/latex', 'TeX 설치 진행', '[data-ui="서식 카드"][data-ui-item="prb"]'],
  ['latex-tex-admin', '#/settings/latex', 'TeX 관리자 명령', '[data-ui="서식 카드"][data-ui-item="prb"]'],
  // 설정 › 에이전트는 하위 쪽 넷 (12/1 시안 「에이전트 설정 탭 넷」): 에이전트 계정 · 대화 기본 설정 · 권한과 자동화 범위 · 도구와 연결. 옛 주소 #/settings/agents는 계정으로 열린다
  // 에이전트 계정 › 기기별 계정: 제목 줄의 기기 고르기 + 고른 기기의 표(계정 | 한도 | 역할 | 관리, 12/8), 줄 하나 = 그 기기의 계정 하나 (예제는 server.ts가 Pro · 콘솔 계정을 넣는다)
  ['settings-claude-accounts', '#/settings/agents/accounts', '기기별 계정'],
  // 이어서 할 계정 (명세 137): 차례 · 여기까지 쓰기 · 넣지 못하는 계정의 이유
  ['settings-next-accounts', '#/settings/agents/conversation', '이어서 할 계정'],
  // 「Google로 연결」 창 (12/30): 설치 → 로그인 → 연결 확인
  ['settings-google-connect', '#/settings/agents/accounts', 'Antigravity 설치', 'Google로 연결'],
  // 「＋ 계정 추가」 창: 종류 카드 셋 · 이름 · 안내 상자
  ['settings-account-add', '#/settings/agents/accounts', '계정 추가 창', '계정 추가'],
  // 기기의 에이전트 (12/14, 12/30 시안 「Google 연결」): 기본 제공 셋과 더한 에이전트의 설치 · 연결, 「＋ 에이전트 추가」 창의 「이 컴퓨터에서 찾음」
  ['settings-acp-agents', '#/settings/agents/accounts', '기기의 에이전트'],
  ['settings-acp-add', '#/settings/agents/accounts', '에이전트 추가 창', '에이전트 추가'],
  // 다른 기기의 줄 (12/1 「기기별 계정을 모아 보는 한 쪽」): 기기 고르기에서 다른 기기를 고른 표 (12/8)
  ['settings-device-accounts', '#/settings/agents/accounts', '기기별 계정', ['계정 기기 고르기', '[data-ui="계정 기기 고르기 항목"] [data-ui-item="MacBook Pro"]']],
  // 다른 기기 계정 빼기 (12/2): 맥북의 더한 계정 휴지통 → 확인 창 (언제 빠지는지 · 무엇이 남는지)
  ['settings-device-account-remove', '#/settings/agents/accounts', '앱 비밀번호 확인 창', ['계정 기기 고르기', '[data-ui="계정 기기 고르기 항목"] [data-ui-item="MacBook Pro"]', '다른 기기 계정 제거']],
  // 다른 기기에 로그인하기 (12/2): 맥북의 로그인이 풀린 Codex 계정 「로그인」 → 그 줄 아래 로그인 주소와 한 번 쓰는 코드
  ['settings-device-account-login', '#/settings/agents/accounts', '다른 기기 로그인 단계', ['계정 기기 고르기', '[data-ui="계정 기기 고르기 항목"] [data-ui-item="MacBook Pro"]', '다른 기기 로그인']],
  // 기기 고르기 메뉴 (12/8 「눌렀을 때 펼치는 칸」): 켜짐 점 · 기기 이름 · 가장 높은 한도. 메뉴가 열린 채 남아 같은 쪽의 다음 그림을 가리므로 이 쪽의 맨 끝에 둔다
  ['settings-device-picker', '#/settings/agents/accounts', '계정 기기 고르기 항목', ['계정 기기 고르기']],
  // 계정과 기기관리 › API 키 (옛 질문 답변용 키, 부위 이름은 그대로): 맨 위 「질문에 답할 AI」, 키 넣기는 창
  ['settings-ai-keys', '#/settings/agents/accounts', 'AI API 키'],
  ['settings-ai-key-dialog', '#/settings/agents/accounts', 'AI 키 넣기 창', ['[data-ui="Gemini API 키 줄"] [data-ui="키 넣기"]']],
  // 앱 비밀번호 (명세 140): 키 창의 비밀번호 칸은 위 그림에, 잊었을 때의 창은 여기서. 예제의 비밀번호는 shots.mjs가 시작할 때 정한다
  ['settings-app-password-forgot', '#/settings/agents/accounts', '앱 비밀번호 잊었을 때 창', ['[data-ui="Claude API 키 줄"] [data-ui="키 넣기"]', '[data-ui="앱 비밀번호 칸"] .a']],
  // 대화 기본 설정: 계정 · 모델 · 노력의 기본값 하나 (12/26, 명세 138). 「다른 계정을 직접 고른 대화」에 「1개 ›」, shots.mjs가 찍기 전에 끝난 대화의 계정을 고른다
  ['settings-agent-account-roles', '#/settings/agents/conversation', '대화 기본값'],
  // 앱 개발 대화의 격리 (명세 134): 표 아래 한 줄의 「격리 켜기」 · 일하는 대화가 있어 누를 수 없음 · 누르면 묻는 창 · 켠 뒤 「격리됨」. 상태는 shots.mjs가 지어낸 답으로 바꾼다
  ['settings-app-box', '#/settings/agents/conversation', '격리 켜기'],
  ['settings-app-box-busy', '#/settings/agents/conversation', '격리 켜기'],
  ['settings-app-box-confirm', '#/settings/agents/conversation', '확인 창', ['격리 켜기']],
  ['settings-app-box-confirm-mac', '#/settings/agents/conversation', '확인 창', ['격리 켜기']],
  ['settings-app-box-on', '#/settings/agents/conversation', '앱 개발 격리'],
  // 앱 열쇠가 없는 창: 쓰던 브라우저와 맥 앱 창이 끊김 · 열쇠 없이 연 쪽 (저장소의 앱, 설치한 앱). 거절은 app-link.mjs가 지어낸다
  ['app-link-lost', '#/', '앱 연결 끊김 창'],
  ['app-link-lost-mac', '#/', '앱 연결 끊김 창'],
  ['app-link-page', '#/', '앱 연결 안내 쪽'],
  ['app-link-page-installed', '#/', '앱 연결 안내 쪽'],
  // 환경의 폴더 (명세 138): 목록 · 환경 하나 · 추가 메뉴 · 추가 창 · 격리가 없을 때. 폴더와 격리는 shots.mjs가 지어낸 답으로 바꾼다
  ['settings-env-list', '#/settings/agents/environments', '환경 카드'],
  ['settings-env-list-nowalls', '#/settings/agents/environments', '환경 카드'],
  ['settings-env-list-long', '#/settings/agents/environments', '환경 카드'],
  ['settings-env-project', '#/settings/agents/environments/project', '추가한 폴더'],
  ['settings-env-central', '#/settings/agents/environments/central', '앱이 정한 폴더 목록'],
  ['settings-env-menu', '#/settings/agents/environments/app', '폴더 추가 항목', ['폴더 추가']],
  ['settings-env-add', '#/settings/agents/environments/app', '폴더 추가 창', ['폴더 추가', '폴더 고르기']],
  ['settings-env-network', '#/settings/agents/environments/project', '네트워크 창', ['네트워크 줄']],
  // 길어진 목록 (12/25 승인 시안): 폴더 24개 · 사이트 24개가 상자 안에서 스크롤한다. 접은 「앱이 정한 폴더」를 편 것도. 어두운 그림은 SHOTS_ONLY와 --theme dark로 찍는다 (CI의 어두운 장면 수는 정해져 있다)
  ['settings-env-long', '#/settings/agents/environments/project', '폴더 찾기'],
  ['settings-env-long-fixed', '#/settings/agents/environments/project', '앱이 정한 폴더', ['[data-ui="앱이 정한 폴더 목록"] > summary']],
  ['settings-env-long-sites', '#/settings/agents/environments/project', '사이트 이름', ['네트워크 줄']],
  // 이 앱을 부르는 에이전트 (명세 195): 접속 받기 스위치 · 막은 줄 · 「연결」 · 없는 에이전트를 지어낸 답으로 (찍는 컴퓨터에 깔린 것과 상관없이 같은 그림)
  ['settings-agent-access', '#/settings/agents/tools', '이력 줄', '[data-ui="회사 권한 줄"] .setup-toggle'],
  ['settings-env-tools', '#/settings/agents/environments/project', '도구 창', ['도구 줄']],
  ['settings-env-nowalls', '#/settings/agents/environments/app', '격리 없는 환경'],
  // 새 모델 확인 (1/1 피드백): 모델 단에서 누른 뒤의 결과 한 줄. agent-account와 주소가 같아 붙여 두면 열린 메뉴가 남아 닫힌다: 사이에 다른 주소를 둔다
  ['agent-new-models', '#/agent/{done}', '모델 고르기 항목', ['모델 고르기', '새 모델 확인']],
  // 프로젝트에서 연 개념노트 옆의 에이전트 칸은 그 프로젝트의 대화 (12/26)
  ['concept-agent', '#/r/{rid}/c/planar-graph', '에이전트 패널', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  // 대화의 계정 (12/1): 모델 단추에 지금 도는 계정, 메뉴의 계정에 「설정을 따름」과 직접 고른 계정
  ['agent-account', '#/agent/{done}', '계정 직접 고르기', ['모델 고르기']],
  // 대화 찾기 (12/26): 제목과 대화의 글을 함께, 보관함까지 (찾는 말은 shots.mjs가 넣는다)
  ['chat-find', '#/agent/chats', '대화 찾기'],
  // 긴 대화에서 잘린 앞줄 (12/26): 접은 것과 편 것 (chat-older.mjs)
  ['chat-older', '#/agent/{done}', '이전 주고받음'],
  ['chat-older-open', '#/agent/{done}', '이전 주고받음', ['이전 주고받음']],
  // 중앙 메모 (11/16): 사용자가 정한 오래 갈 사실, 중앙이 새 대화를 열 때 읽는다 (예제는 설정 폴더의 메모). 아래 줄은 소개 「중앙이 하는 것과 남기는 것」 링크
  ['settings-central-memo', '#/settings/agents/conversation', '중앙 메모'],
  // 권한과 자동화 범위: 대화의 권한(글, 명세 138 PR 3에서 권한 단계 표를 없앰) · 늘 묻는 것 · 에이전트 목록 · 자동으로 하는 일(질문 · 지시 처리, 자동 검토와 검토자, 앱 피드백) · 알림 · 앱이 정하는 값
  ['settings-agent-permissions', '#/settings/agents/permissions', '대화의 권한'],
  // 새 대화의 권한 (명세 138 PR 3): 새 대화는 자동으로 시작하고, 옛 값이 좁은 환경에는 「묻지 않게 바꾸기」가 보인다
  ['settings-start-perm', '#/settings/agents/conversation', '새 대화의 권한'],
  ['settings-agent-always-ask', '#/settings/agents/permissions', '늘 묻는 것'],
  ['settings-agent-list', '#/settings/agents/permissions', '대화 에이전트 묶음'],
  // 자동 검토 줄: 검토자 ▾ + 스위치. 예제 맥에는 Codex · Gemini가 없어 「검토할 다른 에이전트가 없어 나에게 묻습니다」
  ['settings-agent-auto-review', '#/settings/agents/permissions', '자동 검토'],
  // 앱 피드백 묶음의 맨 아래 두 줄: 제안 검수의 반복주기와 검수 시각, 수면시간 (12/28)
  ['settings-agent-screens', '#/settings/agents/permissions', '에이전트 제안 검수'],
  // 앱이 정하는 값 (12/2): 동시 실행 수 「자동 (최대 3)」 · 자동 압축 기준 167k(처음 값)
  ['settings-agent-limits', '#/settings/agents/permissions', '앱이 정하는 값'],
  ['settings-alerts', '#/settings/alerts', '알림 묶음'],
  // 에이전트 자세히 (11/9): Codex 줄을 눌러 들어간 모양 (계정 · 상한. 12/1부터 자동 허용 스위치 · 하는 일 없음)
  ['settings-agent-detail', '#/settings/agents/permissions', '에이전트 자세히', ['[data-ui="대화 에이전트"]:nth-of-type(2)']],
  // Claude 자세히: 계정만 (시작 권한 줄은 명세 138 PR 3에서 없앰, Codex · Gemini는 상한). 앞 그림이 연 Codex 자세히에서 목록으로 돌아가 Claude를 연다
  ['settings-agent-detail-claude', '#/settings/agents/permissions', '에이전트 계정', ['[data-ui="에이전트 목록으로"]', '[data-ui="대화 에이전트"]:has-text("Claude")']],
  // 에이전트 도구와 연결: 이 앱을 부르는 에이전트(MCP) · 터미널 세션(상태 알리기 스위치 하나 + 최근 세션)
  ['settings-agent-tools', '#/settings/agents/tools', '상태 알리기'],
  // 이 프로젝트의 대화가 받는 지침: 프로젝트 정보 › 규칙과 운영의 접은 줄
  ['info-agents-guide', '#/r/sample-research/agents', '받는 지침 글', ['[data-ui="앱이 모은 글"] .pd-fold', '[data-ui="이 프로젝트의 대화가 받는 지침"] > summary']],
  // 대화가 쓰는 도구 (12/2): MCP 서버 표(앱 도구 고정 줄 + 예제 github) · 추가 창
  ['settings-agent-mcp', '#/settings/agents/tools', '대화가 쓰는 도구'],
  ['settings-agent-mcp-add', '#/settings/agents/tools', 'MCP 서버 추가 창', 'MCP 서버 추가'],
  // 설정 › 기능 (11/27 내장 플러그인, 11/28 목록과 상세 · 켜기 · 끄기)
  ['settings-features', '#/settings/features', '기능 줄'],
  // 공개판 (12/2 시안 b1): 켤 수 없는 실험 넷이 「추후 배포 예정」 흐린 줄로 (예제는 관리자 앱이라 답만 바꿔 찍는다)
  ['settings-features-public', '#/settings/features', '추후 배포 예정 기능 줄'],
  ['settings-feature-detail', '#/settings/features/flow', '기능 상세'],
  // 폰에서 보기 (10/30): 예제 모드의 가짜 Tailscale을 켜 둔 화면(주소 · QR)
  ['settings-phone', '#/settings/phone', '폰 주소'],
  // 설정 › 에이전트 › 공통 규칙 (10/18, 12/5 에이전트 아래로): 절마다 읽기, 연필로 연 원문 입력란
  ['settings-rules', '#/settings/agents/rules', '공통 규칙 묶음'],
  ['settings-rules-edit', '#/settings/agents/rules', '공통 규칙 원문', '[data-ui="공통 규칙 고치기"]'],
  // 프로필 합치기 창 (12/27): 같은 연구자가 둘로 나뉜 프로필을 하나로. 사람 페이지의 다른 화면과 떨어뜨린다: 주소가 같으면 앞 화면의 창이 열린 채 남는다
  ['person-merge', '#/network/ada-e-example', '프로필 합치기 창', '프로필 합치기'],
  ['network', '#/network', '사람 카드'],
  // 한도를 넘는 메모를 저장하면 창에 까닭이 보인다 (12/27): shots.mjs가 긴 메모를 적고 「저장」을 누른다
  ['person-edit-limit', '#/network/ben-collaborator', '사람 고치기 창', '저자 정보 고치기'],
  // 분야별로 묶은 분야 차례 (11/30): 고른 분야의 선택 표시가 보이게
  ['network-fields', '#/network', '사람 카드', '[data-ui="묶기"] button:nth-child(3)'],
  ['person', '#/network/ada-e-example', '사람 페이지'],
  // 사람 고치기 창 (10/18 시안 5절): 주제 · 프로젝트 고치기와 같은 창, 소속은 줄마다 한 칸
  ['person-edit', '#/network/ada-e-example', '사람 고치기 창', '저자 정보 고치기'],
  // 논문 라이브러리 (10/5; 10/6 L2 첫 화면): 첫 화면(최근 더한 논문 · 점검 · 통계 · 라이브러리 정보), 목록(표), 카드 보기(PDF가 이 맥에 있으면 첫 쪽이 표지), 카드를 고른 모습(오른쪽 칸), PDF 폴더 설정
  ['papers', '#/papers', '추천 논문 줄'],
  // 찾기에 DOI 주소를 붙여 넣으면 라이브러리의 그 논문이 나온다 (12/27): shots.mjs가 주소를 적는다
  ['papers-find-doi', '#/papers', '논문 찾기'],
  ['papers-list', '#/papers/list', '논문 줄'],
  ['papers-cards', '#/papers/list', '논문 카드', '[data-ui="보기 전환"] button:text-matches("^(카드|Cards)")'],
  ['papers-picked', '#/papers/list', '논문 정보', '[data-ui="논문 카드"][data-ui-item="readerGraph2010"]'],
  // 정보 칸 한 양식 (11/30 결정 8d–8f): 기본정보 · 서지 · 연결. 연필을 켜면 분류 · 프로젝트 고르기와 빈 칸의 「없음 ＋」 (다크는 --theme dark로)
  // 고른 논문의 초록과 「받아서 보기」 (명세 153). 초록은 shots.mjs가 흉내 낸다
  ['papers-abstract', '#/papers/list', '초록 더 보기', '[data-ui="논문 카드"][data-ui-item="ipsumListColoringPlanar2015"] .kcard-title'],
  // 초록을 모두 편 것과, 「본문 보기」 한 번으로 PDF가 열린 것 (명세 153 C1 · C4)
  ['papers-abstract-open', '#/papers/list', '초록 더 보기', '[data-ui="초록 더 보기"]'],
  ['paper-info-edit', '#/papers/list', '논문 정보', ['[data-ui="논문 카드"][data-ui-item="doeStructurePlanar2004"] .kcard-title', '[data-ui="논문 정보"] [data-ui="정보 고치기"]']],
  ['papers-read', '#/papers/list', 'PDF', ['[data-ui="논문 카드"][data-ui-item="readerGraph2010"] .kcard-title', '[data-ui="본문 보기"]']],
  // 라이브러리의 저장 위치 (명세 172): 고르는 목록 · 클라우드 추가 · 논문 PDF 폴더
  ['settings-library-places', '#/settings/library', '논문 PDF 저장 위치 목록', '[data-ui="논문 PDF 저장 위치 고르기"]'],
  ['settings-library-cloud', '#/settings/library', '클라우드 추가 창', ['[data-ui="논문 PDF 저장 위치 고르기"]', '[data-ui="클라우드 추가"]']],
  ['settings-papers', '#/settings/library', '새 PDF를 저장하는 폴더', ['[data-ui="논문 PDF 저장 위치 고르기"]', '[data-ui="논문 PDF 폴더"]']],
  // 라이브러리의 운영 문서 (12/28): 라이브러리 관리의 절과, 앱 문서에서 읽는 같은 문서
  ['settings-library-docs', '#/settings/library', '운영 문서 줄', '[data-ui="운영 문서 더하기"] .set-name'],
  ['docs-library', '#/docs/library', '운영 문서 본문'],
  // 라이브러리가 GitHub와 갈라짐 (12/26): Git 줄의 안내와 「합치기」 (shots.mjs가 그 답을 가로챈다)
  ['settings-library-diverged', '#/settings/library', '라이브러리 갈라짐'],
  // 논문 하나 열기 (3단계): 하이라이트 두 색, 고른 글에 단 질문, 오른쪽 코멘트 칸. 칠한 곳을 누른 메뉴(색 · 지우기)
  // 연 논문 (11/29 「논문 정리를 기록으로」): 오른쪽 레일의 기록 칸에 11/28 기록 카드 (쪽은 카드의 「어디」), 정보는 레일의 ⓘ
  ['paper-open', '#/papers/open/doeStructurePlanar2004', '작은 기록 카드', '[data-ui="오른쪽 레일"] button[data-mode="records"]'],
  ['paper-open-info', '#/papers/open/doeStructurePlanar2004', '[data-ui="논문 열기 오른쪽"] .pl-rs-body', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // PDF가 없는 논문을 열면 PDF 자리에 「받아서 보기」 (12/28 피드백)
  ['paper-open-nopdf', '#/papers/open/ipsumListColoringPlanar2015', '논문 PDF 없음'],
  ['paper-read', '#/papers/read/0000.10001', 'PDF'],
  ['paper-read-doi', '#/papers/read/10.0000%2Fexample.2026.022', '넣기 전 논문'],
  ['paper-open-paint', '#/papers/open/doeStructurePlanar2004', '칠한 곳 메뉴', '![data-ui="PDF"] .pdf-paint'],
  // PDF 도구 줄의 알약 막대로 댓글 켜기 (12/22 명세 122) 다음 그림에 댓글이 켜진 채 남지 않게 이 화면의 끝에 둔다
  ['paper-open-ask', '#/papers/open/doeStructurePlanar2004', 'PDF', '[data-ui="알약 막대"] [data-ui="댓글"]'],
  // 그림 라이브러리 (4단계; 10/6 L2 첫 화면): 첫 화면, 목록의 카드(공용 · 프로젝트 전용, tikz 하나), 카드를 고른 모습(오른쪽 칸), 표
  ['figures', '#/figures', '통계 줄'],
  ['figures-cards', '#/figures/list', '그림 카드'],
  // 카드를 누르면 그림 보기 (10/15 B′): 본문에 크게, 아래에 목록 한 줄, 오른쪽에 정보
  ['figures-picked', '#/figures/list', '그림 정보', '[data-ui="그림 카드"][data-ui-item="세 나라 지도"], [data-ui="그림 카드"][data-ui-item="Three-country map"]'],
  // 정보 칸 한 양식 (11/30 결정 8d–8f): 기본정보(파일 칸 안에 복사 · 원본 수정) · 그림 절 · 쓰는 노트. 연필을 켜면 이름 · 설명 입력란과 분류 고르기 (다크는 --theme dark로)
  ['figure-info-edit', '#/figures/list', '그림 정보', ['[data-ui="그림 카드"][data-ui-item="Wheel partition"]', '[data-ui="그림 정보"] [data-ui="정보 고치기"]']],
  ['figures-list', '#/figures/list', '그림 줄', '[data-ui="보기 전환"] button:text-matches("^(표|Table)")'],
  // 라이브러리 › 작업물 › 프로젝트별 (12/9 사용자 결정 「올리기 대신 가져오기」): 프로젝트 줄은 그 프로젝트 전용 그림과 그림 형식인 작업물 카드(상태 없음)를 함께 보인다.
  // 앞 화면이 표 보기로 바꿔 두었으므로 카드 보기로 되돌린 뒤, 작업물 카드의 ⋯ › 「공용으로 가져오기」 창
  ['figures-project-outputs', '#/figures/project%3A{rid}', '라이브러리 작업물 카드', '[data-ui="보기 전환"] button:text-matches("^(카드|Cards)")'],
  ['figures-import', '#/figures/project%3A{rid}', '공용으로 가져오기 창', ['[data-ui="라이브러리 작업물 카드"] [data-ui="라이브러리 작업물 메뉴"]', '공용으로 가져오기']],
  // 그림 화면의 TeX 묻는 줄 (12/14 시안 1 · 2): 못 그린 tikz가 있고 tikz 미리 보기에 standalone · dvisvgm이 없을 때, 목록 위와 그 그림 보기의 그림 위.
  // shots.mjs가 /api/tex와 그림 목록의 못 그린 표시(broken)를 지어낸 답으로 바꾼다 (tex.mjs)
  ['figures-tex-ask', '#/figures/list', 'TeX 설치 묻기'],
  ['figure-tex-ask', '#/figures/open/library%2Fsingle-country.tikz', 'TeX 설치 묻기'],
  // 프로젝트 사이드바 참고 자료 (5단계): 맨 위 "논문 N편"이 논문 라이브러리로, 라이브러리에 없는 PDF와 파일만 남는다
  ['materials', '#/r/{rid}/notes', '논문 라이브러리로', '재료'],
  // 맡긴 일 보고서의 정보 칸 (11/30 「화면 결정 모음」 8c): 오른쪽 레일의 정보 버튼으로 연 기본정보(종류 · 파일 · 고친 때)와 보고서 절(프로젝트 · 주제 · 맡긴 날 · 결과), 다크.
  // 작업물 (12/2 「작업물 · Outputs」): 정사각 카드 격자(기다림 먼저) · 접힌 보관 · 정리해도 될 것, 보고서를 고른 정보 칸(판 · 근거), 고르기 줄, 삭제 확인 창. 파일은 fixtures/sandbox-extra/workbench/outputs 고른 작업물이 오른쪽 칸을 열어 두므로 배치를 비우는 dark-topic 앞에 둔다
  // 프로젝트의 에이전트 화면과 그 대화 목록 (명세 114)
  ['project-agent', '#/r/{rid}/agent', '최근 작업 줄'],
  ['project-agent-chats', '#/r/{rid}/agent/chats', '[data-ui="프로젝트 대화 목록"] [data-ui="대화 줄"]'],
  // 작업물은 작업별 묶음으로 보인다 (명세 114): shots.mjs가 색 바꾸기 그림과 2절 보고를 쓰는 작업 하나를 넣고 outputs-delete 뒤에 뺀다. 둘째 카드가 보고서, 넷째가 그래프 표다
  ['outputs', '#/r/{rid}/outputs', '작업물 작업 묶음'],
  ['outputs-info', '#/r/{rid}/outputs', '작업물 판', ['[data-ui="작업물 화면"] [data-ui="작업물 카드"] >> nth=1 >> [data-ui="작업물 메뉴"]', '작업물 정보 보기']],
  // 새 판 알림 (명세 114): 아직 보지 않은 새 판이 노트 둘을 바꾼 그림의 카드와 정보 칸. 노트와 표시는 outputs 화면의 작업과 함께 넣고 뺀다 (따로 찍을 때는 SHOTS_ONLY=outputs,outputs-changed,outputs-delete)
  ['outputs-changed', '#/r/{rid}/outputs', '작업물 바뀐 노트', ['[data-ui="작업물 화면"] [data-ui="작업물 카드"]:has-text("바뀜") [data-ui="작업물 메뉴"], [data-ui="작업물 화면"] [data-ui="작업물 카드"]:has-text("changed") [data-ui="작업물 메뉴"]', '작업물 정보 보기']],
  ['outputs-pick', '#/r/{rid}/outputs', '작업물 여럿 선택', ['작업물 선택', '[data-ui="작업물 화면"] [data-ui="작업물 카드"] >> nth=3', '[data-ui="작업물 화면"] [data-ui="작업물 카드"] >> nth=1']],
  // 삭제 확인 창: 앞 화면(outputs-pick)이 고른 두 개(하나는 쓰임)를 그대로 두고 「삭제」를 누른다 (같은 주소라 고른 것이 남는다)
  ['outputs-delete', '#/r/{rid}/outputs', '작업물 삭제 창', '선택 삭제'],
  // 작업물 탭 (12/22): 표 한 장을 가운데 탭으로. 머리줄 · 붙은 머리 행 · 줄 수 (예제 파일은 fixtures/sandbox-extra/workbench/outputs)
  ['output-tab', '#/r/{rid}/outputs/2026-11-28-planar-graphs', '작업물 표'],
  // 알약 막대의 댓글 (명세 122): 웹 쪽은 켜면 바로 댓글 칸이 열린다
  ['output-comment', '#/r/{rid}/outputs/2026-12-02-recolor-mockup', '댓글 칸', '[data-ui="작업물 탭"] [data-ui="댓글"]'],
  // HTML 슬라이드의 「수정」 (12/27): 글을 누르면(shots.mjs) 막대에 글 도구가 나온다 (명세 169). 색은 이 슬라이드가 쓰는 것
  ['output-slide-edit', '#/r/{rid}/outputs/2026-12-02-recolor-mockup', '슬라이드 글 색', '[data-ui="작업물 탭"] [data-ui="작업물 편집"]'],
  // 오른쪽 칸을 연 채로 남으므로 배치를 비우는 dark-topic 바로 앞에 둔다
  ['task-report-info', '#/r/{rid}/k/2026-10-05-list-coloring-bound', '보고서 정보', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="info"]']],
  ['dark-task-report-info', '#/r/{rid}/k/2026-10-05-list-coloring-bound', '보고서 정보', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="info"]']],
  // 다크 모드 (10/5 시안 "밝은 다크"): 카드가 모인 주제 화면과 오른쪽 사이드바를 연 노트 화면
  // dark-topic은 배치를 비우고, dark-note-info에서 오른쪽 사이드바를 다시 연다.
  ['dark-topic', '#/r/{rid}/t/coloring', '노트 카드 목록'],
  ['dark-note-info', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '노트 정보', '[data-ui="오른쪽 레일"] button[data-mode="info"]'],
  // 프로젝트 안의 개념노트 탭 (10/10 노트 화면 틀 하나): 지식 화면(knowledge-note)과 같은 노트를 탭으로 연 모습. 탭 주소는 별칭을 풀지 않아 파일 id(planar-graph)를 쓴다.
  // 앞 화면의 기억(탭 · 오른쪽 사이드바)을 바꾸지 않게 맨 끝에 둔다
  ['concept-tab', '#/r/{rid}/c/planar-graph', '개념노트'],
  // 개념노트 제목을 눌러 고치는 모습 (명세 58): 제목이 이름 칸이 된다. 저장하면 옛 제목은 별칭으로 남는다
  ['concept-title-edit', '#/r/{rid}/c/planar-graph', '개념노트 제목', '[data-ui="개념노트 제목"]'],
  // 개념노트의 오른쪽 사이드바 "기록" = 프로젝트 기록과 같은 패널 (10/18, 라이브러리 .workbench/comments/concept-<id>.md). 말풍선이 기록으로 바꾼다. 갈래가 기억되므로 맨 끝
  // 수 · 필터 · 정렬 · 선택 줄이 머리줄 안에 서는 것을 여기서 기다린다 (12/28)
  ['knowledge-records', '#/library/t/planargraph', '[data-ui="오른쪽 사이드바 머리줄"] [data-ui="기록 둘째 줄"]','[data-ui="오른쪽 레일"] button[data-mode="records"]'],
  // 에이전트가 남긴 메모를 펼친 모습 (12/28): 내가 단 글과 답, 맨 아래 답하기 입력란. 수 · 필터 · 정렬 · 선택은 머리줄에
  ['knowledge-records-memo', '#/library/t/planargraph', '[data-ui="적기 목록"] [data-ui="기록 줄"][data-ui-item="c-20261009-1100"]', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="records"]', '[data-ui="적기 목록"] [data-ui-item="c-20261009-1100"] [data-ui="기록 펼치기"]']],
  // 프로젝트의 오른쪽 사이드바 기록: 카드 위 「기록 밖의 내 차례」 한 줄 (12/27)
  ['project-records', '#/r/{rid}', '기록 밖의 내 차례', '[data-ui="오른쪽 레일"] button[data-mode="records"]'],
  // 다른 칸을 보다가 연 노트의 기록 칸 (12/28): 글 칸은 두 줄, 종류는 알약 하나
  ['note-record-box', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '적기 칸', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]', '[data-ui="오른쪽 레일"] button[data-mode="records"]']],
  // 기록 카드의 ⋯ 메뉴와 여럿 선택 (11/28 기록 칸): 맨 위 카드의 ⋯를 연 모습, 선택을 켜고 카드 하나를 고른 둘째 줄
  ['project-records-more', '#/r/{rid}', '더 보기 항목', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="records"]', '[data-ui="적기 목록"] [data-ui="기록 펼치기"]', '[data-ui="적기 목록"] [data-ui="더 보기 메뉴"]']],
  // 끝난 기록은 한 줄 카드로 (11/28 틀 ③): 접힌 「완료」를 편 모습. 여럿 선택 그림보다 앞에 둔다(선택 중에는 카드로 보인다)
  ['project-records-done', '#/r/{rid}', '한 줄 기록', ['완료한 기록']],
  // 오른쪽 기록 칸의 할 일을 펼치고 ⋯ 「할 일 목록에서 보기」를 누르면 기록 화면에서 그 할 일이 펼쳐져 골라진다 (12/25 피드백 13:39, 12/26에 카드 누르기가 그 자리 펼치기로 바뀜). 여럿 선택 중에는 누를 수 없어 그 그림보다 앞에 둔다
  ['project-records-todo', '#/r/{rid}', '[data-ui="작업 기록 목록"] [data-ui="기록 줄"].is-on', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="records"]', '[data-ui="적기 목록"] [data-ui="작은 기록 카드"][data-ui-item="c-20260930-0910"] [data-ui="기록 펼치기"]', '[data-ui="적기 목록"] [data-ui="기록 줄"][data-ui-item="c-20260930-0910"] [data-ui="더 보기 메뉴"]', '할 일 목록에서 보기']],
  ['project-records-pick', '#/r/{rid}', '기록 여럿 선택', ['기록 선택 켜기', '기록 선택']],
  // 프로젝트 정보 › 변경사항 (10/27): 예제를 이때 git 저장소로 만들고 커밋 · 커밋 안 된 고침 · 에이전트가 받은 때를 넣는다(changes.mjs). 다른 화면이 git 없이 찍히게 맨 끝
  // 홈 카드의 "변경사항 N"(내가 변경사항 쪽을 열기 전)과 그 쪽. 카드 보기는 home-cards가 기억해 두었다
  ['home-changes', '#/', '변경사항 수'],
  ['info-changes', '#/r/{rid}/changes', '변경사항 표'],
  // 노트 정보의 「고친 때」 (11/30 8e): 앞 화면에서 예제가 git이 되어 마지막 커밋의 날짜 · 고친 이가 보인다
  ['note-info-changed', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '[data-ui="노트 정보"] [data-ui="고친 때"]', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="info"]']],
  // 흐름: 질문 › 주장 › 시도 (11/11, 점의 뜻은 11/13): 목록(진행 · 쓰는 중 · 접힌 제안), 흐름 하나(흐름 열기 · 폐기 사유 · 주장과 그 아래 시도, 성립한 시도와 판정 대기 시도를 펼친 모습), 방향 보고. 읽기만 한다(명세 113). 흐름 파일은 fixtures/sandbox-extra/workbench/problems
  // 차트 보기 (11/12, 11/13 "점 = 주장, 시도는 근거". 고르지 않았을 때의 보기): 줄마다 흐름 하나, 질문 ◇에서 주장 ○가 왼쪽에서 오른쪽으로 갈라지고 점 위 작은 점이 시도다. 흐름 하나에서는 점 2를 눌러 그 주장과 근거를 차트 아래에 편 모습
  ['problems-chart', '#/r/{rid}/problems', '흐름 차트'],
  ['problem-chart', '#/r/{rid}/problems/kempe-degree-five', '점 미리보기', '[data-ui="점"][data-ui-item^="2 "]'],
  // 주장 화면: 미리보기의 「열기」가 여는 화면. 경로 차트(질문 ─ 1 ─ 2)와 주장의 근거(시도 D · E). 판정 대기 시도 E를 펼친 모습
  ['problem-claim', '#/r/{rid}/problems/kempe-degree-five/e', '시도 단계'],
  // 아래는 목록 보기 (주소에 view=list)
  ['problems', '#/r/{rid}/problems?view=list', '흐름 줄'],
  // 예외 기록 (11/11 "해 보면서 판단"): 목록 아래 접힌 줄을 펼친 모습. 앱이 거절하며 적은 줄과 에이전트가 적은 줄. 파일은 fixtures/sandbox-extra/workbench/problems/_exceptions
  ['problems-exceptions', '#/r/{rid}/problems?view=list', '예외 줄', '[data-ui="예외 기록"] > summary'],
  // 성립한 시도 B를 펼친 모습: 단계 띠(제안 · 작업 · 판정)와 판정 내용(근거 · 교차 검증), 판정 후 변경
  ['problem-judged', '#/r/{rid}/problems/kempe-degree-five?view=list', '주장 목록', '[data-ui="시도"][data-ui-item^="B "] .pb-node-main'],
  ['problem', '#/r/{rid}/problems/kempe-degree-five?view=list', '주장 목록', '[data-ui="시도"][data-ui-item^="E "] .pb-node-main'],
  ['problem-decision', '#/r/{rid}/problems/greedy-five-colors?view=list', '방향 보고'],
  // 작업 목록의 상태들 (명세 108 C10): 형식 2 · 옛 형식 · 읽기 전용이 섞인 카드, 「끝남 · 닫음」을 펼친 표, 보기: 내 차례. 작업은 이때만 넣는다 (task-list.mjs)
  ['task-list-states', '#/r/{rid}/tasks', '작업 카드'],
  ['task-list-table', '#/r/{rid}/tasks', '작업 줄', ['[data-ui="작업 목록 머리"] .segmented button:first-child', '[data-ui="끝난 작업"] summary']],
  ['task-list-turn', '#/r/{rid}/tasks', '작업 카드', '[data-ui="작업 보기"]=turn'],
  // 기록 화면의 「완료」를 편 모습: 한 줄 기록
  ['records-done', '#/r/{rid}/records', '한 줄 기록', '[data-ui="완료한 기록"] > summary'],
  // 프로젝트의 개념노트 탭으로 연 없는 이름 (11/30 결정 2 B): 탭이 늘어 앞 화면의 기억을 바꾸지 않게 맨 끝
  ['concept-tab-missing', '#/r/{rid}/c/Planar%20map%20coloring', '비슷한 노트 줄'],
  // 그림 파일이 아직 오지 않은 개념노트 (12/27): 글과 그림 응답은 shots.mjs가 끼운다
  ['concept-figure-missing', '#/library/t/planar-graph', '개념노트'],
  // 노트 폴더 밖, 저장소 안의 그림을 부른 노트 (12/27): 글만 shots.mjs가 끼우고 그림은 예제 서버가 내준다
  ['note-figure-repo', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '노트 본문'],
  // 보고서 정보의 고친 때 (11/30 8e): 예제 연구가 git이 된 뒤(home-changes)라 작업 파일의 마지막 커밋(codex)이 보인다
  ['task-report-changed', '#/r/{rid}/k/2026-10-07-five-color-check', '보고서 정보', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="info"]']],
  // 그림 정보의 고친 때 (11/30 8e): 예제 연구가 git이 된 뒤(home-changes)라 프로젝트 그림의 마지막 커밋(쓴 날짜 · 누가)이 보인다
  ['figure-info-changed', '#/figures/open/{rid}%2Fwheel.svg', '그림 정보'],
  // 그 정리 하나의 버전 기록: 오른쪽 정보 칸에 이 블록을 고친 커밋만, 고른 커밋이 바꾼 글은 본문에
  ['note-blocks-history', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '[data-ui="이력 본문"] .nh-ins', ['[data-n="1"] [data-ui="블록 메뉴"]', '[data-ui="블록 버전 기록"]', '[data-ui="이력 커밋"]']],
  // 노트 이력 (12/1 이력 카드): 정보 칸의 「고친 때」를 누르고 둘째 커밋(나와 에이전트가 두 절을 고침)을 고른 모습. 예제 노트를 이때 세 번 고쳐 커밋한다(changes.mjs)
  ['note-history', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '[data-ui="이력 본문"] .nh-ins', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="info"]', '버전 기록', '[data-ui="노트 이력"] [data-ui="이력 커밋"] >> nth=1']],
  // 작업 문서 (명세 107): 형식 2 쓰기를 켠 예제의 작업들. 시안이 견주는 여덟 상태와 옛 형식의 읽기 화면, 정보 칸 · 맡은 대화 칸.
  // 스위치를 켜면 옛 형식 작업 화면이 바뀌므로 맨 끝에 둔다 (task-docs.mjs). 앞의 정보 칸은 끄고 시작한다
  ['task-doc-judge', '#/r/{rid}/k/{doc:judge}', '주장 카드'],
  // 작업 노트 (명세 156): 노트 위의 고친 횟수, 정보의 「나온 작업」, 버전 기록의 되돌리기, 옮기기 창의 작업
  ['task-note', '#/r/{rid}/w/{doc:note}', '고친 횟수', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="info"]']],
  ['task-note-restore', '#/r/{rid}/w/{doc:note}', '[data-ui="이 버전으로 되돌리기"]:enabled', ['작업 노트 버전 기록', '[data-ui="노트 이력"] [data-ui="이력 커밋"] >> nth=1']],
  // 확인한 노트를 운영 문서로 (명세 158 PR 3): 없어지는 ✓와 끊기는 링크를 먼저 보인다
  ['note-to-operations', '#/r/{rid}/w/workbench%2Ftopics%2Fcoloring%2Fedge-bound%2Fnote.md', '[data-ui="옮기면 바뀌는 것"] .mv-sec', ['[data-ui="원고 장"] [data-ui="더 보기 메뉴"]', '노트 옮기기', '[data-ui="옮길 운영 폴더"][data-ui-item=""]']],
  ['task-note-move', '#/r/{rid}/w/{doc:note}', '[data-ui="옮기면 바뀌는 것"]', ['[data-ui="원고 장"] [data-ui="더 보기 메뉴"]', '노트 옮기기', '[data-ui="옮길 곳"]:not([disabled])']],
  // 정본으로 옮기기 (명세 156 PR 3, 12/29에 「노트 옮기기」 창 하나로): 노트의 ⋯, 주제를 골라 「옮기고 확인함」이 보이는 창, 「노트와 작업물」에서 연 창, 여럿 고르는 창(둘을 고름), 후보 카드(노트 위 · 대화)
  ['canon-menu', '#/r/{rid}/w/{doc:note}', '노트 옮기기', ['[data-ui="원고 장"] [data-ui="더 보기 메뉴"]']],
  ['canon-one', '#/r/{rid}/w/{doc:note}', '[data-ui="옮기고 확인함"]:enabled', ['[data-ui="원고 장"] [data-ui="더 보기 메뉴"]', '노트 옮기기', '[data-ui="옮길 곳"][data-ui-item$=":kempe"]:not([disabled])']],
  ['canon-reading', '#/r/{rid}/k/{doc:judge}', '[data-ui="옮기고 확인함"]:enabled', ['정본으로 옮기기', '[data-ui="옮길 곳"]:not([disabled])']],
  ['canon-many', '#/r/{rid}/k/{doc:judge}', '[data-ui="옮기고 확인함"]:enabled', ['여럿 골라 정본으로 옮기기', '[data-ui="옮길 노트 목록"] li:first-child label', '[data-ui="옮길 곳"]:not([disabled])']],
  ['canon-card-note', '#/r/{rid}/w/{doc:note}', '정본 후보 카드'],
  ['canon-card', '#/agent/{doc:chat}', '정본 후보 카드'],
  // 수정 검토의 노트들 아래: 정본 후보가 있는 작업 한 줄을 펼친 모습
  ['canon-card-review', '#/r/{rid}/edits', '정본 후보 카드', ['[data-ui="정본 후보가 있는 작업"] [data-ui="펼치기 버튼"]']],
  ['task-doc-plan-open', '#/r/{rid}/k/{doc:judge}', '노트와 작업물', '[data-ui="계획"] > summary'],
  // 연구 흐름 (명세 180): 시도 기록이 있는 작업의 전체 그림, 집중, 목록을 연 모습
  ['task-doc-flow', '#/r/{rid}/k/{doc:flow}', '연구 흐름'],
  ['task-doc-flow-pick', '#/r/{rid}/k/{doc:flow}', '[data-ui="연구 흐름"]', '[data-ui="연구 흐름"] [data-ui="시도 칸"]'],
  ['task-doc-flow-list', '#/r/{rid}/k/{doc:flow}', '흐름의 시도 목록', '시도 목록 여닫기'],
  ['task-doc-recheck', '#/r/{rid}/k/{doc:recheck}', '재확인 사유'],
  // 노트에 반영 (명세 109): 승인한 주장의 반영 창. 재확인이 필요한 옆 주장은 단추가 막혀 있다
  ['task-doc-to-note', '#/r/{rid}/k/{doc:recheck}', '노트에 반영 창', '[data-ui="노트에 반영"]:enabled'],
  ['task-doc-run-check', '#/r/{rid}/k/{doc:judge}', '주장 카드', '[data-ui="독립 검산"]:enabled'],
  ['task-doc-opinion', '#/r/{rid}/k/{doc:judge}', '주장 카드', '주장 의견'],
  ['task-doc-more', '#/r/{rid}/k/{doc:judge}', '주장 카드', '[data-ui="주장 카드"] .tk-more button'],
  ['task-doc-run', '#/r/{rid}/k/{doc:judge}', '주장 카드', '실행 칩'],
  ['task-doc-end', '#/r/{rid}/k/{doc:end}', '끝낼 조건 확인'],
  ['task-doc-closed', '#/r/{rid}/k/{doc:closed}', '닫은 작업'],
  ['task-doc-plan', '#/r/{rid}/k/{doc:plan}', '1절 미확인'],
  ['task-doc-start', '#/r/{rid}/k/{doc:start}', '승인하고 시작'],
  ['task-doc-plan-edit', '#/r/{rid}/k/{doc:plan}', '저장하고 승인', '[data-ui="요청"] [data-ui="절 수정"]'],
  // 작업의 글 고치기 (명세 156 PR 5): 결론을 그 자리에서, 주장의 문장, 내가 쓴 문단에 온 제안(절 아래 · 수정 검토)
  ['task-doc-section-edit', '#/r/{rid}/k/{doc:held}', '작업 글 편집', '[data-ui="과정"] [data-ui="절 수정"]'],
  ['task-doc-claim-edit', '#/r/{rid}/k/{doc:recheck}', '[data-ui="주장 카드"] [data-ui="작업 글 편집"]', ['[data-ui="주장 카드"] .tk-more button', '[role="menuitem"]:has-text("문장 수정"), [role="menuitem"]:has-text("Edit statement")']],
  ['task-doc-light', '#/r/{rid}/k/{doc:light}', '완료 조건 정하기'],
  ['task-doc-set-end', '#/r/{rid}/k/{doc:light}', '작업 글 편집', '완료 조건 정하기'],
  ['task-doc-reports', '#/r/{rid}/k/{doc:judge}', '노트와 작업물', '[data-ui="보고에 쓴 노트"] > summary'],
  ['task-doc-held', '#/r/{rid}/k/{doc:held}', '절의 제안'],
  ['task-doc-held-review', '#/r/{rid}/edits', '[data-ui="검토할 노트"] [data-ui="제안"]'],
  ['task-doc-status', '#/r/{rid}/k/{doc:end}', '작업 머리줄', '[data-ui="작업 상태"] button'],
  ['task-doc-title', '#/r/{rid}/k/{doc:plan}', '작업 머리', '작업 제목 고치기'],
  ['task-doc-replaced', '#/r/{rid}/k/{doc:replaced}', '바뀐 주장'],
  ['task-doc-old', '#/r/{rid}/k/2026-10-05-list-coloring-bound', '옛 형식 작업'],
  ['task-doc-info', '#/r/{rid}/k/{doc:judge}', '세 신호', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="info"]']],
  // 작업의 링크 칸 (12/28): 글이 가리키는 노트와 맡은 대화
  ['task-doc-links', '#/r/{rid}/k/{doc:judge}', '[data-ui="오른쪽 사이드바"] [data-ui="관련 대화"]', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="links"]']],
  // 「작업 추가」 창 (명세 108 C5): 다섯 칸과 아래 줄의 고르기
  ['task-doc-add', '#/r/{rid}/tasks', '[role="dialog"]', '작업 추가'],
  // 4절 남은 일의 「새 작업으로 ›」가 여는 같은 창: 참고 자료에 이 작업의 보고서가 미리 들어 있다
  ['task-doc-next-start', '#/r/{rid}/k/{doc:judge}', '[role="dialog"]', '새 작업으로'],
  ['task-doc-agent', '#/r/{rid}/k/{doc:judge}', '에이전트 패널', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  // 맡은 대화가 없는 작업: 에이전트 칸에 주 대화가 열린다 (12/26 피드백). 주 대화를 처음 여므로(shots.mjs) 작업 문서의 맨 끝
  ['task-doc-ask-main', '#/r/{rid}/k/{doc:end}', '에이전트 패널', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  // 기계 검증의 모아 보는 화면 (명세 123, 시안-16): 할 일만 · 모두 · 맞는 것 없음. 노트와 작업을 넣고 확장을 켜므로 맨 끝 (verification.mjs)
  ['verification-todo', '#/r/{rid}/verification', '블록 줄'],
  ['verification-all', '#/r/{rid}/verification', '블록 줄', '[data-ui="상태 고르기"]=all'],
  // 오른쪽 레일의 「기계 검증」 칸: 표의 줄을 누르면 세부정보, 노트에서는 그 노트의 블록 목록
  ['verification-detail', '#/r/{rid}/verification', '작업에서 보기', '[data-ui="블록 줄"]'],
  ['verification-pane', '#/r/{rid}/w/workbench%2Fnotes%2Fsmall-planar-colorings%2Fnote.md', '블록 카드', '[data-mode="ext:verification"]'],
  ['verification-empty', '#/r/{rid}/verification', '블록 없음', '[data-ui="종류 고르기"]=definition'],
  // 기록의 딸린 답을 펼친 모습 (12/23): 「ㄴ」자 선이 첫 답부터 마지막 답까지 이어진다. 펼친 것은 기억되므로 맨 끝
  ['records-thread', '#/r/{rid}/records', '사용자 글', ['[data-ui="기록 탭"][data-ui-item="all"]', '[data-ui="작은 기록 카드"][data-ui-item="c-20261014-1010"] [data-ui="기록 펼치기"]']],
  // 앱이 답에 덧붙인 줄은 그 답의 말풍선 안 맨 아래에 있다 (12/28 피드백 03:24). 그 줄을 눌러 보이는 자리로 내린다
  ['records-app-note', '#/r/{rid}', '[data-ui="적기 목록"] [data-ui="앱이 덧붙인 줄"]', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="records"]', '[data-ui="적기 목록"] [data-ui="작은 기록 카드"][data-ui-item="c-20261014-1010"] [data-ui="기록 펼치기"]', '[data-ui="적기 목록"] [data-ui="앱이 덧붙인 줄"]']],
  // 펼친 메모의 첫 줄 제목 (12/27 피드백 09:15): 제목 속의 수식과 링크를 그린다
  ['records-title', '#/r/{rid}/records', '[class~="record-todo-title"] .katex', ['[data-ui="기록 탭"][data-ui-item="all"]', '[data-ui="작은 기록 카드"][data-ui-item="c-20261012-0900"] [data-ui="기록 펼치기"]']],
  // 오른쪽 에이전트 칸은 보는 것과 관련된 대화가 먼저 (12/28): 작업물은 그것을 건넨 대화와 그 프로젝트, 피드백은 앱 개발. 개념노트는 concept-agent
  ['output-agent', '#/r/{rid}/outputs/2026-11-28-planar-graphs', '[data-ui="에이전트 패널"] [data-ui="대화 찾기"]', ['+맥락 칸 켜고 끄기', '[data-ui="오른쪽 레일"] button[data-mode="agent"]']],
  ['feedback-side-chats', '#/feedback', '[data-ui="에이전트 패널"] [data-ui="대화 찾기"]', '[data-ui="오른쪽 레일"] button[data-mode="agent"]'],
  // 선 아이콘이 검게 채워지던 두 곳 (12/28): 펼친 카드 위의 할 일 · 부위 줄(record-part.mjs가 기록을 넣는다), 크게 보기의 접은 대화. 접은 것은 기억되므로 맨 끝
  ['records-part', '#/r/{rid}/records', '[data-ui="작업 기록 목록"] .record-part + .record-part', ['[data-ui="기록 탭"][data-ui-item="all"]', '[data-ui="작은 기록 카드"]:has-text("사슬 가운데") [data-ui="기록 펼치기"], [data-ui="작은 기록 카드"]:has-text("two chains goes") [data-ui="기록 펼치기"]']],
  ['feedback-gallery-folded', '#/feedback', '접은 대화', ['피드백 차례', '[data-ui="피드백 차례 고르기"] [role="menuitemradio"]:nth-child(1)', '[data-ui="피드백 줄"][data-ui-item^="2026-10-04 09:30"]', '[data-ui="전후 그림"] button', '크게 보기 대화 접기']],
  // 연 운영 문서: 마지막으로 고친 이와 버전 기록, ⋯의 「지침으로 옮기기」. 다음 글이 옆에 나뉘어 열리므로 맨 끝
  ['operating-doc', '#/r/{rid}/agents', '운영 문서 고친 때', '[data-ui="글 줄"] [title$="direction-memo.md"]'],
]

// 폰 폭(390)에서 찍는 화면 (10/30, styles/phone.css): 아래 탭 넷 · 패널 하나 · 접힌 표. 옆으로 넘치면 실패
/** @type {[string, string, string, (string | string[])?][]} */
export const PHONE_SCREENS = [
  // 폰으로 #/를 처음 열면 내 차례로 간다 (10/31). 그래서 폰 화면의 맨 앞에 둔다. 넷째 칸이 있으면 그것을 눌러 연 뒤 찍는다
  ['phone-home', '#/', '홈의 답할 것'],
  ['phone-make', '#/', '새로 만들기 시트', '[data-ui="새로 만들기"]'],
  ['phone-info-agents', '#/r/{rid}/agents', '글 줄'],
  ['phone-manage', '#/manage', '관리 앱 수정'],
  ['phone-shelves', '#/shelves', '둘러보기 라이브러리'],
  ['phone-study', '#/library/study', '공부 현황'],
  ['phone-study-merge', '#/library/study/graph-theory', '병합 비교', ['[data-ui="목차 고치기"]', '[data-ui="목차 고치기 창"] .btn.primary']],
  ['phone-study-list', '#/library/study/list', '공부 주제 블럭'],
  ['phone-study-topic', '#/library/study/graph-theory', '공부 목차'],
  ['phone-study-chapter', '#/library/study/graph-theory/3', '장 노트'],
  ['phone-study-file', '#/library/study/graph-theory/file/2026-12-20-coloring-slides', '작업물 탭'],
  ['phone-study-quiz', '#/library/study/graph-theory/quiz', '문제 묶음 줄'],
  ['phone-study-review', '#/library/study/graph-theory/quiz', '복습 노트', '[data-ui="복습 시작"]'],
  ['phone-study-draft', '#/library/study/_new/{done}', '이대로 만들기'],
  ['phone-study-note', '#/library/study/graph-theory/note/kempe-swap', '공부 노트 표시'],
  ['phone-study-note-move', '#/library/study/graph-theory/note/kempe-swap', '노트 옮기기 확인', ['[data-ui="폰 더 보기"]', '[data-ui="노트 옮기기"]', '[data-ui="옮길 곳"][data-ui-item^="s:"]']],
  ['phone-settings', '#/settings', '폰 설정 목록'],
  ['phone-account-sync-problem', '#/account', '메모 동기화하기'],
  ['phone-more', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '메모 남기기', '[data-ui="폰 더 보기"]'],
  ['phone-turns', '#/turns', '내 차례'],
  // 예제에는 승인만 남은 작업이 없어 빈 보기다. 줄과 「승인」은 phone-press.mjs의 turn-page가 본다
  ['phone-turns-confirm', '#/turns?confirm=1', '내 차례 보기'],
  ['phone-sheet', '#/turns?old=1', '답 시트', '[data-ui="내 차례 줄"][data-ui-item^="rec:"]'],
  // 형식 2 작업의 줄 (2027-01-02): 시트가 아니라 작업 문서의 판정할 주장으로 간다. 작업은 앞의 작업 문서 화면들이 만들어 둔 것이다 (task-docs.mjs)
  ['phone-turn-task-doc', '#/turns', '주장 카드', '[data-ui="내 차례 줄"][data-ui-item$="-five-color-12"]'],
  ['phone-projects', '#/projects', '폰 프로젝트 카드'],
  ['phone-topics', '#/projects/{rid}', '폰 주제'],
  ['phone-topic-notes', '#/projects/{rid}/t/kempe', '폰 노트'],
  ['phone-project-more', '#/projects/{rid}', '폰 프로젝트 화면', '[data-ui="폰 더 보기"]'],
  ['phone-topic-more', '#/projects/{rid}/t/kempe', '주제 고치기', '[data-ui="폰 더 보기"]'],
  ['phone-paper-add', '#/papers/list', 'PDF 파일 고르기', '[data-ui="논문 더하기"] button'],
  ['phone-note-toc', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '절 목차 줄', ['[data-ui="폰 더 보기"]', '[data-ui="폰 절 목차"]']],
  ['phone-note-edit', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '노트 글쇠 줄', '[data-ui="고치기"]'],
  ['phone-paper', '#/papers/open/doeStructurePlanar2004', '쪽 번호'],
  ['phone-paper-pages', '#/papers/open/doeStructurePlanar2004', '쪽 시트', '[data-ui="쪽 번호"]'],
  ['phone-tasks', '#/projects/{rid}/tasks', '폰 프로젝트 보기'],
  // 폰의 프로젝트 화면 (12/26): 기록은 맥의 작은 카드, 「고쳐서 승인」 창, 이 프로젝트의 대화
  ['phone-records', '#/projects/{rid}/records', '폰 기록 목록'],
  ['phone-approve', '#/projects/{rid}/tasks', '맡기기 창', ['[data-ui="판단 카드"][data-ui-item^="2026-10-07-five"]', '[data-ui="고쳐서 승인"]']],
  ['phone-project-chats', '#/projects/{rid}/chats', '폰 프로젝트 대화'],
  ['phone-chats', '#/agent', '폰 대화 목록'],
  // 「중앙」 탭은 처음 말하는 화면이 아니라 있는 중앙 대화를 연다 (2027-01-01 피드백)
  ['phone-central', '#/agent', '에이전트 답', '[data-ui="폰 탭"][data-ui-item="central"]'],
  // 작업 현황이 화면 안에 있는지 phoneFit이 잰다 (2027-01-02: 팝오버의 왼쪽이 화면 밖으로 나갔다). 하위 대화 둘이 허락 카드에서 멈춘 것처럼 보인다
  ['phone-home-asks', '#/', '폰 허락을 기다림'],
  ['phone-chats-asks', '#/agent', '폰 허락을 기다림'],
  ['phone-central-board', '#/agent', '작업 현황 허락 답하기', ['[data-ui="폰 탭"][data-ui-item="central"]', '[data-ui="작업 현황 버튼"]']],
  ['phone-chat', '#/agent/{done}', '지시 보내기'],
  ['phone-composer-model', '#/agent/{done}', '모델 고르기 항목', ['[data-ui="에이전트 입력란"] textarea', '[data-ui="모델 고르기"]']],
  ['phone-answer', '#/agent/{done}', '에이전트 답'],
  ['phone-chat-find', '#/agent/chats', '대화 찾기'],
  ['phone-agent-handed', '#/agent/{done}', '대화에 보낸 말'],
  ['phone-project', '#/r/{rid}', '작업 화면'],
  ['phone-note', '#/r/{rid}/w/workbench%2Fnotes%2Fkempe-recoloring%2Fnote.md', '노트 본문'],
  // 막대가 이름 줄에 들어가지 않아 선으로 나뉜 둘째 줄로 간 작업물 탭 (12/28)
  ['phone-output', '#/r/{rid}/outputs/2026-11-30-kempe-sec2', '작업물 상태 줄'],
  ['phone-feedback', '#/feedback', '피드백 표','[data-ui="폰 피드백 보기"] button:last-child'],
  ['phone-feedback-turns', '#/feedback', '폰 피드백 보기', '[data-ui="폰 피드백 보기"] button:first-child'],
  ['phone-feedback-check', '#/feedback', '답 시트', ['[data-ui="폰 피드백 보기"] button:first-child', '[data-ui="확인만 줄"] [data-ui="내가 확인할 조건"]']],
  ['phone-feedback-new', '#/feedback', '새 피드백 시트', '[data-ui="새 피드백"]'],
  // 답할 것이 빈 두 화면 (12/28): 그 화면에 오는 것만 안내한다 (turns-empty.mjs)
  ['phone-turns-empty', '#/turns', '내 차례'],
  ['phone-feedback-turns-empty', '#/feedback', '내 차례', '[data-ui="폰 피드백 보기"] button:first-child'],
  // 피드백과 기록을 읽지 못한 때 (12/28): 읽지 못함 알림도 그 화면에 오는 것만 말한다
  ['phone-home-unread', '#/', '홈의 답할 것'],
  ['phone-turns-unread', '#/turns', '내 차례'],
  ['phone-feedback-turns-unread', '#/feedback', '내 차례', '[data-ui="폰 피드백 보기"] button:first-child'],
  // 저장소 쪽의 긴 파일 (12/15 피드백 21:43): 글은 아래 탭 위에서 끝나고 칸 안에서 스크롤한다
  ['phone-files', '#/r/{rid}/repo', '파일 미리 보기'],
  ['phone-knowledge-missing', '#/library/t/Planar%20map%20coloring', '비슷한 노트 줄'],
  // 그림을 고른 정보 칸 (11/30 정보 칸 한 양식): 폰은 오른쪽 칸이 본문 아래
  ['phone-figures-picked', '#/figures/list', '그림 정보', '[data-ui="그림 카드"][data-ui-item="세 나라 지도"], [data-ui="그림 카드"][data-ui-item="Three-country map"]'],
  // 논문을 고른 정보 칸 (11/30 정보 칸 한 양식): 폰은 오른쪽 칸이 본문 아래에 온다
  ['phone-papers-picked', '#/papers/list', '논문 정보', '[data-ui="논문 카드"][data-ui-item="readerGraph2010"], [data-ui="논문 줄"][data-ui-item="readerGraph2010"]'],
  ['phone-papers-cards', '#/papers/list', '논문 카드', '[data-ui="보기 전환"] button:text-matches("^(카드|Cards)")'],
  // 소개 절과 상단바 단추로 연 정보 칸의 기본정보 (11/30): 폰은 오른쪽 칸이 본문 아래에 온다
  ['phone-about', '#/about/common/edits', '소개 정보', ['[data-ui="폰 더 보기"]', '[data-ui="맥락 칸 켜고 끄기"]']],
  // 맡긴 일 보고서 (11/30 8c): 본문 맨 위 상자는 판단에 쓰는 세 줄(맡긴 일 · 완료 조건 · 검증)만. 폰에는 오른쪽 레일이 없다
  ['phone-task-report', '#/r/{rid}/k/2026-10-05-list-coloring-bound', '다음 지시'],
  // 노트의 정보 칸 (11/30 문서 정보 칸 한 양식): 기본정보와 노트만의 절이 폰 폭에서도 한 줄씩
  ['phone-note-info', '#/r/{rid}/w/workbench%2Ftopics%2Fkempe%2Flist-coloring%2Fnote.md', '노트 정보', ['[data-ui="폰 더 보기"]', '[data-ui="맥락 칸 켜고 끄기"]']],
  // 권한과 자동화 범위 (폰): 대화의 권한 글과 늘 묻는 것
  ['phone-agent-permissions', '#/settings/agents/permissions', '늘 묻는 것'],
  // 폰에서는 격리를 켜지 못하고 이유를 본다 (명세 134)
  ['phone-app-box', '#/settings/agents/conversation', '앱 개발 격리'],
  ['phone-app-link-lost', '#/', '앱 연결 끊김 창'],
  ['phone-app-link-page', '#/', '폰 잠김 화면'],
  ['phone-app-link-word', '#/', '폰 잠김 화면', '[data-word]'],
  ['phone-app-link-finger', '#/', '지문 등록 시트'],
  // 환경의 폴더 (명세 138): 폰 폭에서 긴 경로와 범위 고르기
  ['phone-env-list', '#/settings/agents/environments', '환경 카드'],
  ['phone-env-project', '#/settings/agents/environments/project', '추가한 폴더'],
  ['phone-env-long', '#/settings/agents/environments/project', '폴더 찾기'],
  ['phone-env-long-sites', '#/settings/agents/environments/project', '사이트 이름', '[data-ui="네트워크 줄"]'],
  ['phone-agent-access', '#/settings/agents/tools', '에이전트 연결 묶음'],
  ['phone-outside-log', '#/settings/agents/tools', '이력 줄', '[data-ui="회사 권한 줄"] .setup-toggle'],
  ['phone-outside-card', '#/agent/shot-outside-central', '앱 밖 에이전트 허락 카드'],
  ['phone-outside-say', '#/settings/agents/tools', '중앙에 말하기', '[data-ui="회사 권한 줄"] .setup-toggle'],
  ['phone-outside-perms', '#/settings/agents/tools', '이력 줄', '[data-ui="회사 권한 줄"] .setup-toggle'],
  ['phone-env-tools', '#/settings/agents/environments/project', '도구 창', '[data-ui="도구 줄"]'],
  // 폰의 키 창 (명세 140): 앱 비밀번호를 새로 정하는 일은 컴퓨터에서만 하므로 링크 대신 글
  ['phone-ai-key-dialog', '#/settings/agents/accounts', '앱 비밀번호 칸', '[data-ui="Gemini API 키 줄"] [data-ui="키 넣기"]'],
  ['phone-next-accounts', '#/settings/agents/conversation', '이어서 할 계정'],
  // 폰에서 앱 문서로 들어가는 길: 설정 › 앱 기본정보의 줄 (명세 133)
  ['phone-docs-entry', '#/settings/update', '앱 문서 열기'],
  ['phone-docs', '#/settings/update', '승인할 글', '[data-ui="앱 문서 열기"]'],
  ['phone-docs-status', '#/docs/status', '개발 현황 갈래'],
  ['phone-docs-check-unsure', '#/docs/doc/.agents%2Fspecs%2F11-empty-states.md', '확인 못 함', '[data-ui="확인 항목"] button'],
  ['phone-docs-entrust-start', '#/docs/status', '끝나는 때'],
  ['phone-docs-entrust-report', '#/docs/status', '맡긴 명세의 보고'],
  ['phone-docs-todo', '#/docs/todo/21', '할 일 글'],
  ['phone-docs-ask', '#/docs/ask/.agents%2Fspecs%2F14-list-export.md%23Q1', '선택지 고르기'],
  ['phone-docs-specs', '#/docs/specs', '명세 상자'],
  ['phone-docs-forms', '#/docs/guides/forms', '지침 묶음'],
  ['phone-docs-new', '#/docs/doc/.agents%2Fspecs%2F14-list-export.md', '글의 새 대화', ['[data-ui="폰 더 보기"]', '[data-ui="글의 대화"]']],
  ['phone-docs-outside', '#/docs/doc/.agents%2Fspecs%2F15-list-keys.md', '앱 밖이 맡음', ['[data-ui="폰 더 보기"]', '[data-ui="글의 대화"]']],
  ['phone-chat-tools', '#/agent/{done}', '대화 도구 시트', ['[data-ui="폰 더 보기"]', '[data-ui="대화 도구 단추"]']],
  ['phone-chat-work', '#/agent/{done}', '대화 도구 시트', ['[data-ui="폰 더 보기"]','[data-ui="대화 도구 단추"]','[data-ui="대화 도구 시트"] [data-mode="work"]']],
  ['phone-docs-spec', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '지금 어디까지'],
  ['phone-docs-approve-again', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '앱에서 승인'],
  ['phone-docs-spec-parts', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '지금 어디까지', '[data-ui="명세의 칸"][data-ui-item="변경"] [data-ui="칸 펼치기"]'],
  ['phone-docs-check', '#/docs/doc/.agents%2Fspecs%2F11-empty-states.md', '아님 이유', '[data-ui="아님"]'],
  ['phone-docs-spec-course', '#/docs/doc/.agents%2Fspecs%2F12-split-list.md', '다르게 정할 말', ['[data-ui="에이전트의 판단"] summary', '[data-ui="다르게 정하기"]']],
  // 폰에서는 승인과 말로 맡기기까지 한다 (명세 133 PR 5)
  ['phone-docs-approve', '#/docs/doc/.agents%2Fspecs%2F18-row-height.md', '승인'],
  ['phone-docs-ask-many', '#/docs/doc/.agents%2Fspecs%2F10-one-counter.md', '선택지 찾기', '[data-ui="물음 카드"]:last-child [data-ui="물음 줄"]'],
  ['phone-docs-words', '#/docs/doc/AGENTS.md', '무엇을 바꿀까요', ['[data-ui="폰 더 보기"]', '[data-ui="고치기"]']],
  // 메모 페이지: 폰에서는 목록과 메모가 한 번에 하나씩
  ['phone-calendar', '#/memos/calendar', '작은 달력'],
  ['phone-memos', '#/memos', '메모 목록'],
  ['phone-memos-open', '#/memos', '메모 본문', '[data-ui="메모 줄"]'],
  // 메모 시트는 주소만 바꿔서는 닫히지 않아 뒤 화면을 덮는다: 맨 끝에 둔다
  ['phone-memo', '#/projects/{rid}', '폰 메모 시트', ['[data-ui="폰 더 보기"]', '[data-ui="메모 남기기"]']],
]

// --sample subjects: a separate subjects-library fixture in the sample folder, preserving the default L2b shots.
/** @type {Screen[]} */
export const SUBJECT_SCREENS = [
  ['subjects-knowledge-list', '#/library/list', '지식 목록 줄'],
  ['subjects-knowledge-filtered', '#/library/list?subject=math', '분류의 논문과 그림'],
  ['subjects-knowledge-unclassified', '#/library/list?subject=', '지식 목록 줄'],
  // 분류 고르기는 정보 칸 머리줄 연필 뒤 (11/30, 요구 19 「값만 보이고 연필로 고치기」)
  ['subjects-note', '#/library/t/subject-example', '분류 고르기', '+정보 고치기'],
  ['subjects-picker', '#/library/t/subject-example', '분류 고르기 메뉴', ['+정보 고치기', '분류 더하기']],
  ['subjects-figures', '#/figures', '통계 줄'],
  ['subjects-figures-filtered', '#/figures/subject%3Amath', '그림 카드'],
  ['subjects-figure-picker', '#/figures/list', '분류 고르기 메뉴', ['[data-ui="그림 카드"][data-ui-item="세 나라 지도"], [data-ui="그림 카드"][data-ui-item="Three-country map"]', '[data-ui="그림 정보"] [data-ui="정보 고치기"]', '분류 더하기']],
  // 지식 지도의 분야 색 창 (11/28): 분야를 누르면 그 분야만 색 11개 (회색은 분류 없음 전용, 명세 56)
  ['subjects-knowledge-map-colors', '#/library/map', '분야 색 창', ['분야 색', '[data-ui="분야 색 창"] .kg-crow']],
  ['subjects-papers-filtered', '#/papers/subject%3Amath', '논문 줄'],
  // 카드 보기 (명세 153): 전체는 가장 위 분야로, 한 분야는 하위 분야로 묶는다. 고른 논문의 초록과 본문 버튼도
  ['subjects-papers-cards', '#/papers/list', '논문 분야 묶음', '[data-ui="보기 전환"] button:text-matches("^(카드|Cards)")'],
  ['subjects-papers-cards-field', '#/papers/subject%3Amath', '논문 정보', '[data-ui="논문 카드"] .kcard-title'],
  // 폰 폭: 분야 칩과 분류 칩이 옆으로 넘치지 않는다 (명세 153 C9, shots.mjs가 폭을 바꾸고 잰다)
  ['subjects-papers-cards-phone', '#/papers/list', '논문 분야 묶음'],
  ['subjects-papers-home', '#/papers', '관심 분야'],
  ['subjects-paper-picker', '#/papers/list', '분류 고르기 메뉴', ['[data-ui="논문 줄"][data-ui-item="readerGraph2010"]', '[data-ui="논문 정보"] [data-ui="정보 고치기"]', '분류 더하기']],
]
export const selectScreens = (sample) => sample === 'subjects' ? SUBJECT_SCREENS : DEFAULT_SCREENS

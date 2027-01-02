// pnpm test:browser — 예제 모드(매번 임시 폴더에 새로 만드는 예제, sample-dir.mjs)로 앱을 띄우고 브라우저 검사를 돌린다.
//   누르고 적는 차례를 따라가며 본다(pnpm shots는 그림만 찍는다):
//   - input-drafts.mjs: 초안 · 검색 결과가 사라지거나 뒤바뀌지 않는지
//   - autosave-close.mjs: 저장이 실패 · 충돌 · 진행 중일 때 탭을 닫아도 고친 글이 남는지 (노트와 개념노트)
//   - autosave-leave.mjs: 저장하지 못한 글을 두고 화면을 떠나면 묻는지, 다시 열면 복원되는지, 다시 읽는 사이 적은 글이 남는지 (12/22), 서버와 다시 이어지면 저장에 실패한 글을 다시 보내는지 (1/2)
//   - notice-banners.mjs: 새 답할 것의 알림 배너가 뜨고 사라지고(가리키면 멈춤) 종 목록에 남는지, 누르면 그곳으로 가는지, 종의 긴 수(99+)가 옆 단추에 덮이지 않는지, 앱이 다시 켜져도 이미 본 것을 다시 띄우지 않는지 (12/31)
//   - chat-drop.mjs: 에이전트 입력란에 그림 파일을 끌어 놓으면 놓을 곳이 보이고 그림 칩이 붙는지, 대화 칸 밖에 놓으면 아무 일이 없는지 (12/2). 피드백 모드의 「열린 대화에 붙이기」가 프로젝트 밖 화면에서도 열린 입력란에 붙는지 (12/2)
//   - chat-scroll.mjs: 대화를 열면 마지막으로 보던 자리(처음이면 맨 아래)에서 시작하는지. 늦게 뜬 그림 · 숨은 칸 · 새로 고침에서도 (12/26). 「최신으로」가 글자 폭으로 가운데에 있는지 (12/26)
//   - pick-box.mjs: 노트에서 고른 글을 대화에 첨부하면 적은 말과 한 덩어리로 붙고, 기록은 @codex가 알약이 되며 열린 대화를 바꾸지 않고 남는지. 인용 번호까지 고르거나 문단을 세 번 눌러도 메뉴가 뜨는지 (12/26)
//   - pick-capture.mjs: 화면을 내려 둔 채 화면 고르기로 누르거나 끌어 붙인 그림이 고른 자리를 담는지 (대화 · 노트 · 피드백, 12/26). 피드백 그림에 단추의 말풍선이 찍히지 않는지 (12/26), 표의 줄이 제 높이로 찍히는지 (12/27), 대화에서 크게 연 시안이 창째로 찍히는지 (12/29)
//   - feedback-voice.mjs: 피드백 남기기 창에서 받아쓴 글이 커서 자리에 들어가고 등록되지 않는지, 말하는 중의 Esc가 받아쓰기만 그만두는지. 작업 창 · 빠른 메모의 마이크도 (VoiceArea, 12/31)
//   - question-card.mjs:질문 카드의 긴 묻는 말이 카드 안에서 줄을 바꾸고, 긴 선택지의 번호가 이름과 같은 줄에 남고, 선택지 사이에 선이 있는지 (12/22). 보내기 · 건너뛰기가 다음 질문으로 넘기고 답한 것만 보내는지, 머리줄의 ×가 닫는지 (12/23)
//   - screen-card.mjs: 에이전트가 부품으로 조립한 카드가 답 안에 보이고, 단추와 ← → 키로 넘어가고, 크게 보이고, 넘치지 않는지 (명세 176)
//   - screen-quiz.mjs: 그 카드의 문제가 답하기 전에는 정답을 어디에도 보이지 않고, 답은 다시 읽어도 남는지 (명세 176)
//   - guide-card.mjs: 지침 제안 카드에서 수정해도 글의 자리가 그대로이고, 고치던 글과 의견이 다른 화면을 보고 와도 남고, 답에 함께 가는지 (12/28)
//   - ask-board.mjs: 앱 문서의 「정할 것」에서 고르기만 하면 저장되지 않고, 질문은 맡은 대화로만 가고, 결정 저장은 고른 답을 한 요청에 모으는지 (12/27)
//   - model-menu.mjs: 모델 메뉴가 갈래마다 최신 하나만 보이고, 계정 팝업이 단추 위에 떠 그것만 닫히는지 (12/23)
//   - room-members.mjs: 중앙 방 참가자의 권한 · 모델 알약이 나란하고, 고르면 방에 남고, 방장의 모델이 입력란과 같은지 (12/26). 방장의 긴 물음이 답 머리줄의 이름 · 모델을 찌부러뜨리지 않는지 (12/28). @로 부른 이름이 칩이 되고 거기서 고른 모델을 다음 부름에도 쓰는지 (12/31)
//   - chat-rail.mjs: 대화 화면의 오른쪽 레일이 패널을 여닫고, 상단바 단추와 ⌥⌘\가 같은 사이드바를 여닫고, 좁은 폭에서는 도구가 시트로 열리는지, 오른쪽에 연 대화의 도구가 칸을 바꾸고 적던 글을 지키는지(2027-01-01),모든 화면의 레일이 같은 방식인지 (12/27)
//   - late-figure.mjs: 개념노트의 그림 파일이 아직 없으면 까닭이 보이고, 파일이 오면 노트를 다시 열지 않아도 그림이 보이는지 (12/27)
//   - no-webgl.mjs: WebGL을 쓸 수 없는 브라우저에서 앱이 열리고, 지식 지도 자리에만 까닭이 보이는지 (1/2)
//   - note-links.mjs:노트 본문의 상대 경로 링크를 누르면 그 노트 · 작업 · 파일이 열리는지 (12/28)
//   - topic-tree.mjs: 왼쪽 목차에서 주제를 만들고 이름을 고치고 노트를 끌어 옮기는지, 확인한 노트에만 ✓가 붙는지, 기댄 글이 바뀐 정본의 태그 (명세 156, 12/29)
//   - study-topic.mjs: 공부의 왼쪽 탭이 최근 주제를 펼치고 접는지, 목차와 내용이 따로 내려가는지, 접은 위 칸이 남는지, 새 대화가 주제 설명을 받는지, 주제 60개와 장 40개가 넘치지 않는지 (명세 181, 12/30)
//   - study-talk.mjs: 새 주제를 에이전트와 정해 「이대로 만들기」 전에는 저장하지 않는지, 목차 조율의 「적용」 뒤에도 장의 진도가 남는지, 개념노트에서 주제를 만드는지, 폰에서 되는지 (명세 181 PR 2, 12/30). 에이전트가 마련한 노트를 대화와 나란히 읽고 지식에 넣거나 넣지 않는지 (명세 175 PR 4, 1/1)
//   - merge-editor.mjs: 저장이 충돌한 공부 주제와 작업물을 병합 편집기에서 고르고 고쳐 저장하는지, 여러 파일을 오가거나 새로 고쳐도 고른 것이 남는지, 비교하는 사이 바뀐 저장본을 덮지 않는지, 폰에서 되는지 (1/1)
//   - study-quiz.mjs: 답하기 전에는 정답과 풀이가 없는지, 푼 결과와 복습 날짜가 다시 열어도 남는지, 노트를 펼친 뒤에만 고르는지, 긴 문제가 넘치지 않는지 (명세 181 PR 4, 12/31)
//   - study-solve.mjs: 옆의 대화가 정답 없이 힌트를 주고, 틀리면 먼저 되묻고, 더한 문제가 뒤에 이어지고, 대화의 카드가 그 묶음을 여는지, 대화를 닫거나 폰에서도 되는지 (명세 181 PR 4, 1/1)
//   - chat-links.mjs: 대화 답 속의 앱 안 링크가 화면을 열고, 답 아래 「노트 n」의 링크가 노트를 열며 오른쪽 대화를 남기는지 (12/23, 12/28)
//   - chat-copy.mjs: 대화에서 고른 글이 대화 줄 안에 머물고(끌기 · ⌘A), 복사하면 목록 · 굵게 · 코드 · 수식 · 표가 마크다운으로 남는지. 입력란의 목록 · ⌘B · ⌘E · 감싸기가 ⌘Z로 되돌아가는지 (12/29)
//   - first-run.mjs: 시작하기의 세 단계(로그인 · 폴더 · 첫 질문)를 실제 화면으로 따라가 「준비됐습니다」까지 가는지, 건너뛰기 · 다시 보기 (12/2)
//   - new-project.mjs: 새 프로젝트 창에서 새 폴더 · 있는 폴더 · GitHub 폴더로 만들기, 에이전트와 만들기 · 바로 만들기, 이미 있는 프로젝트 열기, 받지 못했을 때, 닫았다 다시 열기 (명세 171)
//   - edit-groups.mjs: 수정 검토가 대화의 차례마다 묶음으로 보이고, 사이드바에서 승인한 묶음이 수정 검토 화면에서도 사라지며, 되돌리기가 그 묶음만 돌리는지 (12/23). 왼쪽 화면이 노트 전체를 보이고 「모두 승인」이 화면에 보인 제안만 승인하는지 (명세 156, 12/29)
//   - concept-parts.mjs: 개념노트의 새 글이 성질마다 제안 하나로 남고, 하나만 펼쳐지며, 어떤 차례로 승인해도 쓴 차례로 놓이는지 (12/28). 똑같은 문단이 둘이면 지우자고 한 것에만 표시와 승인이 닿는지 (1/2)
//   - comment-chat.mjs: 수정 검토의 댓글을 고른 대화가 받아 답하고, 기다리는 댓글을 새 대화로 바꾸며, 댓글과 대화가 서로 오가는지 (12/28)
//   - viewer-edit.mjs: 크게 보기 창에서 작업물을 고쳐 새 판으로 저장하고, 저장하지 않았으면 닫기 전에 묻는지, 코드와 수정 칸이 창 가장자리에 닿는지 (12/27), 막대가 이름 줄에 있고 좁으면 선으로 나뉜 둘째 줄로 가는지 (12/28)
//   - figure-source.mjs: 그림 원본과 작업물을 고치는 사이 파일이 바뀌면 덮지 않고 「다시 읽기」를 보이는지, 고친 svg · tikz가 그 그림을 넣은 노트에 보이는지, 「새 tikz 그림」이 틀로 파일을 만들고 수정 창을 여는지 (명세 92, 12/29)
//   - output-edits.mjs: 작업물 탭의 「보기」에서 파일이 바뀌지 않고, 표의 칸과 svg의 레전드 · 제목을 고치면 그것만 바뀌고, 노트에 넣은 그림이 보이고, 댓글이 위치와 함께 대화로만 가는지 (명세 122, 12/29)
//   - app-box.mjs: 앱 개발 대화의 격리를 켤 수 없으면 단추 대신 이유가, 켜다 실패하면 껐다는 말과 다시 이을 것이 보이는지 (명세 134, 12/29)
//   - doc-edits.mjs: 앱 문서의 편집기에서 보기 셋이 모두 듣고, 쓰던 글이 저장할 때까지 남고, 말을 쓰는 칸마다 그 말이 공개되는지 아닌지가 보이는지 (명세 133, 12/29 · 12/31)
//   - side-chats.mjs: 오른쪽 에이전트 칸의 찾기가 모든 곳의 대화와 보관함을 제목과 글로 찾고, 다른 곳의 대화가 화면을 옮기지 않고 그 칸에서 열리는지 (12/28)
//   - task-doc-check.mjs: 작업 문서(명세 107)에서 1절 확인 · 판정 · 의견 · 닫기가 저장되고, 부딪히면 적은 글이 남는지. 예제의 형식 2 쓰기를 켜므로 맨 끝에 둔다
//   - verification-check.mjs: 기계 검증(명세 123)의 세부정보에서 한 판정과 작업에서 한 판정이 서로 보이는지, 노트의 블록 띠에 상태가 보이는지. 확장을 켜므로 맨 끝
//   - paper-cards.mjs: 논문 카드의 「묶지 않음」이 다시 열어도 남고, 「＋ 분류」로 붙인 논문이 그 분야로 옮겨 가고, 폰 폭에서 카드와 칩이 넘치지 않는지 (명세 153, 12/28). 분류가 있는 예제로 서버를 따로 켠다
//   - phone-link.mjs: 폰에서 연 앱이 컴퓨터에 닿지 않을 때 다시 잇는 쪽을 보이고 저절로 돌아오는지, 죽은 실시간 연결을 새로 잇는지, 눕힌 폰 · 노치 · 자판에서 단추가 가리지 않는지 (12/29)
//   - phone-keyboard.mjs: 화면을 줄이지 않고 덮는 자판(iOS 27.3 전의 사파리)에서 메모 시트의 저장 단추와, 대화가 딸린 그림 창의 닫기 · 입력란이 자판 위에 보이는지 (1/1)
//   - phone-talk.mjs: 폰의 대화 화면에 아래 탭이 없고, 입력란이 쉬면 한 줄이고, 작업 현황 시트가 화면 안에서 열리고 닫히는지 (2027-01-02)
//   - phone-back.mjs: 폰에서 검색 · 덮는 목록 · 창을 연 채 뒤로 가면 그것만 닫히고, 그다음 뒤로가 헛돌지 않는지 (2027-01-02)
//   - phone-press.mjs: 폰에서 긴 질문 카드의 단추 줄이 보이고, 입력란의 단추가 44px로 눌리고, 손가락으로 고른 글에 기록 메뉴가 뜨는지 (2027-01-02)
//   - phone-note.mjs: 폰에서 노트 본문을 「수정」으로 고치고, 저절로 저장되고, 자판 위의 글쇠 줄이 듣고, 뒤로 가면 저장하고 읽기로 돌아가고, 다른 곳에서 바뀐 노트를 덮어쓰지 않는지 (2027-01-02)
//   - phone-pdf.mjs: 폰에서 논문의 쪽이 폭을 다 쓰고, 고른 글과 끌어 잡은 영역의 메뉴가 화면 맨 아래에 다 보이고, 벌리면 PDF만 커지고, 쪽 시트와 ⋯가 맞는지 (2027-01-02)
//   - phone-top.mjs: 폰의 안쪽 화면에 머리줄과 ⋯가 하나뿐이고 단추가 44px인지, 열린 탭 시트, 작업 현황의 「물어보기」 · 「대화 열기」가 눌리고 칩 · 커서 · 뒤로 가기가 맞는지 (2027-01-02)
//   - phone-unlock.mjs: 폰을 앱 비밀번호와 지문(크롬의 가상 인증기)으로 열고, 지문을 등록하고, 설정에서 그 폰만 끊는지 (명세 187). 서버는 스스로 켠다
//   실패한 사례는 그 순간의 그림을 shots/<검사 이름>/<사례>.png에 남긴다. 사례 하나만: RW_TEST_CASE=<사례 이름>.
//   pnpm shots와 같게: 화면을 먼저 빌드하고(SHOTS_SKIP_BUILD=1이면 건너뜀), 브라우저는 CHROMIUM_PATH, 실제 저장소 · ~/.config는 쓰지 않는다.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { boxedServerEnv, isBoxed, launcherEnv, serverArgs } from './boxed.mjs'
import { freePort } from './free-port.mjs'
import { sampleDir } from './sample-dir.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** 명령을 돌리고 끝난 코드를 돌려준다 */
function run(cmd, args) {
  return new Promise((resolve) => {
    spawn(cmd, args, { cwd: root, stdio: 'inherit' }).on('exit', (code) => resolve(code ?? 1))
  })
}

if (!process.env.SHOTS_SKIP_BUILD && await run('pnpm', ['--filter', '@rw/web', 'build']) !== 0) process.exit(1)

/** 새 예제로 서버를 켜고 검사를 차례로 돌린 뒤 끈다. 모두 통과하면 true. 앞 검사가 실패해도 뒤 검사까지 돌려 한 번에 다 본다 */
async function check(sample, env, names) {
  const files = names.map((name) => ({ name, file: path.join(root, `scripts/shots/${name}.mjs`) }))
    // RW_TEST_CASE로 고른 사례가 없는 검사는 건너뛴다. 남은 검사가 없으면 서버도 켜지 않는다
    .filter(({ file }) => !process.env.RW_TEST_CASE || fs.readFileSync(file, 'utf8').includes(process.env.RW_TEST_CASE.replace(/^concept-/, '')))
  if (!files.length) return true
  const sandbox = sampleDir(root, sample)
  fs.rmSync(sandbox, { recursive: true, force: true })
  // 이미 떠 있는 서버(다른 대화의 것 등)에 대고 돌리지 않게, 쓰이는 포트면 빈 포트로 옮긴다 (12/28)
  const port = await freePort(Number(process.env.BROWSER_CHECK_PORT ?? 8141))
  const base = `http://127.0.0.1:${port}/`
  const server = spawn(process.execPath, serverArgs(root), {
    cwd: root, stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, ...launcherEnv(root), ...boxedServerEnv(isBoxed()), RW_SANDBOX: '1', RW_SANDBOX_DIR: sandbox, RW_STATIC: '1', RW_PORT: String(port), ...env },
  })
  try {
    let up = false
    for (let i = 0; i < 100 && !up; i++) {
      up = await fetch(`${base}api/researches`).then((r) => r.ok, () => false)
      if (!up) await new Promise((r) => setTimeout(r, 300))
    }
    if (!up) { console.error(`${base} 이 30초 안에 켜지지 않았습니다`); return false }
    let ok = true
    for (const { name, file } of files) {
      console.log(`\n▶ ${name}`)
      if (await run(process.execPath, [file, base]) !== 0) ok = false
    }
    return ok
  } finally {
    // 서버가 내려간 뒤에 끝낸다: 바로 다시 켤 때 같은 포트를 쓰게 (5초 넘게 버티면 그냥 끝낸다)
    await new Promise((r) => { server.once('exit', r); server.kill(); setTimeout(r, 5000).unref() })
  }
}

// edit-groups는 승인한 글을 노트에 남기므로, 같은 고침을 넣는 comment-chat을 그 앞에 둔다
const main = await check('browser', { RW_SUBJECTS_FIXTURE: '' }, ['input-drafts', 'autosave-close', 'autosave-leave', 'notice-banners', 'chat-drop', 'chat-scroll', 'pick-box', 'pick-capture', 'feedback-voice', 'question-card', 'screen-card', 'screen-quiz', 'guide-card', 'ask-board', 'model-menu', 'room-members', 'chat-rail', 'late-figure', 'no-webgl', 'note-links', 'topic-tree', 'study-topic', 'study-talk', 'study-quiz', 'study-solve', 'merge-editor', 'chat-links', 'chat-copy', 'first-run', 'new-project', 'comment-chat', 'edit-groups', 'concept-parts', 'viewer-edit', 'figure-source', 'output-edits', 'app-box', 'doc-edits', 'side-chats', 'phone-keyboard', 'phone-talk', 'phone-top', 'phone-back', 'phone-press', 'phone-note', 'phone-pdf','task-doc-check', 'library-places', 'verification-check'])
// 분류가 있는 라이브러리의 예제: 기본 예제에는 분류가 없다
const subjects = await check('browser-subjects', { RW_SUBJECTS_FIXTURE: '1' }, ['paper-cards'])
// 폰의 이름으로 들어온 요청을 받는 예제
const phone = await check('browser-phone', { RW_SUBJECTS_FIXTURE: '', RW_ALLOWED_HOSTS: 'phone.test' }, ['phone-link', 'phone-unlock'])
process.exit(main && subjects && phone ? 0 : 1)

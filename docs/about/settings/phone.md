---
id: phone
card: feature
tier: core
status: done
definition: layout/settings
component: 여러 기기와 폰
title: { ko: 폰에서 보기, en: On your phone }
goal:
  ko: 사용자는 집 밖에서도 폰으로 이 컴퓨터의 앱을 열어, 자기 차례에 답하고 노트를 읽고 에이전트와 대화한다.
  en: Even away from home the user opens this computer's app on their phone, answers Your turn, reads notes and talks with agents.
summary:
  ko: 이 컴퓨터의 앱을 폰 · 아이패드 브라우저로 엽니다. Tailscale(내 기기끼리만 이어 주는 사설망)을 쓰므로 바깥 인터넷에는 열리지 않고, 집 밖에서도 됩니다. 폰에서는 읽기, 피드백 답, 기록 메모, 에이전트 대화를 하고, 첫 화면은 최근 답할 것 · 최근 프로젝트 · 오늘 · 메모 · 소식을 모은 홈입니다.
  en: Opens this computer's app in the browser of the user's phone or iPad. It uses Tailscale (a private network that joins only the user's own devices), so it is not open to the outside internet, and it works away from home too. On the phone the user reads, answers feedback, writes record memos and talks with agents, and the first screen is a home with what to answer lately, recent projects, today, memos and news.
code: [apps/web/src/PhoneSettings.tsx, apps/web/src/PhoneLinks.tsx, apps/server/src/phone.ts, apps/server/src/phoneUnlock.ts, apps/server/src/phoneKeys.ts, apps/server/src/phoneLockPage.ts, apps/server/src/routes/phone.ts, apps/server/src/routes/phoneServer.ts, apps/server/src/hostGuard.ts, apps/web/src/phone/PhoneTabs.tsx, apps/web/src/phone/PhoneTurns.tsx, apps/web/src/phone/PhoneTurnPage.tsx, apps/web/src/phone/HomeTurn.tsx, apps/web/src/phone/recentProjects.ts, apps/web/src/phone/ProjectLine.tsx, apps/web/src/phone/TurnFold.tsx, apps/web/src/phone/TurnReply.tsx, apps/web/src/phone/opens.ts, apps/web/src/phone/PhoneProjects.tsx, apps/web/src/phone/PhoneChats.tsx, apps/web/src/phone/PhoneHome.tsx, apps/web/src/phone/PhoneAsks.tsx, apps/web/src/phone/tabsAway.ts, apps/web/src/phone/PhoneBar.tsx, apps/web/src/phone/BarAct.tsx, apps/web/src/phone/PhoneManage.tsx, apps/web/src/FeedbackPhone.tsx, apps/web/src/phone/PhoneBrowse.tsx, apps/web/src/phone/MakeSheet.tsx, apps/web/src/phone/NewTask.tsx, apps/web/src/phone/moreGroups.ts, apps/web/src/phone/smallPicture.ts, apps/web/src/phone/screen.ts, apps/web/src/phone/lines.tsx, apps/web/src/api/phone.ts, apps/web/src/phone/Sheet.tsx, apps/web/src/phone/turns.ts, apps/web/src/phoneLayout.ts, apps/web/src/phoneStart.ts, apps/web/src/phoneKeyboard.ts, apps/web/src/api/events.ts]
---
<!-- ko -->
- 폰에서 보기는 설정 › 여러 기기로 쓰기의 한 절이고, 여러 기기로 쓰기가 켜져 있을 때만 보입니다.
- **폰에서 보기** 스위치를 켜면 맥이 `tailscale serve`로 이 앱을 `https://<맥 이름>.<tailnet>.ts.net`에 걸고, 그 주소 · 복사 · QR을 보입니다. 폰에 Tailscale 앱을 깔고 같은 계정으로 로그인한 뒤 QR을 찍으면 열리고, 「홈 화면에 추가」로 앱처럼 둡니다.
- 서버는 그대로 맥 안 주소에서만 받고, Tailscale이 전해 준 요청 가운데 이 컴퓨터와 같은 계정에서 온 것만 받습니다.
- QR에는 한 번만, 10분 동안 쓸 수 있는 번호가 들어 있습니다. 폰마다 처음 한 번 QR로 열면 그 폰이 자기만의 열쇠를 받아, 그 뒤로는 주소로 열립니다. 다른 폰은 「새 QR 만들기」를 누르고 찍습니다. 열쇠는 [앱으로 열기](#/about/settings/desktop-app)에 있습니다.
- **폰에 열쇠가 없으면** 「이 폰을 앱과 연결하세요」가 보입니다. 「지문으로 열기」나 「앱 비밀번호로 열기」 가운데 하나만 맞으면 열립니다. 등록한 지문이 없으면 비밀번호 칸이 바로 보이고, 앱 비밀번호도 정하지 않았으면 QR로만 엽니다. 이 화면은 열쇠가 있는 요청만 받을 때 보입니다.
  - **지문**: QR이나 비밀번호로 연 폰에 한 번 「다음부터 지문으로 열까요?」가 뜨고, 앱 비밀번호를 넣으면 등록됩니다. 「나중에」를 눌렀으면 그 폰에서 연 기기 목록의 「지문 등록」으로 등록합니다. 지문은 폰 밖으로 나가지 않고, 앱은 공개 열쇠만 둡니다. 폰의 얼굴 인식이나 화면 잠금도 같은 자리에 쓰입니다.
  - **앱 비밀번호**: 다섯 번 틀리면 1분, 그 뒤로 틀릴 때마다 2 · 4 · 8 · 10분을 기다립니다. 앱을 다시 켜도 이어집니다. 설정의 창에서 틀린 횟수와 따로 세므로, 여기서 막혀도 지문과 설정은 그대로 됩니다.
- 이어진 폰은 설정 › 여러 기기로 쓰기의 **기기 목록**에 저절로 올라, 기기마다 한 줄로 보입니다. 서버가 아닌 컴퓨터에서도 서버에 이어진 폰을 보고 끊습니다. 서버가 아닌 컴퓨터에 바로 이은 폰은 그 컴퓨터에서만 보입니다. 다른 컴퓨터가 폰 주소로 연 화면도 여기에 있습니다.
  - 「연결 끊기」를 누르면 그 기기만 바로 잠깁니다. 잃어버린 폰은 「등록한 지문도 제거」를 함께 고릅니다. 지문만 남은 줄은 「지문 제거」로 지웁니다.
  - 서버에 닿지 않거나 서버의 앱이 옛 버전이면 「서버의 폰」 줄에 까닭과 「다시 시도」가 보입니다.
- 이어진 안드로이드 폰에는 앱을 닫아도 답할 대화의 알림이 옵니다. 폰의 설정 › 알림에서 켭니다([자동으로 하는 일과 알림](#/about/settings/automatic-work), 2027-01-02). 알림은 Tailscale이 꺼져 있어도 오지만, 눌러서 앱을 열려면 켜야 합니다.
- 맥에 Tailscale이 없거나 꺼져 있으면 그렇다고 알리고 받을 곳을 가리킵니다. 처음 한 번 tailnet에서 HTTPS를 허락해야 하면 그 쪽으로 가는 링크를 보입니다. 맥이 잠자면 폰에서도 열리지 않으니 늘 켜 두는 컴퓨터에서 켭니다. 켜져 있는 동안 앱이 맥의 자동 잠자기를 막고, 설정에서 끌 수 있습니다([여러 기기로 쓰기](#/about/procedures/several-devices), 12/29).
- 맥을 켤 때 Tailscale이 앱보다 늦게 켜져도 됩니다. 앱이 Tailscale이 준비될 때까지 다시 확인하고(처음 5초 뒤, 길어도 1분마다), 준비되면 폰에서 열립니다.
- 폰에서는 읽기, 답하기, 기록 메모, 에이전트 대화를 합니다. 폰 폭(600px 아래)에서는 아래에 탭 다섯(홈 · 대화 · 중앙 · 둘러보기 · 관리)이 있습니다(2027-01-02). 중앙을 쓸 수 없는 앱에는 중앙 탭이 없습니다. 폰을 가로로 눕혀도 같은 폰 화면입니다. 태블릿은 맥과 같은 화면입니다.
- **컴퓨터에 닿지 않을 때** 앱을 열면 브라우저의 오류 쪽 대신 「컴퓨터에 연결할 수 없습니다」가 보입니다. 5초마다 다시 확인하고, 닿으면 보던 화면으로 저절로 돌아갑니다. 「다시 연결」을 누르면 바로 확인합니다. 이 쪽은 그 폰에서 앱을 한 번 연 뒤부터 보입니다. 앱의 화면과 자료는 폰에 저장하지 않습니다.
- 폰을 켜거나 다른 네트워크로 옮기면 앱이 연결을 확인합니다. 끊겼으면 새로 잇고, 그 사이 바뀐 것을 다시 읽습니다. 끊긴 것을 안 뒤 4초 안에 이어지지 않으면 머리줄 아래에 「연결 끊김 · 다시 연결 중」이 보이고, 이어지면 사라집니다. 앱을 처음 열 때도 4초 안에 이어지지 않으면 보입니다.
- 앱으로 돌아왔을 때 컴퓨터의 앱이 새 버전이면 새 화면을 바로 읽습니다. 적던 글이 있거나 이미 쓰는 중이면 읽지 않고, 탭의 첫 화면 머리줄에 「새로 고침」을 보입니다(12/29).
- 자판이 올라오면 화면이 그만큼 줄고 아래 탭이 접혀, 입력란과 저장 단추가 자판 위에 있습니다. 화면을 줄일 줄 모르는 브라우저(iOS 27.3 전의 사파리)에서는 앱이 자판의 높이를 재어 시트 · 창 · 입력란을 그 위로 올리고, 창은 남은 높이에 맞춰 줄입니다.
- 머리줄은 두 가지입니다. 탭의 첫 화면은 큰 이름 · 검색 · ＋이고, 안쪽 화면은 뒤로 · 이름 · ⋯입니다. **＋**는 대화 · 작업 · 메모 · 할 일 · 질문 · 노트 · 새 프로젝트를 만들고, **⋯**에는 그 화면의 일이 있습니다. ⋯의 맨 아래에는 어느 화면에나 찾기 · 목록 · 메모 남기기가 있습니다(2027-01-02).
  - **노트 · 개념노트 · 논문 · 공부 주제의 ⋯** 맨 위는 「에이전트와 대화」입니다. 그 글을 붙여 새 대화를 엽니다. 그 아래에 절 목차, 기다리는 제안의 수, 자세한 내용이 있습니다. 노트의 이름도 여기서 고칩니다.
  - **프로젝트의 ⋯**에는 「만들기」(대화 · 작업 · 노트 · 주제 · 할 일 · 질문)와 「이 프로젝트」(프로젝트 홈 · 정보와 현황 · 작업물과 원고와 참고 자료 · 규칙과 운영 · 저장소와 변경사항 · 지운 노트)가 있습니다. 주제의 ⋯에서는 노트를 만들고 지정하고, 주제를 고치고, 노트를 정렬합니다. 작업 목록의 ⋯에서는 작업을 거릅니다.
  - 안쪽 화면의 머리줄은 한 줄이고 이름은 왼쪽입니다. 이름과 ⋯ 사이에는 그 화면에서 가장 자주 쓰는 일 하나만 둡니다(중앙의 「작업 현황」, 명세의 「맡기기」. 2027-01-02).
  - 글의 상태는 그 아래 옅은 한 줄입니다(「쓰임 · 3/5」, 「진행 중 · 완료 조건 2/4」). 머리줄의 이름은 본문에서 되풀이하지 않습니다. 잘린 이름은 ⋯를 누르면 시트의 머리에 다 보입니다.
  - 탭 줄은 없습니다. 열어 둔 탭은 ⋯의 「열린 탭 n」에서 고르고 닫습니다.
  - 작업 보고서의 의견 보내기 · 승인은 아래에 고정된 단추입니다.
- **대화 화면**의 머리줄은 한 줄입니다: 뒤로 · 이름 · 「작업 현황」(중앙 대화, 주황 수는 내 차례) · ⋯. 나머지 일과 대화의 도구는 ⋯에 있습니다(2027-01-02).
  - 대화 안에는 아래 탭이 없고, 뒤로 가기로 나옵니다. 다른 화면의 아래 탭은 내려 읽는 동안 숨고, 조금 올리면 다시 보입니다.
  - 입력란은 쉬는 동안 한 줄(＋ · 글 · 보내기)입니다. 글 칸을 누르면 커지고, 비운 채 바깥을 누르면 한 줄로 돌아갑니다. 커진 입력란의 단추는 ＋ · 모델 · 보내기입니다. 모델 단추에는 지금 권한의 아이콘도 보이고, 누르면 **모델과 권한** 시트에서 권한 · 모델 · 노력 · 계정을 고릅니다. ＋는 **추가** 시트를 열고, 화면 고르기도 거기에 있습니다(2027-01-02).
  - 「작업 현황」은 아래에서 올라오는 시트입니다. 허락 카드가 맨 위이고 그 자리에서 답합니다. 나머지는 이름이 붙은 상자로 나뉩니다. 거절할 이유를 적는 중이면 바깥을 눌러도 닫히지 않습니다.
- **허락을 기다림**은 허락 카드가 열린 동안만 홈과 대화 탭의 맨 위에 보입니다. 앱 고치기 대화의 합치기 카드도 여기에 있고, 줄을 누르면 그 대화가 열립니다. 홈 탭의 수에는 앱의 일이 더해지지 않습니다(2027-01-02).
- **홈**은 「허락을 기다림」 말고는 연구 · 지식 · 공부 · 프로젝트의 것만 모읍니다. 위에서부터 최근 답할 것(짧은 줄 셋. 나를 기다리며 멈춘 대화가 먼저이고 나머지는 새것부터)과 「모두 보기」 줄, 최근 프로젝트(이 폰에서 최근에 연 셋과 답할 것 수, 그리고 「모두 n」. 연 것이 모자라면 진행 중인 것으로 채움, 2027-01-02), 오늘(오늘 · 내일의 일정과 마감, 지난 마감), 메모, 소식입니다. 일정을 누르면 달력의 그날이 열리고, 「메모와 달력」 줄은 늘 있습니다(2027-01-02). 소식은 다섯까지 보이고 나머지는 눌러 펴며, 읽으면 빠집니다.
- **관리** 탭은 설정이 먼저이고(계정이 맨 위), 그 아래 앱 수정(피드백 · [앱 문서](#/about/settings/app-docs) · 개발 현황)가 있습니다. 앱의 일을 기다리는 수는 관리 안에서만 옅게 보입니다. 피드백은 「답할 것 | 모두」로 보고, 새 피드백은 오른쪽 위 ＋로 쓰며 그림 한 장을 붙일 수 있습니다.
- **내 차례**는 홈의 「모두 보기」가 여는 페이지입니다. 모든 프로젝트에서 사용자를 기다리는 것을 「답할 것 | 확인할 것」으로 나눠 짧은 줄로 모으고, 위의 고르기로 한 프로젝트의 것만 봅니다(2027-01-02).
  - **답할 것**은 나를 기다리며 멈춘 대화 · 이번 주(최근 7일과 때를 모르는 것) · 일주일 넘은 것으로 묶습니다. 일주일 넘은 것은 「펼치기」로 봅니다. 대화 · 수정 검토 · 라이브러리 점검 등은 누르면 처리하는 화면으로 가고, 에이전트의 질문 · 지시와 옛 형식 작업은 시트에서 답합니다. 형식 2 작업은 작업 문서의 판정할 첫 주장으로 가서 그 문서에서 판정합니다. 홈의 줄과 프로젝트의 작업 탭에서 눌러도 같습니다.
  - **확인할 것**은 완료 조건을 통과해 승인만 남은 작업입니다. 줄 끝의 「승인」이나 위의 「모두 승인」으로 확인 창 없이 승인하고, 이름을 누르면 시트에서 결과를 읽습니다.
  - 피드백 답은 관리 › 피드백에 카드로 있습니다. 글 없이 끝나는 답(승인 · 진행 · 중단)은 카드에서 바로 누르고, 보내는 동안 그 카드의 단추는 꺼집니다. 결정을 묻는 답은 **질문 · 중단 · 진행** 셋입니다. 반영이 끝난 피드백은 그 아래 옅은 **확인만** 줄이고, 「내가 확인」 조건이 남은 것은 「내가 확인 n」을 눌러 조건을 보고 승인합니다(12/28). 맥의 「내 차례」는 카드 그대로입니다([알림 종과 배너](#/about/f-common/notices)).
  - 「홈」 탭의 수는 나를 기다리며 멈춘 대화만 셉니다(2027-01-02). 「답할 것 n」의 수는 맥 상단바 알림 종의 답할 것 수에서 앱의 일(피드백 · 앱 문서 · 앱 고치기 대화 · 새 버전)을 뺀 수입니다([알림 종과 배너](#/about/f-common/notices)).
- **둘러보기** 탭은 프로젝트 · 라이브러리 · 공부를 한 페이지에 모읍니다(2027-01-02). 프로젝트는 진행 중인 것마다 색 띠 · 이름 · 답할 것 수 한 줄이고, 멈춘 · 끝난 것은 한 줄로 모아 전체 목록을 엽니다. 라이브러리는 지식 · 논문 · 작업물 · 네트워킹이고, 공부는 마지막에 공부한 주제 둘과 공부 현황을 여는 「모두」입니다. 맨 아래의 이어 보기에는 최근에 본 개념노트와 논문이 있습니다.
- **프로젝트**는 홈이나 둘러보기의 프로젝트 줄 → 프로젝트 안(주제 · 기록 · 작업 · 대화) → 주제의 노트 목록입니다. 전체 목록에는 프로젝트마다 답할 것 수와 노트 상태 수가 보입니다. 노트를 누르면 읽기 화면으로 열립니다. 기록은 맥의 오른쪽 기록 칸과 같은 카드 목록이고, 폰에서는 그 위에 판단할 작업과 검토할 문서의 제목도 보입니다. 「고쳐서 승인」은 그 자리에서 창을 엽니다. 대화는 주 대화가 맨 위입니다. Markdown 노트와 개념노트는 머리줄의 「수정」으로 본문을 고칩니다([노트 화면](#/about/notes/note-screen), 2027-01-02). 본문을 눌러서는 고쳐지지 않고, 코멘트는 남깁니다. LaTeX 노트에는 수정 · 컴파일이 없습니다.
- 폰 폭에서는 단추가 44px, 주된 단추가 48px, 보조 단추가 36px이고, 본문 글자는 16px, 가장 작은 글자는 12px입니다. 글의 「승인」 같은 결정 단추는 아래 탭 바로 위에 고정됩니다.
- 화면 위에 뜬 것(시트 · 창 · 메뉴 · 검색 · 덮는 목록)은 뒤로 가기를 누르면 맨 위의 것 하나만 닫히고, 아래 화면은 그대로입니다. 시트는 바깥 · × · Esc로도, 손잡이나 머리를 아래로 끌어도 닫힙니다. 적던 글이 있으면 끌거나 바깥을 눌러서는 닫히지 않습니다. 카드의 「질문」으로 열면 의견 종류가 질문으로 골라져 있습니다. 자동 처리를 켰으면 종류 없이 대화에 바로 묻습니다(12/23).
- **중앙** 탭은 하던 중앙 대화를 바로 엽니다. 대화 가운데 여기에만 아래 탭이 보이고, 자판이 올라오거나 아래로 읽는 동안 숨습니다(2027-01-02).
- **대화** 탭(맥의 「에이전트」)은 답을 기다림 · 일하는 중 · 최근으로 묶은 대화 목록입니다. 줄을 누르면 맥과 같은 대화가 이어집니다. 일하는 대화에는 파란 점이 붙고, 일하는 앱 고치기 대화는 「앱 고치기 대화 n개」 한 줄로 묶입니다(2027-01-02). 새 대화는 ＋로 시작합니다. 앱 고치기 대화의 답할 것은 열린 허락 카드만 「허락을 기다림」에 보이고, 나머지는 관리 › 피드백에 있습니다.
- **＋ 메모**는 프로젝트 기록(메모 · 할 일 · 질문)을 남기고, 지금 보는 프로젝트가 먼저 골라져 있습니다(끝난 프로젝트여도). 탭의 첫 화면에서는 ＋로, 안쪽 화면에서는 ⋯의 「메모 남기기」로 엽니다. 메모는 「프로젝트 없음」을 고르면 [달력 메모](#/about/home/calendar-memos)에 남습니다. 저장하지 않고 닫은 메모는 다시 열면 적던 프로젝트 그대로 남아 있습니다.
### 목적
- 연구실 밖에서는 사용자의 판단을 기다리는 일과 에이전트 대화에 닿을 수 없어, 맥 앞에 돌아올 때까지 일이 멈춥니다.
### 의도
- 이 컴퓨터의 앱을 사용자의 기기끼리만 이어 주는 사설망으로 폰에 열고, 폰에서는 답하기 · 읽기 · 메모 · 대화와 노트 본문 고치기를 합니다.
### 종결 조건
- 사용자는 폰에서 보기를 실제 연구에 쓴다.
- 사용자는 집 밖에서 폰으로 「내 차례」의 결정에 답한다.
- 사용자는 폰에서 맥과 같은 에이전트 대화를 이어 쓴다.
### 범위 밖
- 폰에서는 LaTeX 노트를 고치거나 컴파일하지 않습니다.
- 앱을 바깥 인터넷에 열지 않습니다.
### 중단 조건
- 사용자가 폰에서 앱을 열 일이 없다고 판단할 때.
### 지킬 것
- 폰에는 앱의 열쇠를 주지 않습니다. 폰마다 다른 열쇠를 주고, 지문의 등록에는 앱 비밀번호를 묻습니다.
- 바깥 인터넷에는 열지 않습니다. 서버는 맥 안 주소에서만 받고, Tailscale이 전한 요청 가운데 같은 계정에서 온 것만 받습니다.
- 폰에서 보기는 여러 기기로 쓰기가 켜져 있을 때만 보입니다.
- 「홈」 탭의 수는 연구에서 나를 기다리며 멈춘 대화만 셉니다. 홈에 보이지 않는 것도 지우지 않고 「내 차례」에 남깁니다. 앱 자체의 일은 하단바에 수로 보이지 않습니다.
- 보내는 동안 카드의 답 단추는 꺼져, 한 번만 보냅니다.
### 결정
- **Tailscale로 이 컴퓨터의 앱을 폰에서 연다.** (2026-10-31)
  - 출처: #337
- **「내 차례」를 결정 필요 · 확인만 두 묶음으로 나누고, 확인만은 그 자리에서 승인한다. 수는 결정 필요만 센다.** (2026-11-23)
- **「내 차례」에 지식 라이브러리의 에이전트 질문 · 지시를 맨 아래에 둔다.** (2026-11-27)
  - 출처: #759
- **「내 차례」를 묶음 머리 없는 한 목록으로 두고, 결정이 필요한 카드를 종류 차례로 놓는다. 「확인만 모두 승인」을 수 줄 오른쪽에 둔다.** (2026-11-30)
- **폰에서 보기는 여러 기기로 쓰기가 켜져 있을 때만 보인다.** (2026-12-02)
  - 출처: #979
- **폰 폭에서는 탭 다섯(홈 · 대화 · 중앙 · 둘러보기 · 관리)을 두고, 「차례」와 알림 종을 홈으로 합친다. 프로젝트 · 라이브러리 · 공부는 둘러보기 한 페이지에 모은다. 앱 자체의 일은 맨 끝의 관리에 수 없이 둔다. 만들기는 ＋(프로젝트 안에서는 ⋯의 「만들기」), 그 화면의 일은 ⋯ 하나로 모으고 떠 있는 버튼은 두지 않는다.** (2027-01-02)
  - 까닭: 맥에 있는 일 가운데 작업 맡기기 · 노트 만들기 · 글을 붙인 대화 · 프로젝트의 정보와 저장소는 폰에 가는 길이 없었다. 가장 자주 쓰는 중앙 대화는 두 번 눌러야 열렸고, 영역마다 둔 탭은 드물게 쓰는 것이 자리를 차지했다. 이 앱은 지식 · 연구 · 공부 · 프로젝트를 위한 앱이라, 앱을 위한 일이 앞자리에 오면 안 된다. 화면마다 단추의 자리와 크기가 달라 누르기 어려웠다.
  - 다시 볼 때: 프로젝트나 공부를 여는 데 한 번 더 누르는 것이 불편할 때, 관리 탭을 거의 열지 않을 때.
  - 출처: 사용자가 정한 다섯 탭과 사용자가 고른 시안의 아이콘 「가」(말풍선 · 허브 · 네 칸 · 톱니), 빠진 기능의 자리는 사용자가 승인한 시안 「순위 1 · 2 · 3 모두」
  - 바꾼 것: 탭 넷과 프로젝트를 둔 홈(2027-01-02), 탭 다섯(홈 · 프로젝트 · 에이전트 · 라이브러리 · 공부)과 홈의 ⚙ 관리(2026-12-26), 탭 넷과 첫 화면 「내 차례」(#342, 2026-10-31), 떠 있는 ＋ 메모(2026-12-22)

- **열쇠가 없는 폰은 지문으로 열고, 지문을 못 쓰면 앱 비밀번호로 연다. 폰마다 다른 열쇠를 주어 하나씩 끊는다.** (2027-01-01)
  - 까닭: 열쇠를 잃을 때마다 컴퓨터 앞에서 QR을 찍어야 했고, 모든 폰이 같은 열쇠를 써서 잃어버린 폰만 끊을 수 없었다.
  - 다시 볼 때: 지문이 자주 듣지 않아 비밀번호를 거의 늘 넣을 때.
  - 출처: 명세 187, 사용자 결정 「지문과 앱 비밀번호로 하자」
- **열린 허락 카드는 앱 고치기 대화의 것도 홈과 대화 탭의 맨 위에 둔다. 대화 화면은 머리줄 한 줄 · 쉴 때 한 줄인 입력란으로 하고, 중앙 말고는 아래 탭을 두지 않는다. 작업 현황은 시트로 열고, 세로선 대신 이름 붙은 상자로 나눈다.** (2027-01-02)
  - 까닭: 합치기 카드가 하위 대화 안에만 있어 폰에서 찾을 수 없었다. 머리줄이 둘이고 ⋯도 둘이었으며, 작업 현황 창은 왼쪽이 화면 밖으로 나갔다.
  - 다시 볼 때: 앱의 허락 카드가 홈의 앞자리를 자주 차지할 때, 대화에서 다른 탭으로 바로 가지 못해 불편할 때.
  - 출처: 사용자가 승인한 시안 「모두 진행」
  - 바꾼 것: 폰에서만, 「앱 자체의 일은 홈의 ⚙ 관리에 둔다」(2026-12-26)에 열린 허락 카드를 예외로 두고, 작업 목록의 세로선(2026-12-25 · 2027-01-01)을 상자로 바꿈
- **홈에는 최근 답할 것 셋(멈춘 대화 먼저, 나머지는 새것부터)과 최근에 연 프로젝트 셋을 두고, 나머지는 「모두 보기」가 여는 「내 차례」 페이지에 「답할 것 | 확인할 것」으로 모은다. 홈 탭의 수는 멈춘 대화만 센다. 대화 탭은 일하는 앱 고치기 대화를 한 줄로 보인다.** (2027-01-02)
  - 까닭: 답할 것이 백 개를 넘자 첫 화면에는 둘만 보이고 수는 늘 99+라, 급한 것을 알 수 없었다. 답할 것을 여섯 줄로 늘리자 프로젝트가 홈에 없었고, 승인만 하면 되는 것은 답할 것을 다 지나야 보였다.
  - 다시 볼 때: 일주일 넘은 것을 열지 않아 중요한 답을 놓칠 때, 내 차례를 여는 데 한 번 더 누르는 것이 불편할 때.
  - 출처: 사용자가 승인한 시안 「모두 진행」과 「홈의 「모두 보기」 줄로 열기」, 사용자 말 「홈에 프로젝트도 있어야하지 않아??」
  - 바꾼 것: 폰에서만, 수가 결정 필요를 모두 세던 것(2026-11-23 · 2026-12-26), 묶음 없는 종류 차례(2026-11-30), 카드 안에서 답하기(2027-01-01), 홈의 답할 것 여섯 줄과 「일주일 넘은 것」 줄(2027-01-02)
- **안쪽 화면의 머리줄은 한 줄이다: 왼쪽에 뒤로와 이름, 오른쪽에 가장 자주 쓰는 일 하나와 ⋯ 하나. 단추는 44px이고 테두리가 없다. 상태는 아래 옅은 한 줄에, 열린 탭은 ⋯에 둔다.** (2027-01-02)
  - 까닭: 작업물은 위의 네 줄이 단추였고, ⋯가 둘인 화면이 있었다. 단추의 자리와 크기가 화면마다 달라 누르기 어려웠다.
  - 다시 볼 때: 자주 쓰는 일이 ⋯ 안에 있어 두 번 눌러야 하는 것이 불편할 때, 열어 둔 탭을 잊을 때.
  - 출처: 사용자가 승인한 시안 「모두 진행」. 애플은 머리줄에 중요한 일만 두고 나머지를 더 보기로 모으라고 한다(Human Interface Guidelines 「Toolbars」)
  - 바꾼 것: 안쪽 화면의 「뒤로 · 이름 · ⋯」(2026-12-26)에 일 하나를 더하고 이름을 가운데에서 왼쪽으로, 폰에서만 탭 줄(2026-11-29)을 ⋯로

<!-- en -->
- On your phone is a section of Settings › Use on several devices and shows only while Use on several devices is on.
- Turning the **On your phone** switch on makes the Mac publish this app at `https://<mac name>.<tailnet>.ts.net` with `tailscale serve`, and shows that address, Copy and a QR code. Install the Tailscale app on the phone, sign in with the same account and scan the QR code to open it; "Add to Home Screen" keeps it like an app.
- The server still listens only on the Mac's own address, and of the requests Tailscale passes on, it accepts only those from the same account as this computer.
- The QR code holds a code that works once, within 10 minutes. Opening it once on each phone gives that phone a key of its own, and after that the address opens by itself. For another phone, press "Make a new QR code" and scan it. The key is described in [Open as an app](#/about/settings/desktop-app).
- **When the phone has no key**, it shows "Connect this phone to the app". Either "Open with fingerprint" or "Open with the app password" opens it; one is enough. With no fingerprint registered the password field shows at once, and with no app password set either, only the QR code opens it. This screen shows only while the app accepts requests with a key alone.
  - **Fingerprint**: a phone opened with the QR code or the password asks once "Open with your fingerprint from now on?", and entering the app password registers it. After "Later", press "Register fingerprint" in the device list opened on that phone. The fingerprint never leaves the phone; the app keeps only a public key. The phone's face unlock or screen lock works in the same place.
  - **App password**: after five wrong tries you wait 1 minute, then 2, 4, 8 and 10 minutes with each further wrong try, also across app restarts. These tries are counted apart from those in Settings, so a wait here leaves the fingerprint and Settings working.
- A connected phone appears by itself in the **device list** under Settings › Use on several devices, one row for each device. A computer that is not the server also shows and disconnects the phones connected to the server. A phone connected directly to a computer that is not the server shows only on that computer. A screen another computer opened at the phone address is listed too.
  - "Disconnect" locks that device alone, at once. For a lost phone, also choose "Also remove its fingerprint". A row with only a fingerprint left has "Remove fingerprint".
  - When the server is out of reach or runs an old version of the app, the "Phones on the server" row shows why, with "Try again".
- A connected Android phone gets notifications for conversations to answer even with the app closed. Turn it on in Settings › Notifications on the phone ([Automatic work and notifications](#/about/settings/automatic-work), 2027-01-02). Notifications arrive with Tailscale off, but opening the app from one needs it on.
- If the Mac has no Tailscale or it is off, the app says so and points to where to get it. If HTTPS must be allowed once on the tailnet, it shows a link to that page. When the Mac sleeps it does not open on the phone either, so turn it on on a Mac that stays on. While it is on, the app keeps the Mac from going to sleep by itself, and a setting turns that off ([Use on several devices](#/about/procedures/several-devices), 12/29).
- Tailscale may start later than the app when the Mac starts. The app checks again until Tailscale is ready (first after 5 seconds, then at most a minute apart), and then it opens on the phone.
- On the phone the user reads, answers, writes record memos and talks with agents. At phone width (under 600px) there are five tabs at the bottom (Home · Chats · Central · Browse · Manage, 2027-01-02). An app that cannot use Central has no Central tab. A phone turned on its side keeps the same phone screen. A tablet has the same screen as the Mac.
- **When the computer is out of reach**, opening the app shows "Cannot reach your computer" instead of the browser's error page. It checks again every 5 seconds and goes back to the same screen by itself once it connects. "Reconnect" checks at once. The page appears after the app has been opened once on that phone. The app's screens and data are not stored on the phone.
- When the phone wakes or moves to another network, the app checks its connection. If it was lost, the app connects again and reads what changed in the meantime. If it does not connect again within 4 seconds of finding the connection lost, "Disconnected · Reconnecting" shows under the top bar, and it goes away once connected. It also shows when the app is first opened and does not connect within 4 seconds.
- When the user comes back to the app and the computer's app is a new version, the phone loads the new screen at once. If there is unsent text or the user is already using the app, it does not reload and shows "Reload" in the header of each tab's first screen (12/29).
- When the keyboard opens, the screen shrinks by its height and the bottom tabs fold, so the input and the save button stay above it. In browsers that cannot shrink the screen (Safari before iOS 27.3), the app measures the keyboard and lifts sheets, dialogs and inputs above it, and shrinks dialogs to the height that is left.
- There are two kinds of top bar. A tab's first screen has a large name, search and ＋; an inner screen has back, its name and ⋯. **＋** makes a conversation, task, memo, to-do, question, note or new project, and **⋯** holds what that screen can do. At the bottom of every ⋯ are Search, List and Write a memo (2027-01-02).
  - **⋯ on a note, concept note, paper or study topic** starts with "Talk with an agent", which opens a new conversation with that document attached. Below it are the sections, the number of waiting suggestions and the details. A note is also renamed here.
  - **⋯ on a project** has "Create" (conversation, task, note, topic, to-do, question) and "This project" (project home, info and status, outputs with manuscript and references, rules and operations, repository and changes, deleted notes). ⋯ on a topic makes and assigns notes, edits the topic and sorts its notes. ⋯ on the task list filters tasks.
  - An inner screen has one top bar, with its name at the left. Between the name and ⋯ there is only the one action used most on that screen ("Work status" in Central, "Give" on a spec. 2027-01-02).
  - The state of a doc is one faint line below it ("Used · 3/5", "In progress · Conditions 2/4"). The name in the top bar is not repeated in the body. A name that is cut off shows in full at the top of the ⋯ sheet.
  - There is no tab strip. Open tabs are picked and closed in "Open tabs n" in ⋯.
  - Send comment and Approve on a task report are buttons fixed at the bottom.
- **A conversation** has one top bar: back, its name, "Work status" (in the Central conversation; the orange count is your turn) and ⋯. Everything else, with the conversation's tools, is in ⋯ (2027-01-02).
  - There are no bottom tabs inside a conversation; going back leaves it. On other screens the tabs hide while the user reads down and come back when they scroll up a little.
  - The input is one line at rest (＋ · text · send). Tapping the text makes it larger; tapping outside while it is empty makes it one line again. The larger input has ＋, model and send. The model button also shows the icon of the current permission, and opens the **Model and permissions** sheet to pick the permission, model, effort and account. ＋ opens the **Add** sheet, where Pick on screen is too (2027-01-02).
  - "Work status" is a sheet from the bottom. Permission cards come first and are answered there; the rest is split into named boxes. While the user is typing why they decline, tapping outside does not close it.
- **Waiting for permission** shows at the top of Home and the Chats tab only while a permission card is open. Merge cards of app-fix conversations are here too, and a row opens that conversation. App work is not added to the count on the Home tab (2027-01-02).
- Apart from "Waiting for permission", **Home** gathers only research, knowledge, study and projects. From the top: what to answer lately (three short rows: conversations stopped waiting for the user first, then the newest) with a "See all" row, recent projects (the three opened last on this phone with their counts to answer, and "All n"; active projects fill in when fewer were opened, 2027-01-02), today (events and deadlines of today and tomorrow, and overdue ones), memos and news. Tapping an event opens that day in the calendar, and the "Memos and calendar" row is always there (2027-01-02). Up to five news items show, the rest unfold with a tap, and news leaves the list once read.
- The **Manage** tab has settings first (Account at the top), then Improve the app (feedback · [App docs](#/about/settings/app-docs) · dev status). Counts of app work show only inside Manage, faintly. Feedback has "To answer | All", and a new one is written with ＋ at the top right, with one picture if wanted.
- **Your turn** is the page that "See all" on Home opens. It gathers what waits for the user in all projects as short rows, split into "To answer | To confirm", and the picker at the top shows one project only (2027-01-02).
  - **To answer** has three groups: conversations stopped waiting for the user, this week (the last 7 days, and what has no known time), and over a week old. "Show" unfolds the last one. A conversation, an edit review or a library check opens the screen where the user handles it; agent questions, instructions and old-format tasks are answered in a sheet. A format 2 task opens its task document at the first claim to judge, and the user judges it in that document. A tap on its row on Home or in a project's Tasks tab does the same.
  - **To confirm** is tasks that passed their done conditions and only need an approval. "Approve" at the end of a row or "Approve all" at the top approves without a confirm dialog, and tapping the name opens the result in a sheet.
  - Feedback answers are cards in Manage › Feedback. Answers that need no text (Approve · Proceed · Stop) are pressed right on the card, and while one is being sent that card's buttons are off. One that asks for a decision has **Question · Stop · Proceed**. Feedback that has shipped follows below as faint **Review only** rows; when "I check" conditions are left, tap "I check n", look at the conditions and approve it there (12/28). Your turn on the Mac stays as cards ([Notice bell and banners](#/about/f-common/notices)).
  - The count on the Home tab counts only conversations stopped waiting for the user (2027-01-02). The count in "n to answer" is the number of things to answer in the Mac's notice bell without the app's own work (feedback · app docs · app-fix conversations · new versions) ([Notice bell and banners](#/about/f-common/notices)).
- The **Browse** tab gathers projects, library and study on one page (2027-01-02). Each active project is one row with its colour bar, name and count to answer; paused and done ones are one row that opens the full list. Library has Knowledge, Papers, Outputs and Networking. Study shows the two topics studied last, and "All" opens the study overview. Continue at the bottom has the concept notes and papers opened last.
- **Projects** go from a project row on Home or in Browse → inside a project (topics · records · tasks · conversations) → a topic's note list, and a note opens in the reading view. The full list shows counts to answer and note status counts for each project. Records are the same list of cards as the Mac's right records panel. On the phone, the titles of tasks to decide and documents to review are above the cards. In that list, “Edit and approve” opens its dialog in place. In conversations the main conversation comes first. "Edit" in the top bar edits the text of a Markdown note or a concept note ([Note screen](#/about/notes/note-screen), 2027-01-02). Tapping the text does not edit it, and comments still work. LaTeX notes have no edit or compile.
- At phone width buttons are 44px, main buttons 48px and secondary buttons 36px; body text is 16px and the smallest text 12px. Decision buttons such as Approve on a doc stay fixed right above the tabs.
- Going back closes only the topmost thing over the screen (a sheet, window, menu, search or covering list); the screen below stays. A sheet also closes by tapping outside, ×, Esc, or dragging its handle or header down. While it holds unsent text, dragging and tapping outside do not close it. Opened with a card's Question button, the kind of answer starts on Question. With auto handling on, the user asks right in the conversation without a kind (12/23).
- The **Central** tab opens the current Central conversation at once. It is the only conversation with the bottom tabs; they hide while the keyboard is up or the user reads down (2027-01-02).
- The **Chats** tab (Agents on the Mac) lists conversations as Waiting for you · Working · Recent; a row continues the same conversation as on the Mac, and ＋ starts a new one. Working conversations have a blue dot, and working app-fix conversations are one row, "n app-fix conversations" (2027-01-02). Of what to answer in app-fix conversations, only open permission cards show, in "Waiting for permission"; the rest is in Manage › Feedback.
- **＋ Memo** leaves a project record (memo · to-do · question), with the project the user is looking at chosen first (even a finished one). It opens from ＋ on a tab's first screen and from "Write a memo" in ⋯ on an inner screen. A memo with "No project" chosen goes to [Calendar memos](#/about/home/calendar-memos). A memo closed without saving is still there, with its project, when the sheet opens again.
### Purpose
- Away from the lab the user cannot reach the work waiting for their decision or their agent conversations, so work stops until they are back at the Mac.
### Intent
- Open this computer's app on the phone through a private network that joins only the user's own devices, and on the phone answer, read, write memos, talk and edit the text of notes.
### Done when
- The user actually uses On your phone in their research.
- Away from home the user answers a decision in Your turn on the phone.
- On the phone the user continues the same agent conversation as on the Mac.
### Out of scope
- The phone does not edit or compile LaTeX notes.
- The app is not opened to the outside internet.
### Stop when
- The user decides there is no need to open the app on the phone.
### Keep
- A phone never gets the app key. Each phone gets a different key, and registering a fingerprint asks for the app password.
- It is never opened to the outside internet. The server listens only on the Mac's own address and accepts, of the requests Tailscale passes on, only those from the same account.
- On your phone shows only while Use on several devices is on.
- The count on the Home tab counts only research conversations stopped waiting for the user. What Home does not show is not removed; it stays in Your turn. The app's own work never shows as a count on the tabs.
- A card's answer buttons are off while sending, so an answer is sent once.
### Decisions
- **This computer's app opens on the phone through Tailscale.** (2026-10-31)
  - Source: #337
- **Your turn splits into needs a decision and review only, and review only is approved in place. The count counts only what needs a decision.** (2026-11-23)
- **Agent questions and instructions from the knowledge library go at the bottom of Your turn.** (2026-11-27)
  - Source: #759
- **Your turn is one list without group headings, with cards that need a decision in order of kind. "Approve all review-only" sits at the right of the count row.** (2026-11-30)
- **On your phone shows only while Use on several devices is on.** (2026-12-02)
  - Source: #979
- **At phone width there are five tabs (Home · Chats · Central · Browse · Manage), and the Turn tab and the notice bell merge into Home. Projects, library and study are on one page, Browse. The app's own work goes to Manage at the end, without a count. Making things is one ＋ ("Create" in ⋯ inside a project), a screen's own actions are one ⋯, and no button floats.** (2027-01-02)
  - Why: of what the Mac can do, delegating a task, making a note, talking with a document attached, and a project's info and repository had no way in on the phone. Central, the conversation used most, took two taps, and a tab for each area gave places to what is used less. This app is for knowledge, research, study and projects, so work on the app itself must not take the front. Buttons differed in place and size from screen to screen and were hard to press.
  - Revisit when: one more tap to a project or to study gets in the way, or the Manage tab is hardly opened.
  - Source: the five tabs the user named, and icon set "A" (bubbles · hub · four squares · gear) the user chose on the mockup; for the places of the missing functions, the mockup the user approved ("ranks 1, 2 and 3, all")
  - Replaces: four tabs with projects on Home (2027-01-02), five tabs (Home · Projects · Agents · Library · Study) with Manage behind ⚙ on Home (2026-12-26), four tabs with Your turn first (#342, 2026-10-31), the floating ＋ Memo (2026-12-22)
- **A phone without a key opens with a fingerprint, or with the app password when the fingerprint cannot be used. Each phone gets a different key and is disconnected on its own.** (2027-01-01)
  - Why: each time a phone lost the key, the user had to scan the QR code at the computer, and because every phone shared one key, a lost phone could not be cut off alone.
  - Revisit when: the fingerprint often fails and the user enters the password almost every time.
  - Source: spec 187, user decision "fingerprint and the app password"
- **Open permission cards go to the top of Home and the Chats tab, those of app-fix conversations too. A conversation has one top bar, an input that is one line at rest, and, except for Central, no bottom tabs. Work status opens as a sheet, split into named boxes instead of a vertical line.** (2027-01-02)
  - Why: a merge card was only inside the sub-conversation and could not be found on the phone. There were two top bars with two ⋯, and the left of the Work status popover was off the screen.
  - Revisit when: the app's permission cards often take the front of Home, or not reaching another tab straight from a conversation gets in the way.
  - Source: mockup the user approved ("go ahead with all")
  - Replaces: on the phone only, open permission cards become an exception to "the app's own work goes to Manage behind ⚙ on Home" (2026-12-26), and the vertical line of the work list (2026-12-25, 2027-01-01) becomes boxes
- **Home has the three latest things to answer (stopped conversations first, then the newest) and the three projects opened last; the rest is on the Your turn page that "See all" opens, as "To answer | To confirm". The Home tab counts only stopped conversations. The Chats tab shows working app-fix conversations as one row.** (2027-01-02)
  - Why: with over a hundred things to answer, the first screen showed two and the count was always 99+, so the user could not tell what was urgent. With six rows to answer there were no projects on Home, and what only needed an approval came after everything to answer.
  - Revisit when: the user misses an important answer because they do not open what is over a week old, or one more tap to Your turn gets in the way.
  - Source: mockups the user approved ("go ahead with all", and "open it from the See all row on Home"), and the user's words "shouldn't projects be on Home too?"
  - Replaces: on the phone only, counting everything that needs a decision (2026-11-23, 2026-12-26), one list by kind without groups (2026-11-30), answering inside the card (2027-01-01), and six rows to answer with an "Over a week old" row on Home (2027-01-02)
- **An inner screen has one top bar: back and the name at the left, the one action used most and one ⋯ at the right. Buttons are 44px without a border. The state goes in a faint line below, and open tabs go in ⋯.** (2027-01-02)
  - Why: on an output the top four rows were buttons, and some screens had two ⋯. Buttons differed in place and size from screen to screen and were hard to press.
  - Revisit when: an action used often takes two taps because it is in ⋯, or the user forgets open tabs.
  - Source: mockup the user approved ("go ahead with all"). Apple says to keep only the most important items in the toolbar and to gather the rest in a More menu (Human Interface Guidelines, "Toolbars")
  - Replaces: one action joins "back, name, ⋯" of inner screens (2026-12-26) and the name moves from the centre to the left; on the phone only, the tab strip (2026-11-29) moves into ⋯
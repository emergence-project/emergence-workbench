# 맥에 설치하기

[English](install-mac.md)

macOS 12 이상용 dmg가 칩마다 하나 있습니다. Apple 실리콘(M1 이후)은 `EmergenceWorkbench_aarch64.dmg`, 인텔은 `EmergenceWorkbench_x64.dmg`입니다. 서버 · 화면 · Node를 품고 있습니다. 아직 Apple 공증을 받지 않아, 처음 열 때 macOS가 시스템 설정에서 한 번 확인을 받습니다.

## 설치

1. [최신 릴리스](https://github.com/emergence-project/emergence-workbench/releases/latest)의 **Assets**에서 칩에 맞는 dmg를 받습니다(**Source code** 두 개는 받지 않아도 됩니다). 칩은 Apple 메뉴 › 이 Mac에 관하여에서 보입니다. Chrome이 「위험한 파일」이라며 막으면 다운로드 목록(⋯ › 다운로드)에서 그 파일의 **안전하지 않은 파일 다운로드**(또는 **계속**)를 누릅니다. 서명 · 공증 전의 앱이라 받을 때부터 경고가 붙습니다.
2. dmg를 열고 **Emergence Workbench**를 **응용 프로그램**으로 끌어 놓습니다. **dmg 창 안에서 바로 열지 마세요.** 그렇게 열면 macOS가 임시 사본을 열고, 다음 단계의 허락도 그 임시 사본에만 붙어 응용 프로그램의 앱은 여전히 열리지 않습니다.
3. Finder › 응용 프로그램에서 엽니다. macOS가 악성 코드가 없는지 확인할 수 없다고 알립니다. **완료**를 누릅니다(휴지통으로 이동이 아닙니다). macOS 14 이하는 알림 글과 단추가 다릅니다. 닫으면 됩니다.
4. 한 시간 안에 **시스템 설정 › 개인정보 보호 및 보안**을 열고 아래 **보안**까지 내려가, Emergence Workbench 줄 옆의 **그래도 열기**를 누릅니다. 뜨는 창에서 다시 **그래도 열기**를 누르고 관리자 암호를 넣습니다(일반 계정은 이 단계를 할 수 없습니다).

macOS가 이 선택을 기억해 다음부터는 바로 열립니다. macOS 14 이하에서는 응용 프로그램에서 앱을 Control-클릭 › **열기** › **열기**로도 됩니다.

**그래도 열리지 않으면** (Dock에서 아이콘만 튀거나, 터미널에서 켜면 `killed`가 나오면) 앱을 끄고 터미널에서 아래를 한 번 실행한 뒤 다시 엽니다. 이 앱 사본에서 내려받은 표시를 지워 macOS가 더는 확인하지 않게 하는 명령입니다. 이 저장소의 릴리스에서 받은 dmg에만 씁니다.

```sh
xattr -dr com.apple.quarantine "/Applications/Emergence Workbench.app"
```

**이 단계가 있는 까닭.** 없애려면 Apple 개발자 계정으로 서명 · 공증해야 하는데, 이 프로젝트에는 아직 그 계정이 없습니다. dmg는 GitHub의 기계에서 만들고 검사합니다([릴리스 계약](../../.agents/reference/release-contract.md#한국어)). 앱은 봉인(임시 서명)되어 있어 "손상됨"이 아니라 "확인되지 않은 개발자"로 보입니다. Apple이 확인하지 않은 앱을 열고 싶지 않으면 소스에서 설치합니다(README, [mac-setup.ko.md](mac-setup.ko.md)).

**앱 안의 파일이 막히면.** 나중에 macOS가 앱 안의 파일(예: `.node` 파일)을 열 수 없다고 하면 **완료**를 누르고, 개인정보 보호 및 보안에서 같은 방법으로 **그래도 열기**를 누릅니다. 계속 그러면 위의 `xattr` 한 줄을 씁니다. 다음 릴리스에서 고칠 수 있게 이슈로도 알려 주세요.

**소스로 이미 설치한 맥.** 저장소에서 `scripts/install.sh`로 깐 서비스가 있으면 dmg 앱은 묶은 서버를 켜지 않고 그 서비스의 서버를 씁니다. 한 맥의 설정 · 프로젝트를 서버 하나가 맡게 하려는 것입니다. 그래서 아래의 `server.log`가 생기지 않습니다. 소스 앱(`~/Applications`)은 다른 식별자(`io.github.emergence-project.workbench.dev`)를 써서, 두 앱이 함께 있어도 Dock · Spotlight · 창 기록이 섞이지 않습니다. 12/14 전에 만든 소스 앱은 저장소에서 `pnpm desktop:build`(Rust가 없으면 `zsh scripts/make-app.sh`)로 한 번 다시 만듭니다([mac-setup.ko.md](mac-setup.ko.md)). 새 사용자처럼 묶은 서버로 보려면 서비스가 없는 macOS 계정에서 엽니다.

## 알아 둘 것

- **도는 것:** 앱을 열면 앱의 서버가 `127.0.0.1`에서 매번 새 포트와 일회용 열쇠로 켜지고, 앱을 끝내면(⌘Q) 꺼집니다. 이 맥 밖에서는 닿지 않고, 같은 맥의 다른 사용자 계정도 열쇠 없이는 쓰지 못합니다. 이 맥에서 소스로 깐 앱이 서비스로 돌고 있으면 그 서버를 쓰고, 그때는 소스 실행의 한계를 따릅니다([SECURITY.md](../../SECURITY.md#한국어)). 앱이 밖으로 보내는 것은 [PRIVACY.md](../../PRIVACY.md#한국어)에 있습니다.
- **설정과 기록:** `~/.config/research-workspace/`. 서버 기록: `~/Library/Logs/io.github.emergence-project.workbench/server.log`.
- **git:** 앱에 git이 들어 있어 Xcode 명령줄 도구를 깔지 않아도 됩니다. 맥에 명령줄 도구 · Xcode · Homebrew의 git이 있으면 그것을 씁니다.
- **에이전트:** 설정 › 에이전트 › 에이전트 계정과 기기관리에서 AI 계정 하나를 연결합니다(ChatGPT · Gemini API 키 · Claude 계정, README). 없으면 에이전트 기능만 꺼집니다.
- **원고 PDF:** TeX가 필요합니다(`latexmk`와 `xelatex`가 든 MacTeX나 TinyTeX).
- **업데이트:** 새 릴리스가 나오면 앱이 알려 줍니다. 새 dmg를 받아 응용 프로그램의 앱을 바꿉니다. 설정과 프로젝트는 그대로입니다. 공증 전에는 새 버전마다 위처럼 한 번 확인합니다.
- **지우기:** 응용 프로그램에서 앱을 휴지통으로 옮깁니다. 설정 폴더와 프로젝트 폴더는 남습니다.

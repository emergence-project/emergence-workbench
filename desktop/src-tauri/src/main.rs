// Emergence Workbench 창 (Tauri, 10/30 결정 "데스크톱 앱은 Tauri").
// 서버는 둘 중 하나다.
// - 저장소에서 설치한 맥(scripts/install.sh): 로그인 때 켜지는 서비스(scripts/service.sh). 창을 닫아도 에이전트 · 동기화는 계속 돈다.
// - 내려받은 앱(make-desktop.sh --standalone): 앱 안에 묶은 Node와 서버(scripts/bundle-app.mjs)를 창이 켜고, 앱을 끝내면 함께 끈다.
//   켤 때마다 빈 포트와 열쇠를 새로 만들어 서버에 넘기고(RW_PORT · RW_KEY), 서버는 열쇠 없는 요청을 받지 않는다(apps/server/src/appKey.ts).
//   그래서 같은 컴퓨터의 다른 사용자 계정이 켜 둔 앱이나 이 포트를 먼저 잡은 프로그램을 내 창이 열지 않는다(11/8 점검).
// 창은 먼저 loading/index.html을 띄워 서버가 답할 때까지 기다린 뒤 서버 화면으로 넘어간다(묶은 서버면 /__open으로 열쇠를 건네고).
// 서버 밖 주소(논문 링크, GitHub 등)는 창 안에서도, 새 창으로도 열지 않고 기본 브라우저로 보낸다. 다만 설정 › 기기 관리에서 서버로 정한 다른 컴퓨터의 화면은 창 안에서 연다(11/30 「서버에서 열기」).
// 대화가 나를 기다리는데 창을 보고 있지 않으면 맥 알림을 띄운다(12/25): Tauri 알림 플러그인을 이 컴퓨터 앱 서버의 화면에만 연다(notify_capability).
// 창 크기 · 자리는 window-state가, 마지막에 보던 화면은 last-url 파일이 기억한다. 메뉴는 맥 표준 메뉴에 설정 · 업데이트 · 새로 고침을 더한 것.
// 윈도우: 서비스가 없어 늘 묶은 서버를 쓴다(node/node.exe, 콘솔 창 없이). 메뉴는 파일 · 보기 둘(편집 단축키는 창이 스스로 처리한다).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
#[cfg(target_os = "macos")]
use tauri::menu::AboutMetadata;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::ipc::CapabilityBuilder;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent, Wry};
use tauri_plugin_notification::NotificationExt;
use url::Url;

/// 맥 서비스의 서버 주소. scripts/open-app.sh · service.sh와 같다. 설치 파일로 깐 앱은 켤 때마다 빈 포트를 고른다
const SERVICE_PORT: u16 = 5174;
/// 창이 열쇠를 건네는 서버 경로 (appKey.ts OPEN_PATH)
const OPEN_PATH: &str = "/__open";

/// 이번에 창이 쓰는 서버: 포트와 열쇠 (묶은 서버는 새로 만든 것, 맥 서비스는 설정 폴더의 app-key)
struct Server {
    port: u16,
    key: Option<String>,
}
static SERVER: OnceLock<Server> = OnceLock::new();

fn server_port() -> u16 {
    SERVER.get().map(|s| s.port).unwrap_or(SERVICE_PORT)
}

fn server_url(port: u16) -> String {
    format!("http://127.0.0.1:{port}/")
}

/// 이 컴퓨터의 빈 포트 하나
fn free_port() -> Option<u16> {
    TcpListener::bind(("127.0.0.1", 0)).ok()?.local_addr().ok().map(|a| a.port())
}

/// 한 번 쓰는 열쇠: OS 난수 24바이트를 16진수로
fn new_key() -> Option<String> {
    let mut b = [0u8; 24];
    getrandom::fill(&mut b).ok()?;
    Some(b.iter().map(|x| format!("{x:02x}")).collect())
}

/// 창 안에서 열어도 되는 주소: 로딩 쪽(앱 안 파일)과 이번에 쓰는 서버
fn stays_inside(url: &Url, port: u16) -> bool {
    match url.scheme() {
        "tauri" | "asset" | "about" | "data" | "blob" => true,
        "http" | "https" => match url.host_str() {
            Some("127.0.0.1" | "localhost") => url.port_or_known_default() == Some(port),
            // 윈도우의 앱 안 파일(http://tauri.localhost): 기본 포트만 (11/30 검토: 다른 포트의 tauri.localhost는 앱 안 파일이 아니다)
            Some("tauri.localhost") => url.port().is_none(),
            _ => false,
        },
        _ => false,
    }
}

/// 서버 안의 경로 (#까지). 포트는 켤 때마다 바뀌므로 기억하지 않는다
fn page_of(url: &Url) -> String {
    let mut s = url.path().to_string();
    if let Some(q) = url.query() {
        s.push('?');
        s.push_str(q);
    }
    if let Some(f) = url.fragment() {
        s.push('#');
        s.push_str(f);
    }
    s
}

/// 다음에 열 때 이어 볼 화면: 이번 서버의 화면이면 그 경로, 아니면 없음
fn resume_target(url: &Url, port: u16) -> Option<String> {
    let server = matches!(url.scheme(), "http" | "https")
        && matches!(url.host_str(), Some("127.0.0.1" | "localhost"))
        && url.port_or_known_default() == Some(port);
    (server && url.path() != OPEN_PATH).then(|| page_of(url))
}

/// 적어 둔 화면을 읽는다: 경로(/…), 또는 예전 판이 적은 전체 주소(http://127.0.0.1:5174/#/…)의 경로
fn stored_resume(text: &str) -> Option<String> {
    let t = text.trim();
    if t.starts_with('/') && !t.starts_with("//") {
        return Some(t.to_string());
    }
    let u = Url::parse(t).ok()?;
    let local = matches!(u.scheme(), "http" | "https") && matches!(u.host_str(), Some("127.0.0.1" | "localhost"));
    (local && u.path() != OPEN_PATH).then(|| page_of(&u))
}

fn last_url_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("last-url"))
}

/// 여는 중 쪽이 읽는 값: 서버 주소, 열쇠(묶은 서버만), 지난번에 보던 서버 화면의 경로. 없으면 null
fn resume_script(app: &AppHandle, port: u16, key: Option<&str>) -> String {
    let last = last_url_file(app)
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|s| stored_resume(&s));
    resume_js(&server_url(port), key, last.as_deref())
}

/// 창의 모든 쪽에 넣는 스크립트. 열쇠와 이어 볼 화면은 여는 중 쪽(앱 안 파일, 출처 tauri://localhost · http://tauri.localhost)에서만 넣는다:
/// 창 안에 서버 화면(다른 컴퓨터, 1단계 「서버에서 열기」)이 뜨면 그 쪽의 스크립트가 이 컴퓨터 앱 서버의 열쇠를 읽지 못하게 (11/30).
/// 이 컴퓨터 앱 서버 주소(__rwServer)는 비밀이 아니고, 서버 화면이 「이 컴퓨터로」 돌아올 때 쓴다
fn resume_js(server: &str, key: Option<&str>, last: Option<&str>) -> String {
    let js = |v: Option<&str>| v.map(|u| format!("{u:?}")).unwrap_or_else(|| "null".into());
    format!(
        "window.__rwServer = {server:?}; if (location.origin === 'tauri://localhost' || location.origin === 'http://tauri.localhost') {{ window.__rwKey = {}; window.__rwResume = {}; }}",
        js(key),
        js(last)
    )
}

/// 서버 화면의 주소 (1단계 「서버에서 열기」, 11/30): 이 컴퓨터 앱 서버의 GET /api/chat-place가 알려 주는 `url`.
/// 서버를 정하지 않았거나 이 컴퓨터가 서버이거나, 서버 화면이 열쇠 없이 열리지 않거나, 앱 서버가 답하지 않으면 None.
/// 주소는 코드에 박지 않는다(배포 계약): 설정 › 기기 관리에서 정한 서버(개인 저장소 _settings/server.yaml)를 앱 서버가 읽는다
fn read_server_page(port: u16, key: Option<&str>) -> Option<String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut s = TcpStream::connect_timeout(&addr, Duration::from_millis(300)).ok()?;
    s.set_read_timeout(Some(Duration::from_millis(1500))).ok()?;
    let key = key.map(|k| format!("x-rw-key: {k}\r\n")).unwrap_or_default();
    // HTTP/1.0: 답이 조각(chunked) 없이 오고, 다 보낸 뒤 닫힌다
    write!(s, "GET /api/chat-place HTTP/1.0\r\nHost: 127.0.0.1:{port}\r\nAccept: application/json\r\n{key}\r\n").ok()?;
    let mut res = String::new();
    s.take(256 * 1024).read_to_string(&mut res).ok()?;
    let (head, body) = res.split_once("\r\n\r\n")?;
    if head.split(' ').nth(1) != Some("200") {
        return None;
    }
    json_text(body, "url")
}

/// 미리 읽어 둔 서버 화면 주소 (11/30 검토: 창의 이동 판단은 UI 스레드에서 돌므로 링크마다 앱 서버에 묻지 않는다)
static SERVER_PAGE: Mutex<Option<String>> = Mutex::new(None);
/// 미리 읽는 간격
const SERVER_PAGE_EVERY: Duration = Duration::from_secs(3);

/// 뒤에서 서버 화면 주소를 몇 초마다 읽어 둔다 (창이 열려 있는 동안)
fn watch_server_page(port: u16, key: Option<String>) {
    std::thread::spawn(move || loop {
        let url = read_server_page(port, key.as_deref());
        if let Ok(mut v) = SERVER_PAGE.lock() {
            *v = url;
        }
        std::thread::sleep(SERVER_PAGE_EVERY);
    });
}

fn server_page() -> Option<String> {
    SERVER_PAGE.lock().ok().and_then(|v| v.clone())
}

/// JSON 글에서 글 칸 하나를 꺼낸다 (`"name":"값"`, 이스케이프가 없는 값만: 주소에는 없다)
fn json_text(body: &str, name: &str) -> Option<String> {
    let start = body.find(&format!("\"{name}\":\""))? + name.len() + 4;
    let rest = &body[start..];
    let v = &rest[..rest.find('"')?];
    (!v.contains('\\')).then(|| v.to_string())
}

/// 창 안에서 열어도 되는 서버 화면인가: https이고 서버 주소와 출처(scheme · 호스트 · 포트)가 같다. 서버 주소가 없으면 아니다
fn is_server_page(url: &Url, server: Option<&str>) -> bool {
    let Some(s) = server.and_then(|s| Url::parse(s).ok()) else { return false };
    url.scheme() == "https" && s.scheme() == "https" && url.origin() == s.origin()
}

/// 창 안 이동을 받는가: 여는 중 쪽 · 이 컴퓨터 앱 서버, 또는 서버 화면
fn may_navigate(url: &Url) -> bool {
    stays_inside(url, server_port()) || allows_server_page(url, server_page(), fresh_server_page)
}

/// 마지막으로 이동 판단에서 앱 서버에 다시 물은 때 (11/30 3차 검토: 바깥 https 링크마다 묻지 않게 간격을 둔다)
static LAST_FRESH: Mutex<Option<Instant>> = Mutex::new(None);
/// 이동 판단에서 다시 묻는 최소 간격
const FRESH_EVERY: Duration = Duration::from_secs(2);

/// 이동 판단에서 앱 서버에 한 번 다시 묻는다. 간격 안이면 묻지 않고, 읽기에 실패하면 읽어 둔 값을 지우지 않는다
fn fresh_server_page() -> Option<String> {
    {
        let mut last = LAST_FRESH.lock().ok()?;
        if last.is_some_and(|t| t.elapsed() < FRESH_EVERY) {
            return None;
        }
        *last = Some(Instant::now());
    }
    let s = SERVER.get()?;
    let fresh = read_server_page(s.port, s.key.as_deref());
    if fresh.is_some() {
        if let Ok(mut v) = SERVER_PAGE.lock() {
            v.clone_from(&fresh);
        }
    }
    fresh
}

/// 서버 화면으로의 이동인가. 읽어 둔 값과 맞으면 바로 예. https인데 맞지 않으면(읽어 둔 값이 아직 없거나 낡음) 앱 서버에 한 번 다시 물어 본다
/// (11/30 재검토: 화면은 2.5초마다 묻고 뒤 스레드는 3초마다 읽어, 주소가 막 생긴 때 누르면 서버 화면이 기본 브라우저로 갔다).
/// 다시 묻는 것은 이 컴퓨터 안(127.0.0.1)이고 한도가 있다(잇기 300ms, 읽기 1.5초). http 등 다른 주소는 묻지 않는다
fn allows_server_page(url: &Url, cached: Option<String>, fresh: impl FnOnce() -> Option<String>) -> bool {
    if url.scheme() != "https" {
        return false;
    }
    is_server_page(url, cached.as_deref()) || is_server_page(url, fresh().as_deref())
}

/// 맥 알림을 부를 수 있는 쪽: 이번에 쓰는 이 컴퓨터 앱 서버의 화면만 (12/25 결정 「대화가 나를 기다리는데 창을 보고 있지 않으면 맥 알림」).
/// 포트가 켤 때마다 바뀌어 설정 파일(capabilities/)이 아니라 켤 때 더한다. 여는 중 쪽(앱 안 파일) · 서버 화면(다른 컴퓨터) · 서버 밖 주소에는 열지 않는다
fn notify_pages(port: u16) -> [String; 2] {
    [format!("http://127.0.0.1:{port}/*"), format!("http://localhost:{port}/*")]
}

/// 그 쪽에 여는 Tauri 명령: 알림 플러그인의 허락 확인 · 허락 묻기 · 알림 띄우기 셋. 목록 · 지우기 · 동작 등록과 다른 명령은 어느 쪽에도 열지 않는다
const NOTIFY_PERMISSIONS: [&str; 3] = [
    "notification:allow-is-permission-granted",
    "notification:allow-request-permission",
    "notification:allow-notify",
];

fn notify_capability(port: u16) -> CapabilityBuilder {
    let c = CapabilityBuilder::new("server-notify").local(false).window("main");
    let c = notify_pages(port).into_iter().fold(c, |c, u| c.remote(u));
    NOTIFY_PERMISSIONS.iter().fold(c, |c, p| c.permission(*p))
}

/// 맥 알림을 누르면 창을 앞으로 (브라우저의 알림을 눌렀을 때 window.focus()와 같은 몫. 그 대화로 넘어가는 것은 아직 브라우저에서만)
fn focus_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn remember_page(window: &WebviewWindow) {
    let (Ok(url), Some(file)) = (window.url(), last_url_file(window.app_handle())) else { return };
    if let Some(target) = resume_target(&url, server_port()) {
        if let Some(dir) = file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(file, target);
    }
}

/// 윈도우 메뉴: 파일(설정 · 업데이트 · 종료)과 보기(새로 고침 · 처음 화면). 맥의 서비스 · 가리기 · 실행 취소 같은 항목은 윈도우에서 돌지 않아 넣지 않는다
#[cfg(not(target_os = "macos"))]
fn app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let file = Submenu::with_items(app, "파일", true, &[
        &MenuItem::with_id(app, "settings", "설정…", true, Some("CmdOrCtrl+,"))?,
        &MenuItem::with_id(app, "update", "업데이트 확인…", true, None::<&str>)?,
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(app, "quit", "끝내기", true, Some("CmdOrCtrl+Q"))?,
    ])?;
    let view = Submenu::with_items(app, "보기", true, &[
        &MenuItem::with_id(app, "reload", "새로 고침", true, Some("CmdOrCtrl+R"))?,
        &MenuItem::with_id(app, "home", "처음 화면", true, Some("CmdOrCtrl+Shift+H"))?,
    ])?;
    Menu::with_items(app, &[&file, &view])
}

/// 맥 표준 메뉴(앱 · 편집 · 보기 · 창, 이름은 맥 한국어 메뉴와 같게)에 앱의 설정 · 업데이트 · 새로 고침 · 처음 화면을 더한다
#[cfg(target_os = "macos")]
fn app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let about = AboutMetadata { name: Some("Emergence Workbench".into()), ..Default::default() };
    let app_sub = Submenu::with_items(app, "Emergence Workbench", true, &[
        &PredefinedMenuItem::about(app, Some("Emergence Workbench 정보"), Some(about))?,
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(app, "settings", "설정…", true, Some("CmdOrCtrl+,"))?,
        &MenuItem::with_id(app, "update", "업데이트 확인…", true, None::<&str>)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::services(app, Some("서비스"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::hide(app, Some("Emergence Workbench 가리기"))?,
        &PredefinedMenuItem::hide_others(app, Some("기타 가리기"))?,
        &PredefinedMenuItem::show_all(app, Some("모두 보기"))?,
        &PredefinedMenuItem::separator(app)?,
        // 맥 표준 종료(NSApp terminate)는 ExitRequested 없이 끝나 보던 화면을 기억할 틈이 없다. 그래서 직접 만든다
        &MenuItem::with_id(app, "quit", "Emergence Workbench 종료", true, Some("CmdOrCtrl+Q"))?,
    ])?;
    let edit = Submenu::with_items(app, "편집", true, &[
        &PredefinedMenuItem::undo(app, Some("실행 취소"))?,
        &PredefinedMenuItem::redo(app, Some("실행 복귀"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::cut(app, Some("잘라내기"))?,
        &PredefinedMenuItem::copy(app, Some("복사하기"))?,
        &PredefinedMenuItem::paste(app, Some("붙여넣기"))?,
        &PredefinedMenuItem::select_all(app, Some("전체 선택"))?,
    ])?;
    let view = Submenu::with_items(app, "보기", true, &[
        &MenuItem::with_id(app, "reload", "새로 고침", true, Some("CmdOrCtrl+R"))?,
        &MenuItem::with_id(app, "home", "처음 화면", true, Some("CmdOrCtrl+Shift+H"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::fullscreen(app, Some("전체 화면"))?,
    ])?;
    let window = Submenu::with_items(app, "창", true, &[
        &PredefinedMenuItem::minimize(app, Some("최소화"))?,
        &PredefinedMenuItem::maximize(app, Some("확대/축소"))?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::close_window(app, Some("윈도우 닫기"))?,
    ])?;
    Menu::with_items(app, &[&app_sub, &edit, &view, &window])
}

/// 메뉴 항목이 창 안 화면에 하는 일 (서버 화면의 주소 #만 바꾼다)
fn menu_script(id: &str, port: u16) -> Option<String> {
    let server = server_url(port);
    Some(match id {
        "settings" => format!("location.href = {:?}", format!("{server}#/settings")),
        "update" => format!("location.href = {:?}", format!("{server}#/settings/sync")),
        "home" => format!("location.href = {server:?}"),
        "reload" => "location.reload()".into(),
        _ => return None,
    })
}

/// 바깥으로 보낼 수 있는 주소: 웹 주소와 메일 주소만. file: 같은 것은 이 컴퓨터의 실행 파일을 열 수 있어 보내지 않는다
fn may_open_outside(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https" | "mailto")
}

/// 기본 브라우저(메일 주소면 메일 앱)로 연다
fn open_outside(url: &Url) {
    if !may_open_outside(url) {
        return;
    }
    #[cfg(target_os = "macos")]
    let _ = Command::new("open").arg(url.as_str()).spawn();
    // 윈도우: cmd /C start는 주소 속 &를 명령 구분자로 읽어 그 뒤를 명령으로 돌린다(11/8 점검). rundll32는 주소를 그대로 ShellExecute에 넘긴다
    #[cfg(target_os = "windows")]
    let _ = Command::new("rundll32").args(["url.dll,FileProtocolHandler", url.as_str()]).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let _ = Command::new("xdg-open").arg(url.as_str()).spawn();
}

/// 앱이 켠 묶은 서버 (끝낼 때 함께 끈다)
struct BundledServer(Mutex<Option<Child>>);

/// 서버 서비스(launchd)가 이 맥에 등록돼 있는지
fn service_installed() -> bool {
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = std::env::var_os("HOME") {
            return Path::new(&home).join("Library/LaunchAgents/com.research-workspace.app.plist").exists();
        }
    }
    false
}

/// 맥 서비스의 열쇠 (서버 appKey.ts ensureServerKey가 만든다). 옛 서버면 파일이 없다: 열쇠 없이 연다
fn service_key() -> Option<String> {
    let dir = std::env::var_os("RW_CONFIG_DIR")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| Path::new(&h).join(".config/research-workspace")))?;
    valid_key(&std::fs::read_to_string(dir.join("app-key")).ok()?)
}

/// 열쇠의 꼴: 16진수 48자. 주소와 머리에 그대로 넣으므로 다른 글은 받지 않는다
fn valid_key(text: &str) -> Option<String> {
    let k = text.trim();
    (k.len() == 48 && k.bytes().all(|b| b.is_ascii_hexdigit())).then(|| k.to_string())
}

/// 맥 서비스가 답하는지 (서비스가 없는 개발용 창이 저장소에서 켠 서버를 쓸 때)
fn server_answers() -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], SERVICE_PORT));
    TcpStream::connect_timeout(&addr, Duration::from_millis(300)).is_ok()
}

/// 묶은 Node의 자리 (scripts/bundle-app.mjs와 같게)
#[cfg(target_os = "windows")]
const BUNDLED_NODE: &str = "node/node.exe";
#[cfg(not(target_os = "windows"))]
const BUNDLED_NODE: &str = "node/bin/node";

/// 앱 안에 묶은 Node와 서버 (resources/standalone, scripts/bundle-app.mjs). 없으면 None
fn bundled_paths(resources: &Path) -> Option<(PathBuf, PathBuf)> {
    let root = resources.join("standalone");
    let node = root.join(BUNDLED_NODE);
    let entry = root.join("app/apps/server/dist/server.mjs");
    (node.is_file() && entry.is_file()).then_some((node, entry))
}

/// 묶은 서버가 쓸 PATH: 서비스(serve.sh)처럼 TeX · Homebrew · 사용자 도구(claude 등)를 찾게 한다.
/// 맥에 개발자 도구의 git이 없으면 앱에 묶은 git(scripts/bundle-app.mjs)을 /usr/bin 앞에 둔다:
/// /usr/bin/git은 도구가 없으면 설치 창만 띄우는 껍데기라서다. 도구나 Homebrew의 git이 있으면 그것을 쓴다
#[cfg(not(target_os = "windows"))]
fn bundled_path_env(standalone: &Path) -> String {
    let git = standalone.join("git/bin");
    let bundled_git = (git.join("git").is_file() && !developer_git()).then_some(git);
    path_with(bundled_git.as_deref())
}

/// Xcode나 명령줄 도구가 깔려 /usr/bin/git이 진짜 git으로 이어지는지. xcode-select -p는 설치 창을 띄우지 않는다
#[cfg(not(target_os = "windows"))]
fn developer_git() -> bool {
    Command::new("/usr/bin/xcode-select")
        .arg("-p")
        .stderr(Stdio::null())
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| Path::new(String::from_utf8_lossy(&o.stdout).trim()).join("usr/bin/git").is_file())
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn path_with(bundled_git: Option<&Path>) -> String {
    let home = std::env::var("HOME").unwrap_or_default();
    let mut dirs = vec![
        format!("{home}/.local/bin"),
        "/opt/homebrew/bin".into(),
        "/usr/local/bin".into(),
        "/Library/TeX/texbin".into(),
    ];
    if let Some(git) = bundled_git {
        dirs.push(git.to_string_lossy().into_owned());
    }
    dirs.extend(["/usr/bin", "/bin", "/usr/sbin", "/sbin"].map(String::from));
    if let Ok(p) = std::env::var("PATH") {
        dirs.extend(p.split(':').map(String::from));
    }
    dirs.dedup();
    dirs.join(":")
}

/// 윈도우: 지금 PATH 앞에 Git for Windows와 사용자 도구(claude 등) 자리를 더한다(창에서 켠 앱은 설치 직후 새 PATH를 못 받을 수 있다).
/// 맨 뒤에는 앱에 묶은 git(MinGit)을 둔다: 깐 git이 있으면 그것을, 없으면 묶은 것을 쓴다
#[cfg(target_os = "windows")]
fn bundled_path_env(standalone: &Path) -> String {
    let home = std::env::var("USERPROFILE").unwrap_or_default();
    let programs = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into());
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let mut dirs = vec![
        format!(r"{home}\.local\bin"),
        format!(r"{programs}\Git\cmd"),
        format!(r"{local}\Programs\Git\cmd"),
        format!(r"{local}\Programs\MiKTeX\miktex\bin\x64"),
    ];
    if let Ok(p) = std::env::var("PATH") {
        dirs.extend(p.split(';').filter(|d| !d.is_empty()).map(String::from));
    }
    dirs.push(standalone.join(r"git\cmd").to_string_lossy().into_owned());
    dirs.dedup();
    dirs.join(";")
}

/// 윈도우의 긴 경로 머리(\\?\)를 뗀다: PATH 항목과 Node가 읽는 스크립트 경로는 보통 경로여야 한다
fn plain_path(p: PathBuf) -> PathBuf {
    match p.to_str().and_then(|s| s.strip_prefix(r"\\?\")) {
        Some(rest) if !rest.starts_with("UNC") => PathBuf::from(rest),
        _ => p,
    }
}

/// 묶은 서버를 켠다(이 포트, 이 열쇠). 출력은 앱 기록 폴더의 server.log에
fn start_bundled(app: &AppHandle, port: u16, key: &str) -> Option<Child> {
    let resources = plain_path(app.path().resource_dir().ok()?);
    let (node, entry) = bundled_paths(&resources)?;
    let log = app.path().app_log_dir().ok().and_then(|d| {
        std::fs::create_dir_all(&d).ok()?;
        std::fs::File::create(d.join("server.log")).ok()
    });
    let (out, err) = match log.and_then(|f| f.try_clone().ok().map(|g| (f, g))) {
        Some((f, g)) => (Stdio::from(f), Stdio::from(g)),
        None => (Stdio::null(), Stdio::null()),
    };
    let mut cmd = Command::new(node);
    // 윈도우: 묶은 Node가 검은 콘솔 창을 띄우지 않게 한다(CREATE_NO_WINDOW). 서버가 부르는 git도 이 숨은 콘솔을 물려받는다
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    cmd.arg(entry)
        .env("RW_STATIC", "1")
        .env("RW_PORT", port.to_string())
        .env("RW_KEY", key)
        .env("PATH", bundled_path_env(&resources.join("standalone")))
        // 표준 입력 파이프는 이 앱이 쥔다(Child 안). 앱이 어떻게 끝나든(종료 신호 · 강제 종료 · 충돌, RunEvent::Exit 없이도)
        // 운영체제가 파이프를 닫고, 서버는 그것을 보고 스스로 끝난다 (apps/server/src/parentLink.ts)
        .env("RW_EXIT_WITH_PARENT", "1")
        .stdin(Stdio::piped())
        .stdout(out)
        .stderr(err)
        .spawn()
        .ok()
}

/// 앱을 끝낼 때 묶은 서버도 끈다
fn stop_bundled(app: &AppHandle) {
    if let Some(state) = app.try_state::<BundledServer>() {
        if let Some(mut child) = state.0.lock().ok().and_then(|mut c| c.take()) {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// 서버 서비스를 깨운다. 이미 돌고 있으면 아무 일도 하지 않는다(맥만, 다른 OS는 서비스가 아직 없다)
fn wake_server() {
    #[cfg(target_os = "macos")]
    {
        let uid = Command::new("id").arg("-u").output().ok().and_then(|o| String::from_utf8(o.stdout).ok());
        if let Some(uid) = uid {
            let _ = Command::new("launchctl")
                .args(["kickstart", &format!("gui/{}/com.research-workspace.app", uid.trim())])
                .spawn();
        }
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        // 맥 알림 (12/25): 화면의 알림 코드가 서버 화면에서 부른다(apps/web/src/osNotify.ts). 쪽마다 허락은 아래 notify_capability
        .plugin(tauri_plugin_notification::init())
        .menu(app_menu)
        .on_menu_event(|app, event| {
            if event.id().as_ref() == "quit" {
                if let Some(w) = app.get_webview_window("main") {
                    remember_page(&w);
                }
                app.exit(0);
                return;
            }
            if let (Some(window), Some(script)) = (app.get_webview_window("main"), menu_script(event.id().as_ref(), server_port())) {
                let _ = window.eval(script);
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                if let Some(w) = window.app_handle().get_webview_window(window.label()) {
                    remember_page(&w);
                }
            }
        })
        .setup(|app| {
            // 맥 서비스가 있으면 그것(5174, 열쇠는 설정 폴더의 app-key). 아니면 앱에 묶은 서버를 새 포트 · 새 열쇠로 켠다.
            // 예전에는 5174에 무엇이든 답하면 그것을 썼다: 공용 PC에서 다른 사용자 계정이 켜 둔 앱이 내 창에 열렸다(11/8 점검)
            let fresh = if service_installed() {
                wake_server();
                None
            } else {
                free_port().zip(new_key()).and_then(|(port, key)| start_bundled(app.handle(), port, &key).map(|child| (port, key, child)))
            };
            let (server, bundled) = match fresh {
                Some((port, key, child)) => (Server { port, key: Some(key) }, Some(child)),
                // 묶은 서버가 없는 개발용 창: 저장소에서 켠 서버(5174)를 쓴다
                None => {
                    if !service_installed() && !server_answers() {
                        eprintln!("서버가 없습니다: 묶은 서버도, 5174에서 답하는 서버도 없습니다");
                    }
                    (Server { port: SERVICE_PORT, key: service_key() }, None)
                }
            };
            let standalone = bundled.is_some();
            let script = resume_script(app.handle(), server.port, server.key.as_deref());
            watch_server_page(server.port, server.key.clone());
            app.add_capability(notify_capability(server.port))?;
            let handle = app.handle().clone();
            let _ = app.notification().on_action(move |_| focus_main(&handle));
            let _ = SERVER.set(server);
            app.manage(BundledServer(Mutex::new(bundled)));
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .initialization_script(format!("{script} window.__rwStandalone = {standalone};"))
                .title("Emergence Workbench")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                // 창 밖에서 끌어 온 파일(Finder · 스크린샷 썸네일)을 Tauri가 가로채지 않고 웹 화면의 drop으로 넘긴다.
                // 켜 두면 웹 화면의 dataTransfer.files가 비어 대화 입력란 · 그림 · 자료 · 논문에 끌어 놓기가 되지 않았다 (11/20)
                .disable_drag_drop_handler()
                // 서버 화면(설정 › 기기 관리에서 서버로 정한 다른 컴퓨터)도 창 안에서 연다 (1단계 「서버에서 열기」, 11/30).
                // 새 창으로 여는 링크(on_new_window)는 지금처럼 기본 브라우저로 보낸다: 서버 화면의 PDF 등은 브라우저에서 열린다(의도)
                .on_navigation(|url| {
                    if may_navigate(url) {
                        return true;
                    }
                    open_outside(url);
                    false
                })
                // 새 창으로 여는 링크(target=_blank, window.open): 서버 쪽 파일(PDF 등)은 앱의 새 창, 바깥 주소는 기본 브라우저
                .on_new_window(|url, _features| {
                    if stays_inside(&url, server_port()) {
                        return NewWindowResponse::Allow;
                    }
                    open_outside(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Emergence Workbench 창을 열지 못했습니다")
        // 창 닫기 이벤트 없이 끝날 때(Dock의 종료, 로그아웃)도 창이 남아 있으면 기억한다
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { .. } | tauri::RunEvent::Exit = event {
                if let Some(w) = app.get_webview_window("main") {
                    remember_page(&w);
                }
            }
            if let tauri::RunEvent::Exit = event {
                stop_bundled(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_paths_need_node_and_server() {
        let dir = std::env::temp_dir().join(format!("rw-bundled-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        assert!(bundled_paths(&dir).is_none());
        let node = dir.join("standalone").join(BUNDLED_NODE);
        std::fs::create_dir_all(node.parent().unwrap()).unwrap();
        std::fs::write(&node, "").unwrap();
        assert!(bundled_paths(&dir).is_none());
        std::fs::create_dir_all(dir.join("standalone/app/apps/server/dist")).unwrap();
        std::fs::write(dir.join("standalone/app/apps/server/dist/server.mjs"), "").unwrap();
        let (node, entry) = bundled_paths(&dir).unwrap();
        assert!(node.ends_with(Path::new("standalone").join(BUNDLED_NODE)) && entry.ends_with("server.mjs"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    #[cfg(not(target_os = "windows"))]
    fn bundled_path_finds_tex_and_user_tools() {
        let p = bundled_path_env(Path::new("/x/standalone"));
        assert!(p.contains("/Library/TeX/texbin") && p.contains("/opt/homebrew/bin") && p.contains("/.local/bin"));
        assert!(!p.contains("/x/standalone"), "묶은 git이 없으면 PATH에 넣지 않는다");
    }

    #[test]
    #[cfg(not(target_os = "windows"))]
    fn bundled_git_goes_before_the_system_stub_but_after_homebrew() {
        let p = path_with(Some(Path::new("/x/standalone/git/bin")));
        let at = |d: &str| p.split(':').position(|x| x == d).unwrap();
        assert!(at("/opt/homebrew/bin") < at("/x/standalone/git/bin") && at("/x/standalone/git/bin") < at("/usr/bin"));
    }

    #[test]
    #[cfg(target_os = "windows")]
    fn bundled_path_finds_git_and_user_tools() {
        let p = bundled_path_env(Path::new(r"C:\x\standalone"));
        assert!(p.contains(r"\Git\cmd") && p.contains(r"\.local\bin") && p.ends_with(r"C:\x\standalone\git\cmd"));
    }

    #[test]
    fn plain_path_drops_long_path_prefix() {
        assert_eq!(plain_path(PathBuf::from(r"\\?\C:\a\b")), PathBuf::from(r"C:\a\b"));
        assert_eq!(plain_path(PathBuf::from(r"\\?\UNC\srv\x")), PathBuf::from(r"\\?\UNC\srv\x"));
        assert_eq!(plain_path(PathBuf::from("/Applications/x")), PathBuf::from("/Applications/x"));
    }

    #[test]
    fn server_and_loading_stay_inside() {
        for u in ["http://127.0.0.1:51234/#/r/x", "http://localhost:51234/", "tauri://localhost/index.html", "http://tauri.localhost/index.html", "about:blank"] {
            assert!(stays_inside(&Url::parse(u).unwrap(), 51234), "{u}");
        }
        // 다른 포트의 서버(다른 사용자의 앱, 예전 5174)는 창 안에서 열지 않는다
        assert!(!stays_inside(&Url::parse("http://127.0.0.1:5174/").unwrap(), 51234));
    }

    #[test]
    fn resume_only_server_pages() {
        let at = |u: &str| resume_target(&Url::parse(u).unwrap(), 51234);
        assert_eq!(at("http://127.0.0.1:51234/#/r/x/flow").as_deref(), Some("/#/r/x/flow"));
        assert_eq!(at("http://127.0.0.1:51234/__open?k=secret&to=%2F").as_deref(), None);
        assert_eq!(at("http://127.0.0.1:5174/#/r/x").as_deref(), None);
        assert_eq!(at("tauri://localhost/index.html"), None);
        assert_eq!(at("https://arxiv.org/").as_deref(), None);
    }

    #[test]
    fn stored_resume_reads_paths_and_old_addresses() {
        assert_eq!(stored_resume("/#/r/x\n").as_deref(), Some("/#/r/x"));
        assert_eq!(stored_resume("http://127.0.0.1:5174/#/r/x/flow").as_deref(), Some("/#/r/x/flow"));
        assert_eq!(stored_resume("//evil.example/").as_deref(), None);
        assert_eq!(stored_resume("https://evil.example/#/r/x").as_deref(), None);
        assert_eq!(stored_resume("http://127.0.0.1:5174/__open?k=x").as_deref(), None);
    }

    #[test]
    fn notifications_only_for_this_server() {
        assert_eq!(notify_pages(51234), ["http://127.0.0.1:51234/*".to_string(), "http://localhost:51234/*".to_string()]);
        // 알림 띄우기와 허락 둘만: 목록 · 지우기 · 동작 등록은 열지 않는다
        assert!(NOTIFY_PERMISSIONS.iter().all(|p| p.starts_with("notification:allow-")));
        assert!(NOTIFY_PERMISSIONS.contains(&"notification:allow-notify") && NOTIFY_PERMISSIONS.len() == 3);
    }

    #[test]
    fn keys_and_ports_are_fresh() {
        let (a, b) = (new_key().unwrap(), new_key().unwrap());
        assert!(a.len() == 48 && a.chars().all(|c| c.is_ascii_hexdigit()) && a != b);
        assert!(free_port().is_some_and(|p| p != 0));
    }

    #[test]
    fn menu_items_change_only_the_page_address() {
        assert_eq!(menu_script("update", 51234).as_deref(), Some("location.href = \"http://127.0.0.1:51234/#/settings/sync\""));
        assert_eq!(menu_script("reload", 51234).as_deref(), Some("location.reload()"));
        assert_eq!(menu_script("quit", 51234), None);
    }

    #[test]
    fn key_only_on_the_loading_page() {
        let js = resume_js("http://127.0.0.1:51234/", Some("secret"), Some("/#/r/x"));
        let (before, guarded) = js.split_once("if (").unwrap();
        assert_eq!(before, "window.__rwServer = \"http://127.0.0.1:51234/\"; ");
        assert!(guarded.starts_with("location.origin === 'tauri://localhost' || location.origin === 'http://tauri.localhost') {"));
        assert!(guarded.contains("window.__rwKey = \"secret\"") && guarded.contains("window.__rwResume = \"/#/r/x\""));
        assert!(resume_js("http://127.0.0.1:5174/", None, None).contains("window.__rwKey = null; window.__rwResume = null;"));
    }

    #[test]
    fn server_page_only_same_https_origin() {
        let s = Some("https://mini.example-tailnet.ts.net");
        let ok = |u: &str, s: Option<&str>| is_server_page(&Url::parse(u).unwrap(), s);
        assert!(ok("https://mini.example-tailnet.ts.net/", s));
        assert!(ok("https://mini.example-tailnet.ts.net/#/settings", s));
        // 주소 꼴이 달라도 같은 출처: 대문자 호스트, :443을 적은 것
        assert!(ok("https://MINI.Example-Tailnet.ts.net/", s));
        assert!(ok("https://mini.example-tailnet.ts.net:443/#/", s));
        for u in [
            "https://other.example-tailnet.ts.net/",
            "http://mini.example-tailnet.ts.net/",
            "https://mini.example-tailnet.ts.net:8443/",
            "https://arxiv.org/",
            // 사용자 이름 자리에 서버 이름을 넣은 다른 곳
            "https://mini.example-tailnet.ts.net@evil.example/",
            "https://mini.example-tailnet.ts.net.evil.example/",
        ] {
            assert!(!ok(u, s), "{u}");
        }
        assert!(!ok("https://mini.example-tailnet.ts.net/", None));
        assert!(!ok("http://mini.example-tailnet.ts.net/", Some("http://mini.example-tailnet.ts.net")));
    }

    #[test]
    fn server_page_before_the_first_read() {
        let server = "https://mini.example-tailnet.ts.net";
        let to = Url::parse("https://mini.example-tailnet.ts.net/").unwrap();
        // 읽어 둔 값이 아직 없을 때 서버 출처로의 이동: 앱 서버에 한 번 다시 물어 받는다
        let asked = std::cell::Cell::new(0);
        assert!(allows_server_page(&to, None, || { asked.set(asked.get() + 1); Some(server.into()) }));
        assert_eq!(asked.get(), 1);
        // 실제 가짜 앱 서버로: 읽어 둔 값 없음 → 다시 읽어 받음
        let port = fake_server("HTTP/1.1 200 OK\r\n\r\n{\"remote\":true,\"live\":true,\"checked\":true,\"url\":\"https://mini.example-tailnet.ts.net\",\"open\":false}");
        assert!(allows_server_page(&to, None, || read_server_page(port, None)));
        // 읽어 둔 값과 맞으면 묻지 않는다
        assert!(allows_server_page(&to, Some(server.into()), || panic!("asked again")));
        // 다시 물어도 서버가 아니면(바깥 https 링크) 아니다
        assert!(!allows_server_page(&Url::parse("https://arxiv.org/abs/1").unwrap(), Some(server.into()), || Some(server.into())));
        assert!(!allows_server_page(&to, None, || None));
        // https가 아니면 묻지도 않는다
        assert!(!allows_server_page(&Url::parse("http://mini.example-tailnet.ts.net/").unwrap(), None, || panic!("asked for http")));
    }

    #[test]
    fn app_files_only_on_the_default_port() {
        assert!(stays_inside(&Url::parse("http://tauri.localhost/index.html").unwrap(), 51234));
        for u in ["http://tauri.localhost:51234/", "http://tauri.localhost:8080/index.html", "https://tauri.localhost:9/"] {
            assert!(!stays_inside(&Url::parse(u).unwrap(), 51234), "{u}");
        }
    }

    /// 한 번만 답하는 가짜 앱 서버 (보낸 글을 그대로 쓰고 닫는다)
    fn fake_server(reply: &'static str) -> u16 {
        let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            if let Ok((mut s, _)) = l.accept() {
                // 요청을 끝까지 읽고 답한다 (덜 읽은 채 닫으면 연결이 끊김으로 끝난다)
                let (mut got, mut buf) = (Vec::new(), [0u8; 1024]);
                while !got.windows(4).any(|w| w == b"\r\n\r\n") {
                    match s.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => got.extend_from_slice(&buf[..n]),
                    }
                }
                let _ = s.write_all(reply.as_bytes());
                let _ = s.shutdown(std::net::Shutdown::Write);
            }
        });
        port
    }

    #[test]
    fn reads_the_server_page_from_the_app_server() {
        let ok = fake_server("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n\r\n{\"remote\":true,\"live\":true,\"checked\":true,\"url\":\"https://mini.example-tailnet.ts.net\",\"open\":false}");
        assert_eq!(read_server_page(ok, Some("k")).as_deref(), Some("https://mini.example-tailnet.ts.net"));
        // 200이 아님 (열쇠 없음 등)
        let denied = fake_server("HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\n\r\n{\"url\":\"https://mini.example-tailnet.ts.net\"}");
        assert_eq!(read_server_page(denied, None), None);
        // 잘린 답: 머리가 끝나지 않음, 글이 끝나지 않음
        let cut_head = fake_server("HTTP/1.1 200 OK\r\nContent-Type: application/js");
        assert_eq!(read_server_page(cut_head, None), None);
        let cut_body = fake_server("HTTP/1.1 200 OK\r\n\r\n{\"url\":\"https://mini.example-tai");
        assert_eq!(read_server_page(cut_body, None), None);
        // 서버 화면 주소가 없음 (서버가 없거나 이 컴퓨터가 서버)
        let none = fake_server("HTTP/1.1 200 OK\r\n\r\n{\"remote\":false,\"live\":false,\"checked\":true,\"open\":false}");
        assert_eq!(read_server_page(none, None), None);
        // 앱 서버가 없음
        assert_eq!(read_server_page(free_port().unwrap(), None), None);
    }

    #[test]
    fn reads_the_server_address_from_json() {
        let body = r#"{"server":{"machine":"mini","this":false},"remote":true,"live":true,"url":"https://mini.example-tailnet.ts.net","open":false}"#;
        assert_eq!(json_text(body, "url").as_deref(), Some("https://mini.example-tailnet.ts.net"));
        assert_eq!(json_text(r#"{"remote":false,"live":false}"#, "url"), None);
        assert_eq!(json_text(r#"{"url":"https://a\"b"}"#, "url"), None);
    }

    #[test]
    fn other_addresses_go_outside() {
        for u in ["https://arxiv.org/abs/1", "https://github.com/x", "http://127.0.0.1:5173/", "mailto:a@b.c", "file:///etc/passwd"] {
            assert!(!stays_inside(&Url::parse(u).unwrap(), 51234), "{u}");
        }
    }

    #[test]
    fn only_web_and_mail_addresses_open_outside() {
        for u in ["https://arxiv.org/abs/1?a=1&calc", "http://x.example/", "mailto:a@b.c"] {
            assert!(may_open_outside(&Url::parse(u).unwrap()), "{u}");
        }
        for u in ["file:///C:/Windows/System32/calc.exe", "ms-settings:", "javascript:alert(1)", "smb://host/share"] {
            assert!(!may_open_outside(&Url::parse(u).unwrap()), "{u}");
        }
    }

    #[test]
    fn service_key_is_only_48_hex_characters() {
        let k = "0123456789abcdef".repeat(3);
        assert_eq!(valid_key(&format!("{k}\n")).as_deref(), Some(k.as_str()));
        for bad in ["", "abc", &"g".repeat(48), &format!("{k}\r\nx-other: 1")] {
            assert_eq!(valid_key(bad), None, "{bad}");
        }
    }
}

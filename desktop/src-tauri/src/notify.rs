// 맥 알림 (12/25 결정 「대화가 나를 기다리는데 창을 보고 있지 않으면 맥 알림」, 12/25 검토로 고침).
// 화면(apps/web/src/osNotify.ts)은 알림 플러그인의 명령을 직접 부르지 않고 앱의 명령 둘만 부른다: notify_permission · notify_waiting.
// 전에는 플러그인 명령을 127.0.0.1의 그 포트 화면 전체에 열었다. 그러면 /api/ 아래 sandbox HTML(에이전트 시안, 피드백 그림)을
// 새 창으로 열었을 때 그 창도 IPC를 받아 가짜 맥 알림을 띄울 수 있었다(검토 Medium).
// 그래서 두 명령은 이 컴퓨터 앱 서버(http://127.0.0.1:그 포트)의 앱 화면(/ 또는 /index.html)에만 연다(capability).
// 새 창의 메시지도 main 창의 것으로 처리되어 명령 안에서는 main의 주소만 보이므로, 부른 문서의 주소를 가르는 것은 이 규칙이다(12/25 재검토).
// page_allowed는 main 창이 /api/ 파일로 직접 이동한 경우를 막는 겹 방어다.
// 글은 제목 80자 · 본문 200자로 자르고, 알림은 1초에 하나까지만 띄운다(그 사이에 온 것은 버린다).
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::ipc::CapabilityBuilder;
use tauri::{Manager, Runtime, Webview};
use tauri_plugin_notification::{NotificationExt, PermissionState};
use url::Url;

/// 제목 · 본문의 최대 글자 수 (넘으면 잘라 끝에 …)
pub const TITLE_MAX: usize = 80;
pub const BODY_MAX: usize = 200;
/// 알림 사이 최소 간격: 그 안에 온 알림은 띄우지 않는다
pub const NOTIFY_EVERY: Duration = Duration::from_secs(1);
static LAST_NOTICE: Mutex<Option<Instant>> = Mutex::new(None);

/// 앱의 명령 둘(permissions/notify.toml)을 이번 앱 서버의 화면에만 연다. 포트가 켤 때마다 바뀌어 설정 파일이 아니라 켤 때 더한다.
/// 경로를 `/{index.html}?`로 좁힌다: `/`만 쓰면 tauri-utils가 `*`로 바꿔 /api/ 아래도 맞는다
pub fn capability(port: u16) -> CapabilityBuilder {
    CapabilityBuilder::new("server-notify")
        .local(false)
        .window("main")
        .remote(format!("http://127.0.0.1:{port}/{{index.html}}?"))
        .permission("allow-notify-permission")
        .permission("allow-notify-waiting")
}

/// 맥 알림을 부를 수 있는 쪽인가: http://127.0.0.1:{port}의 앱 화면(/ 또는 /index.html, 화면 안 이동은 #)만.
/// localhost · 다른 포트 · https(다른 컴퓨터의 서버 화면) · /api/ 아래 파일 · 앱 안 파일(여는 중 쪽)은 아니다
pub fn page_allowed(url: &Url, port: u16) -> bool {
    url.scheme() == "http"
        && url.host_str() == Some("127.0.0.1")
        && url.port() == Some(port)
        && url.username().is_empty()
        && url.password().is_none()
        && matches!(url.path(), "/" | "/index.html")
}

/// 글을 max자까지 자른다 (넘으면 max-1자와 …). 줄바꿈 밖의 제어 문자는 뺀다
pub fn clamp(text: &str, max: usize) -> String {
    let clean: Vec<char> = text.chars().filter(|c| *c == '\n' || !c.is_control()).collect();
    if clean.len() <= max {
        return clean.into_iter().collect();
    }
    let mut s: String = clean[..max - 1].iter().collect();
    s.push('…');
    s
}

/// 지금 알림을 띄워도 되는가: 마지막 알림에서 NOTIFY_EVERY가 지났으면 예(그리고 지금을 기억한다)
pub fn take_turn(last: &mut Option<Instant>, now: Instant) -> bool {
    if last.is_some_and(|t| now.saturating_duration_since(t) < NOTIFY_EVERY) {
        return false;
    }
    *last = Some(now);
    true
}

fn check_caller<R: Runtime>(webview: &Webview<R>) -> Result<(), String> {
    let url = webview.url().map_err(|e| e.to_string())?;
    if page_allowed(&url, crate::server_port()) {
        Ok(())
    } else {
        Err("not allowed from this page".into())
    }
}

/// 알림 허락 상태: granted · denied · default. ask면 아직 묻지 않았을 때 묻는다 (맥 데스크톱은 플러그인이 늘 granted, 맥이 처음 띄울 때 스스로 묻는다)
#[tauri::command]
pub fn notify_permission<R: Runtime>(webview: Webview<R>, ask: bool) -> Result<&'static str, String> {
    check_caller(&webview)?;
    let n = webview.app_handle().notification();
    let state = if ask { n.request_permission() } else { n.permission_state() }.map_err(|e| e.to_string())?;
    Ok(match state {
        PermissionState::Granted => "granted",
        PermissionState::Denied => "denied",
        _ => "default",
    })
}

/// 맥 알림 하나를 띄운다. 간격 안이라 버렸으면 false
#[tauri::command]
pub fn notify_waiting<R: Runtime>(webview: Webview<R>, title: String, body: String, sound: bool) -> Result<bool, String> {
    check_caller(&webview)?;
    if !LAST_NOTICE.lock().map(|mut last| take_turn(&mut last, Instant::now())).unwrap_or(false) {
        return Ok(false);
    }
    let mut b = webview.app_handle().notification().builder().title(clamp(&title, TITLE_MAX)).body(clamp(&body, BODY_MAX));
    if sound {
        // 기본음의 이름: 맥은 NSUserNotificationDefaultSoundName, 윈도우는 Default (notify-rust)
        b = b.sound(if cfg!(target_os = "macos") { "NSUserNotificationDefaultSoundName" } else { "Default" });
    }
    b.show().map_err(|e| e.to_string())?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PORT: u16 = 51234;
    fn ok(u: &str) -> bool {
        page_allowed(&Url::parse(u).unwrap(), PORT)
    }

    #[test]
    fn only_the_app_page_of_this_server() {
        assert!(ok("http://127.0.0.1:51234/"));
        assert!(ok("http://127.0.0.1:51234/#/r/x"));
        assert!(ok("http://127.0.0.1:51234/index.html"));
        assert!(ok("http://127.0.0.1:51234/?k=1#/settings"));
    }

    #[test]
    fn rejects_other_ports_hosts_and_https() {
        for u in [
            "http://127.0.0.1:5174/",
            "http://localhost:51234/",
            "http://evil.example:51234/",
            "http://127.0.0.2:51234/",
            "https://127.0.0.1:51234/",
            "https://mac-studio.example.ts.net/",
            "http://u:p@127.0.0.1:51234/",
            "tauri://localhost/index.html",
            "http://tauri.localhost/index.html",
            "about:blank",
        ] {
            assert!(!ok(u), "{u}");
        }
    }

    #[test]
    fn rejects_files_under_api_and_other_paths() {
        for u in [
            "http://127.0.0.1:51234/api/agent-mockups/a/x.html",
            "http://127.0.0.1:51234/api/feedback/picture?f=x.html",
            "http://127.0.0.1:51234/api",
            "http://127.0.0.1:51234/__open?k=x",
            "http://127.0.0.1:51234/x.html",
        ] {
            assert!(!ok(u), "{u}");
        }
    }

    #[test]
    fn capability_opens_only_this_server() {
        let tauri::utils::acl::capability::CapabilityFile::Capability(c) = tauri::ipc::RuntimeCapability::build(capability(PORT)) else { panic!() };
        let json = format!("{c:?}");
        assert!(!json.contains("localhost") && json.contains("allow-notify-waiting") && !json.contains("notification:"));
        let pat: tauri::utils::acl::RemoteUrlPattern = format!("http://127.0.0.1:{PORT}/{{index.html}}?").parse().unwrap();
        assert!(json.contains("index.html"));
        let t = |u: &str| pat.test(&Url::parse(u).unwrap());
        for u in ["http://127.0.0.1:51234/", "http://127.0.0.1:51234/?k=1#/r/x", "http://127.0.0.1:51234/index.html"] {
            assert!(t(u), "{u}");
        }
        for u in [
            "http://127.0.0.1:51234/api/agent-mockups/a/x.html",
            "http://127.0.0.1:51234/api/feedback/picture?f=x.html",
            "http://127.0.0.1:51234//",
            "http://127.0.0.1:51234/index.html/x",
            "http://127.0.0.1:51234/x.html",
            "http://localhost:51234/",
            "http://127.0.0.1:5174/",
            "https://127.0.0.1:51234/",
        ] {
            assert!(!t(u), "{u}");
        }
    }

    #[test]
    fn clamps_title_and_body() {
        assert_eq!(clamp("대화 A", TITLE_MAX), "대화 A");
        let long = "가".repeat(300);
        let t = clamp(&long, TITLE_MAX);
        assert_eq!(t.chars().count(), TITLE_MAX);
        assert!(t.ends_with('…'));
        assert_eq!(clamp(&long, BODY_MAX).chars().count(), BODY_MAX);
        assert_eq!(clamp("a\u{7}b\nc", 10), "ab\nc");
    }

    #[test]
    fn at_most_one_notice_a_second() {
        let mut last = None;
        let t0 = Instant::now();
        assert!(take_turn(&mut last, t0));
        assert!(!take_turn(&mut last, t0 + Duration::from_millis(500)));
        assert!(take_turn(&mut last, t0 + NOTIFY_EVERY));
        assert!(!take_turn(&mut last, t0 + NOTIFY_EVERY));
    }
}

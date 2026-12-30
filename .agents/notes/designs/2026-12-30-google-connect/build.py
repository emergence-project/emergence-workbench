# Builds the mockup's screens. Run from the repo root: python3 .agents/notes/designs/2026-12-30-google-connect/build.py <css html>
import re,sys,json,os
D=os.path.dirname(os.path.abspath(__file__)); P=D+'/project/'
css=re.search(r'<style id="app-css">(.*?)</style>',open(sys.argv[1]).read(),re.S)[1]
open(P+'app.css','w').write(css)
src=open('apps/web/src/agentLogos.tsx').read()
def logo(k):
  d=re.search(r"['\"]?"+re.escape(k)+r"['\"]?: '(.*?)'",src[src.index('const PATHS'):])[1]
  c={'claude-code':'cc','codex':'cx','gemini':'gm'}.get(k,'cu'); b='16 16' if k[:2]=='x-' else '24 24'
  return f'<svg class="ag-logo {c}" viewBox="0 0 {b}" aria-hidden="true"><path fill-rule="evenodd" d="{d}"></path></svg>'
CL,CX,GM,AG=map(logo,['claude-code','codex','gemini','x-Antigravity'])
OK='<span class="g solved" aria-hidden="true"></span> '; NO='<span class="g blocked" aria-hidden="true"></span> '
btn=lambda t,x='':f'<button type="button" class="btn" {x}>{t}</button>'
CHECK='<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>'
def acct(l,name,sub,tag='',lim='',role='기본',act='',extra=''):
  t=f'<span class="tag">{tag}</span>' if tag else ''
  return f'<tbody><tr><td><span class="ag-name">{l}<b>{name}</b>{t}</span><span class="ag-cell-sub">{sub}</span></td><td>{lim}</td><td><span class="ag-cell-sub">{role}</span></td><td class="ag-manage"><span class="setup-acts ag-acts-base">{act}</span></td></tr>'+(f'<tr class="ag-extra"><td colspan="4">{extra}</td></tr>' if extra else '')+'</tbody>'
def table(rows,foot=''):
  return '<div class="ag-table-box"><table class="ag-table ag-accts"><thead><tr><th>계정</th><th>한도</th><th>역할</th><th class="ag-manage">관리</th></tr></thead>'+rows+(f'<tfoot><tr><td colspan="4">{foot}</td></tr></tfoot>' if foot else '')+'</table></div>'
def agents(rows,dev):
  r=''.join(f'<tr><td><span class="ag-name">{l}<b>{n}</b><span class="tag{" line" if t=="추가함" else ""}">{t}</span></span></td><td>{i}</td><td>{c}</td><td class="ag-manage">{m}</td></tr>' for l,n,t,i,c,m in rows)
  return f'<div class="ag-table-box"><table class="ag-table"><thead><tr><th>에이전트</th><th>설치</th><th>연결</th><th class="ag-manage">관리</th></tr></thead><tbody>{r}</tbody><tfoot><tr><td colspan="4">{btn("＋ "+dev+"에 에이전트 추가")}</td></tr></tfoot></table></div>'
def page(name,title,w,h,body,js='return {}',state='{}',extra=''):
  open(P+name,'w').write(f'''<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="./app.css">
</head>
<body>
<x-dc>
<helmet>
<style>
body{{margin:0}}
.demo .ac-pop-menu{{position:absolute;z-index:5}}
</style>
</helmet>
<div class="demo" style="width: {w}px; min-height: {h}px; box-sizing: border-box; padding: 40px; background: var(--bg); color: var(--text); font-family: var(--font-ui, inherit); position: relative">
{body}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
constructor(props) {{ super(props); this.state = {state} }}
renderVals() {{ {js} }}
}}
</script>
</body>
</html>
''')
acts=btn('로그아웃')+'<button type="button" class="a sm">다른 계정으로 ›</button>'
meter=lambda n,t:f'<span class="ag-cell-sub">{t} {n}%</span>'
AGNOTE='Google에서 한도를 읽지 못합니다'
here=table(acct(CL,'researcher','researcher@example.com · 기기 기본 로그인','Max',meter(32,'이번 주'),'기본',acts)
 +acct(CX,'researcher','researcher@example.com · 기기 기본 로그인','Plus',meter(18,'이번 주'),'기본',acts)
 +acct(AG,'Google','Antigravity로 연결됨 · 기기 기본 로그인','',f'<span class="ag-cell-sub">{AGNOTE}</span>','기본',btn('연결 확인')+'<button type="button" class="a sm">다른 계정으로 ›</button>'),
 '<span class="ag-foot">'+btn('＋ 이 컴퓨터에 계정 추가')+'<span class="muted">로그인 창이 이 컴퓨터에서 열립니다.</span></span>')
mini=table(acct(CL,'researcher','researcher@example.com · 기기 기본 로그인','Max',meter(32,'이번 주'),'기본','<span class="muted">그 기기에서</span>')
 +acct(CX,'researcher','researcher@example.com · 기기 기본 로그인','Plus',meter(18,'이번 주'),'기본','<span class="muted">그 기기에서</span>')
 +acct(AG,'Google',NO+'Mac mini에 Antigravity가 없습니다','','','',btn('다시 확인'),'<span class="muted">설치와 로그인은 Mac mini의 앱에서 「Google로 연결」을 누릅니다. 이 컴퓨터의 로그인은 Mac mini로 넘어가지 않습니다.</span>'),
 '<span class="ag-foot">'+btn('＋ Mac mini에 계정 추가')+'<span class="muted">그 기기가 로그인을 열고, 로그인 주소를 이 표에 보냅니다.</span></span>')
ins=lambda v:OK+f'설치됨<span class="muted"> {v}</span>'
DEL='<button type="button" class="btn">삭제</button>'
def rows(ag,oc):
  r=[(CL,'Claude','기본 제공',ins('2.1.358'),OK+'로그인됨',''),(CX,'Codex','기본 제공',ins('0.142.0'),OK+'로그인됨',''),
   (AG,'Antigravity','기본 제공',ins('1.6.4') if ag else NO+'Mac mini에 없음',OK+'연결됨' if ag else '—',''),
   (GM,'Gemini CLI','선택',ins('0.52.0') if ag else NO+'Mac mini에 없음',OK+'API 키' if ag else '—','')]
  return r+([(logo('x-OpenCode'),'OpenCode','추가함',ins('1.18.2'),OK+'연결됨',DEL)] if oc else [])
def block(dev,sub,acc,ag,k):
  return f'''<sc-if value="{{{{ {k} }}}}" hint-placeholder-val="{{{{ {'true' if ag else 'false'} }}}}"><div>
<p class="ag-dev-line"><span class="ag-device">{OK}<b>{dev}</b></span><span class="ag-cell-sub">{sub}</span></p>
<h3 class="set-h3">{dev}의 계정</h3>
<p class="set-desc" style="max-width: none">{dev}에 로그인한 계정입니다. 에이전트는 이 계정의 구독과 한도로 일합니다.</p>
{acc}
<h3 class="set-h3">{dev}의 에이전트</h3>
<p class="set-desc" style="max-width: none">{dev}에서 대화 · 단체방 · 검토를 하는 AI 프로그램입니다. 설치와 로그인을 마치면 고를 수 있습니다.</p>
{agents(rows(ag,ag),dev)}
</div></sc-if>'''
item=lambda n,k:f'<button type="button" role="menuitemradio" aria-checked="{{{{ {k} }}}}" class="ac-pop-item ag-pick-item" onClick="{{{{ pick_{k} }}}}"><span class="ac-pop-check"><sc-if value="{{{{ {k} }}}}" hint-placeholder-val="{{{{ true }}}}">{CHECK}</sc-if></span>{OK}<span class="ag-pick-name">{n}</span></button>'
main=f'''<div class="sec-head"><h2>에이전트 계정</h2></div>
<div class="ag-head"><h3 class="set-h3">기기</h3><span class="ac-pop"><button type="button" class="ac-pop-btn pill" aria-haspopup="menu" onClick="{{{{ toggle }}}}"><span class="ag-pick-now">{OK}<span class="ag-pick-name">{{{{ name }}}}</span> ▾</span></button>
<sc-if value="{{{{ open }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="menu popover ac-pop-menu wide" role="menu" style="top: 30px; right: 0">{item('이 컴퓨터','here')}{item('Mac mini','mini')}</div></sc-if></span></div>
<p class="set-desc" style="max-width: none">고른 기기의 계정과 에이전트가 아래에 보입니다. 설치와 로그인은 기기마다 따로 합니다.</p>
'''+block('이 컴퓨터','「이 컴퓨터」에서 도는 대화에 씁니다',here,True,'here')+block('Mac mini','서버 · 지금 대화가 도는 곳',mini,False,'mini')
page('Main.dc.html','설정: 에이전트 계정',776,1040,main,
 "const d = this.state.d; const pick = (k) => () => this.setState({ d: k, open: false }); return { here: d === 'here', mini: d === 'mini', name: d === 'here' ? '이 컴퓨터' : 'Mac mini', open: this.state.open, toggle: () => this.setState({ open: !this.state.open }), pick_here: pick('here'), pick_mini: pick('mini') }","{ d: 'here', open: false }")
# states of the Google row
lab=lambda t:f'<p class="set-desc" style="margin: 20px 0 6px; max-width: none"><b>{t}</b></p>'
one=lambda *a,**k:table(acct(AG,'Google',*a,**k))
states='<div class="sec-head"><h2>Google 줄의 상태</h2></div>'+lab('1. Antigravity가 없음')+one(NO+'이 컴퓨터에 Antigravity가 없습니다',role='',act=btn('Google로 연결'))\
 +lab('2. 설치했고 로그인 전')+one(NO+'Antigravity 1.6.4 · 로그인이 필요합니다',role='',act=btn('터미널에서 로그인'))\
 +lab('3. 연결됨 (설치된 것을 자동으로 찾아도 이 줄이 됨)')+one('Antigravity로 연결됨 · 기기 기본 로그인',lim=f'<span class="ag-cell-sub">{AGNOTE}</span>',act=btn('연결 확인')+'<button type="button" class="a sm">다른 계정으로 ›</button>')\
 +lab('4. 연결 실패')+one(NO+'연결하지 못했습니다 · 12/30 14:02',act=btn('연결 확인'),extra='<span class="error-text">Antigravity가 답하지 않았습니다. 터미널에서 agy를 열어 확인하세요.</span>')
page('GoogleRow.dc.html','Google 줄의 상태',776,810,states)
code=lambda c:f'<div><code class="setup-cmd">{c}</code></div>'
dlg=f'''<div class="dialog" style="width: 520px; max-height: none"><div class="dialog-head">Google로 연결</div><div class="dialog-body">
<p class="set-desc" style="max-width: none">이 컴퓨터에 설치하고 로그인합니다. Google 계정은 Antigravity(Google의 에이전트)로 씁니다.</p>
<div class="set-rows">
<div class="setup-row"><span class="g blocked"></span><div class="setup-main"><div class="set-name">1. Antigravity 설치</div><div class="setup-desc">Google의 설치 명령을 앱 안 터미널에 넣습니다. 확인하고 Enter를 누르세요.</div>{code('curl -fsSL https://antigravity.google/cli/install.sh | bash')}</div><div class="setup-act">{btn('터미널에 넣기')}</div></div>
<div class="setup-row"><span class="g none"></span><div class="setup-main"><div class="set-name">2. Google 로그인</div><div class="setup-desc">agy를 열고 「Google OAuth」를 고릅니다. 브라우저가 보여 준 코드를 터미널에 붙여 넣습니다.</div></div><div class="setup-act">{btn('터미널에서 로그인','disabled')}</div></div>
<div class="setup-row"><span class="g none"></span><div class="setup-main"><div class="set-name">3. 연결 확인</div><div class="setup-desc">로그인하면 앱이 확인하고 이 창을 닫습니다.</div></div><div class="setup-act">{btn('연결 확인','disabled')}</div></div>
</div>
<p class="set-desc" style="max-width: none">Gemini API 키를 쓰려면 이 창 대신 아래 「API 키」에 키를 넣습니다. 그러면 새 대화에서 Gemini CLI를 고를 수 있습니다.</p>
</div><div class="dialog-foot">{btn('닫기')}</div></div>'''
page('Connect.dc.html','Google로 연결 창',776,670,dlg)
# model menu
def ch(l,n,on=False,why=''):
  return f'<button type="button" role="menuitemradio" aria-checked="{"true" if on else "false"}" class="{"on" if on else ""}"><span class="ac-pop-check">{CHECK if on else ""}</span><span class="ag-chip" style="display: inline-flex; gap: 4px; align-items: center">{l}{n}</span>'+(f'<span class="ac-key mp-why">{why}</span>' if why else '')+'</button>'
m=lambda n,on=False:f'<button type="button" role="menuitemradio" aria-checked="{"true" if on else "false"}" class="{"on" if on else ""}"><span class="ac-pop-check">{CHECK if on else ""}</span>{n}</button>'
def menu(ags,foot=''):
  return f'<div class="menu popover ac-pop-menu" role="menu" style="position: static"><div class="mp-cols"><div><div class="ac-pop-h">에이전트</div>{ags}</div><div><div class="ac-pop-h">모델</div>{m("Gemini Neon",True)}{m("Gemini Carbon")}</div><div><div class="ac-pop-h">노력</div><div class="muted ac-pop-note">이 모델은 노력을 고르지 않습니다</div></div></div><div class="mp-foot"><span class="sp"></span>{foot}</div></div>'
cap=lambda t,s:f'<p style="margin: 24px 0 8px; font-size: var(--fs-sm)"><b>{t}</b><span class="ag-cell-sub">{s}</span></p>'
base=ch(CL,'Claude')+ch(CX,'Codex')
pick='<div class="sec-head"><h2>새 대화의 에이전트 고르기</h2></div>'\
 +cap('이 컴퓨터 · Gemini API 키 없음','Gemini CLI는 보이지 않습니다.')+menu(base+ch(AG,'Antigravity',True))\
 +cap('이 컴퓨터 · Gemini API 키 있음','Gemini CLI가 Antigravity 아래에 보입니다.')+menu(base+ch(AG,'Antigravity',True)+ch(GM,'Gemini CLI'))\
 +cap('서버(Mac mini) · 고른 Antigravity가 그 기기에 없음','다른 에이전트로 바꾸지 않고 까닭을 보입니다.')+menu(base+ch(AG,'Antigravity',True,'설치 안 됨'),'<span class="mp-why">Antigravity 설치 안 됨 · Mac mini</span>')
page('NewChat.dc.html','새 대화의 에이전트 고르기',776,1070,pick)
B={'Main.dc.html':(0,0,776,1040,'설정: 에이전트 계정 (기기를 눌러 바꿔 보세요)'),'GoogleRow.dc.html':(856,0,776,810,'Google 줄의 상태'),'Connect.dc.html':(1712,0,776,670,'Google로 연결 창'),'NewChat.dc.html':(2568,0,776,1070,'새 대화의 에이전트 고르기')}
json.dump({"v":3,"createdOnFiles":{"v":1,"at":"2026-12-30T05:22:00Z"},"title":"Google 연결과 에이전트 고르기 시안","launch":{"view":"canvas"},"pages":[],"boards":{k:dict(x=v[0],y=v[1],w=v[2],h=v[3],title=v[4],**({'is_interactive':True} if k[0]=='M' else {})) for k,v in B.items()},"order":list(B),"notes":{},"designSystems":[]},open(P+'canvas.json','w'),ensure_ascii=False,indent=1)

{
const $=(s,r=document)=>r.querySelector(s),h=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const ph=matchMedia('(max-width:600px)').matches,root=$(ph?'#phone':'#desk')
// ---------- 예시 문제: 템플릿마다 하나 ----------
const STEP=['요구사항 분석','설계','구현','시험','유지보수']
const FIG=`<svg viewBox="0 0 460 172" role="img" aria-label="다섯 상자가 왼쪽 위에서 오른쪽 아래로 이어진 그림"><g fill="none" stroke="currentColor" stroke-width="1.5">${STEP.map((_,i)=>`<rect x="${6+i*84}" y="${4+i*32}" width="104" height="26" rx="5" fill="var(--bg)"/>${i<4?`<path d="M${110+i*84} ${17+i*32}h${i<4?14:0}v${16}m-4-5l4 5 4-5"/>`:''}`).join('')}</g><g font-size="12" fill="currentColor" text-anchor="middle">${STEP.map((x,i)=>`<text x="${58+i*84}" y="${21+i*32}">${x}</text>`).join('')}</g></svg>`
const P=[
 {k:'pick',q:'그림처럼 진행하는 개발 모형은 무엇인가요?',fig:FIG,c:['나선형 모형','폭포수 모형','애자일 모형','프로토타입 모형'],a:1,w:'1과목 5장',n:'소프트웨어 생명주기',
  y:'한 단계를 마친 뒤 다음 단계로 내려가고 되돌아가는 화살표가 없습니다. 폭포수 모형입니다.',hint:'화살표가 되돌아오는 곳이 있는지 보세요.',bad:['나선형이라면 화살표가 어떤 모양이어야 할까요?','','애자일이라면 그림에서 무엇이 되풀이되어야 할까요?','시제품을 고객에게 보이는 단계가 그림에 있나요?'],wrong:0},
 {k:'many',q:'비기능 요구사항을 모두 고르세요.',c:['응답 시간은 2초 안이다','회원이 글을 쓴다','하루 24시간 쓸 수 있다','관리자가 글을 지운다'],a:[0,2],w:'1과목 1장',n:'요구사항',y:'비기능 요구사항은 얼마나 빠르고 안정된지처럼 성질을 정합니다. 글을 쓰고 지우는 것은 시스템이 하는 일이므로 기능 요구사항입니다.',hint:'「무엇을 하는가」와 「얼마나 잘하는가」를 나눠 보세요.',bad:['회원이 글을 쓰는 것은 시스템이 하는 일인가요, 갖춰야 할 성질인가요?'],wrong:[0,1]},
 {k:'ox',q:'결합도는 높을수록 좋은 설계이다.',a:1,w:'1과목 3장',n:'결합도와 응집도',y:'결합도가 높으면 한 모듈을 고칠 때 다른 모듈도 함께 고쳐야 합니다. 결합도는 낮게, 응집도는 높게 둡니다.',hint:'한 모듈을 고칠 때 다른 모듈에 무슨 일이 생기는지 떠올려 보세요.',bad:['결합도가 높은 두 모듈에서 하나를 고치면 다른 쪽은 어떻게 될까요?'],wrong:0},
 {k:'blank',q:'학과마다 학생 수를 셉니다. 빈칸에 들어갈 말은 무엇인가요?',pre:['SELECT dept, COUNT(*)\nFROM student\n',' dept;'],a:'GROUP BY',w:'2과목 1장',n:'SQL 집계',y:'GROUP BY는 같은 값을 가진 행을 묶고, COUNT(*)는 묶음마다 행을 셉니다.',hint:'행을 「늘어놓는」 말과 「묶는」 말은 다릅니다.',bad:['ORDER BY를 쓰면 행의 수가 줄어들까요, 차례만 바뀔까요?'],wrong:'ORDER BY'},
 {k:'order',q:'폭포수 모형의 단계를 차례대로 눌러 주세요.',c:['구현','요구사항 분석','유지보수','설계','시험'],a:[1,3,0,4,2],w:'1과목 5장',n:'소프트웨어 생명주기',y:'무엇을 만들지 정하고(분석), 어떻게 만들지 정하고(설계), 만들고(구현), 확인하고(시험), 쓰면서 고칩니다(유지보수).',hint:'코드를 쓰기 전에 끝나 있어야 하는 것 둘을 먼저 찾아보세요.',bad:['설계를 먼저 하면, 무엇을 설계해야 하는지는 어디에서 알 수 있을까요?'],wrong:[3,1,0,4,2]},
 {k:'own',q:'결합도를 낮추면 왜 유지보수가 쉬워지나요?',a:'모듈 사이의 의존이 줄어, 한 모듈을 고쳐도 다른 모듈을 함께 고칠 일이 적다.',w:'1과목 3장',n:'결합도와 응집도',y:'',hint:'「고칠 때 함께 고쳐야 하는 곳」이라는 말을 넣어 보세요.',bad:['고친 모듈 말고 또 어디를 봐야 하는지가 답에 들어 있나요?'],wrong:'모듈이 작아져서 읽기 쉽다.'}]
const KIND={pick:'고르기',many:'여러 개 고르기',ox:'O/X',blank:'빈칸',order:'순서',own:'짧은 답'},OX=[['O','맞다'],['X','틀리다']]
// 틀린 뒤의 대화(제인 스트리트 socratic-tutor의 방식): 더 좁은 질문 둘 → 설명 → 다른 각도로 한 번 더. u는 사용자의 답 예시
const TALK=[
 {n2:'그림에서 화살표가 위로 되돌아가는 곳이 하나라도 있나요?',re:'그러면 이 모형에서 시험하다가 설계의 잘못을 찾으면 무엇이 곤란할까요?',ok:'앞 단계로 돌아가는 길이 없어 고치는 비용이 커집니다. 폭포수 모형의 가장 큰 약점입니다.',u:['빙글빙글 도는 모양이요','아니요, 다 아래로만 가요','설계부터 다시 해야 해요']},
 {n2:'「2초 안」은 하는 일인가요, 얼마나 잘하는지인가요?',re:'그러면 「비밀번호를 암호화해 저장한다」는 어느 쪽일까요?',ok:'비기능 요구사항입니다. 보안이라는 성질을 정합니다.',u:['하는 일이요','얼마나 잘하는지요','비기능이요']},
 {n2:'둘을 함께 고쳐야 한다면 고치는 일은 쉬워진 것인가요, 어려워진 것인가요?',re:'그러면 한 모듈 안의 기능들이 서로 밀접한 것은 좋을까요, 나쁠까요?',ok:'좋습니다. 그것이 응집도이고, 응집도는 높을수록 좋습니다.',u:['같이 바뀌나요?','어려워진 거요','좋은 것 같아요']},
 {n2:'학과가 셋이면 결과는 몇 줄이어야 할까요?',re:'그러면 학생이 10명 이상인 학과만 남기려면 무엇을 더 써야 할까요?',ok:'묶은 뒤에 거르는 HAVING을 씁니다. WHERE는 묶기 전에 거릅니다.',u:['차례만 바뀌어요','세 줄이요','HAVING이요']},
 {n2:'「무엇을 만들지」와 「어떻게 만들지」 가운데 어느 쪽을 먼저 알아야 할까요?',re:'그러면 사용하다가 찾은 오류를 고치는 일은 어느 단계인가요?',ok:'유지보수입니다. 시험은 내놓기 전에 확인하는 단계입니다.',u:['고객에게 물어봐요','무엇을 만들지요','유지보수요']},
 {n2:'한 모듈만 고치고 끝낼 수 있으려면 다른 모듈과 어떤 사이여야 할까요?',re:'그러면 두 모듈이 전역 변수 하나를 함께 쓰면 결합도는 어떻게 될까요?',ok:'높아집니다. 그 변수를 고치면 두 모듈을 모두 살펴야 합니다.',u:['음, 안 들어 있어요','서로 덜 기대는 사이요','높아져요']}]
// ---------- 상태 ----------
let i=0,mine,draft,done,right,shown,res,log,tries,told,retest,open=false,scene='ask',look='ds',out=false,big=false
const reset=()=>{mine=null;draft=['order','many'].includes(P[i]?.k)?[]:'';done=false;right=null;shown=true;tries=0;told=retest=false}
const start=k=>{i=k;res=P.map((_,n)=>n<k?n!=1:undefined);log=[];reset()}
const same=(a,b)=>String(a).replace(/\s+/g,' ').trim().toUpperCase()==String(b).toUpperCase()
const label=v=>{const p=P[i];return p.k=='pick'?p.c[v]:p.k=='ox'?OX[v][0]:p.k=='many'?v.map(x=>p.c[x]).join(', '):p.k=='order'?'내가 놓은 차례':v}
const answer=v=>{const p=P[i];mine=v;done=true;if(p.k=='own')return
 right=p.k=='order'||p.k=='many'?v.join()==p.a.join():p.k=='blank'?same(v,p.a):v==p.a;res[i]=right
 if(!right){shown=false;log.push({who:'ev',t:`「${label(v)}」 · 틀림`},{who:'a',t:p.bad[p.k=='pick'?v:0]})}}
const rate=ok=>{right=ok;res[i]=ok;if(!ok){log.push({who:'ev',t:'「짧은 답」 · 틀림으로 고름'},{who:'a',t:P[i].bad[0]})}}
const say=t=>log.push({who:'a',t}),asking=()=>done&&right===false&&!told
const tell=lead=>{const p=P[i];told=retest=true;shown=true;say(lead+(p.y||p.a));say(TALK[i].re)}
const user=t=>{const p=P[i];log.push({who:'me',t});if(!p)return say('「결합도와 응집도」 노트에 넣을 글을 제안했습니다.')
 if(!done)return say(t=='개념 다시 보기'?`「${p.n}」 노트에서 이 문제에 필요한 곳만 짚겠습니다. ${p.hint}`:p.hint)
 if(t=='더 쉬운 문제'||t=='더 어려운 문제')return say(`다음에는 ${t}를 내겠습니다.`)
 if(asking()){if(t=='그냥 알려줘')return tell('');return ++tries<2?say(TALK[i].n2):tell('여기까지 오셨으니 정리하겠습니다. ')}
 if(retest){retest=false;return say(TALK[i].ok)}
 say(p.y||p.a)}
const next=()=>{i++;reset();if(i>=P.length)scene='end'}
// ---------- 그리기 ----------
const mt=t=>`<div class="memo-text"><p>${h(t)}</p></div>`,mark=ok=>ok?'✓ 정답':'✕ 내 답'
const chip=n=>`<button class="doc-chip link-chip lc-research">${h(n)}</button>`
const opts=p=>{const two=p.k=='ox',c=two?OX:p.c;return `<div class="pq-opts${two?' two':''}">${c.map((x,n)=>{const ok=done&&n==p.a&&shown,no=done&&n==mine&&!right
 const inner=two?`<span class="pq-ox" aria-hidden="true">${x[0]}</span><span>${x[1]}</span>`:`<b class="pq-key">${n+1}</b><span>${h(x)}</span>`
 return done?`<div class="pq-opt ${ok?'ok':no?'no':'dim'}">${inner}${ok||no?`<em>${ok&&n==mine?'✓ 맞음':mark(ok)}</em>`:''}</div>`:`<button class="pq-opt" data-a="${n}">${inner}</button>`}).join('')}</div>`}
const blank=p=>`<div class="pq-fig"><pre>${h(p.pre[0])}${done?`<span class="pq-blank ${right?'ok':'no'}">${h(mine)}</span>${!right&&shown?` <span class="pq-blank ok">${p.a}</span>`:''}`:`<input class="pq-blank" id="blank" aria-label="빈칸" autocomplete="off" value="${h(draft)}">`}${h(p.pre[1])}</pre></div>`
const order=p=>{const list=done&&shown?p.a:null;if(done)return `<div class="pq-opts">${(list??mine).map((v,n)=>{const ok=mine[n]==p.a[n];return `<div class="pq-opt ${shown?ok?'ok':'no':''}"><b class="pq-key">${n+1}</b><span>${p.c[v]}</span>${shown&&!ok?`<em>내 답은 ${mine.indexOf(v)+1}번째</em>`:shown?'<em>✓</em>':''}</div>`}).join('')}</div>`
 return `<div class="pq-opts">${p.c.map((x,n)=>{const at=draft.indexOf(n);return `<button class="pq-opt" data-o="${n}" aria-pressed="${at>=0}"><b class="pq-key${at<0?' empty':''}">${at<0?'':at+1}</b><span>${x}</span></button>`}).join('')}</div>`}
const own=p=>done?`<div class="pq-pair"><div><small>내 답</small>${h(mine)}</div><div><small>모범 답</small>${h(p.a)}</div></div>`:`<textarea class="pq-own" id="own" aria-label="내 답" placeholder="한두 문장으로 적어 주세요">${h(draft)}</textarea>`
const foot=p=>{const b=(t,a,pri=true,dis=false)=>`<button class="btn${pri?' primary':''}" data-go="${a}"${dis?' disabled':''}>${t}</button>`,nx=b(i+1==P.length?'마치기':'다음','next')
 if(!done)return `<div class="pq-foot"><span>${{pick:'답을 누르면 바로 채점합니다.',ox:'답을 누르면 바로 채점합니다.',blank:'띄어쓰기와 대소문자는 가리지 않습니다.',order:'다시 누르면 번호가 빠집니다.',own:'모범 답을 보고 사용자가 채점합니다.'}[p.k]}</span>${p.k=='pick'||p.k=='ox'?'':b(p.k=='own'?'모범 답 보기':'확인','check',true,p.k=='order'?draft.length<p.c.length:!draft.trim())}</div>`
 if(right==null)return `<div class="pq-foot"><span>모범 답과 견주어 보세요.</span>${b('틀림','bad',false)}${b('맞음','good',false)}</div>`
 if(!right&&!shown)return `<div class="pq-foot no" role="status"><span><strong>✕ 틀렸습니다</strong>대화에서 까닭을 먼저 찾아보세요.</span>${p.k=='blank'?b('맞은 것으로','good',false):''}${b('풀이 보기','show',false)}</div>`
 return `<div class="pq-foot ${right?'ok':'no'}" role="status"><span><strong>${right?'✓ 맞혔습니다':'✕ 틀렸습니다'}</strong>내일 다시 나옵니다.</span>${nx}</div>`}
const prog=()=>`<ol class="pq-prog" aria-label="문제 차례">${P.map((_,n)=>`<li class="${n==i?'on':''} ${res[n]===true?'ok':res[n]===false?'no':''}" title="${n+1}번${res[n]===true?' 맞음':res[n]===false?' 틀림':''}"></li>`).join('')}</ol>`
const top=()=>`<div class="pq-top"><div><span class="pq-crumb">정보처리기사 필기 · 문제와 복습</span><b>${i<P.length?`${ph?'':'생명주기와 설계 확인 문제 · '}${i+1}/${P.length}`:'생명주기와 설계 확인 문제'}</b></div>${i<P.length?'<button class="btn sm" data-scene="end">그만하기</button>':''}</div>`
const row=(p,n,ok)=>`<div class="pq-opt ${ok?'plain ok':'no'}" ${ok?'style="box-shadow:none"':''}><b class="pq-key">${ok?'✓':'✕'}</b><span>${h(p.q)}<small>${KIND[p.k]} · ${p.w}</small></span><small>내일</small></div>`
const stage=()=>{const p=P[i];if(!p){const bad=P.filter((_,n)=>!res[n]),good=P.filter((_,n)=>res[n])
 return `<div class="pq">${top()}${prog()}<div class="pq-mid"><div class="pq-in pq-end"><div class="pq-score"><b>${good.length}</b><span>/ ${P.length} 맞음</span></div>${bad.length?`<h4>다시 볼 것 ${bad.length}</h4>${bad.map((x,n)=>row(x,n,false)).join('')}`:''}<h4>맞힌 것 ${good.length}</h4>${good.map((x,n)=>row(x,n,true)).join('')}</div></div><div class="pq-foot end"><span>틀린 것과 처음 푼 것은 내일 복습에 나옵니다.</span><button class="btn" data-scene="ask">문제와 복습으로</button>${bad.length?'<button class="btn primary" data-go="again">틀린 것 다시 풀기</button>':''}</div></div>`}
 const why=done&&shown&&right!=null&&p.y?`<div class="pq-why"><small>풀이</small><p>${h(p.y)}</p>${chip(p.n)}</div>`:''
 return `<div class="pq">${top()}${prog()}<div class="pq-mid"><div class="pq-in"><div class="pq-kind"><span class="tag plain">${KIND[p.k]}</span><span>${p.w}</span></div><h3 class="pq-q">${h(p.q)}</h3>${p.fig?`<figure class="pq-fig">${p.fig}</figure>`:''}${{pick:opts,many:dsMany,ox:opts,blank,order,own}[p.k](p)}${why}</div></div>${foot(p)}</div>`}
// ---------- 규칙에 맞춘 모양: 같은 상태를 앱의 부품으로 그린다 ----------
const tag=(t,c='')=>`<span class="tag ${c}">${t}</span>`,dot=ok=>ok?'<span class="g solved" role="img" aria-label="맞음"></span>':'<span class="turn-dot" role="img" aria-label="틀림"></span>'
const dsOpts=p=>`<div class="kcard-opts ds-opts">${(p.k=='ox'?OX.map(x=>x[1]):p.c).map((x,n)=>{const key=p.k=='ox'?OX[n][0]:n+1,mono=p.k=='ox'?'':'mono'
 if(!done)return `<button class="ac-choice" data-a="${n}"><b class="${mono}">${key}</b><span>${h(x)}</span></button>`
 const mineIt=n==mine,ans=n==p.a&&shown;return `<div class="ac-choice ${mineIt?'on':ans?'':'dim'}"><b class="${mono}">${key}</b><span>${h(x)}</span>${mineIt?tag('내 답','line'):''}${ans?tag('정답','strong'):''}</div>`}).join('')}</div>`
const dsMany=p=>`<div class="kcard-opts ds-opts">${p.c.map((x,n)=>{const on=(done?mine:draft).includes(n),ans=done&&shown&&p.a.includes(n);return done?`<div class="ac-choice ${on?'on':ans?'':'dim'}"><b class="mono">${n+1}</b><span>${h(x)}</span>${on?tag('내 답','line'):''}${ans?tag('정답','strong'):''}</div>`:`<button class="ac-choice${on?' on':''}" data-o="${n}" aria-pressed="${on}"><b class="mono">${n+1}</b><span>${h(x)}</span><i class="ds-no">${on?'✓':''}</i></button>`}).join('')}</div>`
const dsOrder=p=>`<div class="kcard-opts ds-opts">${done?(shown?p.a:mine).map((v,n)=>`<div class="ac-choice"><b class="mono">${n+1}</b><span>${p.c[v]}</span>${shown&&mine[n]!=v?tag(`내 답은 ${mine.indexOf(v)+1}번째`):''}</div>`).join(''):p.c.map((x,n)=>{const at=draft.indexOf(n);return `<button class="ac-choice${at<0?'':' on'}" data-o="${n}" aria-pressed="${at>=0}"><b class="mono">${at<0?'<i class="ds-no"></i>':at+1}</b><span>${x}</span></button>`}).join('')}</div>`
const dsBlank=p=>`<div class="ds-fig"><pre>${h(p.pre[0])}${done?`<b>${h(mine)}</b> ${tag('내 답')}${!right&&shown?` <b>${p.a}</b> ${tag('정답','strong')}`:''}`:`<input class="ds-blank" id="blank" aria-label="빈칸" autocomplete="off" value="${h(draft)}">`}${h(p.pre[1])}</pre></div>`
const dsOwn=p=>done?`<div class="ds-said">${tag('내 답')}<span>${h(mine)}</span></div><div class="ds-said">${tag('모범 답','strong')}<span>${h(p.a)}</span></div>`:`<textarea class="ds-own" id="own" aria-label="내 답" placeholder="한두 문장으로 적어 주세요">${h(draft)}</textarea>`
const band=(t,n,b)=>`<div class="decide-bar"><div class="decide-in"><div class="decide-say"><b>${t}</b>${n?`<span>${n}</span>`:''}</div><div class="decide-acts">${b}</div></div></div>`
const dsFoot=p=>{const b=(t,a,pri,dis)=>`<button class="btn${pri?' primary':''}" data-go="${a}"${dis?' disabled':''}>${t}</button>`
 if(!done)return p.k=='pick'||p.k=='ox'?'':band(p.k=='many'?`${draft.length}개 고름`:p.k=='order'?`${draft.length}/${p.c.length} 놓음`:p.k=='own'?'모범 답과 견주어 채점합니다':'빈칸을 채워 주세요',p.k=='many'?'맞는 것을 모두 고릅니다.':p.k=='order'?'다시 누르면 번호가 빠집니다.':p.k=='blank'?'띄어쓰기와 대소문자는 가리지 않습니다.':'',b(p.k=='own'?'모범 답 보기':'확인','check',true,p.k=='many'?!draft.length:p.k=='order'?draft.length<p.c.length:!draft.trim()))
 if(right==null)return band('모범 답과 견주어 보세요','',b('틀림','bad')+b('맞음','good'))
 if(!right&&!shown)return band(dot(false)+'틀렸습니다','대화에서 까닭을 먼저 찾아보세요.',(p.k=='blank'?b('맞은 것으로','good'):'')+b('풀이 보기','show'))
 return band(dot(right)+(right?'맞혔습니다':'틀렸습니다'),'내일 다시 나옵니다.',b(i+1==P.length?'마치기':'다음','next',true))}
// 머리줄은 앱의 PaneHead: 뒤로 단추와 이름, 오른쪽에 진도. 폰은 위의 폰 머리줄이 뒤로를 맡는다
const BACK='<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"></path></svg>'
// 문제가 많을 때(20개): 칸을 나누지 않고 이어진 막대로 그린다. 시안에서는 다섯 문제를 12~16번째로 본다
const at=()=>P[i]?i+11:20
const dsHead=()=>{const bar=`<div class="st-steps-row">${big?`<span class="st-bar" role="progressbar" aria-valuemin="0" aria-valuemax="20" aria-valuenow="${at()}"><i style="width:${at()*5}%"></i></span>`:`<span class="st-steps">${P.map((_,n)=>`<i class="${res[n]!=null&&n!=i?'done':n==i?'cur':''}"></i>`).join('')}</span>`}<span>${big?at():Math.min(i+1,P.length)}/${big?20:P.length}</span></div>`
 return ph?`<div class="ds-h">${bar}</div>`:`<div class="pane-head ds-h"><button class="icon-btn" data-list aria-label="문제와 복습으로" title="문제와 복습으로">${BACK}</button><button class="a inherit crumb" data-list>정보처리기사 필기 · <b>문제와 복습</b></button><span class="sp"></span>${bar}</div>`}
const dsList=()=>`<div class="ds ds-page">${ph?'':'<div class="pane-head ds-h"><span class="crumb">정보처리기사 필기 · <b>문제와 복습</b></span></div>'}<div class="ds-scroll"><div class="ds-in"><div class="st-view-h"><div><h2 class="ds-q">생명주기와 설계 확인 문제</h2><p>${P.length}개 가운데 ${res.filter(x=>x!=null).length}개를 풀었습니다. 푼 것은 저장되었습니다.</p></div><span><button class="btn primary" data-resume>이어서 풀기</button></span></div><div>${P.map((p,n)=>res[n]==null?`<div class="st-q-row"><span class="st-ref-name"><span>${h(p.q)}</span><small>${KIND[p.k]} · ${p.w}</small></span><span class="ds-res">안 풂</span></div>`:dsRow(p,res[n])).join('')}</div></div></div></div>`
const dsRow=(p,ok)=>`<div class="st-q-row"><span class="st-ref-name"><span>${h(p.q)}</span><small>${KIND[p.k]} · ${p.w}</small></span><span class="ds-res">${dot(ok)}${ok?'맞음':'틀림'} · 내일</span></div>`
const dsStage=()=>{if(out)return dsList();const p=P[i];if(!p){const bad=P.filter((_,n)=>!res[n]),good=P.filter((_,n)=>res[n])
 return `<div class="ds ds-page">${dsHead()}<div class="ds-scroll"><div class="ds-in"><h3 class="ds-q">${P.length}개 가운데 ${good.length}개를 맞혔습니다</h3>${bad.length?`<div><span class="t-group">다시 볼 것 ${bad.length}</span>${bad.map(x=>dsRow(x,false)).join('')}</div>`:''}<div><span class="t-group">맞힌 것 ${good.length}</span>${good.map(x=>dsRow(x,true)).join('')}</div></div></div>${band('내일 복습에 나옵니다','틀린 것과 처음 푼 것입니다.',`<button class="btn" data-list>문제와 복습으로</button>${bad.length?'<button class="btn primary" data-go="again">틀린 것 다시 풀기</button>':''}`)}</div>`}
 const why=done&&shown&&right!=null&&p.y?`<div class="ds-why"><p>${h(p.y)}</p>${chip(p.n)}</div>`:''
 return `<div class="ds ds-page">${dsHead()}<div class="ds-scroll"><div class="ds-in"><article class="kcard"><div class="kcard-top">${tag(KIND[p.k])}<span class="t-meta">${p.w}</span></div><div class="kcard-body"><h3 class="ds-q">${h(p.q)}</h3>${p.fig?`<figure class="ds-fig">${p.fig}</figure>`:''}${{pick:dsOpts,many:dsMany,ox:dsOpts,blank:dsBlank,order:dsOrder,own:dsOwn}[p.k](p)}${why}</div></article></div></div>${dsFoot(p)}</div>`}
const view=()=>look=='ds'?dsStage():stage()
const talk=()=>log.length?log.map(m=>m.who=='ev'?`<li class="mk-ev"><span>${h(m.t)}</span></li>`:m.who=='me'?`<li class="ac-me">${mt(m.t)}</li>`:`<li class="ac-answer"><div class="ac-bubble">${mt(m.t)}</div></li>`).join(''):'<li class="mk-idle">막히면 물어보세요.<br>답하기 전에는 정답을 말하지 않습니다.</li>'
const quick=()=>!P[i]?['노트에 적기']:!done?['힌트','개념 다시 보기']:asking()?['더 쉽게','그냥 알려줘']:['더 쉬운 문제','더 어려운 문제']
const qs=()=>`<div class="mk-quick">${quick().map(t=>`<button class="btn sm" data-say="${t}">${t}</button>`).join('')}</div>`
const bar=()=>{const g=(t,l,v,a)=>`<span class="mk-g">${t}</span>${l.map(([k,n])=>`<button class="mk-b${v==k?' on':''}" data-${a}="${k}">${n}</button>`).join('')}`
 return g('모양',[['ds','규칙에 맞춘 것'],['old','앞 시안']],look,'look')+g('문제 수',[['5','6개'],['20','20개']],big?'20':'5','num')+g('템플릿',P.map((p,n)=>[n,KIND[p.k]]),i,'tpl')+g('장면',[['ask','풀기 전'],['good','맞힌 뒤'],['bad','틀린 뒤'],['talk','되묻기'],['end','마친 뒤']],scene,'scene')}
if(!ph){$('.ac-panel .ac-composer',root).insertAdjacentHTML('beforebegin','<div id="qs"></div>');const ti=$('.ac-panel .ac-title',root);if(ti)ti.textContent='문제 풀기';const k=$('.ac-tile-kind',root);if(k)k.textContent='지금 푸는 문제'
 $('.st-topic-page',root).innerHTML=''}
else{$('.ph-bar-name',root).textContent='문제 풀기';$('main',root).innerHTML='<div class="mk-ph"></div>';root.querySelectorAll('.ph-tab').forEach(t=>t.classList.toggle('on',t.dataset.uiItem=='study'))}
const draw=()=>{$('.sandbox-bar',root).innerHTML=bar()
 if(ph){const last=log.at(-1);$('.mk-ph',root).innerHTML=(open?'':view())+`<section class="mk-dock${open?' open':''}" ${open?'style="flex:1;height:auto"':''} aria-label="옆의 대화"><button class="mk-last" data-open aria-expanded="${open}"><span>${open?'<b>대화</b>':h(last?.t??'막히면 물어보세요.')}</span><b aria-hidden="true">${open?'⌄':'⌃'}</b></button>${open?`<ol class="ac-items">${talk()}</ol>${qs()}<form class="mk-say"><input id="say" aria-label="대화에 쓰기" placeholder="이어서 쓰기"><button class="ac-send" aria-label="보내기">↑</button></form>`:''}</section>`}
 else{const s=$('.st-topic-page',root);s.style.cssText='padding:0;display:block;height:100%';s.innerHTML=view();$('[data-ui="대화 줄들"]',root).innerHTML=talk();$('#qs').innerHTML=qs();const n=$('.ac-tile-name',root),t=n?.closest('.ac-tile');if(n){t.parentElement.style.display=P[i]?'':'none';n.textContent=P[i]?`${i+1}. ${P[i].q}`:''}}
 const o=$('[data-ui="대화 줄들"]',root)??$('.mk-dock .ac-items',root);if(o)o.scrollTop=o.scrollHeight}
const show=s=>{scene=s;open=out=false;if(s=='end'){start(0);res=[true,true,false,true,true,false];log=[{who:'ev',t:'6문제를 마쳤습니다'},{who:'a',t:'틀린 두 문제가 모두 결합도를 묻습니다. 「결합도와 응집도」 노트에 오늘 헷갈린 차이를 적어 둘까요?'}];i=P.length;return}
 start(i<P.length?i:0);const p=P[i];if(s=='good'){answer(p.k=='own'?p.a:p.a);if(p.k=='own')rate(true)}if(s=='bad'||s=='talk'){answer(p.wrong);if(p.k=='own')rate(false)}if(s=='talk'){TALK[i].u.forEach(user);open=true}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset,p=P[i]
 if(d.look){look=d.look;out=false}else if(d.num){big=d.num=='20';look='ds'}else if('list' in d||d.ui=='뒤로'&&ph)out=true;else if('resume' in d){out=false;if(!P[i]||res[i]!=null){const n=res.findIndex(x=>x==null);if(n<0)show('end');else{i=n;reset()}}}else if(d.tpl){i=+d.tpl;show(scene=='end'?'ask':scene)}else if(d.scene)show(d.scene)
 else if(d.a!=null)answer(+d.a);else if(d.o!=null){const n=+d.o,at=draft.indexOf(n);at<0?draft.push(n):draft.splice(at,1)}
 else if(d.say)user(d.say);else if('open' in d)open=!open
 else if(d.go=='check')answer(p.k=='many'?[...draft].sort():p.k=='order'?[...draft]:draft.trim());else if(d.go=='good'){if(p.k=='own')rate(true);else{right=true;shown=true;res[i]=true}}else if(d.go=='bad')rate(false)
 else if(d.go=='show')tell('');else if(d.go=='next'){next();if(i>=P.length)scene='end'}else if(d.go=='again'){const n=res.findIndex(x=>!x);i=Math.max(0,n);show('ask')}
 else if(b.closest('.ac-panel')&&b.matches('.ac-send')){const a=$('.ac-panel textarea',root);if(!a.value.trim())return;user(a.value.trim());a.value=''}else return
 draw()})
document.addEventListener('input',e=>{if(e.target.id=='blank'||e.target.id=='own'){draft=e.target.value;const c=$('[data-go="check"]',root);if(c)c.disabled=!draft.trim()}})
document.addEventListener('keydown',e=>{if(e.target.id=='blank'&&e.key=='Enter'&&draft.trim()){answer(draft.trim());draw()}
 else if(/^[1-4]$/.test(e.key)&&!e.target.closest('input,textarea')&&P[i]&&!done&&(P[i].c??OX)[e.key-1]&&(P[i].k=='pick'||P[i].k=='ox')){answer(e.key-1);draw()}})
document.addEventListener('submit',e=>{e.preventDefault();const v=$('#say').value.trim();if(v){user(v);draw()}})
const ta=$('.ac-panel textarea',root);if(ta&&!ph){ta.placeholder='이어서 쓰기';const sb=$('.ac-panel .ac-send',root);sb.disabled=false;ta.addEventListener('keydown',e=>{if(e.key=='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sb.click()}})}
start(0);draw()
}

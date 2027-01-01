{
const $=(s,r=document)=>r.querySelector(s),h=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const ph=matchMedia('(max-width:600px)').matches,root=$(ph?'#phone':'#desk')
// ---------- 예시 문제와 대화 ----------
const P=[
 {q:'폭포수 모형의 특징으로 알맞은 것은?',c:['앞 단계를 마친 뒤 다음 단계로 간다','위험 분석을 되풀이한다','짧은 주기로 고객의 변화를 받아들인다','시제품을 먼저 만들어 요구를 확인한다'],a:0,w:'1과목 5장',n:'소프트웨어 생명주기',
  y:'폭포수 모형은 단계를 차례로 밟는다. 위험 분석을 되풀이하는 것은 나선형, 짧은 주기는 애자일, 시제품은 프로토타입 모형이다.',
  lead:'먼저 하나만 떠올려 보세요. 이 모형에서는 앞 단계로 되돌아가기가 쉬울까요, 어려울까요?',
  hint:['이름의 그림을 떠올려 보세요. 폭포의 물은 어느 쪽으로 흐르나요?','선택지 넷은 저마다 다른 모형의 특징입니다. 하나씩 모형의 이름을 붙여 보세요.'],
  bad:['','2번은 나선형 모형의 특징입니다. 두 모형이 갈리는 곳은 어디일까요?','3번은 애자일의 특징입니다. 폭포수 모형은 요구가 도중에 바뀌면 어떻게 될까요?','4번은 프로토타입 모형의 특징입니다. 폭포수 모형에서는 고객이 결과를 언제 처음 볼까요?'],
  why:['한 번에 끝까지 가느냐, 돌아오느냐','잘 모르겠어요'],tell:'맞습니다. 폭포수는 한 방향으로 한 번 지나가고, 나선형은 위험을 살피며 여러 번 돕니다.',teach:'폭포수는 한 방향으로 한 번 지나가고, 나선형은 위험을 살피며 여러 번 돕니다. 그래서 위험이 큰 일에는 나선형을 씁니다.'},
 {q:'응집도가 가장 강한 것은?',c:['논리적 응집도','시간적 응집도','순차적 응집도','기능적 응집도'],a:3,w:'1과목 3장',n:'결합도와 응집도',
  y:'기능적 응집도는 모듈 안의 모든 요소가 기능 하나를 위해 모인 것이라 가장 강하다.',
  lead:'응집도는 모듈 안의 것들이 얼마나 한 가지 일로 모였는지입니다. 넷 가운데 「한 가지 일」에 가장 가까운 것은 무엇일까요?',
  hint:['약한 쪽부터 지워 보세요. 같은 때에 실행된다는 이유만으로 모은 것은 강할까요?','남은 둘을 견주어 보세요. 앞의 출력이 뒤의 입력이 되는 것과, 모두가 기능 하나를 하는 것입니다.'],
  bad:['논리적 응집도는 비슷한 종류의 일을 모아 둔 것입니다. 그 일들은 서로 이어져 있을까요?','시간적 응집도는 같은 때에 하는 일을 모은 것입니다. 같은 때라는 것만으로 한 가지 일이라고 할 수 있을까요?','아깝습니다. 순차적 응집도는 둘째로 강한 쪽입니다. 모든 요소가 기능 하나를 위해 모인 것과 무엇이 다를까요?',''],
  why:['한 가지 일로 모인 것은 아니다','잘 모르겠어요'],tell:'맞습니다. 모인 까닭이 「기능 하나」일 때 가장 강합니다.',teach:'모인 까닭을 보면 됩니다. 비슷해서, 같은 때라서, 이어져서, 기능 하나라서의 차례로 강해집니다.'},
 {q:'비기능 요구사항은 어느 것인가?',c:['회원이 비밀번호를 바꿀 수 있다','검색 결과를 2초 안에 보여 준다','주문 내역을 내려받을 수 있다','관리자가 글을 지울 수 있다'],a:1,w:'1과목 1장',n:'요구사항',
  y:'비기능 요구사항은 성능 · 보안 · 사용성처럼 기능이 지켜야 할 조건이다.',
  lead:'「무엇을 하는가」와 「얼마나 잘 하는가」로 넷을 나눠 보세요.',hint:['문장마다 끝에 「무엇을 한다」가 있는지 보세요.','수로 잴 수 있는 조건이 든 것을 찾아보세요.'],
  bad:['그것은 시스템이 하는 일, 곧 기능입니다. 「얼마나 잘」을 말하는 문장이 있나요?','','그것은 시스템이 하는 일, 곧 기능입니다. 「얼마나 잘」을 말하는 문장이 있나요?','그것은 시스템이 하는 일, 곧 기능입니다. 「얼마나 잘」을 말하는 문장이 있나요?'],
  why:['2초 안이라는 조건이 있는 문장','잘 모르겠어요'],tell:'맞습니다. 시간은 기능이 아니라 기능이 지킬 조건입니다.',teach:'시간 · 보안 · 쓰기 쉬움처럼 기능이 지킬 조건이 비기능 요구사항입니다.'}]
const MORE=[{q:'위험 분석을 단계마다 되풀이하는 모형은?',c:['폭포수 모형','프로토타입 모형','나선형 모형','애자일 모형'],a:2,w:'1과목 5장',n:'소프트웨어 생명주기',y:'나선형 모형은 한 바퀴마다 위험을 분석하고 조금씩 넓힌다.',
  lead:'방금 헷갈린 곳을 반대쪽에서 묻는 문제입니다.',hint:['방금 2번을 골랐을 때의 이야기를 떠올려 보세요.','돌면서 넓어지는 모양의 이름을 찾아보세요.'],bad:['폭포수는 한 번 지나갑니다. 도는 것은 무엇일까요?','프로토타입은 시제품이 중심입니다. 위험이 중심인 것은 무엇일까요?','','애자일은 고객의 변화가 중심입니다. 위험이 중심인 것은 무엇일까요?'],why:['나선형','잘 모르겠어요'],tell:'맞습니다. 이제 두 모형이 갈렸습니다.',teach:'나선형은 돌 때마다 위험을 먼저 봅니다.'}]
// ---------- 상태 ----------
let mode='ask',scene='solve',place='topic',L,i,pick,res,log,hints,added,open,wait,shown
const say=(who,t,acts)=>log.push({who,t,acts})
const enter=()=>{pick=null;shown=true;hints=0;wait=null;const p=L[i];if(p&&mode=='lead')say('a',p.lead)}
const start=()=>{L=[...P];i=0;res=[];log=[];added=false;open=false;enter()}
const answer=k=>{const p=L[i];if(pick!=null)return;pick=k;res[i]=k==p.a
 if(res[i]){if(mode=='lead')say('a','맞습니다. 왜 그런지 한 문장으로 말해 보시겠어요? 건너뛰고 「다음」을 눌러도 됩니다.')}
 else if(mode=='lead'){say('a',p.bad[k]);wait='why';shown=false}}
const more=()=>{say('a',`비슷한 문제를 하나 더 풀면 분명해집니다. 맨 뒤에 추가할까요?`,['문제 추가'])}
const user=t=>{const p=L[i];say('me',t);wait=null;if(pick!=null)shown=true
 if(t=='문제 추가'){if(!added){L=[...L,...MORE];added=true}say('a','맨 뒤에 한 문제를 추가했습니다.');return}
 if(t=='노트에 적기'){say('a','「소프트웨어 생명주기」 노트에 넣을 글을 적었습니다. 수정 검토에서 확인해 주세요.');return}
 if(!p)return say('a','(시안이라 정해진 답만 합니다.)')
 if(t=='힌트'){say('a',p.hint[Math.min(hints++,1)]);return}
 if(t=='개념 다시 보기'){say('a',`「${p.n}」 노트에서 이 문제와 닿는 곳만 짚겠습니다. ${p.lead}`);return}
 if(t=='왜 틀렸나요?'){say('a',p.bad[pick]);wait='why';return}
 if(t==p.why[0]){say('a',p.tell);if(!res[i]&&!added&&i==0)more();return}
 if(t==p.why[1]){say('a',p.teach);if(!added&&i==0)more();return}
 if(t=='풀이를 더 쉽게'){say('a',p.teach);return}
 say('a',pick==null?'답하기 전이라 정답은 말하지 않겠습니다. 어디에서 막혔는지 말해 주시면 거기서부터 돕겠습니다.':p.teach)}
const next=()=>{i++;if(i<L.length)enter();else{pick=null;const bad=L.filter((_,k)=>!res[k])
 if(mode=='lead'||bad.length)say('a',bad.length?`${bad.length}개를 틀렸습니다. 가장 헷갈린 곳은 「${bad[0].n}」입니다. 오늘 이야기한 차이를 그 노트에 적어 둘까요?`:'모두 맞혔습니다. 다음에는 조금 어려운 것으로 내겠습니다.',bad.length?['노트에 적기']:null)}}
// ---------- 그리기 ----------
const mt=t=>`<div class="memo-text"><p>${h(t)}</p></div>`
const tag=(t,s)=>`<span class="tag ${s?'strong':'plain'}">${t}</span>`
const TAG=(()=>{return{my:tag('내 답'),ok:tag('정답',1)}})()
const choices=(p,k,all=true)=>`<div class="ac-q"><div class="kcard-opts ac-choices">${p.c.map((x,n)=>k!=null?`<div class="ac-choice ac-q-opt scr-told${n==k?' on':''}"><b class="mono">${n+1}</b><span class="ac-q-opt-text">${mt(x)}</span>${n==k?TAG.my:''}${n==p.a&&all?TAG.ok:''}</div>`:`<button class="ac-choice ac-q-opt" data-k="${n}"><b class="mono">${n+1}</b><span class="ac-q-opt-text">${mt(x)}</span></button>`).join('')}</div></div>`
const qcard=(p,k,foot,all=true)=>`<article class="kcard st-ask"><div class="kcard-body">${p.w?`<div class="st-ask-h"><small>${p.w}</small></div>`:""}<div class="scr-quiz"><h4 class="scr-title">${mt(p.q)}</h4>${choices(p,k,all)}${k!=null&&all?mt(p.y):''}</div>${foot}</div></article>`
const chip=n=>`<button class="doc-chip link-chip lc-research">${h(n)}</button>`
const problem=()=>{const p=L[i],done=i>=L.length,ok=res.filter(Boolean).length
 const steps=`<ol class="mk-steps" aria-label="문제 차례">${L.map((x,k)=>`<li class="mk-step${k==i?' on':''}${res[k]===true?' ok':res[k]===false?' no':''}${k>=P.length?' new':''}">${k+1}${res[k]===true?' 맞음':res[k]===false?' 틀림':''}</li>`).join('')}</ol>`
 const stop=done?'':'<button class="btn sm" data-go="end">그만하기</button>',head=ph?`<div class="mk-top1">${steps}<span>${stop}</span></div>`:`${ph?'':'<button class="a sm muted mk-crumb">‹ 정보처리기사 필기 · 문제와 복습</button>'}<div class="st-view-h"><div>${ph?'':'<h2>생명주기와 설계 확인 문제</h2>'}</div>${done?'':'<span><button class="btn sm" data-go="end">그만하기</button></span>'}</div>${steps}`
 if(done)return `<div class="mk-pq st-detail">${head}<section class="st-fin"><b>${L.length}개를 풀었습니다</b><p>${L.length}개 가운데 ${ok}개를 맞혔습니다.</p><div>${L.map((x,k)=>`<div class="st-q-row"><span class="st-ref-name"><span>${h(x.q)}</span><small>${x.w}</small></span><em>${res[k]?'맞음':'틀림'} · 내일</em></div>`).join('')}</div><span><button class="btn" data-go="again">문제와 복습으로</button></span></section></div>`
 return `<div class="mk-pq st-detail">${head}${qcard(p,pick,pick!=null&&!shown?`<div class="st-ask-f"><span class="muted">틀렸습니다. 대화에서 까닭을 찾아보세요.</span><span class="sp"></span><button class="btn" data-go="show">풀이 보기</button></div>`:pick!=null?`<div class="st-ask-f"><div class="scr-from-row"><span class="muted">근거</span>${chip(p.n)}</div><span class="sp"></span><span class="st-ask-go"><span class="muted">${res[i]?'맞혔습니다.':'틀렸습니다.'} 내일 다시 나옵니다.</span><button class="btn primary" data-go="next">${i+1==L.length?'마치기':'다음'}</button></span></div>`:'',shown)}</div>`}
const bub=(m,last)=>m.who=='me'?`<li class="ac-me">${mt(m.t)}</li>`:`<li class="ac-answer"><div class="ac-bubble">${mt(m.t)}${m.acts&&last?`<div class="mk-acts">${m.acts.map(a=>`<button class="btn sm" data-say="${a}">${a}</button>`).join('')}</div>`:''}</div></li>`
const talk=()=>log.length?log.map((m,k)=>bub(m,k==log.length-1)).join(''):'<li class="mk-idle">막히면 물어보세요.<br>답하기 전에는 정답을 말하지 않습니다.</li>'
const quick=()=>{const p=L[i],la=log.at(-1);if(ph&&!open&&la?.acts)return la.acts;if(!p)return [];if(wait=='why')return p.why;if(pick==null)return ['힌트','개념 다시 보기'];return res[i]?['풀이를 더 쉽게']:[...(mode=='ask'&&!log.some(m=>m.t=='왜 틀렸나요?')?['왜 틀렸나요?']:[]),'풀이를 더 쉽게']}
const qs=()=>`<div class="mk-quick">${quick().map(t=>`<button class="btn sm" data-say="${h(t)}">${h(t)}</button>`).join('')}</div>`
let qk=null // 주제 없는 대화의 카드에서 고른 답
const asked=()=>`<div class="mk-chatpage"><ol class="ac-items"><li class="ac-me">${mt(place=='topic'?'정보처리기사 공부한 데서 확인 문제 세 개 내 줘':'폭포수 모형 이해했는지 문제 하나만 내 줘')}</li><li class="ac-answer"><div class="ac-bubble">${mt(place=='topic'?'1과목에서 세 문제를 냈습니다. 문제 화면에서 풀면서 이야기하겠습니다.':'여기서 바로 풀 수 있습니다.')}</div></li><li class="ac-text">${place=='topic'?'<div class="mk-door"><span><b>생명주기와 설계 확인 문제</b><small>정보처리기사 필기 · 에이전트가 냄 · 3문항</small></span><button class="btn primary" data-go="solve">문제 풀기</button></div>':`<div class="mk-quizin">${qcard({...P[0],w:''},qk,qk!=null?`<div class="st-ask-f"><div class="scr-from-row"><span class="muted">근거</span>${chip(P[0].n)}</div></div>`:'')}</div>`}</li></ol></div>`
const bar=()=>{const g=(t,l,v,a)=>`<span class="mk-g">${t}</span>${l.map(([k,n])=>`<button class="mk-b${v==k?' on':''}" data-${a}="${k}">${n}</button>`).join('')}`
 return g('장면',[['solve','풀기 전'],['bad','틀린 뒤'],['end','마친 뒤'],['chat','대화에서 부탁']],scene,'scene')+(scene=='chat'?g('대화',[['topic','공부 주제가 있음'],['none','주제가 없음']],place,'place'):g('대화가 이끄는 정도',[['ask','막혔을 때만'],['lead','문제마다 먼저']],mode,'mode'))}
// 틀
if(!ph){$('.sandbox-bar',root).dataset.x=1;const b=$('.ac-panel [data-ui="대화 줄들"]',root);b.replaceChildren();const c=$('.ac-panel .ac-composer',root);c.insertAdjacentHTML('beforebegin','<div id="qs"></div>')
 const ti=$('.ac-panel .ac-title',root);if(ti)ti.textContent='확인 문제 풀기';const n=$('.ac-tile-name',root);if(n){n.textContent='문제 1';$('.ac-tile-kind',root).textContent='지금 푸는 문제'}
 $('.st-topic-page',root).innerHTML='';$('.body',root).dataset.b=1}
else{$('.ph-bar-name',root).textContent='문제 풀기';const m=$('main',root);m.innerHTML='<div class="mk-ph"></div>'
 root.querySelectorAll('.ph-tab').forEach(t=>t.classList.toggle('on',t.dataset.uiItem=='study'))}
const draw=()=>{$('.sandbox-bar',root).innerHTML=bar();const c=scene=='chat'
 if(ph){const last=log.at(-1);$('.ph-bar-name',root).textContent=c?'에이전트 대화':'문제 풀기'
  $('.mk-ph',root).innerHTML=c?asked():problem()+`<section class="mk-dock${open?' open':''}" aria-label="옆의 대화"><button class="mk-last" data-open aria-expanded="${open}"><span>${open?'<b>대화</b>':h(last?.t??'막히면 물어보세요. 답하기 전에는 정답을 말하지 않습니다.')}</span><b aria-hidden="true">${open?'⌄':'⌃'}</b></button>${open?`<ol class="ac-items">${talk()}</ol>`:''}${qs()}<form class="mk-say"><input id="say" aria-label="대화에 쓰기" placeholder="이어서 쓰기"><button class="ac-send" aria-label="보내기">↑</button></form></section>`}
 else{const side=$('.kh-side',root);side.style.display=c?'none':'';$('.st-topic-page',root).innerHTML=c?asked():problem();$('[data-ui="대화 줄들"]',root).innerHTML=talk();$('#qs').innerHTML=qs()
  const n=$('.ac-tile-name',root),t=n?.closest('.ac-tile');if(n){t.parentElement.style.display=i<L.length?'':'none';n.textContent=L[i]?`${i+1}. ${L[i].q}`:''}}
 const o=$('[data-ui="대화 줄들"]',root)??$('.mk-dock .ac-items',root);if(o)o.scrollTop=o.scrollHeight}
const set=s=>{scene=s;qk=null;if(s=='chat')return;start();if(s=='bad'){answer(1);if(mode=='ask')user('왜 틀렸나요?')}if(s=='end'){answer(1);if(mode=='ask')user('왜 틀렸나요?');user(P[0].why[0]);next();answer(3);next();answer(1);next()}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset
 if(d.scene)set(d.scene);else if(d.mode){mode=d.mode;set(scene)}else if(d.place){place=d.place;qk=null}
 else if(d.k){if(scene=='chat')qk=+d.k;else answer(+d.k)}else if(d.say)user(d.say)
 else if(d.go=='next')next();else if(d.go=='show'){shown=true}else if(d.go=='solve'||d.go=='again')set('solve');else if(d.go=='end')set('end')
 else if('open' in d)open=!open;else if(b.closest('.ac-panel')&&b.matches('.ac-send')){const a=$('.ac-panel textarea',root);if(a.value.trim()){user(a.value.trim());a.value=''}}else return
 draw()})
document.addEventListener('submit',e=>{e.preventDefault();const v=$('#say').value.trim();if(v){open=true;user(v);draw()}})
const ta=$('.ac-panel textarea',root);if(ta&&!ph){ta.placeholder='이어서 쓰기';const sb=$('.ac-panel .ac-send',root);sb.disabled=false;ta.addEventListener('keydown',e=>{if(e.key=='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sb.click()}})}
start();draw()
}

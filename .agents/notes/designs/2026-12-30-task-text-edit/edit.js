// 작업의 글 고치기: 정한 작업 화면(task-screen-v6)의 app.js는 그대로 두고, 그린 화면에 고치는 단추와 칸만 얹는다
{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const I={pencil:'<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 7.5l3 3"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>'}
const ib=(ic,n,a)=>`<button class="icon-btn sm muted" ${a} aria-label="${n}" data-tip="${n}"><svg viewBox="0 0 24 24">${I[ic]}</svg></button>`,tag=(t,c='line')=>`<span class="tag ${c}">${t}</span>`
const C=T.b.chk,ANS=T.b.ans,MEAN=T.b.det[60].m,NOTE='내가 고친 글은 에이전트가 바로 바꾸지 않고 제안합니다.'
const fresh=()=>({f:{
ans:{t:ANS,by:'a',name:'답'},
mean:{t:MEAN,by:'a',name:'에이전트 해석'},
claim:{t:C.claim,by:'a',name:'주장의 문장'}},
g:{목표:'k점을 256개까지 줄인다.',조건:'다섯 조건 모두 최대 오차가 0.0001t보다 작다.',계획:'경계의 대칭쌍을 남긴 채 점을 줄이고, 줄일 때마다 다섯 조건을 모두 계산한다.'},appr:true,gopen:false,open:null,d:null,old:false})
let E=fresh(),scene='read'
const MY={ans:'288점이면 다섯 조건을 모두 통과합니다. 256점으로 되는지는 아직 모릅니다.',mean:'나누면 오차가 줄어든다. 넓은 쪽 최저점을 놓쳤는지는 #61로 확인한다.',claim:'결합 셋만 고려하면 k점 288개로 다섯 조건 모두 오차가 0.0001t보다 작다'}
const SUG={ans:'288점이면 다섯 조건을 모두 통과합니다. 256점은 다섯 번 모두 기준을 넘었습니다.',mean:'나누면 오차가 줄어든다. 넓은 쪽 최저점을 놓친 것을 #61의 첫 두 조건에서 확인했다.',claim:'결합 셋만 고려하고 대칭쌍을 남기면 k점 288개로 다섯 조건 모두 오차가 0.0001t보다 작다'}
const mine=k=>Object.assign(E.f[k],{t:MY[k],by:'me'}),sug=k=>{mine(k);E.f[k].s=SUG[k]}
const set=s=>{scene=s;E=fresh()
if(s=='edit'){E.open='ans';E.d=ANS}if(s=='mine')['ans','mean','claim'].forEach(mine);if(s=='sug')['ans','mean','claim'].forEach(sug);if(s=='goal'){E.gopen=true;E.appr=false;E.open='goal';E.d={...E.g}}all();$('.scr')&&($('.scr').scrollTop=0)
$$('[data-sn]').forEach(b=>{b.classList.toggle('on',b.dataset.sn==s);b.setAttribute('aria-pressed',b.dataset.sn==s)})}
// 바뀐 낱말만 칠한다. 작업 화면과 「수정 검토」가 같은 모양을 쓴다
const diff=(a,b)=>{const x=a.split(' '),y=b.split(' ');let i=0,j=0;while(i<x.length&&i<y.length&&x[i]==y[i])i++;while(j<x.length-i&&j<y.length-i&&x.at(-1-j)==y.at(-1-j))j++;const c=(l)=>l.slice(i,l.length-j).join(' '),h=x.slice(0,i).join(' '),e=j?x.slice(-j).join(' '):'';return `${esc(h)} ${c(x)?`<del>${esc(c(x))}</del> `:''}${c(y)?`<ins>${esc(c(y))}</ins>`:''}${e?' '+esc(e):''}`}
const acts=(note,k,ap)=>`<div class="ns-edit-acts"><span class="muted">${note}</span><span class="sp"></span><button class="btn sm" data-e="no">취소</button><button class="btn sm ${ap?'':'primary'}" data-e="save">저장</button>${ap?'<button class="btn sm primary" data-e="approve">저장하고 승인</button>':''}</div>`
const editor=(k,note=NOTE)=>`<div class="ns-edit te"><textarea data-t="${k}" rows="1" aria-label="${E.f[k].name}">${esc(E.d)}</textarea>${acts(note,k)}</div>`
const held=(k,l='내가 쓴 글이라 에이전트가 바꾸지 않고 제안했습니다.')=>{const s=E.f[k];return s.s?`<div class="sg" role="group" aria-label="에이전트의 제안"><p class="muted">${l}</p><p class="sx">${diff(s.t,s.s)}</p><div class="sf"><span class="muted">Claude Code · 12월 30일 15:20</span><span class="sa">${ib('pencil','고쳐서 쓰기',`data-e="tweak" data-k="${k}"`)}${ib('x','거절',`data-e="reject" data-k="${k}"`)}${ib('ok','승인',`data-e="take" data-k="${k}"`)}</span></div></div>`:''}
const by=k=>({a:k=='ans'?tag('에이전트 해석 · 검토 전'):'',me:tag('내가 고침'),ok:tag('내가 승인한 제안')})[E.f[k].by]
const tail=(t,x,q='')=>{const i=t.lastIndexOf(' ');return `${esc(t.slice(0,i+1))}<span class="te-nb">${esc(t.slice(i+1))}${q} ${x}</span>`}
const pen=(k,n)=>ib('pencil',`${n} 고치기`,`data-e="open" data-k="${k}"`)
const all=()=>{page();dlg()}
const page=()=>{const p=$('.pg');if(!p)return
const a=$('.ans',p),goal=[...$$('.meta>span',p)].find(s=>s.textContent.startsWith('목표'));if(!a||!goal)return
$$('.te-x',p).forEach(e=>e.remove())
a.innerHTML=E.open=='ans'?'':tail(E.f.ans.t,`${by('ans')} ${pen('ans','답')}`);a.hidden=E.open=='ans'
a.insertAdjacentHTML('afterend',`<div class="te-x tx-ans">${E.open=='ans'?editor('ans'):held('ans')}</div>`)
if(!goal.dataset.v)goal.dataset.v=goal.textContent
goal.innerHTML=`<button class="a" data-e="goal" aria-expanded="${E.gopen}">${goal.dataset.v}</button>`
if(E.gopen)$('.meta',p).insertAdjacentHTML('afterend',`<div class="te-x gp">${goalBox()}</div>`)
const dt=$$('.det dt',p).find(d=>d.dataset.m||d.textContent=='에이전트 해석'),on=$('.det .dh b',p)?.textContent.includes('#60')
if(dt&&on){dt.dataset.m=1;const dd=dt.nextElementSibling,f=E.f.mean;dt.textContent=f.by=='me'?'해석':'에이전트 해석'
dd.innerHTML=E.open=='mean'?editor('mean'):`${tail(f.t,`${by('mean')} ${pen('mean','해석')}`)}${f.by!='a'?`<span class="was"><button class="a" data-e="old" aria-expanded="${E.old}">처음 글 ${E.old?'접기':'보기'}</button>${E.old?` <span>${esc(MEAN)}</span>`:''}</span>`:''}${held('mean')}`}
grow()}
const G=[['목표','목표'],['조건','완료 조건'],['계획','계획']]
const goalBox=()=>{const o=E.open=='goal';return `<div class="gh1"><b>목표와 계획</b>${E.appr?'<span class="muted">승인함</span>':tag('에이전트 제안 · 승인 전','caution')}<span class="sp"></span>${o?'':pen('goal','목표와 계획')}${!o&&!E.appr?'<button class="btn sm primary" data-e="ok">계획 승인</button>':''}</div>
<div class="${o?'ns-edit te':''}"><dl class="kv">${G.map(([k,l])=>`<dt>${l}</dt><dd>${o?`<textarea data-g1="${k}" rows="1" aria-label="${l}">${esc(E.d[k])}</textarea>`:esc(E.g[k])}</dd>`).join('')}</dl>${o?acts(E.appr?'승인한 상태로 저장합니다. 에이전트는 다음에 읽을 때 봅니다.':'「저장」만 하면 승인 전으로 남습니다.','goal',!E.appr):''}</div>`}
const dlg=()=>{const sec=$$('.dialog section').find(s=>$('h3',s)?.textContent=='연구 판정');if(!sec)return
const p=$('p',sec),o=E.open=='claim',f=E.f.claim;$$('.te-x',sec).forEach(e=>e.remove())
p.hidden=o;p.innerHTML='「'+tail(f.t,`${by('claim')} ${pen('claim','주장의 문장')}`,'」')
p.insertAdjacentHTML('afterend',`<div class="te-x">${o?editor('claim','저장하면 앞의 판정은 이력에 남고, 다시 판정합니다.'):held('claim','내가 고친 문장이라 에이전트가 바꾸지 않고 제안했습니다.')}</div>`)
const op=$('.opt',sec);op.hidden=o;let n=op.nextElementSibling;if(n?.matches('p.muted'))n.hidden=o
const okb=$('.dialog-foot .btn.primary');if(okb&&o)okb.disabled=true;else if(okb&&okb.dataset.te)okb.disabled=false;if(okb)o?okb.dataset.te=1:delete okb.dataset.te
if(o)op.insertAdjacentHTML('beforebegin','<p class="te-x muted">문장을 저장한 뒤에 판정할 수 있습니다.</p>')
grow()}
const grow=()=>$$('.te textarea').forEach(t=>{t.style.height='auto';t.style.height=t.scrollHeight+'px'})
const focus=()=>{const t=$('.dialog .te textarea')??$('.te textarea');t?.focus({preventScroll:true});t?.setSelectionRange(t.value.length,t.value.length)}
const toast=t=>{const e=$('#toast');e.textContent=t;e.classList.add('on','show');clearTimeout(toast.t);toast.t=setTimeout(()=>{e.classList.remove('on','show');e.textContent=''},2200)}
const save=ap=>{const k=E.open;if(!k)return
if(k=='goal'){E.g={...E.d};if(ap)E.appr=true;toast(ap?'저장하고 계획을 승인했습니다':'저장했습니다')}
else{const f=E.f[k],v=E.d.trim();if(!v)return;if(v!=f.t){f.t=v;f.by='me';f.s=null;if(k=='claim'){E.open=null;$('.dialog [data-d=v][data-v="미정"]')?.click()}}toast('저장했습니다')}
E.open=null;E.d=null;all()}
document.addEventListener('click',e=>{const sn=e.target.closest('[data-sn]');if(sn){e.stopImmediatePropagation();return set(sn.dataset.sn)}
const b=e.target.closest('[data-e]');if(!b)return;e.stopImmediatePropagation();const k=b.dataset.k,a=b.dataset.e
if(a=='open'){E.open=k;E.d=k=='goal'?{...E.g}:E.f[k].t;all();return focus()}
if(a=='no'){E.open=null;return all()}if(a=='save')return save();if(a=='approve')return save(1)
if(a=='goal'){E.gopen=!E.gopen;if(E.open=='goal')E.open=null;return all()}
if(a=='ok'){E.appr=true;toast('계획을 승인했습니다');return all()}if(a=='old'){E.old=!E.old;return all()}
const f=E.f[k];if(a=='take'){f.t=f.s;f.s=null;f.by='ok';toast('제안을 승인했습니다')}if(a=='reject'){f.s=null;toast('제안을 거절했습니다. 내 글은 그대로입니다')}
if(a=='tweak'){E.open=k;E.d=f.s;all();return focus()}all()},true)
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.t){E.d=t.value;grow()}if(t.dataset.g1){E.d[t.dataset.g1]=t.value;grow()}},true)
document.addEventListener('keydown',e=>{if(!e.target.closest?.('.te'))return;if(e.key=='Escape'){e.preventDefault();e.stopImmediatePropagation();E.open=null;all()}else if(e.key=='Enter'&&(e.metaKey||e.ctrlKey)&&!e.isComposing){e.preventDefault();e.stopImmediatePropagation();save()}},true)
new MutationObserver(page).observe($('#stage'),{childList:true});new MutationObserver(()=>{if(!$('.dialog')&&E.open=='claim')E.open=null;dlg()}).observe($('#dlg'),{childList:true})
addEventListener('resize',grow);set('read')
}

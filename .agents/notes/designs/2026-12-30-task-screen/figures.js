// 그림: 값은 모두 여기서 계산한다. 띠(리본)만 calc.py가 낸 ribbon.json의 값이다
const S3=Math.sqrt(3)
// 벌집 격자 강결합 모형. 에너지 단위 t=1. m: 부격자 차이, t2: 시간 되돌림을 깨는 항(위상 90도)
const energy=(x,y,m,t2)=>{const re=1+Math.cos(x)+Math.cos(y),im=Math.sin(x)+Math.sin(y);return Math.hypot(re,im,m-2*t2*(Math.sin(x)-Math.sin(y)+Math.sin(y-x)))}
const gapOf=(m,t2,n)=>{let g=9;for(let i=0;i<n;i++)for(let j=0;j<n;j++)g=Math.min(g,2*energy(2*Math.PI*i/n,2*Math.PI*j/n,m,t2));return g}
const W=560
function plot({h=250,x,y,xt,yt,xl,yl,body}){const L=62,R=14,T=12,B=40,X=v=>L+(v-x[0])/(x[1]-x[0])*(W-L-R),Y=v=>h-B-(v-y[0])/(y[1]-y[0])*(h-T-B)
return `<svg class="fig" viewBox="0 0 ${W} ${h}" role="img" aria-label="${yl}">`+yt.map(v=>Array.isArray(v)?v:[v,v]).map(([v,s])=>`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L-8}" y="${Y(v)+4}" text-anchor="end">${s}</text>`).join('')+xt.map(([v,s,g])=>(g?`<line x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${h-B}" stroke="var(--line)"/>`:'')+`<text x="${X(v)}" y="${h-B+17}" text-anchor="middle">${s}</text>`).join('')+`<text x="${(L+W-R)/2}" y="${h-4}" text-anchor="middle">${xl}</text><text x="12" y="${(h-B+T)/2}" text-anchor="middle" transform="rotate(-90 12 ${(h-B+T)/2})">${yl}</text>`+body(X,Y)+'</svg>'}
const line=(X,Y,p,c='currentColor',w=2,d='')=>`<polyline fill="none" stroke="${c}" stroke-width="${w}" ${d&&`stroke-dasharray="${d}"`} points="${p.map(([a,b])=>X(a).toFixed(1)+','+Y(b).toFixed(1)).join(' ')}"/>`
// Γ–K–M–Γ 길. (x,y)=(k·a1,k·a2)
const PATH=(()=>{const P=[[0,0],[2*Math.PI/3,-2*Math.PI/3],[Math.PI,0],[0,0]].map(p=>p),K=[4*Math.PI/3,2*Math.PI/3],M=[Math.PI,Math.PI*1],seg=[[[0,0],K],[K,[Math.PI,0]],[[Math.PI,0],[0,0]]]
const len=([a,b])=>{const d=[b[0]-a[0],b[1]-a[1]];return Math.sqrt((d[0]*d[0]+d[1]*d[1]-d[0]*d[1])*4/3)}
let s=0,out=[],tick=[0];for(const g of seg){const l=len(g);for(let i=0;i<=80;i++){const u=i/80;out.push([s+l*u,g[0][0]+(g[1][0]-g[0][0])*u,g[0][1]+(g[1][1]-g[0][1])*u])}s+=l;tick.push(s)}return{out,tick,s}})()
const bandFig=(m,t2)=>plot({x:[0,PATH.s],y:[-3.2,3.2],yt:[-3,0,3],xt:PATH.tick.map((v,i)=>[v,['Γ','K','M','Γ'][i],1]),xl:'파수 k',yl:'에너지 E / t',body:(X,Y)=>[1,-1].map(q=>line(X,Y,PATH.out.map(([s,x,y])=>[s,q*energy(x,y,m,t2)]))).join('')})
const MS=[0,.05,.1,.15,.2]
const gapFig=()=>plot({x:[0,.21],y:[0,.45],yt:[0,.2,.4],xt:MS.map(v=>[v,v]),xl:'부격자 차이 m / t',yl:'띠틈 / t',body:(X,Y)=>line(X,Y,[[0,0],[.2,.4]],'var(--text-3)',1.5,'5 4')+MS.map(m=>`<circle cx="${X(m)}" cy="${Y(gapOf(m,0,60))}" r="4.5" fill="var(--s-progress)"/>`).join('')+`<text x="${X(.155)}" y="${Y(.25)}">선: 2m</text>`})
const NS=[10,12,15,18,20,21,24,25,27,30,31,33,35,36,40,42]
const meshFig=()=>plot({x:[8,43],y:[0,.85],yt:[0,.1,.4,.8],xt:[10,20,30,40].map(v=>[v,v]),xl:'한 방향의 k점 수 n',yl:'잰 띠틈 / t',body:(X,Y)=>line(X,Y,[[8,.1],[43,.1]],'var(--text-3)',1.5,'5 4')+NS.map(n=>`<circle cx="${X(n)}" cy="${Y(gapOf(.05,0,n))}" r="4.5" ${n%3?'fill="none" stroke="var(--s-blocked)" stroke-width="2"':'fill="var(--s-progress)"'}/>`).join('')+`<text x="${X(28)}" y="${Y(.62)}">속 빈 점: 3의 배수가 아님</text><text x="${X(28)}" y="${Y(.62)+22}">찬 점: 3의 배수</text>`})
const bothFig=()=>plot({x:[0,.5],y:[0,.55],yt:[0,.2,.4],xt:[0,.1,.2,.3,.4,.5].map(v=>[v,v]),xl:'부격자 차이 m / t (t₂ = 0.05t)',yl:'띠틈 / t',body:(X,Y)=>line(X,Y,Array.from({length:101},(_,i)=>[i/200,gapOf(i/200,.05,30)]))+`<line x1="${X(3*S3*.05)}" x2="${X(3*S3*.05)}" y1="12" y2="${Y(0)}" stroke="var(--s-blocked)" stroke-dasharray="4 4"/><text x="${X(3*S3*.05)+8}" y="26">m = 3√3 t₂</text>`})
let RIB=[];const ribFig=()=>plot({h:240,x:[0,60],y:[-1.2,1.2],yt:[-1,0,1],xt:[[0,'0'],[30,'π'],[60,'2π']],xl:'가장자리를 따라간 파수',yl:'에너지 E / t',body:(X,Y)=>`<clipPath id="cr"><rect x="62" y="12" width="484" height="188"/></clipPath><g clip-path="url(#cr)">`+RIB.map((b,i)=>line(X,Y,b.map((e,k)=>[k,e]),i==15||i==16?'var(--s-progress)':'var(--text-3)',i==15||i==16?2.5:1)).join('')+'</g>'})
const hexFig=()=>{let s='',A=[],a=44,ox=60,oy=34;for(let r=0;r<4;r++)for(let c=0;c<6;c++){const x=ox+c*a*S3+(r%2)*a*S3/2,y=oy+r*a*1.5;A.push([x,y])}
const B=A.map(([x,y])=>[x,y+a]),P=[...A,...B];for(const [x,y] of A)for(const [u,v] of B)if(Math.abs(Math.hypot(x-u,y-v)-a)<1)s+=`<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="var(--text-3)" stroke-width="1.5"/>`
return `<svg class="fig" viewBox="0 0 ${W} 280" role="img" aria-label="두 부격자로 된 벌집 격자">${s}${A.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="7" fill="var(--s-progress)"/>`).join('')}${B.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="6" fill="var(--bg)" stroke="currentColor" stroke-width="2"/>`).join('')}</svg>`}
// 이웃 다섯이 모두 다른 색인 꼭짓점
const fiveFig=()=>{const c=['#c8553d','#d9a400','#0f766e','#2f6fbf','#7a5bb5'],p=c.map((_,i)=>[280+100*Math.sin(i*2*Math.PI/5),128-100*Math.cos(i*2*Math.PI/5)])
return `<svg class="fig" viewBox="0 0 ${W} 250" role="img" aria-label="다섯 색 이웃에 둘러싸인 꼭짓점 v">${p.map(([x,y],i)=>`<line x1="280" y1="128" x2="${x}" y2="${y}" stroke="currentColor" stroke-width="1.5"/>`+(i==4?'':`<line x1="${x}" y1="${y}" x2="${p[i+1][0]}" y2="${p[i+1][1]}" stroke="var(--line-strong)" stroke-width="1.5"/>`)).join('')}<circle cx="280" cy="128" r="17" fill="var(--bg)" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/><text x="280" y="133" text-anchor="middle" style="font-size:14px;fill:currentColor">v</text>${p.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="15" fill="${c[i]}"/><text x="${x}" y="${y+5}" text-anchor="middle" style="fill:#fff;font-size:13px;font-weight:600">${i+1}</text>`).join('')}</svg>`}

// 이차식 n²+n+c가 n=0…999에서 소수인 횟수
const isP=n=>{if(n<2)return false;for(let d=2;d*d<=n;d++)if(n%d==0)return false;return true}
let PRI;const priFig=()=>{PRI??=Array.from({length:150},(_,i)=>{const c=2*i+1;let s=0;for(let n=0;n<1000;n++)s+=isP(n*n+n+c);return[c,s]})
return plot({x:[0,302],y:[0,640],yt:[0,200,400,600],xt:[1,100,200,300].map(v=>[v,v]),xl:'c',yl:'소수의 수',body:(X,Y)=>PRI.map(([c,s])=>`<circle cx="${X(c)}" cy="${Y(s)}" r="${s>450?4.5:3}" fill="${s>450?'var(--s-progress)':'var(--text-3)'}"/>`).join('')+`<text x="${X(41)+9}" y="${Y(581)+4}">c = 41</text><text x="${X(107)+9}" y="${Y(453)+4}">101 · 107</text>`})}

// 개선 예: k점 수와 띠틈 오차(explore.py의 값, 두 축 모두 로그)
const KP=[[900,.17242,'고른 격자'],[3600,.0113],[14400,.0113],[400,.000182,'10 × 10 네 번'],[320,.00003,'8 × 8 다섯 번']]
const kpFig=()=>{const l=Math.log10;return plot({x:[2.3,4.4],y:[-5,0],yt:[[0,'1'],[-2,'0.01'],[-4,'0.0001']],xt:[[l(300),'300'],[3,'1,000'],[4,'10,000']],xl:'k점 수',yl:'오차 / t',body:(X,Y)=>`<rect x="${X(2.3)}" y="${Y(-4)}" width="${X(3)-X(2.3)}" height="${Y(-5)-Y(-4)}" fill="var(--s-solved)" opacity=".12"/><text x="${X(3)+8}" y="${Y(-5)-8}">색칠한 곳이 목표</text>`+KP.map(([n,e,t])=>{const ok=n<=1000&&e<1e-4;return `<circle cx="${X(l(n))}" cy="${Y(l(e))}" r="5" ${ok?'fill="var(--s-solved)"':'fill="var(--bg)" stroke="var(--text-2)" stroke-width="2"'}/>`+(t?`<text x="${X(l(n))+11}" y="${Y(l(e))+4}">${t}</text>`:'')}).join('')})}

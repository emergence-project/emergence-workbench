# 공부 문제의 템플릿 시안. 틀(cap-*.html)은 앞 시안의 것을 쓴다. 웹을 빌드한 뒤 python3 build.py <index.html을 둘 곳>
import glob,re,os,sys
H=os.path.dirname(os.path.abspath(__file__)); A=os.path.join(H,'../../../../apps/web/dist/assets/'); P=os.path.join(H,'../2027-01-01-study-quiz-talk')
css=re.sub(r'@font-face\s*{[^}]*}','',''.join(open(glob.glob(A+x)[0]).read() for x in ['vendor-*.css','index-*.css']))
f=lambda n,d=H:open(f'{d}/{n}').read()
open(sys.argv[1]+'/index.html','w').write(f'''<!DOCTYPE html><html lang="ko" style="--ui-scale:1;--density:1"><head><meta charset="utf-8"><title>공부 문제의 템플릿 시안</title>
<meta name="claude:search" content="연구 앱의 공부 문제 화면 시안. 템플릿 다섯(고르기와 여러 개 고르기, O/X, 빈칸, 순서, 짧은 답)과 그림 · 코드를 두는 자료 칸, 맞음과 틀림, 결과 화면을 눌러 본다."><meta name="viewport" content="width=device-width,initial-scale=1">
<style>{css}</style><style>{f('mk.css')}</style></head><body>
<div id="desk">{f('cap-desk.html',P)}</div><div id="phone">{f('cap-phone.html',P)}</div>
<script>{f('body.js')}</script></body></html>''')

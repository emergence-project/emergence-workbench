# 문제 화면에서 대화가 이끄는 시안. 웹을 빌드한 뒤 이 폴더에서 python3 build.py
import glob,re,os
H=os.path.dirname(os.path.abspath(__file__)); A=os.environ.get('RW_DIST',os.path.join(H,'../../../../apps/web/dist/assets/'))
css=re.sub(r'@font-face\s*{[^}]*}','',''.join(open(glob.glob(A+x)[0]).read() for x in ['vendor-*.css','index-*.css']))
f=lambda n:open(f'{H}/{n}').read()
open(f'{H}/index.html','w').write(f'''<!DOCTYPE html><html lang="ko" style="--ui-scale:1;--density:1"><head><meta charset="utf-8"><title>문제 화면과 옆의 대화 시안</title>
<meta name="claude:search" content="연구 앱의 공부 문제 화면 시안. 가운데에서 문제를 풀고 오른쪽 대화가 힌트를 주거나 틀린 까닭을 되묻는다. 위의 노란 띠에서 장면과 대화가 이끄는 정도를 바꿔 본다."><meta name="viewport" content="width=device-width,initial-scale=1">
<style>{css}</style><style>{f('mk.css')}</style></head><body>
<div id="desk">{f('cap-desk.html')}</div><div id="phone">{f('cap-phone.html')}</div>
<script>{f('body.js')}</script></body></html>''')

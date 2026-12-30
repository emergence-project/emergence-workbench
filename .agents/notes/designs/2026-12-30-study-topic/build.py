import glob,re
A='/home/claude/emergence-workbench/apps/web/dist/assets/'
css=''.join(open(glob.glob(A+x)[0]).read() for x in ['vendor-*.css','index-*.css'])
css=re.sub(r'@font-face\s*{[^}]*}','',css)
r=lambda n:open(f'/tmp/cap-{n}.html').read()
def shell(n):
    s=r(n); s=re.sub(r'<script.*?</script>','',s,flags=re.S); i=s.index('<div class="shell'); j=s.rindex('</div>'); return s[i:j]
html=f'''<!DOCTYPE html><html lang="ko" style="--ui-scale:1;--density:1"><head><meta charset="utf-8"><title>공부 주제 화면 시안</title>
<meta name="claude:search" content="연구 앱의 공부 주제 화면 시안. 설명, 목차, 참고 자료, 노트, 작업물을 한 화면에 모으고, 왼쪽 목록에서 주제와 목차를 바꿔 본다."><meta name="viewport" content="width=device-width,initial-scale=1">
<style>{css}</style><style>{open('mk.css').read()}</style></head><body>
<div id="desk">{shell('desk')}</div><div id="phone">{shell('phone')}</div>
<template id="t-book">{r('book')}</template><template id="t-cards">{r('cards')}</template><template id="t-home">{r('home')}</template><template id="t-homep">{r('homep')}</template>
<script>{open('body.js').read()}</script></body></html>'''
open('index.html','w').write(html); print(len(html))

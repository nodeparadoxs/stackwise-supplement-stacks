#!/usr/bin/env python3
"""Check every external source link in ./site (excluding Amazon). Usage: python3 tools/check-links.py"""
import re, pathlib, subprocess, concurrent.futures as cf
urls=set()
for f in pathlib.Path('site').rglob('*.html'):
    for u in re.findall(r'href="(https?://[^"]+)"', f.read_text()):
        u=u.replace('&amp;','&')
        if 'amazon.com' not in u and 'vercel.app' not in u: urls.add(u)
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
def chk(u):
    r=subprocess.run(['curl','-s','-o','/dev/null','-w','%{http_code} %{url_effective}','-A',UA,'-H','Accept: text/html','--max-time','25',u],capture_output=True,text=True).stdout
    return u,r
bad=0
with cf.ThreadPoolExecutor(6) as ex:
    for u,r in sorted(ex.map(chk,sorted(urls))):
        code=r.split()[0] if r else '000'
        ok = code in ('200','203')
        if not ok: bad+=1
        print(('OK  ' if ok else 'BAD ')+r+('' if r.endswith(u) else '  <= '+u))
print(f'{len(urls)} links, {bad} not 200/203')

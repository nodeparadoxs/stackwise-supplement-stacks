import re,html,json,os,sys,time,subprocess,urllib.parse,hashlib
sys.path.insert(0,os.path.dirname(__file__))
from plan import PLAN
UA="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
CD=os.path.join(os.path.dirname(__file__),"html"); os.makedirs(CD,exist_ok=True)
def fetch(url,name):
    fn=os.path.join(CD,name)
    if os.path.exists(fn) and os.path.getsize(fn)>200000: return open(fn,encoding='utf-8',errors='ignore').read()
    for attempt in range(3):
        r=subprocess.run(["curl","-s","--compressed","-A",UA,"-H","Accept-Language: en-US,en;q=0.9","-H","Accept: text/html,application/xhtml+xml","-w","\n%{http_code}",url],capture_output=True,text=True,errors='ignore')
        body,code=r.stdout.rsplit("\n",1)
        if code=="200" and "captcha" not in body[:5000].lower() and len(body)>200000:
            open(fn,"w").write(body); time.sleep(2.5); return body
        print("  retry",code,len(body),file=sys.stderr); time.sleep(10)
    return ""
def parse(s):
    out=[]
    for p in re.split(r'(?=<div[^>]*data-component-type="s-search-result")',s)[1:]:
        m=re.search(r'data-asin="([A-Z0-9]{10})"',p)
        if not m: continue
        t=re.search(r'<h2[^>]*aria-label="([^"]+)"',p)
        title=html.unescape(t.group(1)) if t else ""
        sp=title.startswith("Sponsored Ad")
        title=re.sub(r'^Sponsored Ad - ','',title)
        b=re.search(r'<h2 class="a-size-mini s-line-clamp-1"><span class="a-size-base-plus a-color-base">([^<]+)</span>',p)
        pr=re.search(r'<span class="a-offscreen">\$([\d,.]+)</span>',p)
        rt=re.search(r'([\d.]+) out of 5 stars',p); rc=re.search(r'aria-label="([\d,]+) ratings"',p)
        img=re.search(r'class="s-image"[^>]*src="([^"]+)"',p) or re.search(r'src="(https://m\.media-amazon\.com/images/I/[^"]+)"[^>]*class="s-image"',p)
        out.append(dict(asin=m.group(1),sponsored=sp,title=title,brand=html.unescape(b.group(1)) if b else "",
          price=float(pr.group(1).replace(',','')) if pr else None,rating=float(rt.group(1)) if rt else None,
          ratings=int(rc.group(1).replace(',','')) if rc else None,image=img.group(1) if img else ""))
    return out
def pick(cands):
    for q,brand,must in cands:
        url="https://www.amazon.com/s?k="+urllib.parse.quote_plus(q)
        s=fetch(url,"s-"+hashlib.md5(q.encode()).hexdigest()[:10]+".html")
        res=parse(s)
        ok=[r for r in res if not r["sponsored"] and r["price"] and r["image"]
            and (not brand or re.search(brand,r["brand"]+" "+r["title"][:40],re.I))
            and (not must or re.search(must,r["title"],re.I))
            and not re.search(r'\b(pack of [2-9]|[2-9]-pack|2 pack|bundle|variety)\b',r["title"],re.I)]
        if ok:
            r=dict(ok[0]); r["query"]=q; r["alts"]=[(o["asin"],o["price"],o["title"][:70]) for o in ok[1:4]]; return r
        print("  no match:",q,len(res),file=sys.stderr)
    return None
if __name__=="__main__":
    outfn=os.path.join(os.path.dirname(__file__),"raw.json")
    out=json.load(open(outfn)) if os.path.exists(outfn) else {}
    for slug,pl in PLAN.items():
        if slug in out and all(k in out[slug] for k in "PF"): continue
        out[slug]={k:pick(pl[k]) if pl[k] else None for k in "PF"}
        print(slug,*(f"{k}:{(v or {}).get('asin')} ${(v or {}).get('price')} {(v or {}).get('brand')} | {(v or {}).get('title','')[:60]}" for k,v in out[slug].items()),sep="\n  ")
        json.dump(out,open(outfn,"w"),indent=1)

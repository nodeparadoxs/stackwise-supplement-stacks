import json,sys,os
fn='camel.json'; c=json.load(open(fn)) if os.path.exists(fn) else {}
# line: ASIN|image|price|priceDate|status|note
for line in sys.stdin:
    line=line.strip()
    if not line: continue
    a,img,pr,dt,st,*note=[x.strip() for x in line.split('|')]
    c[a]={"image":img,"price":float(pr) if pr else None,"priceDate":dt,"status":st,"note":note[0] if note else ""}
json.dump(c,open(fn,'w'),indent=1); print(len(c),'camel entries')

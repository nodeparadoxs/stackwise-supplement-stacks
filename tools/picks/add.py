import json,sys
p=json.load(open('picks.json'))
for line in sys.stdin:
    line=line.strip()
    if not line or line.startswith('#'): continue
    slug,t,asin,brand,price,units,perDay,title=[x.strip() for x in line.split('|')]
    p.setdefault(slug,{})[t]={"asin":asin,"brand":brand,"title":title,"price":float(price) if price not in('','-') else None,"units":float(units) if units else None,"perDay":float(perDay) if perDay else None}
json.dump(p,open('picks.json','w'),indent=1); print(len(p),'slugs')

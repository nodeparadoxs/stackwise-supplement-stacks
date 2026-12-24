import json, math
p=json.load(open('picks.json')); c=json.load(open('camel.json'))
out={}; missing=[]; dropped=[]
for slug,v in sorted(p.items()):
  ent={}
  for k,name in (('P','prime'),('F','frugal')):
    x=v.get(k)
    if not x or not x.get('asin'): continue
    cm=c.get(x['asin'])
    if not cm: missing.append((slug,k,x['asin'])); continue
    if cm['status']!='ok' and cm['status']!='search': dropped.append((slug,k,x['asin'],cm.get('note',''))); continue
    if cm['status']=='search': dropped.append((slug,k,x['asin'],'unverified price')); continue
    price=cm.get('price') or x.get('price')
    if not price: dropped.append((slug,k,x['asin'],'no price')); continue
    units=x.get('units'); per=x.get('perDay')
    monthly=None; asNeeded=False
    if units and per: monthly=round(price*30/(units/per),2)
    else: asNeeded=True
    ent[name]=dict(asin=x['asin'],brand=x['brand'],title=x['title'],price=round(float(price),2),
      priceDate=cm.get('priceDate') or '2026-11-27',priceChecked='2026-11-27',
      priceSource='camelcamelcamel' if 'amazon.com/dp' not in (cm.get('note') or '') else 'amazon.com',
      image=cm.get('image') or None,units=units,perDay=per,monthly=monthly,asNeeded=asNeeded)
  if ent: out[slug]=ent
json.dump(out,open('products.json','w'),indent=1)
both=[s for s,e in out.items() if 'prime' in e and 'frugal' in e]
print('slugs',len(out),'both',len(both),'products',sum(len(e) for e in out.values()))
print('only prime',[s for s,e in out.items() if 'frugal' not in e])
print('only frugal',[s for s,e in out.items() if 'prime' not in e])
print('missing',missing); print('dropped',dropped)
print('noimg',[(s,k) for s,e in out.items() for k,x in e.items() if not x['image']])
print('frugal>prime monthly',[(s,e['prime']['monthly'],e['frugal']['monthly']) for s,e in out.items() if 'prime' in e and 'frugal' in e and e['prime']['monthly'] and e['frugal']['monthly'] and e['frugal']['monthly']>e['prime']['monthly']])

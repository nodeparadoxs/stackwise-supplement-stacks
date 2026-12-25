(function(){
  // legacy hash routes from v1 (#/stack/x, #/ingredients, #/about)
  var h=location.hash.match(/^#\/(stack\/[a-z0-9-]+|ingredients|about)/); if(h){ location.replace("/"+h[1]+"/"); return; }
  var body=document.body, store={get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
  var HINTS={core:"Essentials: the 2 core picks to start with.",std:"Complete: the full stack.",prem:"Advanced: full stack plus optional extras with more caveats."};
  var ORDER={core:0,std:1,prem:2};
  function setTier(t){
    if(!HINTS[t]) t="std"; body.setAttribute("data-tier",t); store.set("sw-tier",t);
    document.querySelectorAll("[data-tier]").forEach(function(b){ if(b.tagName==="BUTTON") b.setAttribute("aria-pressed", String(b.getAttribute("data-tier")===t)); });
    document.querySelectorAll(".tier-hint").forEach(function(h){h.textContent=HINTS[t];});
    // stack pages: tier-aware safety notes + hidden count
    var visible={}, hidden=0;
    document.querySelectorAll(".item").forEach(function(li){ var m=li.className.match(/t-(core|std|prem)/); var on=m&&ORDER[m[1]]<=ORDER[t]; if(on) visible[li.getAttribute("data-ing-row")]=1; else hidden++; });
    document.querySelectorAll("[data-for]").forEach(function(li){ li.hidden=!li.getAttribute("data-for").split(" ").some(function(s){return visible[s];}); });
    var more=document.querySelector(".tier-more"); if(more) more.textContent = hidden ? hidden+" more ingredient(s) in higher tiers — switch to Advanced to see all." : "";
  }
  document.addEventListener("click",function(e){ var b=e.target.closest("button[data-tier]"); if(b) setTier(b.getAttribute("data-tier")); });
  setTier(store.get("sw-tier")||"std");

  // search + group filter (home & A–Z)
  var q=document.getElementById("q"), group="All";
  function filter(){
    var term=(q&&q.value||"").trim().toLowerCase(), any=false;
    document.querySelectorAll("[data-search]").forEach(function(c){ var ok=(!term||c.getAttribute("data-search").indexOf(term)>-1)&&(group==="All"||!c.hasAttribute("data-group")||(group==="Most proven"?c.hasAttribute("data-proven"):c.getAttribute("data-group")===group)); c.hidden=!ok; if(ok) any=true; });
    document.querySelectorAll("[data-grp]").forEach(function(s){ s.hidden=!s.querySelector("[data-search]:not([hidden])"); });
    var em=document.querySelector(".empty"); if(em) em.hidden=any;
  }
  if(q) q.addEventListener("input",function(){ filter(); var ps=document.getElementById("most-proven"); if(ps) ps.hidden = group!=="All" || !!q.value.trim(); });
  document.querySelectorAll(".chip").forEach(function(c){ c.addEventListener("click",function(){ group=c.getAttribute("data-g"); var ps=document.getElementById("most-proven"); if(ps) ps.hidden = group!=="All" || !!((q&&q.value||"").trim()); document.querySelectorAll(".chip").forEach(function(x){x.setAttribute("aria-pressed",String(x===c));}); filter(); }); });

  // ---- live Amazon prices (only when the build has Creators API credentials: <meta name="sw-live">) ----
  var DATA=null, DISC="Product prices and availability are accurate as of the date/time indicated and are subject to change. Any price and availability information displayed on Amazon at the time of purchase will apply to the purchase of this product.";
  function usd(n){return "$"+n.toFixed(2);}
  function when(){return new Date(DATA.generatedAt).toLocaleString("en-US",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"});}
  function monthly(el,d){ var u=parseFloat(el.units), p=parseFloat(el.perday); if(el.asneeded==="1"||!u||!p) return null; return d.price*30/(u/p); }
  function hydrate(root){
    if(!DATA) return; var meta={};
    document.querySelectorAll(".pick[data-asin]").forEach(function(el){ meta[el.getAttribute("data-asin")]={units:el.getAttribute("data-units"),perday:el.getAttribute("data-perday"),asneeded:el.getAttribute("data-asneeded")}; });
    root.querySelectorAll(".pick[data-asin]").forEach(function(el){
      var d=DATA.items[el.getAttribute("data-asin")]; if(!d) return;
      var img=el.querySelector("img.thumb"), ph=el.querySelector(".thumb.ph");
      if(d.image){ if(img) img.src=d.image; else if(ph){ var i=document.createElement("img"); i.className="thumb"; i.alt=""; i.width=72; i.height=72; i.loading="lazy"; i.referrerPolicy="no-referrer"; i.src=d.image; ph.replaceWith(i); } }
      var lp=el.querySelector(".live-price"), rel=el.querySelector(".rel"); if(!lp) return;
      if(d.price&&d.availability!=="UNAVAILABLE"){
        var m=monthly(meta[el.getAttribute("data-asin")],d);
        lp.innerHTML="<strong>"+(d.display||usd(d.price))+"</strong>"+(m?' <span class="muted">· ≈ '+usd(m)+"/mo</span>":"")+'<span class="asof">as of '+when()+"</span>";
      } else lp.innerHTML='<strong>Currently unavailable</strong><span class="asof">as of '+when()+"</span>";
      lp.hidden=false; if(rel) rel.hidden=true;
    });
    root.querySelectorAll(".price-note:not(.note-one)").forEach(function(n){ n.textContent=DISC+" Prices retrieved "+when()+"."; });
    root.querySelectorAll(".tl[data-pairs]").forEach(function(t){
      var pairs=JSON.parse(t.getAttribute("data-pairs")), P=0,F=0,n=0,miss=0;
      pairs.forEach(function(pr){ var a=DATA.items[pr[0]], b=DATA.items[pr[1]]; if(!a||!b||!a.price||!b.price||a.availability==="UNAVAILABLE"||b.availability==="UNAVAILABLE"){miss++;return;}
        var ma=monthly(meta[pr[0]]||{},a), mb=monthly(meta[pr[1]]||{},b); P+=ma==null?a.price:ma; F+=mb==null?b.price:mb; n++; });
      var lc=t.querySelector(".live-cost"); if(!lc||!n) return;
      lc.innerHTML="Live estimate: <strong>Prime ≈ "+usd(P)+"/mo</strong> · <strong>Frugal Prime ≈ "+usd(F)+"/mo</strong> ("+n+" item(s)"+(miss?", "+miss+" unavailable not counted":"")+"). Prices from Amazon, as of "+when()+".";
      lc.hidden=false;
    });
  }
  if(document.querySelector('meta[name="sw-live"]')&&window.fetch){
    fetch("/api/prices/",{credentials:"omit"}).then(function(r){return r.ok?r.json():null;}).then(function(j){
      if(!j||!j.live||!j.items||!j.generatedAt) return;
      if(Date.now()-new Date(j.generatedAt).getTime()>24*3600*1000) return;   // never show data older than 24h
      DATA=j; window.__swHydrate=hydrate; hydrate(document);
    }).catch(function(){});
  }

  // ingredient modal
  var modal=document.getElementById("modal"); if(!modal) return;
  var panel=modal.querySelector(".m-panel"), mbody=modal.querySelector(".m-body"), lastFocus=null;
  function focusables(){ return Array.prototype.filter.call(panel.querySelectorAll('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])'),function(el){return el.offsetParent!==null;}); }
  function open(slug,trigger){
    var t=document.getElementById("tpl-"+slug); if(!t) return false;
    lastFocus=trigger||document.activeElement; mbody.innerHTML=""; mbody.appendChild(t.content.cloneNode(true));
    hydrate(mbody); modal.hidden=false; body.classList.add("modal-open"); panel.scrollTop=0;
    var c=modal.querySelector(".m-close"); c&&c.focus(); return true;
  }
  function close(){ if(modal.hidden) return; modal.hidden=true; body.classList.remove("modal-open"); mbody.innerHTML=""; if(lastFocus&&lastFocus.focus) lastFocus.focus(); }
  document.addEventListener("click",function(e){
    var a=e.target.closest("[data-ing]");
    if(a && !modal.contains(a) && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button===0){ if(open(a.getAttribute("data-ing"),a)) e.preventDefault(); return; }
    if(e.target.closest("[data-close]")) close();
  });
  document.addEventListener("keydown",function(e){
    if(modal.hidden) return;
    if(e.key==="Escape"){ e.preventDefault(); close(); return; }
    if(e.key==="Tab"){ var f=focusables(); if(!f.length) return; var first=f[0], last=f[f.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();} else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();} }
  });
})();

(function(){
  var el=document.getElementById("sw-build-data"); if(!el) return;
  var D=JSON.parse(el.textContent), ING=D.ing, STACKS=D.stacks, TAG=D.tag;
  var BUCKETS=["Day 1 (within hours)","1–2 weeks","2–4 weeks","4–8 weeks","8–12+ weeks"];
  var EVL={strong:"Strong",moderate:"Moderate",emerging:"Emerging"}, EVO={strong:0,moderate:1,emerging:2};
  var TIER_INC={core:["core"],std:["core","std"],prem:["core","std","prem"]}, TIER_LABEL={core:"Essentials",std:"Complete",prem:"Advanced"};
  var state={mode:"prime",items:[]};   // items: [{s, k:null|"prime"|"frugal", src}]
  var $=function(id){return document.getElementById(id);};
  function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  function has(s){return state.items.some(function(x){return x.s===s;});}
  var PURCHASE_BLOCKS=[["huperzine-a","alpha-gpc"],["huperzine-a","citicoline"]];
  function blockedPartners(s){
    var partners=[];
    PURCHASE_BLOCKS.forEach(function(pair){
      if(pair.indexOf(s)<0||!pair.every(function(other){return has(other);})) return;
      pair.forEach(function(other){if(other!==s&&has(other)&&partners.indexOf(other)<0) partners.push(other);});
    });
    return partners;
  }
  function shortName(n){return n.replace(/ \(.*\)$/,"");}

  // ---------- URL state ----------
  function parseURL(){
    var p=new URLSearchParams(location.search), dupes=[];
    state.mode=p.get("m")==="frugal"?"frugal":"prime";
    state.items=[];
    function add(s,k,src){ if(!ING[s]) return; if(has(s)){ if(dupes.indexOf(s)<0) dupes.push(s); return; } state.items.push({s:s,k:(k==="prime"||k==="frugal")?k:null,src:src||null}); }
    (p.get("s")||"").split(",").filter(Boolean).forEach(function(part){
      var b=part.split(":"), st=STACKS[b[0]], t=TIER_INC[b[1]]?b[1]:"std"; if(!st) return;
      st.items.forEach(function(x){ if(TIER_INC[t].indexOf(x.tier)>-1) add(x.ing,null,st.name+" · "+TIER_LABEL[t]); });
    });
    (p.get("i")||"").split(",").filter(Boolean).forEach(function(part){ var b=part.split(":"); add(b[0],b[1],null); });
    state.dupes=dupes;
  }
  function shareURL(){
    var i=state.items.map(function(x){return x.s+(x.k?":"+x.k:"");}).join(",");
    return location.origin+"/build/"+(i?"?i="+i+"&m="+state.mode:"");
  }
  function syncURL(){ try{ history.replaceState(null,"",state.items.length?"?i="+state.items.map(function(x){return x.s+(x.k?":"+x.k:"");}).join(",")+"&m="+state.mode:location.pathname); }catch(e){} }

  // ---------- product choice ----------
  function choice(x){   // returns {kind, p, fallback} or null
    var g=ING[x.s]; if(g.buy!=="amazon") return null;
    var want=x.k||state.mode, p=g[want], kind=want;
    if(!p){ var other=want==="prime"?"frugal":"prime"; if(g[other]){ p=g[other]; kind=other; } }
    if(!p) return {kind:want,p:null};
    return {kind:kind,p:p,fallback:kind!==want};
  }
  function pscale(p){ var m=p.an?p.price:p.monthly; return m<8?1:m<15?2:m<30?3:4; }
  function bars(n){ var s=""; for(var i=0;i<4;i++) s+=i<n?"$":""; var d=""; for(var j=n;j<4;j++) d+="$"; return '<span class="scale" role="img" aria-label="Relative cost '+n+' of 4">'+s+'<span class="dim">'+d+'</span></span>'; }
  function stackScale(n){ return n<30?"$":n<70?"$$":n<130?"$$$":"$$$$"; }
  function thumbHTML(g,p){ return p&&p.img?'<img class="thumb" src="'+esc(p.img)+'" alt="" width="56" height="56" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'<span class="thumb ph" aria-hidden="true"></span>'; }
  function dp(asin){ return "https://www.amazon.com/dp/"+asin+"/"+(TAG?"?tag="+encodeURIComponent(TAG):""); }

  // ---------- catalog list ----------
  function renderCatalog(){
    var term=($("bq").value||"").trim().toLowerCase(), goal=$("bgoal").value, ev=$("bev").value, ul=$("blist"), n=0, html="";
    Object.keys(ING).sort(function(a,b){return ING[a].name.localeCompare(ING[b].name);}).forEach(function(s){
      var g=ING[s];
      if(term && (g.name+" "+(g.aka||"")+" "+g.short).toLowerCase().indexOf(term)<0) return;
      if(goal && g.goals.map(function(o){return o.id;}).indexOf(goal)<0 && g.cats.indexOf(goal)<0) return;
      if(ev && g.best!==ev) return;
      n++;
      var added=has(s);
      html+='<li><span class="grow"><strong>'+esc(g.name)+'</strong><span class="small">'+esc(g.short)+'</span><span class="evs">'+(g.best?'<span class="pill ev-'+g.best+'">'+EVL[g.best]+'</span>':'')+(g.buy!=="amazon"?'<span class="pill tag-ask">Check first</span>':'')+'</span></span>'+
        '<button type="button" class="b-add" data-add="'+s+'"'+(added?" disabled":"")+'>'+(added?"Added":"+ Add")+'</button></li>';
    });
    ul.innerHTML=html||'<li class="b-empty">No ingredients match.</li>';
  }

  // ---------- stack ----------
  function renderStack(){
    var ul=$("bstack");
    $("bcount").textContent=state.items.length?state.items.length+" ingredient"+(state.items.length>1?"s":""):"";
    if(!state.items.length){ ul.innerHTML='<li class="b-empty">Your stack is empty. Add ingredients on the left, or load an existing stack.</li>'; return; }
    ul.innerHTML=state.items.map(function(x){
      var g=ING[x.s], c=choice(x), partners=blockedPartners(x.s), blocked=partners.length>0, side="";
      var info="";
      if(g.buy!=="amazon") info='<span class="ask">'+(g.buy==="test-first"?"🩺 Ask your doctor / get tested first":"💊 Ask your pharmacist first")+'</span>';
      else if(blocked) info='<span class="ask">Purchase link withheld while combined with '+esc(names(partners))+'. Remove one to restore it.</span>';
      else if(c&&c.p) info=bars(pscale(c.p))+' <span class="small muted">'+esc(c.p.brand)+(c.fallback?" (only verified pick)":"")+'</span>';
      else info='<span class="small muted">No verified product yet</span>';
      var swap="";
      if(!blocked&&g.buy==="amazon"&&g.prime&&g.frugal){ var cur=c.kind;
        swap='<button type="button" class="b-mini" data-swap="'+x.s+'" title="Switch this item between Prime and Frugal Prime">Using: '+(cur==="prime"?"Prime":"Frugal Prime")+' ⇄</button>'; }
      return '<li>'+thumbHTML(g,blocked?null:c&&c.p)+'<div><div class="nm"><a href="/ingredient/'+x.s+'/" data-ing="'+x.s+'">'+esc(g.name)+'</a></div><div class="small muted">'+esc(g.short)+(x.src?" · from "+esc(x.src):"")+'</div><div class="b-actions">'+swap+'<button type="button" class="more" data-ing="'+x.s+'">Details &amp; warnings</button></div></div><div class="b-side">'+info+' <button type="button" class="b-remove" data-rm="'+x.s+'" aria-label="Remove '+esc(g.name)+'">Remove</button></div></li>';
    }).join("");
  }

  // ---------- benefits ----------
  function renderBenefits(){
    var box=$("bbenefits");
    if(!state.items.length){ box.innerHTML='<p class="b-empty">Add ingredients to see what they have been studied for.</p>'; return; }
    var groups={}, order=[];
    state.items.forEach(function(x){
      var g=ING[x.s];
      if(!g.goals.length){ var k="General / other uses"; (groups[k]=groups[k]||[]).push({name:g.name,s:x.s,ev:null,claim:g.short}); if(order.indexOf(k)<0) order.push(k); return; }
      g.goals.forEach(function(o){ var k=o.name; (groups[k]=groups[k]||[]).push({name:g.name,s:x.s,ev:o.ev,claim:o.claim}); if(order.indexOf(k)<0) order.push(k); });
    });
    order.sort(function(a,b){ var sa=groups[a].some(function(i){return i.ev==="strong";})?0:1, sb=groups[b].some(function(i){return i.ev==="strong";})?0:1; return sa-sb || groups[b].length-groups[a].length || a.localeCompare(b); });
    box.innerHTML='<div class="b-benefits">'+order.map(function(k){
      var list=groups[k].slice().sort(function(a,b){return (EVO[a.ev]==null?3:EVO[a.ev])-(EVO[b.ev]==null?3:EVO[b.ev]);});
      return '<div class="b-goal"><h3>'+esc(k)+' <span class="small muted">· '+list.length+' item'+(list.length>1?"s":"")+'</span></h3><ul>'+list.map(function(i){return '<li><a href="/ingredient/'+i.s+'/" data-ing="'+i.s+'">'+esc(shortName(i.name))+'</a> '+(i.ev?'<span class="pill ev-'+i.ev+'">'+EVL[i.ev]+'</span> ':"")+'<span class="small">'+esc(i.claim)+'</span></li>';}).join("")+'</ul></div>';
    }).join("")+'</div><p class="small muted">Grouped by the goal each ingredient was studied for. Evidence badges rate the research for that goal. “Studied for” does not mean it will work for you.</p>';
  }

  // ---------- timeline ----------
  function renderTimeline(){
    var box=$("btimeline");
    if(!state.items.length){ box.innerHTML='<p class="b-empty">Add ingredients to see a week-by-week timeline.</p>'; return; }
    var out='<div class="tl-grid">';
    BUCKETS.forEach(function(label,b){
      var its=state.items.filter(function(x){return ING[x.s].tl.b===b;});
      out+='<div class="tl-bucket'+(its.length?"":" empty-b")+'"><h3>'+esc(label)+'</h3>'+(its.length?'<ul>'+its.map(function(x){var g=ING[x.s];return '<li><a href="/ingredient/'+x.s+'/" data-ing="'+x.s+'"><strong>'+esc(shortName(g.name))+'</strong></a> — '+esc(g.tl.note)+' <span class="small muted">When to take: '+esc(g.tl.when)+'.</span></li>';}).join("")+'</ul>':'<p class="small muted">Nothing in your stack is typically noticed in this window.</p>')+'</div>';
    });
    box.innerHTML=out+'</div><p class="small muted">Windows show when studies typically measured or reported effects with daily use. They are averages from research, not a promise — give a supplement the full window before judging it, and stop if you notice side effects.</p>';
  }

  // ---------- safety ----------
  var STIM=["caffeine","green-tea-extract"], MILD_STIM=["rhodiola","panax-ginseng"];
  var POTASSIUM=["coconut-water","electrolytes"], SODIUM=["sodium-bicarbonate","electrolytes","ors"];
  var SEROTONIN=["same","st-johns-wort","saffron"];
  function names(a){return a.map(function(s){return shortName(ING[s].name);}).join(" + ");}
  function renderSafety(){
    var S=state.items.map(function(x){return x.s;}), W=[];
    function inAll(a){return a.every(function(s){return S.indexOf(s)>-1;});}
    function some(a){return a.filter(function(s){return S.indexOf(s)>-1;});}
    (state.dupes||[]).forEach(function(s){});
    if(state.dupes&&state.dupes.length) W.push(["info","Duplicate merged: "+names(state.dupes)+" appeared more than once (for example in two loaded stacks) and "+(state.dupes.length>1?"are":"is")+" listed only once."]);
    if(inAll(["same","st-johns-wort"])) W.push(["danger","Do not combine SAMe and St. John's wort — together they can cause serotonin syndrome."]);
    if(S.indexOf("huperzine-a")>-1 && some(["alpha-gpc","citicoline"]).length) W.push(["danger","Huperzine A plus "+names(some(["alpha-gpc","citicoline"]))+" can cause additive cholinergic effects (nausea, sweating, cramps, slow heart rate). Choose one. Purchase links for these ingredients are withheld until one is removed. Never combine Huperzine A with prescription Alzheimer's drugs."]);
    var st=some(STIM), mild=some(MILD_STIM);
    if(st.length>1) W.push(["warn","Stacking stimulants: "+names(st)+" both contain caffeine/stimulant compounds. Count total caffeine (keep under ~400 mg/day, less if sensitive or pregnant)."]);
    else if(st.length===1&&mild.length) W.push(["info",names(st)+" plus stimulating herbs ("+names(mild)+") may add to jitteriness or raise heart rate in sensitive people."]);
    var ser=some(SEROTONIN); if(ser.length>1 && !(ser.length===2&&inAll(["same","st-johns-wort"]))) W.push(["warn","Several serotonin-active ingredients: "+names(ser)+". Use one at a time and avoid combining with antidepressants unless your prescriber agrees."]);
    if(S.indexOf("zinc")>-1) W.push(["info","Zinc: keep total supplemental zinc at or under 40 mg/day long-term (copper deficiency). Check multivitamins and lozenges too."]);
    if(S.indexOf("vitamin-b6")>-1) W.push(["info","Vitamin B6: stay under 100 mg/day from all sources, including B-complex products — high doses damage nerves."]);
    if(S.indexOf("vitamin-d3")>-1) W.push(["info","Vitamin D: count vitamin D from multivitamins, calcium + D products and other stacks; stay within recommended limits unless your doctor advises otherwise."]);
    if(S.indexOf("vitamin-d3")>-1&&S.indexOf("calcium")>-1) W.push(["info","Calcium + vitamin D is a common bone combination, but too much supplemental calcium may raise kidney-stone risk — count calcium from food."]);
    var fs=some(["vitamin-d3","vitamin-k2","omega-3","algae-omega-3","lutein-zeaxanthin","lycopene","astaxanthin"]);
    if(fs.length>=3) W.push(["info","Several fat-soluble nutrients ("+names(fs)+"): take them with a meal containing fat, and don't exceed label doses."]);
    if(some(["omega-3","algae-omega-3"]).length>1) W.push(["warn","Duplicate omega-3 sources: "+names(some(["omega-3","algae-omega-3"]))+". Choose one fish/algae oil so you don't double the dose (higher doses are linked to atrial fibrillation)."]);
    if(S.indexOf("magnesium")>-1&&some(["electrolytes"]).length) W.push(["info","Magnesium also appears in some electrolyte mixes — count the total (supplemental magnesium upper limit 350 mg/day)."]);
    if(S.indexOf("l-citrulline")>-1&&S.indexOf("citrulline-malate")>-1) W.push(["warn","L-citrulline and citrulline malate overlap — you only need one."]);
    if(some(POTASSIUM).length>1) W.push(["info","More than one potassium source ("+names(some(POTASSIUM))+"): caution with kidney disease or ACE inhibitors/ARBs/spironolactone."]);
    if(some(SODIUM).length>1) W.push(["info","More than one high-sodium product ("+names(some(SODIUM))+"): caution with high blood pressure, heart or kidney disease."]);
    if(S.indexOf("iron")>-1&&S.indexOf("calcium")>-1) W.push(["info","Calcium reduces iron absorption — take them at different times."]);
    if(S.indexOf("melatonin")>-1&&some(["ashwagandha","lavender-oil","chamomile","glycine"]).length) W.push(["info","Several calming/sleep ingredients together can add to morning grogginess; add one at a time."]);
    var tf=S.filter(function(s){return ING[s].buy==="test-first";}), pf=S.filter(function(s){return ING[s].buy==="pharmacist-first";});
    if(tf.length) W.push(["warn","Test first: "+names(tf)+" should only be taken after a test or diagnosis by a clinician. We don't link products for "+(tf.length>1?"these":"this")+"."]);
    if(pf.length) W.push(["warn","Pharmacist first: "+names(pf)+" can interact with many medicines. Check with a pharmacist or doctor first. We don't link products for "+(pf.length>1?"these":"this")+"."]);
    if(S.indexOf("ashwagandha")>-1) W.push(["info","Ashwagandha: avoid if pregnant, breastfeeding, or with thyroid, autoimmune or liver disease."]);
    if(S.indexOf("vitamin-k2")>-1) W.push(["info","Vitamin K2 counteracts warfarin — don't take it without your prescriber."]);
    if(S.indexOf("berberine")>-1) W.push(["info","Berberine interacts with many drugs and can add to diabetes medicines (low blood sugar)."]);
    if(S.length>=8) W.push(["info","That's a lot of products ("+S.length+"). More isn't always better: start with a few, add one at a time, and watch for side effects."]);
    var box=$("bsafety");
    if(!S.length){ box.innerHTML='<p class="b-empty">Add ingredients to run the safety and overlap check.</p>'; return; }
    if(!W.length) W.push(["ok","No duplicate ingredients or known risky combinations found among the items in your stack. Still check each ingredient's warnings and interactions, especially if you take medication."]);
    box.innerHTML='<ul class="warn-list">'+W.map(function(w){return '<li class="w-'+w[0]+'">'+(w[0]==="danger"?"⛔ ":w[0]==="warn"?"⚠️ ":w[0]==="ok"?"✅ ":"ℹ️ ")+esc(w[1])+'</li>';}).join("")+'</ul><p class="small muted">This check covers common overlaps only and is not medical advice. Tap any ingredient for its full warnings and interactions.</p>';
  }

  // ---------- buy list ----------
  function cartURL(asins){ return "https://www.amazon.com/gp/aws/cart/add.html?"+asins.map(function(a,i){return "ASIN."+(i+1)+"="+encodeURIComponent(a)+"&Quantity."+(i+1)+"=1";}).join("&")+(TAG?"&AssociateTag="+encodeURIComponent(TAG):""); }
  function buyAllHTML(){
    var asins=[], skipped=[], held=[];
    state.items.forEach(function(x){ var g=ING[x.s], c=choice(x);
      if(blockedPartners(x.s).length){ held.push(g.name.replace(/ \(.*\)$/,"")); return; }
      if(g.buy==="amazon"&&c&&c.p&&c.p.asin){ if(asins.indexOf(c.p.asin)<0) asins.push(c.p.asin); } else skipped.push(g.name.replace(/ \(.*\)$/,"")); });
    if(!asins.length&&!skipped.length&&!held.length) return "";
    var note="";
    if(held.length) note+='<p class="small muted buyall-note">Leaves out '+esc(held.join(", "))+' because purchase links for these are withheld while they are combined (see the safety check).</p>';
    if(skipped.length) note='<p class="small muted buyall-note">'+(asins.length?"Skips "+skipped.length+" item"+(skipped.length>1?"s":"")+" without a verified product link or marked ask-your-doctor or ask-your-pharmacist: "+esc(skipped.join(", "))+".":"No Buy all link: none of the items in your stack has a verified Amazon product link that can be included.")+'</p>';
    var btn=asins.length?'<div class="buyall-cell"><a class="buy buyall" id="bbuyall" href="'+esc(cartURL(asins))+'" target="_blank" rel="sponsored nofollow noopener">🛒 Buy all '+asins.length+' on Amazon</a>'+(TAG?'<span class="paid">(paid link)</span>':"")+'</div><p class="small muted buyall-how">Adds the verified picks in your buy list ('+(state.mode==="prime"?"Prime":"Frugal Prime")+' preference, including any per-item swaps) to your Amazon cart. Review quantities and prices there before checking out.</p>':"";
    return '<div class="buyall-box">'+btn+note+'</div>';
  }
  var buyText="";
  function renderBuy(){
    var box=$("bbuy");
    if(!state.items.length){ box.innerHTML='<p class="b-empty">Add ingredients to generate a buy list.</p>'; $("bcopy").disabled=true; $("bshare").disabled=true; return; }
    $("bcopy").disabled=false; $("bshare").disabled=false;
    var total=0, priced=0, blocked=0, lines=[], html="";
    state.items.forEach(function(x,idx){
      var g=ING[x.s], c=choice(x), partners=blockedPartners(x.s), n=idx+1;
      if(partners.length){
        blocked++;
        html+='<li><span class="thumb ph" aria-hidden="true"></span><div><strong>'+n+'. '+esc(g.name)+'</strong><br><span class="ask">Purchase link withheld while combined with '+esc(names(partners))+'. Remove one ingredient to restore the link.</span></div></li>';
        lines.push(n+". "+g.name+" — purchase link withheld while combined with "+names(partners)+"; remove one ingredient to restore the link."); return;
      }
      if(g.buy!=="amazon"){
        html+='<li><span class="thumb ph" aria-hidden="true"></span><div><strong>'+n+'. '+esc(g.name)+'</strong><br><span class="ask">'+(g.buy==="test-first"?"🩺 Ask your doctor / get tested first":"💊 Ask your pharmacist first")+'</span></div></li>';
        lines.push(n+". "+g.name+" — "+(g.buy==="test-first"?"ask your doctor / get tested first":"ask your pharmacist first")+" (no product link)"); return; }
      if(c&&c.p){
        var p=c.p, label=c.kind==="prime"?"Prime":"Frugal Prime";
        total+=p.an?p.price:p.monthly; priced++;
        html+='<li class="pick" data-asin="'+p.asin+'" data-units="'+(p.units||"")+'" data-perday="'+(p.perDay||"")+'" data-asneeded="'+(p.an?1:0)+'">'+thumbHTML(g,p)+'<div><strong>'+n+'. '+esc(g.name)+'</strong> <span class="pick-label"'+(c.kind==="frugal"?' style="background:#9a6412"':"")+'>'+label+'</span>'+(c.fallback?' <span class="small muted">(only verified pick)</span>':"")+'<span class="bt">'+esc(p.brand)+' — '+esc(p.title)+'</span><span class="pick-price"><span class="rel">'+bars(pscale(p))+' <span class="muted">relative cost</span></span><span class="live-price" hidden></span></span><a class="buy sm" href="'+esc(dp(p.asin))+'" target="_blank" rel="sponsored nofollow noopener">View on Amazon</a> '+(TAG?'<span class="paid">(paid link)</span>':"")+'</div></li>';
        lines.push(n+". "+g.name+" — "+label+": "+p.brand+" — "+dp(p.asin));
      } else {
        html+='<li><span class="thumb ph" aria-hidden="true"></span><div><strong>'+n+'. '+esc(g.name)+'</strong><span class="bt">No verified product yet.</span><a class="buy sm" href="'+esc(g.q)+'" target="_blank" rel="sponsored nofollow noopener">Search Amazon</a> '+(TAG?'<span class="paid">(paid link)</span>':"")+'</div></li>';
        lines.push(n+". "+g.name+" — search Amazon: "+g.q);
      }
    });
    var lvl=priced?stackScale(total):null;
    var head='<div class="b-costline"><span><strong>'+state.items.length+'</strong> ingredient'+(state.items.length>1?"s":"")+'</span>'+(lvl?'<span>Relative cost of the list: <strong>'+bars(lvl.length)+'</strong> <span class="small muted">('+priced+' product'+(priced>1?"s":"")+', '+(state.mode==="prime"?"Prime":"Frugal Prime")+' preference'+(blocked?'; excludes '+blocked+' safety-held item'+(blocked>1?'s':''):'')+')</span></span>':(blocked?'<span class="ask">Cost estimate excludes '+blocked+' safety-held item'+(blocked>1?'s':'')+'.</span>':""))+'</div>';
    box.innerHTML=head+buyAllHTML()+'<ol class="buy-list" style="list-style:none">'+html+'</ol>'+(TAG?'<p class="small muted">As an Amazon Associate I earn from qualifying purchases. StackWise may earn a commission at no extra cost to you.</p>':"")+'<p class="price-note" data-static="1">Cost is shown as relative levels ($ to $$$$), not prices. Check the current price and label on Amazon before you buy.</p>';
    buyText="My StackWise stack ("+(state.mode==="prime"?"Prime":"Frugal Prime")+" picks)\n"+lines.join("\n")+"\n\n"+shareURL()+(TAG?"\n\nAs an Amazon Associate I earn from qualifying purchases.":"");
    if(window.__swHydrate) window.__swHydrate(box);
  }

  function renderAll(){
    renderCatalog(); renderStack(); renderBenefits(); renderTimeline(); renderSafety(); renderBuy(); syncURL();
    document.querySelectorAll("[data-mode]").forEach(function(b){ b.setAttribute("aria-pressed",String(b.getAttribute("data-mode")===state.mode)); });
  }
  function addStack(){
    var id=$("bstacksel").value, t=$("btiersel").value, st=STACKS[id]; if(!st) return;
    var added=0, dup=[];
    st.items.forEach(function(x){ if(TIER_INC[t].indexOf(x.tier)<0) return; if(has(x.ing)){dup.push(x.ing);return;} state.items.push({s:x.ing,k:null,src:st.name+" · "+TIER_LABEL[t]}); added++; });
    state.dupes=dup; renderAll();
    $("bstatus").textContent="Loaded "+st.name+" ("+TIER_LABEL[t]+"): "+added+" added"+(dup.length?", "+dup.length+" already in your stack":"")+".";
  }
  function copy(text,msg){
    function done(){ $("bstatus").textContent=msg; }
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done,fallback); else fallback();
    function fallback(){ var ta=document.createElement("textarea"); ta.value=text; document.body.appendChild(ta); ta.select(); try{document.execCommand("copy"); done();}catch(e){ $("bstatus").textContent="Copy failed — select and copy manually: "+text; } ta.remove(); }
  }

  // ---------- events ----------
  document.addEventListener("click",function(e){
    var b=e.target.closest("button"); if(!b) return;
    if(b.hasAttribute("data-add")){ var s=b.getAttribute("data-add"); if(!has(s)) state.items.push({s:s,k:null,src:null}); state.dupes=[]; renderAll(); }
    else if(b.hasAttribute("data-rm")){ var r=b.getAttribute("data-rm"); state.items=state.items.filter(function(x){return x.s!==r;}); state.dupes=[]; renderAll(); }
    else if(b.hasAttribute("data-swap")){ var w=b.getAttribute("data-swap"); state.items.forEach(function(x){ if(x.s===w){ var cur=x.k||state.mode; x.k=cur==="prime"?"frugal":"prime"; } }); renderAll(); }
    else if(b.hasAttribute("data-mode")){ state.mode=b.getAttribute("data-mode"); state.items.forEach(function(x){x.k=null;}); renderAll(); }
    else if(b.id==="bload") addStack();
    else if(b.id==="bclear"){ state.items=[]; state.dupes=[]; renderAll(); $("bstatus").textContent="Stack cleared."; }
    else if(b.id==="bcopy") copy(buyText,"Buy list copied.");
    else if(b.id==="bshare") copy(shareURL(),"Shareable link copied.");
  });
  ["bq","bgoal","bev"].forEach(function(id){ $(id).addEventListener(id==="bq"?"input":"change",renderCatalog); });
  window.addEventListener("popstate",function(){ parseURL(); renderAll(); });

  parseURL(); renderAll();
})();

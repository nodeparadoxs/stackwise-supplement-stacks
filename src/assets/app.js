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

/* ============================================================
   AURAFORTHEWIN (AFTW) — Boutique
   Pour modifier les prix / tailles : PRODUCTS ci-dessous.
   Frais de livraison modifiables dans CONFIG.
============================================================ */
const CONFIG = {
  currency: "FCFA",
  delivery: {
    dakar:  { label: "Livraison — Dakar",       small: "Dakar & proche banlieue", price: 2000 },
    hors:   { label: "Livraison — Hors Dakar",  small: "Thiès, Mbour, Saint-Louis…", price: 3500 },
    retrait:{ label: "Retrait sur rendez-vous", small: "À convenir avec la marque", price: 0 }
  }
};

/* Catalogue officiel — AURAFORTHEWIN_CATALOGUE_RD.pdf */
const PRODUCTS = [
  { id:"01", name:"Black Crochet Beanie", desc:"Bonnet crocheté noir, logo AFTW brodé.", price:6000,  sizes:["Standard"],        cat:"accessoires", badge:"Accessoire", img:"assets/img/01-black-crochet-beanie.webp" },
  { id:"02", name:"White Crochet Beanie", desc:"Bonnet crocheté blanc, logo AFTW brodé.", price:6000,  sizes:["Standard"],        cat:"accessoires", badge:"Accessoire", img:"assets/img/02-white-crochet-beanie.webp" },
  { id:"03", name:"Pink Waffle Henley",   desc:"Henley manches longues rose, boutonnage signature.", price:12000, sizes:["M","L","XL"], cat:"hauts", badge:"Henley", img:"assets/img/03-pink-waffle-henley.webp" },
  { id:"04", name:"Black Waffle Henley",  desc:"Henley manches longues noir, signature verticale.", price:12000, sizes:["M","L","XL"], cat:"hauts", badge:"Henley", img:"assets/img/04-black-waffle-henley.webp" },
  { id:"05", name:"Camo Zip Hoodie",      desc:"Hoodie zippé gris et camo, logo AFTW poitrine.", price:13000, sizes:["L","XL","XXL"], cat:"hauts", badge:"Hoodie", img:"assets/img/05-camo-zip-hoodie.webp" },
  { id:"06", name:"Black Sweat Shorts",   desc:"Short en molleton noir, cordons blancs.", price:7000,  sizes:["L","XL","XXL"], cat:"bas", badge:"Short", img:"assets/img/06-black-sweat-shorts.webp" },
  { id:"07", name:"Grey Sweat Shorts",    desc:"Short en molleton gris, cordons blancs.", price:7000,  sizes:["L","XL","XXL"], cat:"bas", badge:"Short", img:"assets/img/07-grey-sweat-shorts.webp" },
  { id:"08", name:"Redemption Long Sleeve", desc:"Haut blanc manches longues — devant logo AFTW, dos imprimé.", price:10000, sizes:["L","XL","XXL"], cat:"hauts", badge:"Long Sleeve",
    img:"assets/img/08-redemption-longsleeve-front.webp", img2:"assets/img/08-redemption-longsleeve-back.webp" }
];

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = n => n.toLocaleString("fr-FR").replace(/\u202F/g," ") + " " + CONFIG.currency;
const byId = id => PRODUCTS.find(p => p.id === id);
const esc = s => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---------- State ---------- */
let cart = [];
try { cart = JSON.parse(localStorage.getItem("aftw_cart_v1") || "[]"); } catch(e){ cart = []; }
let currentFilter = "tous";
let modalProduct = null, modalSize = null, modalQty = 1, modalView = 1;
let collView = 1;
const selectedSize = {}; PRODUCTS.forEach(p => selectedSize[p.id] = p.sizes[0]);
let STOCK = null; /* stock public via /api/stock (admin) */

function saveCart(){ try{ localStorage.setItem("aftw_cart_v1", JSON.stringify(cart)); }catch(e){} }
function cartCount(){ return cart.reduce((a,i)=>a+i.qty,0); }
function cartSubtotal(){ return cart.reduce((a,i)=>a + byId(i.id).price*i.qty, 0); }

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg){
  const t = $("#toast"); t.innerHTML = "✦ " + esc(msg); t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>t.classList.remove("show"), 2600);
}

/* ---------- Products grid ---------- */
function renderProducts(){
  const grid = $("#grid");
  const list = PRODUCTS.filter(p => currentFilter==="tous" || p.cat===currentFilter);
  $("#gridCount").textContent = list.length + (list.length>1 ? " pièces" : " pièce");
  grid.innerHTML = list.map(p => `
    <article class="card reveal in">
      <div class="card-img" data-view="${p.id}" role="button" tabindex="0" aria-label="Voir ${esc(p.name)}">
        ${(STOCK && STOCK[p.id]===0) ? '<span class="badge" style="background:#c0392b">Rupture</span>' : `<span class="badge">${esc(p.badge)}</span>`}<span class="num">N°${p.id}</span>
        <img src="${p.img}" alt="${esc(p.name)} — ${esc(p.desc)}" loading="lazy">
        <button class="quick" data-view="${p.id}" type="button">Aperçu rapide</button>
      </div>
      <div class="card-body">
        <h3>${esc(p.name)}</h3>
        <p class="desc">${esc(p.desc)}</p>
        <div class="sizes" data-sizes="${p.id}">
          ${p.sizes.map(s=>`<button type="button" class="size ${s===selectedSize[p.id]?"sel":""}" data-size="${p.id}|${s}">${s}</button>`).join("")}
        </div>
        <div class="card-foot">
          <span class="price">${fmt(p.price)}</span>
          ${(STOCK && STOCK[p.id]===0) ? '<button class="add-btn" type="button" disabled>Rupture</button>' : `<button class="add-btn" type="button" data-add="${p.id}">Ajouter <span>+</span></button>`}
        </div>
      </div>
    </article>`).join("");
}

/* Filters */
$$(".f-btn").forEach(b => b.addEventListener("click", () => {
  $$(".f-btn").forEach(x=>x.classList.remove("active"));
  b.classList.add("active");
  currentFilter = b.dataset.filter;
  renderProducts();
}));

/* ---------- Cart logic ---------- */
function addToCart(id, size, qty=1){
  const key = id + "|" + size;
  const found = cart.find(i => i.key===key);
  if(found) found.qty += qty; else cart.push({key, id, size, qty});
  saveCart(); renderCart();
  const c = $("#cartCount"); c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump");
  toast(byId(id).name + " (" + size + ") ajouté au panier");
}
function setQty(key, qty){
  const it = cart.find(i=>i.key===key); if(!it) return;
  it.qty = qty;
  if(it.qty <= 0) cart = cart.filter(i=>i.key!==key);
  saveCart(); renderCart();
}
function renderCart(){
  const box = $("#cartItems");
  const n = cartCount();
  $("#cartCount").textContent = n;
  $("#cartHeadCount").textContent = n ? "(" + n + ")" : "";
  if(!cart.length){
    box.innerHTML = `<div class="cart-empty">
      <img src="assets/logo-aftw.png" alt="AFTW" style="width:84px;height:auto;margin:0 auto 16px;opacity:.3">
      <p><b>Ton panier est vide.</b><br>Explore la boutique et trouve ta pièce.</p></div>`;
  } else {
    box.innerHTML = cart.map(i => {
      const p = byId(i.id);
      return `<div class="c-item">
        <img src="${p.img}" alt="${esc(p.name)}">
        <div>
          <h4>${esc(p.name)}</h4>
          <div class="meta">Taille ${esc(i.size)} · ${fmt(p.price)}</div>
          <span class="qty">
            <button type="button" data-dec="${i.key}" aria-label="Diminuer">−</button><b>${i.qty}</b><button type="button" data-inc="${i.key}" aria-label="Augmenter">+</button>
          </span>
        </div>
        <div class="c-right"><span class="p">${fmt(p.price*i.qty)}</span><button class="rm" type="button" data-rm="${i.key}">Retirer</button></div>
      </div>`;
    }).join("");
  }
  $("#cartSubtotal").textContent = fmt(cartSubtotal());
  const mirror = $("#cartTotalMirror"); if(mirror) mirror.textContent = fmt(cartSubtotal());
  renderRecap();
}

/* Drawer */
function openCart(){ $("#drawer").classList.add("open"); $("#overlay").classList.add("show"); document.body.style.overflow="hidden"; }
function closeCart(){ $("#drawer").classList.remove("open"); $("#overlay").classList.remove("show"); document.body.style.overflow=""; }
$("#cartBtn").addEventListener("click", openCart);
$("#cartClose").addEventListener("click", closeCart);
$("#overlay").addEventListener("click", closeCart);

/* ---------- Product modal ---------- */
function openModal(id){
  modalProduct = byId(id); modalSize = selectedSize[id]; modalQty = 1; modalView = 1;
  const p = modalProduct;
  $("#mImg").src = p.img; $("#mImg").alt = p.name;
  $("#mBadge").textContent = "N°" + p.id + " — " + p.badge;
  $("#mName").textContent = p.name;
  $("#mDesc").textContent = p.desc + (p.img2 ? " Clique sur les vignettes pour voir le devant et le dos." : "");
  $("#mPrice").textContent = fmt(p.price);
  $("#mSizes").innerHTML = p.sizes.map(s=>`<button type="button" class="size ${s===modalSize?"sel":""}" data-msize="${s}">${s}</button>`).join("");
  $("#mQtyVal").textContent = "1";
  const thumbs = $("#mThumbs");
  if(p.img2){
    thumbs.style.display = "flex";
    thumbs.innerHTML = `<button type="button" data-thumb="1" class="active"><img src="${p.img}" alt="Devant"></button>
                        <button type="button" data-thumb="2"><img src="${p.img2}" alt="Dos"></button>`;
  } else thumbs.style.display = "none";
  $("#modal").classList.add("show"); document.body.style.overflow="hidden";
}
function closeModal(){ $("#modal").classList.remove("show"); if(!$("#drawer").classList.contains("open")) document.body.style.overflow=""; }
$("#modalClose").addEventListener("click", closeModal);
$("#modalOverlay").addEventListener("click", closeModal);
document.addEventListener("keydown", e => { if(e.key==="Escape"){ closeModal(); closeCart(); } });

/* ---------- Global clicks (delegation) ---------- */
document.addEventListener("click", e => {
  const add = e.target.closest("[data-add]");
  if(add){ addToCart(add.dataset.add, selectedSize[add.dataset.add], 1); return; }
  if(e.target.closest(".quick")) return; /* handled by view below */
  const view = e.target.closest("[data-view]");
  if(view){ openModal(view.dataset.view); return; }
  const sz = e.target.closest("[data-size]");
  if(sz){
    const [id,s] = sz.dataset.size.split("|"); selectedSize[id]=s;
    $$(`[data-sizes="${id}"] .size`).forEach(b=>b.classList.toggle("sel", b.dataset.size===id+"|"+s));
    return;
  }
  const inc = e.target.closest("[data-inc]"); if(inc){ const it=cart.find(i=>i.key===inc.dataset.inc); if(it) setQty(it.key, it.qty+1); return; }
  const dec = e.target.closest("[data-dec]"); if(dec){ const it=cart.find(i=>i.key===dec.dataset.dec); if(it) setQty(it.key, it.qty-1); return; }
  const rm = e.target.closest("[data-rm]"); if(rm){ setQty(rm.dataset.rm, 0); toast("Article retiré du panier"); return; }
  const msz = e.target.closest("[data-msize]");
  if(msz){ modalSize = msz.dataset.msize; $$("#mSizes .size").forEach(b=>b.classList.toggle("sel", b.dataset.msize===modalSize)); return; }
  const th = e.target.closest("[data-thumb]");
  if(th){
    modalView = +th.dataset.thumb;
    $("#mImg").src = modalView===2 ? modalProduct.img2 : modalProduct.img;
    $$("#mThumbs button").forEach(b=>b.classList.toggle("active", +b.dataset.thumb===modalView));
    return;
  }
});
document.addEventListener("keydown", e => {
  if(e.key==="Enter" && e.target.matches && e.target.matches("[data-view]")) openModal(e.target.dataset.view);
});

$("#mMinus").addEventListener("click", ()=>{ modalQty = Math.max(1, modalQty-1); $("#mQtyVal").textContent = modalQty; });
$("#mPlus").addEventListener("click", ()=>{ modalQty = Math.min(9, modalQty+1); $("#mQtyVal").textContent = modalQty; });
$("#mAdd").addEventListener("click", ()=>{
  if(!modalProduct) return;
  if(STOCK && STOCK[modalProduct.id]===0){ toast("Article en rupture de stock"); return; }
  selectedSize[modalProduct.id] = modalSize;
  addToCart(modalProduct.id, modalSize, modalQty);
  closeModal(); setTimeout(openCart, 250);
});

/* ---------- Collection toggle (devant / dos) ---------- */
$$(".coll-toggle button").forEach(b => b.addEventListener("click", () => {
  $$(".coll-toggle button").forEach(x=>x.classList.remove("active"));
  b.classList.add("active");
  collView = +b.dataset.view;
  const img = $("#collImg");
  img.classList.add("swap");
  setTimeout(()=>{
    img.src = collView===2 ? "assets/img/08-redemption-longsleeve-back.webp" : "assets/img/08-redemption-longsleeve-front.webp";
    img.onload = ()=>img.classList.remove("swap");
    setTimeout(()=>img.classList.remove("swap"), 350);
  }, 180);
}));
$("#collBuy").addEventListener("click", ()=>{ selectedSize["08"] = selectedSize["08"] || "L"; addToCart("08", selectedSize["08"], 1); });

/* ---------- Checkout ---------- */
function deliveryPrice(){ const v = document.querySelector('input[name="delivery"]:checked'); return v ? CONFIG.delivery[v.value].price : 0; }
function grandTotal(){ return cartSubtotal() + deliveryPrice(); }

function renderRecap(){
  const box = $("#recapItems");
  if(!box) return;
  box.innerHTML = cart.length ? cart.map(i=>{
    const p = byId(i.id);
    return `<div class="recap-item"><img src="${p.img}" alt="">
      <div><b>${esc(p.name)}</b><br><small>Taille ${esc(i.size)} × ${i.qty}</small></div>
      <b>${fmt(p.price*i.qty)}</b></div>`;
  }).join("") : `<p style="color:var(--muted);font-size:14px">Ton panier est vide.</p>`;
  $("#sumSubtotal").textContent = fmt(cartSubtotal());
  $("#sumDelivery").textContent = deliveryPrice()===0 ? "Offerte / retrait" : fmt(deliveryPrice());
  $("#sumTotal").textContent = fmt(grandTotal());
  const wa = $("#waveAmount"); if(wa) wa.textContent = fmt(grandTotal());
}
$$('input[name="delivery"]').forEach(r => r.addEventListener("change", () => {
  $$(".deliv .opt").forEach(o=>o.classList.toggle("sel", o.querySelector("input").checked));
  renderRecap();
}));

function showCheckout(){
  if(!cart.length){ toast("Ajoute d'abord un article au panier"); return; }
  closeCart();
  $("#viewHome").style.display = "none";
  $("#viewCheckout").classList.add("on");
  window.scrollTo({top:0, behavior:"instant"});
  renderRecap();
}
function showHome(){
  $("#viewCheckout").classList.remove("on");
  $("#viewHome").style.display = "";
}
$("#goCheckout").addEventListener("click", showCheckout);
$("#backShop").addEventListener("click", e => { e.preventDefault(); showHome(); window.scrollTo({top:0}); });

/* Validation + confirmation */
function fieldErr(id, bad){
  const f = $("#"+id).closest(".f-field"); if(f) f.classList.toggle("err", bad);
  return !bad;
}
$("#confirmOrder").addEventListener("click", async () => {
  if(!cart.length){ toast("Ton panier est vide"); return; }
  const name = $("#fName").value.trim();
  const phone = $("#fPhone").value.replace(/[\s+\-\.]/g,"");
  const city = $("#fCity").value.trim();
  const address = $("#fAddress").value.trim();
  const isRetrait = document.querySelector('input[name="delivery"]:checked').value === "retrait";
  let ok = true;
  ok = fieldErr("fName", name.length < 2) && ok;
  ok = fieldErr("fPhone", !/^(\d{9,15})$/.test(phone)) && ok;
  ok = fieldErr("fCity", !isRetrait && city.length < 2) && ok;
  ok = fieldErr("fAddress", !isRetrait && address.length < 4) && ok;
  if(!ok){ toast("Vérifie les informations entourées en rouge"); return; }

  const ref = "AFTW-" + Math.random().toString(36).slice(2,8).toUpperCase();
  const total = grandTotal();
  const lines = cart.map(i=>{ const p=byId(i.id); return `• ${p.name} — Taille ${i.size} × ${i.qty} : ${fmt(p.price*i.qty)}`; });
  const deliv = document.querySelector('input[name="delivery"]:checked').value;
  /* Envoi au serveur Cloudflare : prix recalculés côté serveur, stock déduit, email admin */
  let serverRef = ref, serverTotal = total;
  const confirmBtn = $("#confirmOrder");
  confirmBtn.disabled = true; confirmBtn.textContent = "Envoi de la commande…";
  try{
    const resp = await fetch("/api/orders", {method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({
      customer:{name, phone:$("#fPhone").value.trim(), city, address, notes:$("#fNotes").value.trim(), waveRef:$("#fWaveRef").value.trim()},
      delivery: deliv,
      items: cart.map(i=>({id:i.id, size:i.size, qty:i.qty}))
    })});
    const data = await resp.json().catch(()=>({}));
    if(!resp.ok){ throw new Error(data.error || "La commande n'a pas pu être envoyée."); }
    serverRef = data.ref || ref; serverTotal = data.total || total;
  }catch(err){
    const msg = (err && err.message) ? err.message : "";
    if(msg && msg !== "Failed to fetch"){
      toast(msg); confirmBtn.disabled=false; confirmBtn.textContent="✦ J'ai payé — Confirmer ma commande"; return;
    }
    /* Aperçu hors ligne (fichier local) : continuation en mode local */
  }
  const summary =
`NOUVELLE COMMANDE AURAFORTHEWIN (AFTW)
Référence : ${serverRef}
— —
${lines.join("\n")}
Sous-total : ${fmt(cartSubtotal())}
Livraison : ${CONFIG.delivery[deliv].label} (${deliveryPrice()===0 ? "0 " + CONFIG.currency : fmt(deliveryPrice())})
TOTAL PAYÉ VIA WAVE : ${fmt(serverTotal)}
— —
Nom : ${name}
Téléphone : ${$("#fPhone").value.trim()}
Ville : ${city || "—"}
Adresse : ${address || "Retrait sur rendez-vous"}
${$("#fWaveRef").value.trim() ? "Réf. transaction Wave : " + $("#fWaveRef").value.trim() : ""}`;
  window.__aftwSummary = summary;

  $("#coForm").style.display = "none";
  $("#coSuccess").style.display = "block";
  $("#orderRef").textContent = "Commande " + serverRef;
  $("#successAmount").textContent = fmt(serverTotal);
  cart = []; saveCart(); renderCart();
  window.scrollTo({top:0, behavior:"smooth"});
  toast("Commande " + serverRef + " enregistrée");
});
$("#copySummary").addEventListener("click", async () => {
  const txt = window.__aftwSummary || "";
  try { await navigator.clipboard.writeText(txt); toast("Récapitulatif copié — colle-le dans ton WhatsApp / DM"); }
  catch(e){
    const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta);
    ta.select(); document.execCommand("copy"); ta.remove();
    toast("Récapitulatif copié — colle-le dans ton WhatsApp / DM");
  }
});
$("#successBack").addEventListener("click", () => {
  $("#coSuccess").style.display = "none";
  $("#coForm").style.display = "";
  const form = $("#checkoutForm"); if(form) form.reset();
  $$(".deliv .opt").forEach(o=>o.classList.toggle("sel", o.querySelector("input").checked));
  showHome(); window.scrollTo({top:0});
});

/* Logo anchors back home when in checkout */
$$('a[href="#boutique"],a[href="#collection"],a[href="#a-propos"],a[href="#accueil"]').forEach(a=>{
  a.addEventListener("click", ()=>{ if($("#viewCheckout").classList.contains("on")){ showHome(); } $("#nav").classList.remove("open"); });
});

/* ---------- Header / Nav / Reveal ---------- */
window.addEventListener("scroll", ()=>{ $("#siteHeader").classList.toggle("scrolled", window.scrollY > 10); }, {passive:true});
$("#burger").addEventListener("click", ()=> $("#nav").classList.toggle("open"));
const io = new IntersectionObserver(es => es.forEach(en => { if(en.isIntersecting){ en.target.classList.add("in"); io.unobserve(en.target); } }), {threshold:.12});
$$(".reveal").forEach(el => io.observe(el));

/* Hero subtle parallax */
const heroVisual = $("#heroVisual");
if(heroVisual && matchMedia("(pointer:fine)").matches){
  $(".hero").addEventListener("mousemove", e => {
    const r = heroVisual.getBoundingClientRect();
    const x = (e.clientX - r.left - r.width/2) / r.width, y = (e.clientY - r.top - r.height/2) / r.height;
    heroVisual.style.transform = `translate(${x*10}px, ${y*8}px)`;
  });
}

/* ---------- Init ---------- */
renderProducts();
fetch("/api/stock").then(r=>r.ok?r.json():null).then(d=>{ if(d && d.stock){ STOCK = d.stock; renderProducts(); } }).catch(()=>{});
renderCart();
$$(".reveal").forEach(el => io.observe(el));

/* Splash d'entree : clic pour passer, retrait auto */
const splashEl = document.getElementById("splash");
if(splashEl){
  const killSplash = () => { splashEl.classList.add("hide"); setTimeout(()=>splashEl.remove(), 450); };
  splashEl.addEventListener("click", killSplash);
  setTimeout(killSplash, 2300);
}

/* ============================================================
   AURAFORTHEWIN (AFTW) — Worker Cloudflare
   Sert la boutique (assets statiques) + API commandes/stock
   + page admin privée (/admin) + notification email par commande.

   Secrets à définir dans Cloudflare (Settings > Variables and secrets
   ou `wrangler secret put <NOM>`) :
   - ADMIN_USER      (défaut : "admin")
   - ADMIN_PASSWORD  (défaut temporaire dans le code — À CHANGER)
   - RESEND_API_KEY  (clé gratuite resend.com, pour les emails)
   Variable (wrangler.toml [vars]) :
   - NOTIFY_EMAIL    (email qui reçoit chaque commande)
   - RESEND_FROM     (optionnel, expéditeur vérifié sur ton domaine)

   Binding KV requis :
   - ORDERS_KV
============================================================ */

/* Catalogue serveur (autoritaire : les prix sont recalculés ici, jamais depuis le client) */
const CATALOG = [
  { id: "01", name: "Black Crochet Beanie",    price: 6000,  sizes: ["Standard"],        stock: 30 },
  { id: "02", name: "White Crochet Beanie",    price: 6000,  sizes: ["Standard"],        stock: 30 },
  { id: "03", name: "Pink Waffle Henley",      price: 12000, sizes: ["M", "L", "XL"],    stock: 25 },
  { id: "04", name: "Black Waffle Henley",     price: 12000, sizes: ["M", "L", "XL"],    stock: 25 },
  { id: "05", name: "Camo Zip Hoodie",         price: 13000, sizes: ["L", "XL", "XXL"],  stock: 20 },
  { id: "06", name: "Black Sweat Shorts",      price: 7000,  sizes: ["L", "XL", "XXL"],  stock: 30 },
  { id: "07", name: "Grey Sweat Shorts",       price: 7000,  sizes: ["L", "XL", "XXL"],  stock: 30 },
  { id: "08", name: "Redemption Long Sleeve",  price: 10000, sizes: ["L", "XL", "XXL"],  stock: 25 }
];
const DELIVERY = { dakar: 2000, hors: 3500, retrait: 0 };
const DELIVERY_LABEL = { dakar: "Livraison — Dakar", hors: "Livraison — Hors Dakar", retrait: "Retrait sur rendez-vous" };
const STATUSES = ["en_attente", "confirmee", "expediee", "livree", "annulee"];

/* ---------- helpers ---------- */
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers }
});
const fmt = n => Number(n || 0).toLocaleString("fr-FR").replace(/\u202F/g, " ") + " FCFA";
const byId = id => CATALOG.find(p => p.id === id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function adminUser(env) { return env.ADMIN_USER || "admin"; }
async function adminToken(env) { return sha256(`${adminUser(env)}:${env.ADMIN_PASSWORD || ""}:AFTW-ADMIN-V1`); }
async function isAdmin(req, env) {
  const cookie = req.headers.get("Cookie") || "";
  const m = cookie.match(/(?:^|;\s*)aftw_admin=([^;]+)/);
  if (!m) return false;
  return timingSafeEqual(decodeURIComponent(m[1]), await adminToken(env));
}

/* ---------- stock (KV) ---------- */
async function getStock(env, id) {
  const v = await env.ORDERS_KV.get("stock:" + id);
  if (v === null) {
    const def = byId(id)?.stock ?? 0;
    await env.ORDERS_KV.put("stock:" + id, String(def));
    return def;
  }
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}
async function setStock(env, id, qty) {
  const q = Math.max(0, Math.round(Number(qty) || 0));
  await env.ORDERS_KV.put("stock:" + id, String(q));
  return q;
}
async function allStock(env) {
  const out = {};
  for (const p of CATALOG) out[p.id] = await getStock(env, p.id);
  return out;
}

/* ---------- commandes (KV) ---------- */
async function listOrders(env) {
  const orders = [];
  let cursor;
  do {
    const page = await env.ORDERS_KV.list({ prefix: "order:", cursor, limit: 1000 });
    for (const k of page.keys) {
      const raw = await env.ORDERS_KV.get(k.name);
      if (raw) { try { orders.push(JSON.parse(raw)); } catch (e) {} }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return orders;
}
async function findOrder(env, ref) {
  const orders = await listOrders(env);
  return orders.find(o => o.ref === ref) || null;
}

function orderEmailHtml(o) {
  const lines = o.items.map(i => `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee">${esc(i.name)} — Taille ${esc(i.size)} × ${i.qty}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right">${fmt(i.price * i.qty)}</td></tr>`).join("");
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#111">
    <h2 style="margin:0 0 4px">Nouvelle commande ${esc(o.ref)}</h2>
    <p style="color:#666;margin:0 0 16px">AURAFORTHEWIN (AFTW) — commande reçue sur la boutique, en attente de ta validation.</p>
    <p><b>Client :</b> ${esc(o.customer.name)}<br><b>Téléphone :</b> ${esc(o.customer.phone)}<br>
    <b>Ville :</b> ${esc(o.customer.city || "—")}<br><b>Adresse :</b> ${esc(o.customer.address || "Retrait sur rendez-vous")}<br>
    ${o.customer.waveRef ? `<b>Réf. Wave :</b> ${esc(o.customer.waveRef)}<br>` : ""}
    ${o.customer.notes ? `<b>Note :</b> ${esc(o.customer.notes)}<br>` : ""}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${lines}</table>
    <p style="font-size:14px">Sous-total : ${fmt(o.subtotal)}<br>Livraison (${esc(DELIVERY_LABEL[o.deliveryKey] || o.deliveryKey)}) : ${o.deliveryFee ? fmt(o.deliveryFee) : "0 FCFA"}<br>
    <b style="font-size:17px">Total à encaisser via Wave : ${fmt(o.total)}</b></p>
    <p style="color:#666;font-size:13px">Valide ou annule cette commande dans ton admin : ${esc(o.adminUrl || "")}</p>
  </div>`;
}

async function notifyNewOrder(env, order, url) {
  const to = env.NOTIFY_EMAIL;
  if (!to) return "non_configuree";
  order.adminUrl = new URL("/admin", url).toString();
  if (!env.RESEND_API_KEY) return "non_configuree";
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.RESEND_FROM || "AURAFORTHEWIN <onboarding@resend.dev>",
        to: [to],
        subject: `Nouvelle commande ${order.ref} — ${fmt(order.total)}`,
        html: orderEmailHtml(order)
      })
    });
    return r.ok ? "envoye" : "echec";
  } catch (e) { return "echec"; }
}

function computeStats(orders, stock) {
  const paid = orders.filter(o => ["confirmee", "expediee", "livree"].includes(o.status));
  const pending = orders.filter(o => o.status === "en_attente");
  const revenue = paid.reduce((a, o) => a + o.total, 0);
  const todayStr = new Date().toISOString().slice(0, 10);
  const byDay = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    byDay[d] = { date: d, revenue: 0, orders: 0 };
  }
  for (const o of orders) {
    const d = String(o.createdAt).slice(0, 10);
    if (byDay[d]) byDay[d].orders++;
    if (byDay[d] && paid.includes(o)) byDay[d].revenue += o.total;
  }
  const perProduct = {};
  for (const o of paid) for (const i of o.items) {
    perProduct[i.id] = perProduct[i.id] || { id: i.id, name: i.name, units: 0, revenue: 0 };
    perProduct[i.id].units += i.qty;
    perProduct[i.id].revenue += i.price * i.qty;
  }
  return {
    revenue,
    pendingRevenue: pending.reduce((a, o) => a + o.total, 0),
    ordersTotal: orders.length,
    ordersPending: pending.length,
    ordersToday: orders.filter(o => String(o.createdAt).slice(0, 10) === todayStr).length,
    revenueToday: paid.filter(o => String(o.createdAt).slice(0, 10) === todayStr).reduce((a, o) => a + o.total, 0),
    unitsSold: paid.reduce((a, o) => a + o.items.reduce((x, i) => x + i.qty, 0), 0),
    byStatus: Object.fromEntries(STATUSES.map(s => [s, orders.filter(o => o.status === s).length])),
    last7Days: Object.values(byDay),
    perProduct: Object.values(perProduct).sort((a, b) => b.revenue - a.revenue),
    lowStock: CATALOG.filter(p => (stock[p.id] ?? 99) <= 5).map(p => ({ id: p.id, name: p.name, qty: stock[p.id] ?? 0 })),
    stockValue: CATALOG.reduce((a, p) => a + (stock[p.id] || 0) * p.price, 0),
    emailConfigured: false // rempli par l'appelant selon env
  };
}

/* ---------- handler principal ---------- */
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    /* Page admin */
    if (path === "/admin" || path === "/admin.html") {
      if (env.ASSETS) {
        /* IMPORTANT : ne pas demander /admin.html à ASSETS.
           Cloudflare Assets redirige /admin.html -> /admin en 307,
           ce qui bouclait indéfiniment avec run_worker_first.
           Demander l'URL canonique /admin sert directement admin.html. */
        const assetUrl = new URL("/admin", url);
        const res = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));
        if ((res.status === 307 || res.status === 308) && res.headers.get("Location")) {
          const loc = new URL(res.headers.get("Location"), url);
          if (!loc.pathname.endsWith(".html")) {
            return env.ASSETS.fetch(new Request(loc.toString(), request));
          }
        }
        return res;
      }
      return new Response("Assets non configurés (binding ASSETS manquant).", { status: 500 });
    }

    /* ----- API publique boutique ----- */
    if (path === "/api/stock" && request.method === "GET") {
      return json({ stock: await allStock(env) });
    }

    if (path === "/api/orders" && request.method === "POST") {
      let body;
      try { body = await request.json(); } catch (e) { return json({ error: "Données invalides." }, 400); }
      const c = body.customer || {};
      const name = String(c.name || "").trim();
      const phone = String(c.phone || "").replace(/[\s+\-\.]/g, "");
      if (name.length < 2) return json({ error: "Nom complet requis." }, 400);
      if (!/^\d{9,15}$/.test(phone)) return json({ error: "Numéro de téléphone invalide." }, 400);
      const deliveryKey = DELIVERY[body.delivery] !== undefined ? body.delivery : "dakar";
      if (!Array.isArray(body.items) || !body.items.length) return json({ error: "Panier vide." }, 400);

      const items = [];
      let subtotal = 0;
      for (const it of body.items) {
        const p = byId(String(it.id || ""));
        if (!p) return json({ error: "Article inconnu." }, 400);
        const qty = Math.min(9, Math.max(1, parseInt(it.qty, 10) || 1));
        const size = p.sizes.includes(it.size) ? it.size : p.sizes[0];
        items.push({ id: p.id, name: p.name, size, qty, price: p.price });
        subtotal += p.price * qty;
      }
      /* contrôle + décrémentation du stock */
      for (const i of items) {
        const q = await getStock(env, i.id);
        if (q < i.qty) return json({ error: `Stock insuffisant pour ${byId(i.id).name} (reste ${q}).`, stock: await allStock(env) }, 409);
      }
      for (const i of items) await setStock(env, i.id, (await getStock(env, i.id)) - i.qty);

      const ref = "AFTW-" + Math.random().toString(36).slice(2, 8).toUpperCase();
      const deliveryFee = DELIVERY[deliveryKey];
      const order = {
        ref, createdAt: new Date().toISOString(), status: "en_attente", paid: false,
        customer: { name, phone: String(c.phone || "").trim(), city: String(c.city || "").trim(), address: String(c.address || "").trim(), notes: String(c.notes || "").trim(), waveRef: String(c.waveRef || "").trim() },
        items, subtotal, deliveryKey, deliveryFee, total: subtotal + deliveryFee,
        emailStatus: "en_cours"
      };
      await env.ORDERS_KV.put(`order:${Date.now().toString().padStart(13, "0")}:${ref}`, JSON.stringify(order));

      const updateEmailStatus = async s => {
        const existing = await findOrder(env, ref);
        if (!existing) return;
        existing.emailStatus = s;
        const list = await env.ORDERS_KV.list({ prefix: "order:" });
        for (const k of list.keys) {
          const raw = await env.ORDERS_KV.get(k.name);
          if (raw && raw.includes(`"ref":"${ref}"`)) await env.ORDERS_KV.put(k.name, JSON.stringify(existing));
        }
      };
      const notifTask = notifyNewOrder(env, order, url).then(updateEmailStatus).catch(() => {});
      if (ctx && ctx.waitUntil) ctx.waitUntil(notifTask);
      return json({ ok: true, ref, total: order.total, subtotal: order.subtotal, deliveryFee, status: order.status }, 201);
    }

    /* ----- API admin (protégée) ----- */
    if (path.startsWith("/api/admin/")) {
      if (path === "/api/admin/login" && request.method === "POST") {
        if (!env.ADMIN_PASSWORD) return json({ error: "Mot de passe admin non configuré : ajoute le secret ADMIN_PASSWORD dans Cloudflare." }, 500);
        const body = await request.json().catch(() => ({}));
        const user = String(body.user || body.username || "");
        const pass = String(body.password || "");
        const uOk = timingSafeEqual(user, adminUser(env));
        const pOk = timingSafeEqual(pass, env.ADMIN_PASSWORD || "");
        if (!uOk || !pOk) return json({ error: "Identifiant ou mot de passe incorrect." }, 401);
        const token = await adminToken(env);
        return json({ ok: true }, 200, { "Set-Cookie": `aftw_admin=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800` });
      }
      if (!(await isAdmin(request, env))) return json({ error: "Non connecté.", authRequired: true }, 401);

      if (path === "/api/admin/logout" && request.method === "POST") {
        return json({ ok: true }, 200, { "Set-Cookie": "aftw_admin=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0" });
      }
      if (path === "/api/admin/me" && request.method === "GET") {
        return json({ ok: true, user: adminUser(env), emailConfigured: !!env.RESEND_API_KEY, notifyEmail: env.NOTIFY_EMAIL || null });
      }
      if (path === "/api/admin/stats" && request.method === "GET") {
        const orders = await listOrders(env);
        const stock = await allStock(env);
        const stats = computeStats(orders, stock);
        stats.emailConfigured = !!env.RESEND_API_KEY;
        return json(stats);
      }
      if (path === "/api/admin/stock" && request.method === "GET") {
        const stock = await allStock(env);
        return json({ stock: CATALOG.map(p => ({ id: p.id, name: p.name, price: p.price, sizes: p.sizes, qty: stock[p.id] })) });
      }
      if (path === "/api/admin/stock" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const p = byId(String(body.id || ""));
        if (!p) return json({ error: "Article inconnu." }, 400);
        let qty;
        if (body.qty !== undefined) qty = await setStock(env, p.id, body.qty);
        else qty = await setStock(env, p.id, (await getStock(env, p.id)) + (parseInt(body.delta, 10) || 0));
        return json({ ok: true, id: p.id, qty });
      }
      if (path === "/api/admin/orders" && request.method === "GET") {
        const status = url.searchParams.get("status");
        let orders = await listOrders(env);
        if (status && STATUSES.includes(status)) orders = orders.filter(o => o.status === status);
        return json({ orders });
      }
      const m = path.match(/^\/api\/admin\/orders\/([\w-]+)$/);
      if (m && request.method === "PATCH") {
        const ref = decodeURIComponent(m[1]);
        const body = await request.json().catch(() => ({}));
        const newStatus = String(body.status || "");
        if (!STATUSES.includes(newStatus)) return json({ error: "Statut invalide." }, 400);
        const order = await findOrder(env, ref);
        if (!order) return json({ error: "Commande introuvable." }, 404);
        const old = order.status;
        if (old !== newStatus) {
          if (newStatus === "annulee" && old !== "annulee") {
            for (const i of order.items) await setStock(env, i.id, (await getStock(env, i.id)) + i.qty);
          } else if (old === "annulee" && newStatus !== "annulee") {
            for (const i of order.items) {
              if ((await getStock(env, i.id)) < i.qty) return json({ error: "Stock insuffisant pour réactiver cette commande." }, 409);
            }
            for (const i of order.items) await setStock(env, i.id, (await getStock(env, i.id)) - i.qty);
          }
          order.status = newStatus;
          order.paid = ["confirmee", "expediee", "livree"].includes(newStatus);
          const list = await env.ORDERS_KV.list({ prefix: "order:" });
          for (const k of list.keys) {
            const raw = await env.ORDERS_KV.get(k.name);
            if (raw && raw.includes(`"ref":"${ref}"`)) await env.ORDERS_KV.put(k.name, JSON.stringify(order));
          }
        }
        return json({ ok: true, order });
      }
      return json({ error: "Route admin inconnue." }, 404);
    }

    /* ----- Boutique statique ----- */
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("AURAFORTHEWIN — Assets non configurés (binding ASSETS manquant).", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
};

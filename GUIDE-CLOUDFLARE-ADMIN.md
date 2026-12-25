# AURAFORTHEWIN — Admin + commandes + emails sur Cloudflare

Ce pack relie **ta boutique déjà en ligne**
(`https://auraforthewin25.djibrilfbooking.workers.dev/`)
à un **tableau de bord privé** (`/admin`) :

- chaque commande passée sur la boutique est **enregistrée automatiquement**,
- le **stock est déduit** à la commande (et rendu si tu annules),
- tu reçois un **email à chaque commande** sur **djibrilfbooking@gmail.com**,
- dans l'admin : commandes à valider, chiffre d'affaires, graphique 7 jours,
  meilleures ventes et gestion de stock (rupture affichée sur la boutique).

## Contenu du pack

| Fichier | Rôle |
|---|---|
| `worker.js` | Le serveur Cloudflare : boutique + API commandes/stock + emails |
| `wrangler.toml` | Configuration Cloudflare (nom du worker, assets, KV, email de notification) |
| `site/` | Les fichiers du site (boutique connectée + page `admin.html`) |

---

## Installation (méthode recommandée, avec Wrangler)

### 1. Installer les outils (une seule fois)
- Installe **Node.js LTS** depuis https://nodejs.org
- Puis, dans un terminal :
```bash
npm install -g wrangler
```

### 2. Décompresse ce pack et entre dans le dossier
```bash
unzip AURAFORTHEWIN-admin-cloudflare.zip
cd auraforthewin-cloudflare
```

### 3. Connecte-toi à Cloudflare
```bash
wrangler login
```
Une page du navigateur s'ouvre : autorise Wrangler sur ton compte Cloudflare.

### 4. Crée la base de données (KV) des commandes
```bash
wrangler kv namespace create ORDERS_KV
```
Wrangler affiche un `id = "…"` : copie cet identifiant dans `wrangler.toml`,
à la place de `REMPLACER_PAR_ID_KV` (ligne `id =` sous `[[kv_namespaces]]`).

### 5. Définis tes accès admin + la clé email (secrets)
```bash
wrangler secret put ADMIN_USER
# tapeTON nom d'utilisateur personnalisé, par ex. : djibriladmin

wrangler secret put ADMIN_PASSWORD
# tape TON mot de passe personnel (il ne s'affiche pas en tapant, c'est normal)
```
⚠️ Choisis un vrai mot de passe personnel : c'est **ton code d'accès admin**.
(Si tu ne définis rien, le worker utilise un mot de passe temporaire indiqué dans `worker.js`
— ne laisse jamais ce défaut en production.)

### 6. Active les emails de notification (gratuit, 100 emails/jour)
1. Va sur **https://resend.com** → *Sign up* avec **djibrilfbooking@gmail.com** → vérifie ton email.
2. Menu de gauche **API Keys → Create API Key** (nom : `aftw-admin`, permission *Full access* ou *Sending access*).
3. Copie la clé (elle commence par `re_…`, elle ne s'affiche qu'une fois).
4. Dans le terminal :
```bash
wrangler secret put RESEND_API_KEY
# colle ta clé re_…
```
En mode test Resend, les emails partent de `onboarding@resend.dev` vers ton email
d'inscription : parfait pour commencer. Plus tard, avec ton propre domaine,
tu pourras vérifier le domaine dans Resend et changer l'expéditeur
(variable `RESEND_FROM` dans `wrangler.toml`) — optionnel.

### 7. Déploie
```bash
wrangler deploy
```
Le worker garde le même nom (`auraforthewin25`) donc **la même adresse** :
- Boutique : https://auraforthewin25.djibrilfbooking.workers.dev/
- **Admin : https://auraforthewin25.djibrilfbooking.workers.dev/admin**

### 8. Teste
1. Ouvre `/admin`, connecte-toi avec ton nom d'utilisateur/mot de passe, étape 5.
2. Sur la boutique, commande un article (Wave), confirme.
3. Résultat attendu : l'email arrive sur djibrilfbooking@gmail.com,
   et la commande apparaît dans l'admin en statut **En attente**.
4. Dans l'admin, clique **✓ Valider la commande** → elle passe en *Confirmée*,
   le chiffre d'affaires augmente, le stock reste déduit.
5. *Annuler* une commande rend le stock automatiquement.

---

## Installation sans terminal (dashboard Cloudflare, alternative)

1. **dash.cloudflare.com → Workers & Pages → (ton worker auraforthewin25) → Settings**
2. **Bindings** : ajoute un KV namespace nommé exactement `ORDERS_KV`
   (bouton *Add binding → KV Namespace*, crée le namespace s'il n'existe pas).
3. **Variables and secrets** : ajoute
   - `ADMIN_USER` (texte, ton nom d'utilisateur)
   - `ADMIN_PASSWORD` (secret, ton mot de passe)
   - `RESEND_API_KEY` (secret, clé Resend de l'étape 6 ci-dessus)
   - `NOTIFY_EMAIL` (texte : `djibrilfbooking@gmail.com`)
4. **Code / Deployments** : remplace le code du worker par le contenu de `worker.js`
   de ce pack, et déploie les fichiers du dossier `site/` comme assets statiques
   (même méthode que ton premier déploiement de la boutique).

> La méthode Wrangler (étapes 1–7) est la plus fiable pour que boutique + admin
> + assets partent ensemble avec la bonne configuration. Utilise-la si tu peux.

---

## Comment ça marche

- **Boutique** (`site/index.html` + `script.js`) : à la confirmation, la commande est
  envoyée à `/api/orders`. Le serveur **recalcule les prix** (les prix du navigateur
  ne sont jamais crus), vérifie et déduit le stock, enregistre la commande dans KV,
  puis envoie l'email.
- **rupture** : la boutique lit le stock public (`/api/stock`). À 0, la carte affiche
  « Rupture » et le bouton d'achat est désactivé.
- **Admin** (`/admin`) : connexion par cookie sécurisé (nom d'utilisateur + mot de passe
  des secrets). Sans connexion, rien n'est accessible. La page est en `noindex`.
- **Statuts des commandes** : `en_attente` (à valider) → `confirmee` (payée/validée)
  → `expediee` → `livree`. `annulee` rend le stock. Le CA compte les statuts
  confirmée/expédiée/livrée.
- **Stock initial** : par pièce, dans `worker.js` (champ `stock` du catalogue) —
  mais le plus simple : ajuste les quantités directement dans l'admin (tableau Stock),
  c'est persisté dans KV.

## Mettre le site à jour ensuite

- **Prix / livraison** : `site/script.js` (boutique, `PRODUCTS` + `CONFIG`)
  **et** `worker.js` en haut (catalogue serveur : mêmes prix + stock initial).
  Garde les deux synchronisés.
- **Photos / QR Wave** : remplace les fichiers dans `site/assets/`.
- Redéploie avec `wrangler deploy` (après chaque changement de `worker.js`/`wrangler.toml`
  ou du contenu de `site/`).

## Sécurité — à faire absolument

- Définis **ton propre** `ADMIN_USER` et `ADMIN_PASSWORD` via les secrets (étape 5).
  Ne partage jamais le mot de passe, et ne publie pas un dépôt GitHub public
  contenant un mot de passe en clair (les secrets Cloudflare ne sont jamais dans les fichiers).
- L'email de notification est dans `wrangler.toml` (`NOTIFY_EMAIL`) : change-le là si besoin.
- En cas d'oubli du mot de passe : `wrangler secret put ADMIN_PASSWORD` à nouveau, c'est tout.

---

## MÉTHODE ALTERNATIVE — GitHub connecté à Cloudflare (sans terminal, recommandé si tu n'aimes pas le terminal)

Principe : tu mets le code sur GitHub (glisser-déposer dans le navigateur),
puis Cloudflare se connecte au dépôt et redéploie tout seul à chaque modification.
Les secrets (mot de passe admin, clé email) ne sont **jamais** dans le code :
ils se mettent uniquement dans le dashboard Cloudflare.

1. **github.com** → *New repository* nommé `auraforthewin25`, Public, **sans**/README/initialisation.
2. *Add file → Upload files* → glisse le **contenu** du dossier décompressé
   (`worker.js`, `wrangler.toml`, `GUIDE-CLOUDFLARE-ADMIN.md`, dossier `site/`)
   → *Commit changes*.
   (Le `wrangler.toml` de ce pack contient déjà l'id de ton namespace KV.)
3. **dash.cloudflare.com → Workers & Pages** → supprime l'ancien worker `auraforthewin25`
   s'il existe encore (Settings → Delete) — le nouveau prendra la même adresse.
4. *Create → Import a repository* → connecte GitHub → choisis le dépôt `auraforthewin25`
   → nom du projet `auraforthewin25` → laisse les commandes par défaut
   (build vide, deploy `npx wrangler deploy`) → **Deploy**.
5. Dans le nouveau worker : *Settings → Variables and secrets*, ajoute :
   - `ADMIN_USER` (texte) : ton nom d'utilisateur
   - `ADMIN_PASSWORD` (secret) : ton code personnel
   - `NOTIFY_EMAIL` (texte) : ton email de notification
   - `RESEND_API_KEY` (secret) : clé Resend (voir l'étape 6 de la méthode Wrangler)
6. *Deployments → Redeploy* (ou attends le déploiement auto des réglages),
   puis teste `/admin` avec tes identifiants.

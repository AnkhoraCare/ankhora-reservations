// Lecture des commandes Shopify (API Admin GraphQL).
'use strict';

const API_VERSION = '2025-10';

// Deux façons de se connecter :
// 1. App du Dev Dashboard (recommandé) : SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET (jeton renouvelé toutes les 24 h)
// 2. Ancien jeton fixe : SHOPIFY_ADMIN_TOKEN
/** Connexion à une boutique. Préfixe SHOPIFY (Ankhora) ou CL_SHOPIFY (Carbon Living). */
function client(prefix) {
  const v = (k) => (process.env[`${prefix}_${k}`] || '').trim();
  const configured = () => Boolean(v('SHOP') && (v('ADMIN_TOKEN') || (v('CLIENT_ID') && v('CLIENT_SECRET'))));
  let cache = { token: null, exp: 0 };
  async function token() {
    if (!(v('CLIENT_ID') && v('CLIENT_SECRET'))) return v('ADMIN_TOKEN');
    if (cache.token && cache.exp > Date.now() + 60e3) return cache.token;
    const res = await fetch(`https://${v('SHOP')}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: v('CLIENT_ID'), client_secret: v('CLIENT_SECRET') }),
    });
    if (!res.ok) throw new Error(`Jeton Shopify refusé (${res.status}) : ${(await res.text()).slice(0, 200)}`);
    const j = await res.json();
    cache = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
    return cache.token;
  }
  async function gql(query, variables) {
    const res = await fetch(`https://${v('SHOP')}/admin/api/${API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await token() },
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`Shopify ${res.status}`);
    const j = await res.json();
    if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300));
    return j.data;
  }
  return { configured, gql, prefix };
}

const ankhora = client('SHOPIFY');
const carbon = client('CL_SHOPIFY');
const configured = () => ankhora.configured();
const gql = (q, vars) => ankhora.gql(q, vars);

function normaliserNumero(s) {
  const t = String(s || '').trim().toUpperCase().replace(/^#/, '').replace(/\s+/g, '');
  return /^[A-Z]{0,3}\d{3,7}$/.test(t) ? t : null;
}

/** Retourne { name, email, nom, telephone, lignes:[{id, handle, titre, variante, quantite}] } ou null */
async function trouverCommande(numero, courriel, sansCourriel) {
  const n = normaliserNumero(numero);
  if (!n) return null;
  const data = await gql(`query($q:String!){ orders(first:1, query:$q){ nodes{
      name email phone cancelledAt statusPageUrl
      customer{ firstName lastName phone }
      billingAddress{ firstName lastName phone }
      lineItems(first:50){ nodes{ id title variantTitle quantity product{ handle } } } } } }`, { q: `name:${n}` });
  const o = data.orders.nodes[0];
  if (!o || o.cancelledAt) return null;
  if (!sansCourriel && (!o.email || o.email.trim().toLowerCase() !== String(courriel || '').trim().toLowerCase())) return null;
  const c = o.customer || o.billingAddress || {};
  return {
    name: o.name,
    statusPageUrl: o.statusPageUrl || '',
    email: o.email,
    nom: [c.firstName, c.lastName].filter(Boolean).join(' ') || o.email,
    telephone: o.phone || c.phone || (o.billingAddress && o.billingAddress.phone) || '',
    lignes: o.lineItems.nodes.map((l) => ({
      id: l.id, handle: l.product && l.product.handle, titre: l.title, variante: l.variantTitle || '', quantite: l.quantity,
    })),
  };
}

/** Recherche de commandes pour l'équipe : numéro, nom, courriel ou téléphone */
async function chercherCommandes(texte) {
  const t = String(texte || '').trim();
  if (!t) return [];
  const num = normaliserNumero(t);
  const q = /^AK\d+$/.test(num) ? `name:${num}` : t.includes('@') ? `email:${t}` : t.replace(/[^\p{L}\p{N}@.+\- ]/gu, ' ');
  const data = await gql(`query($q:String!){ orders(first:10, sortKey:CREATED_AT, reverse:true, query:$q){ nodes{
      name email phone createdAt cancelledAt displayFinancialStatus
      customer{ firstName lastName phone } billingAddress{ firstName lastName phone }
      lineItems(first:20){ nodes{ title variantTitle quantity } } } } }`, { q });
  return data.orders.nodes.map((o) => {
    const c = o.customer || o.billingAddress || {};
    return { name: o.name, email: o.email || '', telephone: o.phone || c.phone || (o.billingAddress || {}).phone || '',
      nom: [c.firstName, c.lastName].filter(Boolean).join(' '), creee: o.createdAt, annulee: Boolean(o.cancelledAt),
      paiement: o.displayFinancialStatus, lignes: o.lineItems.nodes.map((l) => l.title + (l.variantTitle ? ' · ' + l.variantTitle : '') + (l.quantity > 1 ? ' ×' + l.quantity : '')) };
  });
}

module.exports = { gql, configured, trouverCommande, normaliserNumero, chercherCommandes, ankhora, carbon };

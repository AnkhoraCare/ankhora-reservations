// Lecture des commandes Shopify (API Admin GraphQL).
'use strict';

const API_VERSION = '2025-10';

function configured() {
  return Boolean(process.env.SHOPIFY_SHOP && process.env.SHOPIFY_ADMIN_TOKEN);
}

async function gql(query, variables) {
  const res = await fetch(`https://${process.env.SHOPIFY_SHOP}/admin/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': process.env.SHOPIFY_ADMIN_TOKEN },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`Shopify ${res.status}`);
  const j = await res.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300));
  return j.data;
}

function normaliserNumero(s) {
  const t = String(s || '').trim().toUpperCase().replace(/^#/, '').replace(/\s+/g, '');
  return /^[A-Z]{0,3}\d{3,7}$/.test(t) ? t : null;
}

/** Retourne { name, email, nom, telephone, lignes:[{id, handle, titre, variante, quantite}] } ou null */
async function trouverCommande(numero, courriel) {
  const n = normaliserNumero(numero);
  if (!n) return null;
  const data = await gql(`query($q:String!){ orders(first:1, query:$q){ nodes{
      name email phone cancelledAt
      customer{ firstName lastName phone }
      billingAddress{ firstName lastName phone }
      lineItems(first:50){ nodes{ id title variantTitle quantity product{ handle } } } } } }`, { q: `name:${n}` });
  const o = data.orders.nodes[0];
  if (!o || o.cancelledAt) return null;
  if (!o.email || o.email.trim().toLowerCase() !== String(courriel || '').trim().toLowerCase()) return null;
  const c = o.customer || o.billingAddress || {};
  return {
    name: o.name,
    email: o.email,
    nom: [c.firstName, c.lastName].filter(Boolean).join(' ') || o.email,
    telephone: o.phone || c.phone || (o.billingAddress && o.billingAddress.phone) || '',
    lignes: o.lineItems.nodes.map((l) => ({
      id: l.id, handle: l.product && l.product.handle, titre: l.title, variante: l.variantTitle || '', quantite: l.quantity,
    })),
  };
}

module.exports = { configured, trouverCommande, normaliserNumero };

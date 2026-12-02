// Tests : node test/run.js
'use strict';
const assert = require('node:assert');
const http = require('node:http');
const { open, settings, setSetting } = require('../src/db');
const L = require('../src/logic');
const shopify = require('../src/shopify');

const db = open(':memory:');
const s = settings(db);
// Trouver le prochain jour ouvert
let d = L.addDays(L.today(), 1);
while (!s.jours_ouverts.includes(L.weekday(d))) d = L.addDays(d, 1);

// 12 places
for (let i = 0; i < 12; i++) assert.ok(L.reserver(db, { date: d, produit: 'ankhora-signature', nom: 'C' + i, source: 'client' }).ok);
assert.strictEqual(L.reserver(db, { date: d, produit: 'ankhora-signature', nom: 'X', source: 'client' }).ok, false, '13e refusée');
// Soin seul ne compte pas
assert.ok(L.reserver(db, { date: d, produit: 'soin-seul', nom: 'Soin', source: 'equipe' }).ok);
// Ajout manuel hors capacité
assert.ok(L.reserver(db, { date: d, produit: 'ankhora-signature', nom: 'Bypass', source: 'equipe', horsCapacite: true }).ok);
assert.strictEqual(L.occupation(db, d), 13);
const enc = L.encadrement(db, 13);
assert.deepStrictEqual([enc.accueil, enc.plancher], [2, 1]);
assert.deepStrictEqual([L.encadrement(db, 6).accueil, L.encadrement(db, 7).accueil], [1, 2]);

// Espaces de nuit
let d2 = L.addDays(d, 1);
while (!s.jours_ouverts.includes(L.weekday(d2))) d2 = L.addDays(d2, 1);
assert.ok(L.reserver(db, { date: d2, produit: 'ankhora-immersion', espaceNom: 'La Vibrante', nom: 'N1', source: 'client' }).ok);
assert.strictEqual(L.reserver(db, { date: d2, produit: 'ankhora-immersion', espaceNom: 'La Vibrante', nom: 'N2', source: 'client' }).ok, false);
assert.ok(L.reserver(db, { date: d2, produit: 'ankhora-immersion', espaceNom: 'La Connectée', nom: 'N3', source: 'client' }).ok);
assert.ok(L.reserver(db, { date: d2, produit: 'parcours-alta-vip', nom: 'N4', source: 'client' }).ok, 'VIP prend le dernier espace');
assert.strictEqual(L.reserver(db, { date: d2, produit: 'parcours-alta-vip', nom: 'N5', source: 'client' }).ok, false);
assert.strictEqual(L.journee(db, L.addDays(d2, 1)).departs.length, 3);

// Ligne de commande déjà réservée
assert.ok(L.reserver(db, { date: d2, produit: 'ankhora-decouverte', nom: 'L', ligne_id: 'gid://1', quantite: 1, source: 'client' }).ok);
assert.strictEqual(L.reserver(db, { date: d2, produit: 'ankhora-decouverte', nom: 'L', ligne_id: 'gid://1', quantite: 1, source: 'client' }).ok, false);

// Jour fermé
let ferme = L.addDays(L.today(), 1);
while (s.jours_ouverts.includes(L.weekday(ferme))) ferme = L.addDays(ferme, 1);
assert.strictEqual(L.reserver(db, { date: ferme, produit: 'ankhora-signature', nom: 'F', source: 'client' }).ok, false);

// Journée bloquée
let d3 = L.addDays(d2, 1);
while (!s.jours_ouverts.includes(L.weekday(d3))) d3 = L.addDays(d3, 1);
L.setJour(db, d3, true, 'Formation');
assert.strictEqual(L.reserver(db, { date: d3, produit: 'ankhora-signature', nom: 'B', source: 'client' }).ok, false);
assert.ok(L.reserver(db, { date: d3, produit: 'ankhora-signature', nom: 'B', source: 'equipe', horsCapacite: true }).ok);
assert.strictEqual(L.calendrier(db, 'ankhora-signature').find((c) => c.date === d3).ok, false);
assert.ok(!s.jours_ouverts.includes(4), 'fermé le jeudi');

// Import sans doublons
const imp = { produits: [{ handle: 'ancien-ae', nom: 'A&E (ALTA)', compte_place: 1, nuit: 0 }],
  reservations: [{ cle: 'x1', date: '2026-12-22', produit: 'ancien-ae', nom: 'Ancienne' }, { cle: 'x2', date: '2026-12-22', produit: 'nuit-seule', nom: 'Nuit', espace: 'La Vibrante' }],
  jours: [{ date: '2026-12-03', note: 'fermer', bloque: 1 }, { date: '2026-12-03', note: 'marché', bloque: 0 }] };
assert.deepStrictEqual(L.importer(db, imp), { ajoutees: 2, deja: 0, erreurs: [] });
assert.deepStrictEqual(L.importer(db, imp).deja, 2);
assert.strictEqual(L.jour(db, '2026-12-03').bloque, 1);
assert.strictEqual(L.jour(db, '2026-12-03').note, 'fermer · marché');

// Modifier
const idM = L.reserver(db, { date: d2, produit: 'nuit-seule', nom: 'Mod', source: 'equipe', horsCapacite: true }).id;
assert.ok(L.modifier(db, idM, { produit: 'ankhora-exploration', etat: 'Calme & Régulation' }, true).ok);
const rm = db.prepare('SELECT * FROM reservations WHERE id = ?').get(idM);
assert.strictEqual(rm.produit, 'ankhora-exploration'); assert.strictEqual(rm.etat, 'Calme & Régulation');

// Repas
const R = require('../src/repas'); R.init(db);
const idR = L.reserver(db, { date: d2, produit: 'ankhora-signature', nom: 'Repas', source: 'equipe', horsCapacite: true }).id;
R.remplacer(db, idR, R.depuisFormulaire({ repas_diner_0: 'Poké saumon', repas_diner_0_q: '2', repas_souper_0: 'Tofu bourguignon', repas_dejeuner_0: 'Petit-déjeuner' }));
const rc = R.recap(db, d2, L.addDays(d2, 1));
assert.strictEqual(rc[d2].diner['Poké saumon'].total, 2);
assert.strictEqual(rc[d2].souper['Tofu bourguignon'].total, 1);
assert.strictEqual(rc[L.addDays(d2, 1)].dejeuner['Petit-déjeuner'].total, 1, 'déjeuner le lendemain');
assert.strictEqual(R.commandesPoke(db, L.today()).length, 2);
assert.ok(L.importer(db, { reservations: [{ cle: 'x1', repas: [{ moment: 'diner', choix: 'Poké tofu' }] }] }).deja === 1);

// Réglage modifiable
setSetting(db, 'places_par_jour', 14);
assert.ok(L.reserver(db, { date: d, produit: 'ankhora-signature', nom: 'Après réglage', source: 'client' }).ok);

assert.strictEqual(shopify.normaliserNumero(' #ak1001 '), 'AK1001');
assert.strictEqual(shopify.normaliserNumero('drop table'), null);

// Parcours web complet avec une commande simulée
(async () => {
  process.env.SHOPIFY_SHOP = 'x'; process.env.SHOPIFY_ADMIN_TOKEN = 'x'; process.env.STAFF_PASSWORD = 'secret';
  shopify.trouverCommande = async (n, c) => (n === 'AK1001' && c === 'a@b.c' ? {
    name: 'AK1001', email: 'a@b.c', nom: 'Anne Test', telephone: '',
    lignes: [{ id: 'gid://L9', handle: 'ankhora-immersion', titre: 'Parcours Immersion', variante: 'Calme & Régulation / L’Expansive', quantite: 1 }],
  } : null);
  delete require.cache[require.resolve('../src/server')];
  const { createApp } = require('../src/server');
  const db2 = open(':memory:');
  const srv = http.createServer(createApp(db2)).listen(0);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (p, data, h = {}) => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...h }, body: new URLSearchParams(data) });

  let r = await post('/reserver', { commande: 'AK1001', courriel: 'nope@x.y' });
  assert.strictEqual(r.status, 404);
  r = await post('/reserver', { commande: 'AK1001', courriel: 'a@b.c' });
  assert.strictEqual(r.status, 303);
  const loc = r.headers.get('location');
  const t = new URL(loc, base).searchParams.get('t');
  let html = await (await fetch(base + loc)).text();
  assert.ok(html.includes('Choisir ma date'));
  html = await (await fetch(`${base}/reserver/date?t=${t}&l=0`)).text();
  const m = html.match(/name="date" value="(\d{4}-\d{2}-\d{2})"/);
  assert.ok(m, 'au moins une date libre');
  r = await post('/reserver/confirmer', { t, l: '0', date: m[1] });
  html = await r.text();
  assert.strictEqual(r.status, 200);
  assert.ok(html.includes('C’est réservé'));
  const row = db2.prepare('SELECT r.*, e.nom espace FROM reservations r JOIN espaces e ON e.id = r.espace_id').get();
  assert.strictEqual(row.espace, 'L’Expansive');
  assert.strictEqual(row.etat, 'Calme & Régulation');
  r = await post('/reserver/confirmer', { t, l: '0', date: m[1] });
  assert.strictEqual(r.status, 303, 'plus rien à réserver');

  // Équipe
  html = await (await fetch(base + '/equipe')).text();
  assert.ok(html.includes('Mot de passe'));
  r = await post('/equipe/connexion', { motdepasse: 'mauvais' });
  assert.strictEqual(r.status, 401);
  r = await post('/equipe/connexion', { motdepasse: 'secret' });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  html = await (await fetch(`${base}/equipe?date=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Anne Test') && html.includes('L’Expansive'));
  r = await post('/equipe/reserver', { date: m[1], produit: 'ankhora-signature', nom: 'Walk-in', personnes: '2' }, { cookie });
  assert.strictEqual(r.status, 303);
  const rid = db2.prepare("SELECT id FROM reservations WHERE nom = 'Walk-in'").get().id;
  html = await (await fetch(`${base}/equipe/modifier?id=${rid}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Modifier la réservation'));
  r = await post('/equipe/modifier', { id: String(rid), date: m[1], produit: 'ankhora-exploration', nom: 'Walk-in modifié', personnes: '2', hors: '1', repas_diner_0: 'Poké saumon', repas_diner_0_q: '2' }, { cookie });
  html = await (await fetch(`${base}/equipe/cuisine?du=${m[1]}&au=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('2 × Poké saumon'), 'cuisine');
  html = await (await fetch(`${base}/equipe?date=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Repas du jour'));
  assert.strictEqual(r.status, 303);
  assert.strictEqual(db2.prepare('SELECT nom FROM reservations WHERE id = ?').get(rid).nom, 'Walk-in modifié');
  r = await post('/equipe/jour', { date: m[1], bloque: '1', note: 'Formation massage' }, { cookie });
  assert.strictEqual(r.status, 303);
  html = await (await fetch(`${base}/equipe?date=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Journée bloquée') && html.includes('Formation massage'));
  r = await post('/equipe/importer', { donnees: JSON.stringify({ reservations: [{ cle: 'z', date: m[1], produit: 'soin-seul', nom: 'Importée' }] }) }, { cookie });
  assert.strictEqual((await r.json()).ajoutees, 1);
  r = await post('/equipe/reglages', { places: '10', horizon: '90', depart: '11h', jour3: '1', esp_nouveau: 'La Lumineuse', p_h0: 'ankhora-decouverte', p_nom0: 'Découverte', p_place0: '1' }, { cookie });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(settings(db2).places_par_jour, 10);
  assert.ok(L.espaces(db2).some((e) => e.nom === 'La Lumineuse'));
  srv.close();
  console.log('Tous les tests passent.');
})().catch((e) => { console.error(e); process.exit(1); });

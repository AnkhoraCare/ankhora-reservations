// Tests : node test/run.js
'use strict';
// Les tests ne doivent JAMAIS parler aux vrais services : Render lance `npm test`
// à chaque mise en ligne avec les vraies clés, et les réservations fictives
// (AK1001 « Anne Test », AK1002 « Béa Ajouts ») partaient en vrais courriels.
for (const k of Object.keys(process.env)) if (/^(KLAVIYO|SHOPIFY|AVIS_|SMTP|RESEND|SENDGRID)/.test(k)) delete process.env[k];
process.env.NODE_ENV = 'test';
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
  assert.ok(html.includes('Votre repas'), 'Immersion : choix du repas');
  r = await post('/reserver/confirmer', { t, l: '0', date: m[1], repas_ok: '1', repas_diner_0: 'Inventé' });
  assert.strictEqual(r.status, 400, 'choix hors menu refusé');
  r = await post('/reserver/confirmer', { t, l: '0', date: m[1], repas_ok: '1', repas_diner_0: 'Poké tofu', repas_souper_0: 'Tofu bourguignon' });
  html = await r.text();
  assert.strictEqual(r.status, 200);
  assert.ok(html.includes('C’est réservé'));
  const rp = db2.prepare('SELECT moment, choix, date FROM repas ORDER BY moment').all();
  assert.deepStrictEqual(rp.map((x) => x.moment + ':' + x.choix), ['dejeuner:Petit-déjeuner', 'diner:Poké tofu', 'souper:Tofu bourguignon']);
  const row = db2.prepare('SELECT r.*, e.nom espace FROM reservations r JOIN espaces e ON e.id = r.espace_id').get();
  assert.strictEqual(row.espace, 'L’Expansive');
  assert.strictEqual(row.etat, 'Calme & Régulation');
  r = await post('/reserver/confirmer', { t, l: '0', date: m[1] });
  assert.strictEqual(r.status, 303, 'plus rien à réserver');

  // Commande avec ajouts : Signature + nuit L'Expansive + crânio 45
  shopify.trouverCommande = async () => ({ name: 'AK1002', email: 'b@b.c', nom: 'Béa Ajouts', telephone: '', lignes: [
    { id: 'gid://P', handle: 'ankhora-signature', titre: 'Parcours Signature', variante: 'Clarté mentale', quantite: 1 },
    { id: 'gid://N', handle: 'ankhora-nuit', titre: 'Nuit à Ankhora', variante: 'La Vibrante', quantite: 1 },
    { id: 'gid://S', handle: 'ankhora-soin', titre: 'Soin', variante: 'Crânio-sensoriel / 45 min', quantite: 1 }] });
  r = await post('/reserver', { commande: 'AK1002', courriel: 'b@b.c' });
  const t2 = new URL(r.headers.get('location'), base).searchParams.get('t');
  html = await (await fetch(`${base}/reserver/commande?t=${t2}`)).text();
  assert.ok(html.includes('Crânio-sensoriel · 45 min') && html.includes('La Vibrante'), 'ajouts affichés');
  assert.strictEqual((html.match(/Choisir ma date/g) || []).length, 1, 'un seul parcours à réserver');
  r = await post('/reserver/confirmer', { t: t2, l: '0', date: m[1], repas_ok: '1', repas_diner_0: 'Poké saumon' });
  assert.strictEqual(r.status, 200);
  const rb = db2.prepare("SELECT r.id, e.nom espace FROM reservations r LEFT JOIN espaces e ON e.id = r.espace_id WHERE r.commande = 'AK1002'").get();
  assert.strictEqual(rb.espace, 'La Vibrante');
  const so = db2.prepare('SELECT * FROM soins WHERE reservation_id = ?').get(rb.id);
  assert.strictEqual(so.type + so.duree, 'Crânio-sensoriel45');

  // Lien signé du courriel
  const crypto2 = require('node:crypto');
  const { settings: st } = require('../src/db');
  shopify.trouverCommande = async (n, c, sans) => (sans && n === 'AK1003' ? { name: 'AK1003', email: 'x@y.z', nom: 'Lien Direct', telephone: '', lignes: [{ id: 'gid://D', handle: 'ankhora-decouverte', titre: 'Parcours Découverte', variante: 'Clarté mentale', quantite: 1 }] } : null);
  await fetch(base + '/reserver');
  r = await fetch(`${base}/r?c=AK1003&s=${'0'.repeat(64)}`, { redirect: 'manual' });
  assert.ok((await r.text()).includes('plus valide'), 'mauvaise signature refusée');
  // la clé est créée à la première visite des réglages ou du lien
  const cle = st(db2).cle_lien || (await (await fetch(base + '/equipe/reglages', { headers: { cookie: '' } })).text(), st(db2).cle_lien);
  const sig = crypto2.createHmac('sha256', st(db2).cle_lien).update('AK1003').digest('hex');
  r = await fetch(`${base}/r?c=AK1003&s=${sig}`, { redirect: 'manual' });
  assert.strictEqual(r.status, 303, 'lien signé accepté');
  const stat = 'https://ankhora.care/94617370794/orders/abc123def/authenticate?key=zz99';
  shopify.trouverCommande = async (n, c, sans) => (sans && n === 'AK1003' ? { name: 'AK1003', email: 'x@y.z', nom: 'Lien Direct', telephone: '', statusPageUrl: stat, lignes: [{ id: 'gid://D', handle: 'ankhora-decouverte', titre: 'Parcours Découverte', variante: 'Clarté mentale', quantite: 1 }] } : null);
  r = await fetch(`${base}/r?c=AK1003&u=${encodeURIComponent(stat.replace('zz99', 'bad1'))}`, { redirect: 'manual' });
  assert.ok((await r.text()).includes('retrouver'), 'mauvaise clé de commande refusée');
  r = await fetch(`${base}/r?c=AK1003&u=${encodeURIComponent(stat)}`, { redirect: 'manual' });
  assert.strictEqual(r.status, 303, 'lien avec la page de commande accepté');
  html = await (await fetch(base + r.headers.get('location'))).text();
  assert.ok(html.includes('Bonjour Lien') && html.includes('Choisir ma date'));

  // Équipe
  html = await (await fetch(base + '/equipe')).text();
  assert.ok(html.includes('Mot de passe'));
  r = await post('/equipe/connexion', { motdepasse: 'mauvais' });
  assert.strictEqual(r.status, 401);
  r = await post('/equipe/connexion', { motdepasse: 'secret' });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  let nv = await (await fetch(base + '/equipe/nouveautes?depuis=1', { headers: { cookie } })).json();
  assert.ok(nv.max >= 2 && nv.nouvelles.length >= 1 && nv.nouvelles[0].commande, 'nouveautés');
  assert.ok(nv.nouvelles.some((n) => n.soins.includes('Crânio') && n.repas.includes('Dîner')), 'détails complets');
  r = await fetch(base + '/equipe/apercu', { headers: { cookie }, redirect: 'manual' });
  const ta = new URL(r.headers.get('location'), base).searchParams.get('t');
  const avant = db2.prepare('SELECT COUNT(*) n FROM reservations').get().n;
  r = await post('/reserver/confirmer', { t: ta, l: '0', date: m[1], repas_ok: '1', repas_diner_0: 'Poké saumon' });
  assert.ok((await r.text()).includes('Aperçu'));
  assert.strictEqual(db2.prepare('SELECT COUNT(*) n FROM reservations').get().n, avant, 'aperçu sans enregistrement');
  html = await (await fetch(`${base}/equipe?date=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Anne Test') && html.includes('L’Expansive'));
  r = await post('/equipe/reserver', { date: m[1], produit: 'ankhora-signature', nom: 'Walk-in', personnes: '2' }, { cookie });
  assert.strictEqual(r.status, 303);
  const rid = db2.prepare("SELECT id FROM reservations WHERE nom = 'Walk-in'").get().id;
  html = await (await fetch(`${base}/equipe/modifier?id=${rid}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Modifier la réservation'));
  r = await post('/equipe/modifier', { id: String(rid), date: m[1], produit: 'ankhora-exploration', nom: 'Walk-in modifié', personnes: '2', hors: '1', repas_diner_0: 'Poké saumon', repas_diner_0_q: '2' }, { cookie });
  html = await (await fetch(`${base}/equipe/cuisine?du=${m[1]}&au=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('3 × Poké saumon'), 'cuisine');
  html = await (await fetch(`${base}/equipe?date=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Repas du jour'));
  assert.strictEqual(r.status, 303);
  assert.strictEqual(db2.prepare('SELECT nom FROM reservations WHERE id = ?').get(rid).nom, 'Walk-in modifié');
  // Soins : thérapeute, ajout, assignation
  r = await post('/equipe/reglages', { places: '12', horizon: '90', depart: '11h', jour3: '1', th_nouveau: 'Julie', th_jn_3: '1', th_jn_5: '1', th_maxn: '3' }, { cookie });
  const julie = db2.prepare("SELECT id FROM therapeutes WHERE nom = 'Julie'").get().id;
  html = await (await fetch(`${base}/equipe/soins?du=${m[1]}&jours=62`, { headers: { cookie } })).text();
  assert.ok(html.includes('Crânio-sensoriel') && html.includes('Béa Ajouts'), 'soin acheté visible');
  r = await post('/equipe/soins/ajouter', { date: m[1], type: 'Neurosensoriel Régulation', duree: '90', client: 'Walk-in soin', therapeute: String(julie) }, { cookie });
  assert.strictEqual(r.status, 303);
  const sid = db2.prepare("SELECT id FROM soins WHERE client = 'Béa Ajouts'").get().id;
  r = await post('/equipe/soins/assigner', { id: String(sid), therapeute: String(julie) }, { cookie });
  assert.strictEqual(db2.prepare('SELECT therapeute_id FROM soins WHERE id = ?').get(sid).therapeute_id, julie);
  html = await (await fetch(`${base}/equipe?date=${m[1]}`, { headers: { cookie } })).text();
  assert.ok(html.includes('Soins du jour'));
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
  // Recherche équipe
  r = await post('/equipe/reserver', { date: m[1], produit: 'ankhora-signature', nom: 'Élodie Bélanger', courriel: 'Elo.B@Exemple.ca', telephone: '(450) 555-0199', commande: 'ak1077', hors: '1' }, { cookie });
  assert.strictEqual(r.status, 303, 'réservation équipe enregistrée');
  shopify.chercherCommandes = async () => [
    { name: 'AK1077', nom: 'Élodie Bélanger', email: 'elo.b@exemple.ca', telephone: '', creee: m[1] + 'T10:00:00Z', annulee: false, lignes: ['Parcours Signature'] },
    { name: 'AK1088', nom: 'Élodie Bélanger', email: 'elo.b@exemple.ca', telephone: '', creee: m[1] + 'T10:00:00Z', annulee: false, lignes: ['Parcours Découverte · Calme'] }];
  for (const q of ['AK1077', '#ak1077', 'elodie', 'BELANGER elodie', 'elo.b@exemple.ca', '555 0199', '4505550199']) {
    html = await (await fetch(`${base}/equipe/recherche?q=${encodeURIComponent(q)}`, { headers: { cookie } })).text();
    assert.ok(html.includes('Élodie Bélanger') && html.includes('AK1077'), 'recherche : ' + q);
  }
  assert.ok(html.includes('AK1088') && html.includes('pas encore réservée'), 'commande Shopify non réservée affichée');
  assert.ok(html.split('pas encore réservées')[0].includes('AK1077'), 'trouvée dans les réservations');
  assert.ok(!(html.split('pas encore réservées')[1] || '').includes('AK1077'), 'commande déjà réservée pas répétée');
  html = await (await fetch(`${base}/equipe/recherche?q=zzzz`, { headers: { cookie } })).text();
  assert.ok(html.includes('Aucune réservation trouvée'));
  html = await (await fetch(`${base}/equipe/recherche?q=elodie`)).text();
  assert.ok(!html.includes('Bélanger'), 'recherche protégée par le mot de passe');
  html = await (await fetch(`${base}/equipe`, { headers: { cookie } })).text();
  assert.ok(html.includes('action="/equipe/recherche"'), 'loupe dans la barre');
  srv.close();
  console.log('Tous les tests passent.');
})().catch((e) => { console.error(e); process.exit(1); });

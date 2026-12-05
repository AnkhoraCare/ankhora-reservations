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
  // ---------- Base de données des achats ----------
  const AC = require('../src/achats');
  // Import Excel : aperçu puis confirmation
  const XB = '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';
  r = await post('/equipe/achats/importer', { nom: 'vieux-stock.xlsx', donnees: XB }, { cookie });
  html = await r.text();
  assert.ok(html.includes('Aperçu de l’import') && html.includes('Essentiel 4') && html.includes('CL2545'), 'aperçu de l’import');
  assert.ok(!db2.prepare("SELECT 1 FROM produits WHERE handle = 'ancien-essentiel-4'").get(), 'rien de créé avant la confirmation');
  const tok = html.match(/name="t" value="([0-9a-f]+)"/)[1];
  const sel = (k) => ((html.split(`name="m_${k}">`)[1] || '').split('</select>')[0].match(/value="(\d+)" selected/) || [])[1] ?? '';
  const mapF = Object.fromEntries(AC.CHAMPS.map(([k]) => ['m_' + k, sel(k)]));
  assert.strictEqual(mapF.m_numero, '2'); assert.strictEqual(mapF.m_courriel, '3'); assert.strictEqual(mapF.m_libelle, '5'); assert.strictEqual(mapF.m_prenom, '0');
  r = await post('/equipe/achats/importer/confirmer', { t: tok, ...mapF, echeance: '2027-01-31' }, { cookie });
  assert.strictEqual(r.status, 303, 'import confirmé');
  assert.strictEqual(db2.prepare("SELECT COUNT(*) n FROM achats WHERE source = 'ancien'").get().n, 3);
  const a1 = db2.prepare("SELECT * FROM achats WHERE numero = 'CL2545'").get();
  assert.strictEqual(a1.nom, 'Josée Côté'); assert.strictEqual(a1.produit, 'ancien-essentiel-4'); assert.strictEqual(a1.date_achat, '2026-03-14'); assert.strictEqual(a1.echeance, '2027-02-28', 'règle : anciens forfaits');
  const a2 = db2.prepare("SELECT * FROM achats WHERE numero = 'AK0003'").get();
  assert.strictEqual(a2.echeance, '2027-01-31', 'sans règle : date du formulaire'); assert.strictEqual(a2.produit, 'ankhora-signature'); assert.strictEqual(a2.etat, 'Calme & Régulation'); assert.strictEqual(a2.quantite, 2);
  assert.ok(db2.prepare("SELECT 1 FROM achats WHERE numero = 'IDO-ESSENTIEL4' AND quantite = 12").get(), 'code corporatif');
  // Réimport : pas de doublons
  r = await post('/equipe/achats/importer', { nom: 'vieux-stock.xlsx', donnees: XB }, { cookie });
  const tok2 = (await r.text()).match(/name="t" value="([0-9a-f]+)"/)[1];
  await post('/equipe/achats/importer/confirmer', { t: tok2, ...mapF }, { cookie });
  assert.strictEqual(db2.prepare("SELECT COUNT(*) n FROM achats WHERE source = 'ancien'").get().n, 3, 'pas de doublons');
  assert.strictEqual(db2.prepare("SELECT echeance FROM achats WHERE numero = 'CL2545'").get().echeance, '2027-02-28', 'échéance gardée');

  // Le client réserve avec un numéro CL et son courriel
  r = await post('/reserver', { commande: 'cl 2545', courriel: 'Josee@Exemple.ca' });
  assert.strictEqual(r.status, 303, 'CL + courriel');
  const tcl = new URL(r.headers.get('location'), base).searchParams.get('t');
  html = await (await fetch(`${base}/reserver/commande?t=${tcl}`)).text();
  assert.ok(html.includes('Essentiel 4') && html.includes('Choisir ma date'), 'parcours CL affiché');
  html = await (await fetch(`${base}/reserver/date?t=${tcl}&l=0`)).text();
  const dcl = html.match(/name="date" value="(\d{4}-\d{2}-\d{2})"/)[1];
  r = await post('/reserver/confirmer', { t: tcl, l: '0', date: dcl, repas_ok: '1' });
  assert.ok((await r.text()).includes('C’est réservé'), 'réservation CL');
  let ac = AC.lister(db2, { q: 'CL2545' }).rows[0];
  assert.strictEqual(ac.etape, 'reserve'); assert.strictEqual(ac.reservations.length, 1);
  // Avec le téléphone (AK0003, sans courriel), formats différents
  r = await post('/reserver', { commande: 'AK0003', courriel: '514.555.2222' });
  assert.strictEqual(r.status, 303, 'AK0003 + téléphone');
  r = await post('/reserver', { commande: 'AK0003', courriel: 'autre@x.ca' });
  assert.strictEqual(r.status, 404, 'mauvais courriel refusé');
  // Converti en rabais : plus réservable en ligne
  const idAk = db2.prepare("SELECT id FROM achats WHERE numero = 'AK0003'").get().id;
  r = await post('/equipe/achats/modifier', { id: String(idAk), statut: 'rabais', echeance: '', note: 'Rabais 125 $', retour: '/equipe/achats' }, { cookie });
  assert.strictEqual(r.status, 303);
  r = await post('/reserver', { commande: 'AK0003', courriel: '5145552222' });
  html = await r.text();
  assert.ok(html.includes('date limite') && html.includes('250,00 $') && html.includes('prix régulier'), 'rabais : montant et appel');
  // Échu
  assert.strictEqual(db2.prepare("SELECT echeance FROM achats WHERE numero = 'IDO-ESSENTIEL4'").get().echeance, '2026-12-31', 'IDO : 31 décembre');
  db2.prepare("UPDATE achats SET echeance = '2020-01-01' WHERE numero = 'IDO-ESSENTIEL4'").run();
  assert.strictEqual(AC.lister(db2, { q: 'ido essentiel4' }).rows[0].etape, 'expire', 'échu');

  // Règles d'échéance appliquées après coup
  db2.prepare("INSERT INTO achats (cle, source, numero, libelle, quantite, ligne_id) VALUES ('t1', 'ancien', 'CL1999', 'Provision 150 $', 1, 'achat:t1')").run();
  r = await post('/equipe/achats/regles', {}, { cookie });
  assert.strictEqual(db2.prepare("SELECT echeance FROM achats WHERE numero = 'CL1999'").get().echeance, '2027-04-30', 'provision');
  // Page base de données, filtres et recherche
  html = await (await fetch(`${base}/equipe/achats`, { headers: { cookie } })).text();
  assert.ok(html.includes('Tout ce qui a été acheté') && html.includes('CL2545') && html.includes('IDO-ESSENTIEL4'));
  html = await (await fetch(`${base}/equipe/achats?etape=rabais`, { headers: { cookie } })).text();
  assert.ok(html.includes('AK0003') && !html.includes('CL2545'), 'filtre rabais');
  html = await (await fetch(`${base}/equipe/achats?q=ido`, { headers: { cookie } })).text();
  assert.ok(html.includes('IDO-ESSENTIEL4') && !html.includes('CL2545'), 'recherche code corpo');
  html = await (await fetch(`${base}/equipe/recherche?q=josee`, { headers: { cookie } })).text();
  assert.ok(html.includes('Base de données des achats') && html.includes('CL2545'), 'recherche générale inclut la base');
  html = await (await fetch(`${base}/equipe/achats`)).text();
  assert.ok(!html.includes('CL2545'), 'base protégée');

  // Synchro Carbon Living : seulement les produits Ankhora
  const faux = { gql: async () => ({ orders: { pageInfo: { hasNextPage: false }, nodes: [
    { name: '#CL2602', email: 'Lea@x.ca', phone: null, createdAt: '2026-12-03T15:00:00Z', cancelledAt: null, customer: { firstName: 'Léa', lastName: 'Roy', phone: '819 555-3333' }, billingAddress: null,
      lineItems: { nodes: [
        { id: 'gid://shopify/LineItem/1', title: 'Coffret des fêtes Ankhora — Parcours Exploration', variantTitle: 'Clarté mentale', quantity: 1, vendor: 'Ankhora', product: { handle: 'coffret-exploration' }, originalTotalSet: { shopMoney: { amount: '195.00' } } },
        { id: 'gid://shopify/LineItem/2', title: 'Huile C60 30 ml', variantTitle: null, quantity: 1, vendor: 'Carbon Living', product: { handle: 'huile-c60' }, originalTotalSet: { shopMoney: { amount: '89.00' } } }] } }] } }) };
  assert.strictEqual(await AC.synchroniser(db2, faux, 'carbon', '2026-11-01'), 1, 'seule la ligne Ankhora');
  await AC.synchroniser(db2, faux, 'carbon', '2026-11-01');
  const c1 = db2.prepare("SELECT * FROM achats WHERE source = 'carbon'").all();
  assert.strictEqual(c1.length, 1, 'synchro sans doublon');
  assert.strictEqual(c1[0].numero, 'CL2602'); assert.strictEqual(c1[0].produit, 'ankhora-exploration'); assert.strictEqual(c1[0].variante, 'Clarté mentale');
  r = await post('/reserver', { commande: 'CL2602', courriel: 'lea@x.ca' });
  assert.strictEqual(r.status, 303, 'commande Carbon Living réservable');

  srv.close();
  console.log('Tous les tests passent.');
})().catch((e) => { console.error(e); process.exit(1); });

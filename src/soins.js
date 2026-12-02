// Soins de bio-optimisation : soins réservés, thérapeutes, disponibilités.
'use strict';
const L = require('./logic');

const TYPES = ['Crânio-sensoriel', 'Neurosensoriel Régulation', 'Neurosensoriel Performance'];
const DUREES = [45, 90];

function init(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS therapeutes (
      id INTEGER PRIMARY KEY, nom TEXT NOT NULL, actif INTEGER NOT NULL DEFAULT 1,
      jours TEXT NOT NULL DEFAULT '[]',          -- jours de la semaine où elle travaille (0 = dimanche)
      max_par_jour INTEGER NOT NULL DEFAULT 4);
    CREATE TABLE IF NOT EXISTS soins (
      id INTEGER PRIMARY KEY,
      reservation_id INTEGER REFERENCES reservations(id),
      date TEXT NOT NULL, heure TEXT,
      type TEXT NOT NULL, duree INTEGER NOT NULL,
      client TEXT NOT NULL,
      therapeute_id INTEGER REFERENCES therapeutes(id),
      note TEXT, commande TEXT, ligne_id TEXT, cle_import TEXT UNIQUE,
      statut TEXT NOT NULL DEFAULT 'confirme');
    CREATE INDEX IF NOT EXISTS idx_soins_date ON soins(date, statut);`);
}

function therapeutes(db, tous = false) {
  return db.prepare(`SELECT * FROM therapeutes ${tous ? '' : 'WHERE actif = 1'} ORDER BY nom`).all()
    .map((t) => ({ ...t, jours: JSON.parse(t.jours) }));
}

function ajouter(db, s) {
  const info = db.prepare(`INSERT INTO soins (reservation_id, date, heure, type, duree, client, therapeute_id, note, commande, ligne_id, cle_import)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    s.reservation_id || null, s.date, s.heure || null, s.type, Number(s.duree) || 45, s.client,
    s.therapeute_id || null, s.note || null, s.commande || null, s.ligne_id || null, s.cle || null);
  return Number(info.lastInsertRowid);
}

function duJour(db, date) {
  return db.prepare(`SELECT s.*, t.nom therapeute FROM soins s LEFT JOIN therapeutes t ON t.id = s.therapeute_id
    WHERE s.date = ? AND s.statut = 'confirme' ORDER BY COALESCE(s.heure, '99'), s.id`).all(date);
}

/** Pour un jour : thérapeutes qui travaillent, soins déjà assignés, places restantes */
function dispo(db, date) {
  const wd = L.weekday(date);
  const soins = duJour(db, date);
  return therapeutes(db).filter((t) => t.jours.includes(wd)).map((t) => {
    const n = soins.filter((s) => s.therapeute_id === t.id).length;
    return { ...t, assignes: n, restant: Math.max(0, t.max_par_jour - n) };
  });
}

function capaciteJour(db, date) {
  return dispo(db, date).reduce((a, t) => a + t.max_par_jour, 0);
}

function assigner(db, id, therapeuteId) {
  db.prepare('UPDATE soins SET therapeute_id = ? WHERE id = ?').run(therapeuteId || null, id);
}

function annuler(db, id) {
  db.prepare(`UPDATE soins SET statut = 'annule' WHERE id = ?`).run(id);
}

// Suivre la date d'une réservation quand elle change
function suivreReservation(db, resId) {
  const r = db.prepare('SELECT date, statut FROM reservations WHERE id = ?').get(resId);
  if (!r) return;
  if (r.statut !== 'confirmee') db.prepare(`UPDATE soins SET statut = 'annule' WHERE reservation_id = ?`).run(resId);
  else db.prepare('UPDATE soins SET date = ? WHERE reservation_id = ?').run(r.date, resId);
}

/** "Crânio-sensoriel / 45 min" → { type, duree } */
function depuisVariante(v) {
  const [type, d] = String(v || '').split(' / ');
  const duree = parseInt(d, 10);
  return TYPES.includes(type) && DUREES.includes(duree) ? { type, duree } : null;
}

module.exports = { TYPES, DUREES, init, therapeutes, ajouter, duJour, dispo, capaciteJour, assigner, annuler, suivreReservation, depuisVariante };

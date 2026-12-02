// Gabarits HTML (marque Ankhora : Carbon, Basalt, Ember, Source Serif 4 / Source Sans 3).
'use strict';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const CSS = `
:root{--c:#1A1714;--b:#2C2724;--e:#C57B4E;--l:#D9CDBB;--st:#7A716A;--s:#ECE4D7;--bg:#FAF7F2}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--b);font:16px/1.6 'Source Sans 3',Arial,sans-serif;-webkit-font-smoothing:antialiased}
a{color:var(--c);text-underline-offset:3px}
h1,h2,h3{font-family:'Source Serif 4',Georgia,serif;font-weight:400;color:var(--c);margin:0 0 12px;line-height:1.15}
h1{font-size:clamp(32px,5vw,48px)}h2{font-size:26px}h3{font-size:20px}
.top{background:var(--c);color:var(--s);padding:18px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
.top a{color:var(--s);text-decoration:none;font-size:14px;letter-spacing:.12em;text-transform:uppercase}
.top b{font-family:'Source Serif 4',Georgia,serif;font-weight:400;font-size:22px;letter-spacing:.2em;text-transform:uppercase}
.top nav{display:flex;gap:18px;flex-wrap:wrap}
.wrap{max-width:980px;margin:0 auto;padding:36px 20px 64px}
.lbl{font-size:12px;letter-spacing:.18em;text-transform:uppercase;font-weight:600;color:var(--st);margin:0 0 8px}
.card{background:#fff;border:1px solid var(--l);padding:24px;margin:0 0 16px}
.muted{color:var(--st);font-size:14px}
label{display:block;font-size:14px;font-weight:600;margin:14px 0 6px;color:var(--c)}
input,select,textarea{width:100%;padding:12px 14px;border:1px solid var(--l);background:#fff;font:16px 'Source Sans 3',Arial,sans-serif;color:var(--c)}
input[type=checkbox]{width:auto;margin-right:8px}
.btn{display:inline-block;background:var(--c);color:#fff;border:1px solid var(--c);padding:14px 22px;font:600 13px/1 'Source Sans 3',Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer;text-decoration:none;margin-top:16px}
.btn--line{background:#fff;color:var(--c)}
.btn--sm{padding:8px 12px;margin:0;font-size:11px}
.err{background:#fff;border-left:3px solid #B3261E;padding:12px 16px;margin:0 0 16px}
.ok{background:#fff;border-left:3px solid var(--e);padding:12px 16px;margin:0 0 16px}
.grid{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}
.grid .h{font-size:12px;text-align:center;color:var(--st);text-transform:uppercase;letter-spacing:.1em}
.day{background:#fff;border:1px solid var(--l);min-height:58px;padding:6px;font-size:14px;display:flex;flex-direction:column;justify-content:space-between}
.day small{font-size:11px;color:var(--st)}
.day.off{background:transparent;border-color:transparent;color:#bdb3a7}
.day.full{background:#F1ECE4;color:#9A9087}
button.day{cursor:pointer;text-align:left;font:inherit;color:var(--c)}
button.day:hover{border-color:var(--c)}
.month{margin:0 0 28px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--l)}
th,td{text-align:left;padding:10px 12px;border-bottom:1px solid var(--l);font-size:15px;vertical-align:top}
th{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--st);font-weight:600}
.pill{display:inline-block;font-size:12px;padding:3px 9px;border:1px solid var(--l);background:var(--bg);margin:2px 4px 2px 0}
.pill--e{border-color:var(--e);color:var(--e)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:0 0 20px}
.stat{background:#fff;border:1px solid var(--l);padding:16px}
.stat b{display:block;font-family:'Source Serif 4',Georgia,serif;font-weight:400;font-size:32px;color:var(--c)}
.strip{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin:0 0 20px}
.strip a{flex:0 0 auto;min-width:78px;background:#fff;border:1px solid var(--l);padding:8px;text-decoration:none;font-size:13px;text-align:center}
.strip a.cur{background:var(--c);color:#fff;border-color:var(--c)}
.strip a.warn{border-color:var(--e)}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}
@media (max-width:640px){.row2{grid-template-columns:1fr}.wrap{padding:24px 16px 48px}.day{min-height:48px;padding:4px;font-size:13px}th,td{padding:8px}}
`;

function page(title, body, { equipe = false } = {}) {
  const nav = equipe
    ? `<nav><a href="/equipe">Journée</a><a href="/equipe/soins">Soins</a><a href="/equipe/cuisine">Cuisine</a><a href="/equipe/reglages">Réglages</a><a href="/equipe/deconnexion">Quitter</a></nav>`
    : `<nav><a href="https://ankhora.care">ankhora.care</a></nav>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Ankhora</title><meta name="robots" content="noindex">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600&family=Source+Serif+4:opsz,wght@8..60,400&display=swap">
<style>${CSS}</style></head><body><header class="top"><b>Ankhora</b>${nav}</header><main class="wrap">${body}</main></body></html>`;
}

module.exports = { esc, page };

const $ = (s, r = document) => r.querySelector(s);
const range = {
  lit(k, d) { try { return JSON.parse(localStorage.getItem('tt-' + k)) ?? d } catch { return d } },
  met(k, v) { try { localStorage.setItem('tt-' + k, JSON.stringify(v)) } catch { /* navigation privée */ } },
};
const icone = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const net = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const mo = (o) => o > 1e9 ? `${(o / 1e9).toFixed(1).replace('.', ',')} Go` : `${Math.max(1, Math.round(o / 1e6))} Mo`;
const temps = (s) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

/* ---- La clé arrive dans le lien, puis reste sur ce téléphone ---- */
const arrive = decodeURIComponent(location.hash.slice(1));
if (/^[\w-]{30,}$/.test(arrive)) {
  range.met('cle', arrive);
  history.replaceState(null, '', location.pathname);
}
const cle = range.lit('cle', '');
async function signe(texte) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(cle), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texte)))].map((o) => o.toString(16).padStart(2, '0')).join('');
}

/* ---- Le PC ---- */
let base = location.origin, acces = '';
let films = range.lit('films', []), version = '', present = null, invite = null;
const vues = range.lit('vues', {}), prises = range.lit('prises', {}), cours = {}, choisies = {};

async function demande(chemin, delai = 12000) {
  const r = await fetch(base + chemin, { headers: { Authorization: 'Bearer ' + acces }, signal: AbortSignal.timeout(delai), cache: 'no-store' });
  if (r.status === 401) throw new Error('cle');
  if (!r.ok) throw new Error('reponse');
  return r.json();
}
function etat(e) {
  if (present === e) return;
  present = e;
  $('#etat').dataset.etat = e;
  $('#etat-mot').textContent = { la: 'PC connecté', cherche: 'Connexion au PC', absent: 'PC absent' }[e];
  document.body.classList.toggle('absente', e === 'absent');
}
async function charge() {
  const d = await demande('/api/videos');
  const premiere = !Object.keys(vues).length;
  version = d.version;
  films = d.films;
  const t = Date.now();
  for (const f of films) for (const v of f.versions) vues[v.code] ??= premiere ? 0 : t;
  range.met('vues', vues);
  range.met('films', films);
  etat('la');
  peint();
}
const dors = (ms) => new Promise((r) => { const t = setTimeout(r, ms); reveil = () => { clearTimeout(t); r() } });
let reveil = () => {};
async function suit() {
  acces = await signe('acces');
  let rates = 0;
  for (;;) {
    if (document.hidden) { await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true })); continue }
    try {
      if (!version) await charge();
      const d = await demande('/api/attend?v=' + version, 40000);
      if (d.version !== version) await charge();
      rates = 0;
    } catch (e) {
      if (e.message === 'cle') return ecran('Ce lien n\'est plus valable', 'Ouvre le lien personnel le plus récent pour retrouver tes vidéos.');
      version = '';
      if (++rates > 1) { etat('absent'); if (!films.length) peint() }
      await dors(Math.min(1500 * rates, 8000));
    }
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) reveil() });
addEventListener('online', () => reveil());

/* ---- L'affichage ---- */
const enCours = (f) => f.versions.find((v) => v.code === choisies[f.id]) ?? f.versions[0];
const neuve = (f) => f.versions.some((v) => vues[v.code] && Date.now() - vues[v.code] < 864e5 && !prises[v.code]);
const image = (v) => `<img src="${base + net(v.affiche)}" alt="" loading="lazy" decoding="async">`;
const langue = (f) => f.langue ? `<span class="langue" data-l="${net(f.langue)}">${net(f.langue)}</span>` : '';
const etape = (v) => cours[v.code] ? 'cours' : prises[v.code] ? 'pris' : '';
function choix(f) {
  if (f.versions.length < 2) return '';
  return `<div class="choix" role="group" aria-label="Version">${f.versions.map((v) => `<button data-version="${v.code}" data-film="${f.id}" aria-pressed="${v === enCours(f)}">${icone(v.rang === 'Sans musique' ? 'voix' : v.rang === 'Avec musique' ? 'note' : 'lire')}${net(v.rang || 'Principale')}</button>`).join('')}</div>`;
}
function bouton(v) {
  const e = etape(v), c = cours[v.code];
  const dedans = e === 'cours' ? (c.part ? `${Math.floor(c.part * 100)} %` : 'Téléchargement') : e === 'pris' ? `${icone('ok')}Téléchargée` : `${icone('prendre')}Télécharger <small>${mo(v.taille)}</small>`;
  return `<button class="prendre" data-prendre="${v.code}" data-e="${e}" style="--part:${c?.part ?? 0}"><i></i><span>${dedans}</span></button>`;
}
function petit(f) {
  const v = enCours(f), e = etape(v);
  return `<button class="rond" data-prendre="${v.code}" data-e="${e}" style="--part:${cours[v.code]?.part ?? 0}" aria-label="${e === 'pris' ? 'Déjà téléchargée' : 'Télécharger'} ${net(f.titre)} ${net(f.langue)}">${icone(e === 'pris' ? 'ok' : 'prendre')}</button>`;
}
function ecran(titre, texte) {
  $('#page').innerHTML = `<section class="vide"><svg class="horloge" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><path d="M20 20V9M20 20l7 4"/></svg><h2>${titre}</h2><p>${texte}</p></section>`;
}
function peint() {
  if (!cle) { etat('absent'); return ecran('Ouvre ton lien personnel', 'Tes vidéos s\'affichent avec le lien complet, celui qui contient ta clé.') }
  if (!films.length) {
    return present === 'la' ? ecran('Aucune vidéo pour l\'instant', 'Mets une vidéo dans le dossier VIDEO_FINALE du PC : elle arrive ici toute seule.')
      : present === 'absent' ? ecran('Le PC ne répond pas', 'Allume-le ou sors-le de veille. Tes vidéos reviennent toutes seules.') : ecran('Je cherche ton PC', 'Quelques secondes suffisent.');
  }
  const [une, ...autres] = films, v = enCours(une);
  $('#page').innerHTML = `
    <section class="une">
      <button class="affiche" data-lire="${une.id}" aria-label="Lire ${net(une.titre)}">${image(v).replace(' loading="lazy"', '')}${neuve(une) ? '<span class="neuf">Nouvelle</span>' : ''}<span class="jouer">${icone('lire')}</span><span class="duree">${temps(v.duree)}</span></button>
      <div class="texte"><div class="nom"><h2>${net(une.titre)}</h2>${langue(une)}</div>${choix(une)}${bouton(v)}${invite ? `<button class="ajout" data-ajout>${icone('maison')}Ajouter à l'écran d'accueil</button>` : ''}</div>
    </section>
    ${autres.length ? `<section class="rangees"><h2>Toutes les vidéos</h2><ul class="grille">${autres.map((f) => {
      const x = enCours(f);
      return `<li><button class="affiche" style="--forme:${x.l}/${x.h}" data-lire="${f.id}" aria-label="Lire ${net(f.titre)}">${image(x)}${langue(f)}${neuve(f) ? '<span class="neuf">Nouvelle</span>' : ''}<span class="duree">${temps(x.duree)}</span></button><div class="bas"><p>${net(f.titre)}${f.note ? `<small>${net(f.note)}</small>` : ''}</p>${petit(f)}</div></li>`;
    }).join('')}</ul></section>` : ''}`;
  if (salle.open) pied();
}

/* ---- La lecture ---- */
const salle = $('#salle'), film = $('#ecran');
let ouvert = '';
function pied() {
  const f = films.find((x) => x.id === ouvert);
  if (!f) return salle.close();
  $('#pied').innerHTML = `<div class="nom"><h2>${net(f.titre)}</h2>${langue(f)}</div>${choix(f)}${bouton(enCours(f))}`;
}
function lire(id) {
  ouvert = id;
  const v = enCours(films.find((x) => x.id === id));
  film.poster = base + v.affiche;
  film.src = base + v.lecture;
  pied();
  if (!salle.open) { salle.showModal(); history.pushState({ salle: 1 }, '') }
  film.play().catch(() => {});
}
salle.addEventListener('close', () => { film.pause(); film.removeAttribute('src'); film.load(); if (history.state?.salle) history.back() });
addEventListener('popstate', () => { if (salle.open) salle.close() });
$('#fermer').onclick = () => salle.close();

/* ---- Le téléchargement : c'est le téléphone qui enregistre, même si l'appli passe derrière ---- */
let tait;
function dit(t, ms = 5000) {
  const m = $('#mot');
  (salle.open ? salle : document.body).append(m);
  m.textContent = t; m.hidden = false;
  clearTimeout(tait); tait = setTimeout(() => { m.hidden = true }, ms);
}
async function prend(code) {
  if (cours[code]) return;
  const v = films.flatMap((f) => f.versions).find((x) => x.code === code);
  if (!v || present !== 'la') return dit('Le PC ne répond pas. Allume-le ou sors-le de veille.');
  const d = [...crypto.getRandomValues(new Uint8Array(10))].map((o) => o.toString(16).padStart(2, '0')).join('');
  cours[code] = { part: 0 };
  avance(code);
  const cadre = document.createElement('iframe');
  cadre.src = `${base}${v.fichier}&d=${d}`;
  $('#coulisses').append(cadre);
  let dernier = 0, calme = Date.now();
  while (Date.now() - calme < 45000) {
    await new Promise((r) => setTimeout(r, 700));
    if (document.hidden) { calme = Date.now(); continue }
    const e = await demande('/api/envoi?d=' + d).catch(() => null);
    if (!e) continue;
    if (e.parti !== dernier) { dernier = e.parti; calme = Date.now() }
    if (e.total) cours[code].part = e.parti / e.total;
    if (e.total && e.parti >= e.total) {
      delete cours[code];
      prises[code] = Date.now(); range.met('prises', prises);
      cadre.remove(); avance(code);
      return dit('Elle est dans ton téléphone, dossier Téléchargements.');
    }
    avance(code);
  }
  delete cours[code]; avance(code); cadre.remove();
  dit('Le téléchargement s\'est arrêté. Touche le bouton pour recommencer.', 7000);
}
function avance(code) {
  for (const b of document.querySelectorAll(`[data-prendre="${code}"]`)) {
    const v = films.flatMap((f) => f.versions).find((x) => x.code === code);
    if (!v) continue;
    const t = document.createElement('div');
    t.innerHTML = b.classList.contains('prendre') ? bouton(v) : petit(films.find((f) => f.versions.includes(v)));
    const n = t.firstChild;
    b.dataset.e = n.dataset.e;
    b.style.setProperty('--part', cours[code]?.part ?? 0);
    const [ici, la] = b.classList.contains('prendre') ? [$('span', b), $('span', n)] : [b, n];
    if (ici.innerHTML !== la.innerHTML) ici.innerHTML = la.innerHTML;
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.prendre) prend(b.dataset.prendre);
  else if (b.dataset.lire && present === 'la') lire(b.dataset.lire);
  else if (b.dataset.lire) dit('Le PC ne répond pas. Allume-le ou sors-le de veille.');
  else if (b.dataset.version) { choisies[b.dataset.film] = b.dataset.version; peint(); if (salle.open) lire(ouvert) }
  else if ('ajout' in b.dataset) invite?.prompt().then(() => { invite = null; peint() });
});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; peint() });
addEventListener('appinstalled', () => { invite = null; peint() });

function aiguilles() {
  const d = new Date();
  $('#h').setAttribute('transform', `rotate(${d.getHours() * 30 + d.getMinutes() / 2} 20 20)`);
  $('#m').setAttribute('transform', `rotate(${d.getMinutes() * 6} 20 20)`);
}
aiguilles(); setInterval(aiguilles, 20000);
navigator.serviceWorker?.register('sw.js').catch(() => {});
peint();
if (cle) suit();

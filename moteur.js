// Moteur de « Présentations » (version web) : tout se passe dans le navigateur, rien n'est envoyé.
// Port fidèle de la version Python : propresenter.py, chants.py, ia.py, page_chants.py.
// Octets = chaînes « binaires » (un caractère par octet, 0..255) : simple et sans perte.

// ---------- octets ----------
export const versBinaire = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
export const versOctets = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const utf8 = (s) => versBinaire(new TextEncoder().encode(s));
const deUtf8 = (s) => new TextDecoder().decode(versOctets(s));

// ---------- .probundle : ZIP (lecture en-tête par en-tête, comme ProPresenter l'écrit) ----------
async function inflerBrut(u8) {
  const flux = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

export async function lireBundle(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const fichiers = {};
  let i = 0;
  while (i + 30 <= u8.length && dv.getUint32(i, true) === 0x04034b50) {
    const methode = dv.getUint16(i + 8, true);
    let tailleC = dv.getUint32(i + 18, true);
    const lnom = dv.getUint16(i + 26, true), lextra = dv.getUint16(i + 28, true);
    const nom = new TextDecoder().decode(u8.subarray(i + 30, i + 30 + lnom));
    const ex = i + 30 + lnom;
    for (let j = 0; j + 4 <= lextra;) { // extra ZIP64 : vraies tailles
      const ident = dv.getUint16(ex + j, true), lg = dv.getUint16(ex + j + 2, true);
      if (ident === 1 && lg >= 16) tailleC = Number(dv.getBigUint64(ex + j + 12, true));
      j += 4 + lg;
    }
    const debut = ex + lextra;
    const brut = u8.subarray(debut, debut + tailleC);
    fichiers[nom] = methode === 8 ? await inflerBrut(brut) : brut.slice();
    i = debut + tailleC;
  }
  if (!Object.keys(fichiers).length) throw new Error("Ce fichier n'est pas un .probundle lisible.");
  return fichiers;
}

const TABLE_CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(u8) { let c = 0xffffffff; for (const o of u8) c = TABLE_CRC[(c ^ o) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function ecrireBundle(titre, pro) { // ZIP « stocké » (sans compression) contenant « Titre.pro »
  const nom = new TextEncoder().encode(`${titre}.pro`), data = typeof pro === "string" ? versOctets(pro) : pro;
  const crc = crc32(data), tete = new DataView(new ArrayBuffer(30)), cen = new DataView(new ArrayBuffer(46)), fin = new DataView(new ArrayBuffer(22));
  for (const [dv, sig] of [[tete, 0x04034b50], [cen, 0x02014b50]]) dv.setUint32(0, sig, true);
  tete.setUint16(4, 20, true); tete.setUint16(6, 0x800, true); tete.setUint32(14, crc, true);
  tete.setUint32(18, data.length, true); tete.setUint32(22, data.length, true); tete.setUint16(26, nom.length, true);
  cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x800, true); cen.setUint32(16, crc, true);
  cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true); cen.setUint16(28, nom.length, true);
  const posCen = 30 + nom.length + data.length;
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, 1, true); fin.setUint16(10, 1, true);
  fin.setUint32(12, 46 + nom.length, true); fin.setUint32(16, posCen, true);
  return new Blob([tete, nom, data, cen, nom, fin], { type: "application/octet-stream" });
}

export async function lireZip(u8) { // ZIP ordinaire (.pptx…) : par le répertoire central
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let fin = u8.length - 22;
  while (fin >= 0 && dv.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error("Fichier illisible (pas un ZIP).");
  const n = dv.getUint16(fin + 10, true), fichiers = {};
  let p = dv.getUint32(fin + 16, true);
  for (let k = 0; k < n; k++) {
    const methode = dv.getUint16(p + 10, true), tailleC = dv.getUint32(p + 20, true);
    const ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), loc = dv.getUint32(p + 42, true);
    const nom = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + ln));
    const debut = loc + 30 + dv.getUint16(loc + 26, true) + dv.getUint16(loc + 28, true);
    const brut = u8.subarray(debut, debut + tailleC);
    fichiers[nom] = methode === 8 ? await inflerBrut(brut) : brut.slice();
    p += 46 + ln + le + lc;
  }
  return fichiers;
}

export function ecrireZip(fichiers) { // [[nom, Uint8Array]] -> ZIP « stocké »
  const parts = [], central = []; let pos = 0;
  for (const [n, data] of fichiers) {
    const nom = new TextEncoder().encode(n), crc = crc32(data), t = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    t.setUint32(0, 0x04034b50, true); t.setUint16(4, 20, true); t.setUint16(6, 0x800, true); t.setUint32(14, crc, true);
    t.setUint32(18, data.length, true); t.setUint32(22, data.length, true); t.setUint16(26, nom.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, nom.length, true); c.setUint32(42, pos, true);
    parts.push(t, nom, data); central.push(c, nom);
    pos += 30 + nom.length + data.length;
  }
  const taille = central.reduce((s, x) => s + (x.byteLength ?? x.length), 0), f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, fichiers.length, true); f.setUint16(10, fichiers.length, true);
  f.setUint32(12, taille, true); f.setUint32(16, pos, true);
  return new Blob([...parts, ...central, f], { type: "application/zip" });
}

// ---------- PowerPoint (.pptx) : texte et inventaire de ce qui serait perdu ----------
export async function lirePptx(u8) {
  const z = await lireZip(u8), xml = (n) => new DOMParser().parseFromString(new TextDecoder().decode(z[n]), "application/xml");
  // shortcut: ordre des diapos = numéro du fichier slideN.xml (vrai dans presque tous les fichiers), lire presentation.xml.rels si un ordre faux est signalé
  const noms = Object.keys(z).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
  const info = { diapos: noms.length, polices: new Set(), images: 0, videos: 0, animations: 0, transitions: 0, fonds: 0, format: "" };
  const sz = z["ppt/presentation.xml"] && xml("ppt/presentation.xml").getElementsByTagName("p:sldSz")[0];
  if (sz) {
    const l = +sz.getAttribute("cx") / 360000, h = +sz.getAttribute("cy") / 360000, r = l / h;
    info.format = `${l.toFixed(1)} × ${h.toFixed(1)} cm (${Math.abs(r - 16 / 9) < .02 ? "16:9" : Math.abs(r - 4 / 3) < .02 ? "4:3" : "autre"})`;
  }
  const diapos = [];
  noms.forEach((n, i) => {
    const brut = new TextDecoder().decode(z[n]), doc = xml(n);
    info.animations += brut.includes("<p:timing"); info.transitions += brut.includes("<p:transition");
    info.videos += (brut.match(/<a:videoFile|<p14:media/g) || []).length; info.fonds += brut.includes("<p:bg>");
    info.images += doc.getElementsByTagName("p:pic").length;
    for (const f of doc.getElementsByTagName("a:latin")) { const t = f.getAttribute("typeface"); if (t && !t.startsWith("+")) info.polices.add(t); }
    const blocs = [...doc.getElementsByTagName("p:txBody")].map((tb) => [...tb.getElementsByTagName("a:p")].map((p) =>
      [...p.childNodes].map((c) => c.nodeName === "a:br" ? "\n" : c.nodeName === "a:r" || c.nodeName === "a:fld" ? (c.getElementsByTagName("a:t")[0]?.textContent || "") : "").join("")).join("\n").trim()).filter(Boolean);
    const texte = blocs.join("\n").replace(/\n\s*\n/g, "\n"); // une ligne vide ferait une nouvelle diapo
    if (texte) diapos.push(`[Diapo ${i + 1}]\n${texte}`);
  });
  info.polices = [...info.polices].sort();
  return { info, texte: diapos.join("\n\n") + "\n" };
}

// ---------- Word (.docx) : lignes du texte ----------
export async function lireDocx(u8) {
  const doc = (await lireZip(u8))["word/document.xml"];
  if (!doc) throw new Error("Ce fichier Word est illisible.");
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(doc), "application/xml");
  for (const f of [...xml.getElementsByTagName("mc:Fallback")]) f.remove(); // copie des zones de texte pour les vieux Word
  const paras = [...xml.getElementsByTagName("w:p")].map((p) => {
    let t = "";
    for (const e of p.getElementsByTagName("*")) {
      let dans = e.parentNode;
      while (dans.nodeName !== "w:p") dans = dans.parentNode;
      if (dans !== p) continue; // zone de texte : lue avec son propre paragraphe
      if (e.nodeName === "w:t") t += e.textContent;
      else if (e.nodeName === "w:br" || e.nodeName === "w:cr") t += "\n";
      else if (e.nodeName === "w:tab") t += " ";
    }
    const style = p.getElementsByTagName("w:pStyle")[0]?.getAttribute("w:val") || "";
    return { lignes: t.split("\n").map((l) => l.replace(/\s+/g, " ").trim()), titre: /^(title|titre|heading|sous-?titre)/i.test(style) };
  });
  // aucune ligne vide, mais des paragraphes de plusieurs lignes : chaque paragraphe est une partie
  const separer = !paras.some((p) => p.lignes.every((l) => !l)) && paras.filter((p) => p.lignes.length > 1).length > 1;
  return paras.flatMap((p, i) => [...p.lignes, ...(separer || (p.titre && !paras[i + 1]?.titre) ? [""] : [])]);
}

export function risques(info, cible) {
  const r = [];
  if (info.polices?.length) r.push("Polices utilisées (installez-les sur le Mac si besoin) : " + info.polices.join(", "));
  if (info.animations) r.push(`${info.animations} diapo(s) avec animations : perdues.`);
  if (info.transitions) r.push(`${info.transitions} diapo(s) avec transitions : perdues.`);
  if (info.videos) r.push(`${info.videos} vidéo(s) : perdue(s).`);
  if (cible === "images") r.push("Le texte devient une image : il ne sera plus modifiable dans ProPresenter.");
  if (cible === "texte") r.push("Seul le texte est gardé : fonds, images, couleurs et positions sont perdus (à remplacer par un thème ProPresenter).");
  return r;
}

export function texteProPresenter(texte) { // fichier .txt : Fichier › Importer › Fichier dans ProPresenter
  return lireStructure(texte).map(([e, d]) => (e ? [e, ...d] : d).join("\n\n")).join("\n\n") + "\n";
}

// ---------- Protocol Buffers sans schéma ----------
function varint(b, i) {
  let n = 0, mul = 1;
  for (;;) { const o = b.charCodeAt(i++); n += (o & 0x7f) * mul; if (o < 0x80) return [n, i]; mul *= 128; }
}

export function champs(b) { // [[numéro, type, valeur]] ; valeur = nombre (type 0) ou chaîne binaire
  const sortie = [];
  let i = 0;
  while (i < b.length) {
    const debutCle = i;
    let cle; [cle, i] = varint(b, i);
    const num = Math.floor(cle / 8), typ = cle % 8;
    let v;
    if (typ === 0) { const d = i; [, i] = varint(b, i); v = { brut: b.slice(d, i) }; }
    else if (typ === 1) { v = b.slice(i, i + 8); i += 8; }
    else if (typ === 2) { let lg; [lg, i] = varint(b, i); v = b.slice(i, i + lg); i += lg; }
    else if (typ === 5) { v = b.slice(i, i + 4); i += 4; }
    else throw new Error(`type protobuf ${typ} inattendu`);
    if (i > b.length || num === 0 || debutCle === i) throw new Error("protobuf tronqué");
    sortie.push([num, typ, v]);
  }
  return sortie;
}

function estMessage(v) { try { return typeof v === "string" && v.length > 0 && !!champs(v); } catch { return false; } }

function encVarint(n) { let s = ""; do { let o = n % 128; n = Math.floor(n / 128); s += String.fromCharCode(o | (n ? 0x80 : 0)); } while (n); return s; }

export function encoder(liste) {
  let s = "";
  for (const [num, typ, v] of liste) {
    s += encVarint(num * 8 + typ);
    s += typ === 0 ? (typeof v === "object" ? v.brut : encVarint(v)) : typ === 2 ? encVarint(v.length) + v : v;
  }
  return s;
}

// ---------- génération d'un chant à partir d'un .pro modèle ----------
const UUID = /[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/g;
const GROUPES = { couplet: "Verse", refrain: "Chorus", pont: "Bridge" };
const STROKE = "\\strokec3 ";

export function nomGroupe(etiquette) {
  const pre = etiquette.trim().match(/^Pré-refrain\s*(\d*)$/i);
  if (pre) return `Pre-Chorus ${pre[1]}`.trim();
  const m = etiquette.trim().match(/^([\p{L}\p{N}_]+)\s*(\d*)/u);
  if (m && GROUPES[m[1].toLowerCase()]) return `${GROUPES[m[1].toLowerCase()]} ${m[2] || 1}`;
  return etiquette.trim();
}

const nouvelUuid = () => crypto.randomUUID().toUpperCase();
function renouvelerUuids(b) { const t = {}; return b.replace(UUID, (u) => (t[u] ??= nouvelUuid())); }

const CP1252 = (() => { const m = {}; const d = new TextDecoder("windows-1252"); for (let o = 0x80; o < 0x100; o++) m[d.decode(new Uint8Array([o]))] = o; return m; })();
function rtfEchapper(texte) {
  let out = "";
  for (const c of texte) {
    const o = c.codePointAt(0);
    if ("\\{}".includes(c)) out += "\\" + c;
    else if (c === "\n") out += "\\\n";
    else if (o < 128) out += c;
    else if (CP1252[c] !== undefined) out += "\\'" + CP1252[c].toString(16).padStart(2, "0");
    else for (const u of c.split("")) { const k = u.charCodeAt(0); out += `\\u${k < 32768 ? k : k - 65536}?`; }
  }
  return out;
}

function rtfAvecTexte(rtf, texte, taille) {
  const fin = rtf.lastIndexOf(STROKE);
  if (fin < 0) throw new Error("Diapo modèle sans texte reconnaissable.");
  let tete = rtf.slice(0, fin + STROKE.length);
  if (taille) tete = tete.replace(/\\fs\d+/g, `\\fs${Math.round(taille * 2)}`); // en demi-points
  return tete + rtfEchapper(texte) + "}";
}

const estRtf = ([, t, v]) => t === 2 && v.startsWith("{\\rtf");

function avecRtf(msg, texte, taille) {
  const liste = champs(msg), ancienne = +liste.find(estRtf)?.[2].match(/\\fs(\d+)/)?.[1] / 2;
  return encoder(liste.map(([n, t, v]) => {
    if (estRtf([n, t, v])) v = rtfAvecTexte(v, texte, taille);
    else if (t === 2 && v.includes("{\\rtf") && estMessage(v)) v = avecRtf(v, texte, taille);
    else if (n === 3 && taille && ancienne) v = v.replaceAll("\x11" + enReel(ancienne), "\x11" + enReel(taille)); // attributs du texte : police { 2: taille }
    return [n, t, v];
  }));
}

// ---------- mise en forme du modèle : l'aperçu et le découpage suivent le cadre, la taille et les espacements de ProPresenter ----------
const reel = (v) => (v ? new DataView(versOctets(v).buffer).getFloat64(0, true) : 0); // 0 n'est pas écrit dans le fichier
const enReel = (n) => { const o = new Uint8Array(8); new DataView(o.buffer).setFloat64(0, n, true); return versBinaire(o); };
export const MISE_EN_FORME = { largeur: 1920, x: 47, y: 173, l: 1837, h: 747, vertical: 0, align: "c", taille: 140, espace: 5, interligne: 20, polices: "Helvetica, Arial, sans-serif", gras: false };

function chemin(msg) { // du texte (qui porte le RTF) jusqu'à la diapo : [texte, élément, enveloppe, diapo, …]
  const liste = champs(msg);
  if (liste.some(estRtf)) return [liste];
  for (const [, t, v] of liste) if (t === 2 && v.includes("{\\rtf") && estMessage(v)) { const r = chemin(v); if (r) return [...r, liste]; }
  return null;
}

export function miseEnForme(pro) {
  try {
    const [texte, element, , diapo] = chemin(champs(pro).find(([n, , v]) => n === 13 && v.includes(STROKE))[2]);
    const rtf = texte.find(estRtf)[2], tete = rtf.slice(0, rtf.lastIndexOf(STROKE));
    const dernier = (re) => [...tete.matchAll(re)].at(-1)?.[1], point = (msg, k) => dict(champs(dict(champs(msg || ""))[k] || ""));
    const cadre = dict(element)[3], origine = point(cadre, 1), dim = point(cadre, 2);
    const police = (tete.match(new RegExp(`\\\\f${dernier(/\\f(\d+)/g)}(?:\\\\[a-z]+\\d*)* ([^;{}"\\\\]+);`))?.[1] || "Helvetica").trim();
    const f = {
      largeur: reel(dict(champs(dict(diapo)[6] || ""))[1]) || 1920, x: reel(origine[1]), y: reel(origine[2]), l: reel(dim[1]), h: reel(dim[2]),
      vertical: dict(texte)[6]?.brut.charCodeAt(0) || 0, align: dernier(/\\q([lcrj])/g) || "l", taille: dernier(/\\fs(\d+)/g) / 2,
      espace: (dernier(/\\expndtw(-?\d+)/g) || 0) / 20, interligne: (dernier(/\\slleading(\d+)/g) || 0) / 20, // en vingtièmes de point
      polices: `"${police}", "${police.split("-")[0].replace(/([a-z])([A-Z])/g, "$1 $2")}", Helvetica, Arial, sans-serif`,
      gras: /bold|black|heavy/i.test(police) || /\\b(?![a-z0-9])/.test(tete),
    };
    return f.l > 100 && f.h > 0 && f.taille > 0 ? f : MISE_EN_FORME;
  } catch { return MISE_EN_FORME; } // modèle inhabituel : cadre des modèles de David
}

const uuidDe = (msg) => msg.match(/[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/)[0];
const dict = (liste) => Object.fromEntries(liste.map(([n, , x]) => [n, x]));

// Couleurs (RVBA, protobuf) des groupes absents du modèle choisi : sinon ils arrivent sans couleur dans ProPresenter.
const COULEURS_DEFAUT = Object.fromEntries(Object.entries({
  "Verse 1": "1d0000803f250000803f", "Chorus 1": "0d0000803f250000803f", "Bridge 1": "0d0000803f150000803f1d0000803f250000803f",
  "Pre-Chorus": "0d0000803f15cdcc0c3f250000803f",
}).map(([nom, hexa]) => [nom, hexa.replace(/../g, (o) => String.fromCharCode(parseInt(o, 16)))]));

const nomLu = (v) => deUtf8(v).replaceAll("\u00a0", " ");

export function couleursGroupes(pros) {
  const couleurs = {};
  for (const pro of pros) for (const [num, , v] of champs(pro)) {
    if (num !== 12) continue;
    const tete = dict(champs(dict(champs(v))[1]));
    if (tete[2] && tete[3] !== undefined) couleurs[nomLu(tete[2])] ??= tete[3];
  }
  return { ...COULEURS_DEFAUT, ...couleurs };
}

export function estModele(pro) {
  try { const h = champs(pro); return h.some(([n, , v]) => n === 13 && v.includes(STROKE)) && h.some(([n]) => n === 12); } catch { return false; }
}

export function creerPro(modele, titre, sections, couleurs = {}, taille = 0) { // taille : 0 = celle du modèle
  const haut = champs(modele);
  const diapo = haut.find(([n, , v]) => n === 13 && v.includes(STROKE))[2];
  const groupes = [], diapos = [];
  // ProPresenter remplace la couleur des groupes dont il connaît le nom (« Verse 2 » = bleu foncé). Une espace insécable dans le nom garde la nôtre.
  const aNous = new Set(["Verse", ...sections.map(([e]) => nomGroupe(e).split(" ")).filter(([, n]) => +n > 1).map(([b]) => b)]);
  for (const [etiquette, textes] of sections) {
    const ids = [];
    for (const t of textes) {
      const d = avecRtf(renouvelerUuids(diapo), t, taille);
      ids.push(uuidDe(d));
      diapos.push([13, 2, d]);
    }
    const nom = nomGroupe(etiquette), base = nom.split(" ")[0]; // même couleur pour tous les couplets, tous les refrains, tous les ponts
    const tete = [[1, 2, encoder([[1, 2, nouvelUuid()]])], [2, 2, utf8(aNous.has(base) ? nom.replace(" ", "\u00a0") : nom)]];
    const coul = couleurs[`${base} 1`] ?? couleurs[nom] ?? couleurs[base];
    if (coul !== undefined) tete.push([3, 2, coul]);
    tete.push([4, 2, ""]);
    groupes.push([12, 2, encoder([[1, 2, encoder(tete)], ...ids.map((i) => [2, 2, encoder([[1, 2, i]])])])]);
  }
  const garde = haut.filter(([n]) => [8, 17, 18].includes(n));
  return encoder([[2, 2, encoder([[1, 2, nouvelUuid()]])], [3, 2, utf8(titre)],
    ...garde.filter(([n]) => n === 8), ...groupes, ...diapos, [14, 2, ""], ...garde.filter(([n]) => n !== 8)]);
}

export function lireChant(pro) { // [(nom de groupe, [texte])] : pour vérifier un fichier
  const haut = champs(pro), textes = {};
  for (const [n, , v] of haut) if (n === 13 && v.includes("{\\rtf")) {
    let rtf = v.slice(v.indexOf("{\\rtf"));
    if (rtf.includes("}B")) rtf = rtf.slice(0, rtf.indexOf("}B") + 1);
    textes[uuidDe(v)] = rtfVersTexte(rtf);
  }
  return haut.filter(([n]) => n === 12).map(([, , v]) => {
    const f = champs(v), tete = dict(champs(f[0][2]));
    return [tete[2] ? nomLu(tete[2]) : "", f.filter(([k]) => k === 2).map(([, , x]) => textes[uuidDe(x)] ?? "")];
  });
}

function rtfVersTexte(rtf) {
  let s = rtf.includes(STROKE) ? rtf.slice(rtf.lastIndexOf(STROKE) + STROKE.length, -1) : "";
  const d = new TextDecoder("windows-1252");
  s = s.replace(/\\'([0-9a-f]{2})/g, (_, h) => d.decode(new Uint8Array([parseInt(h, 16)])));
  s = s.replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(((+n % 65536) + 65536) % 65536));
  s = s.replaceAll("\\\n", "\n").replace(/\\[a-z]+-?\d* ?/g, "");
  return s.replaceAll("\\{", "{").replaceAll("\\}", "}").replaceAll("\\\\", "\\").trim();
}

// ---------- chants : lignes du PDF -> texte de travail ----------
const NOMS = { couplet: "Couplet", strophe: "Couplet", verset: "Couplet", verse: "Couplet", refrain: "Refrain", chorus: "Refrain", choeur: "Refrain",
  pont: "Pont", bridge: "Pont", intro: "Intro", introduction: "Intro", fin: "Fin", final: "Fin", outro: "Fin", coda: "Coda" };
const TITRE_PARTIE = /^[\s[(*_–—•-]*(?:(\d+)\s*(?:ère|er|ème|eme|e)\s+)?(pr[ée][\s-]?(?:refrain|chorus)|couplet|strophe|verset|verse|refrain|chorus|ch(?:œ|oe)ur|pont|bridge|introduction|intro|final|fin|outro|coda)s?(?=[x×]\s*\d|[^\p{L}'’]|$)\s*(?:n\s*[°o]\s*)?(\d+(?!\d|\s*(?:x|×|fois)))?(.*)$/iu;
const SANS_PAROLES = /^[\s\])*_.:–—-]*(?:[([]?\s*(?:[x×]\s*\d+|\d+\s*(?:[x×]|fois)|bis|ter)\s*[)\]]?[\s\])*_.:–—-]*)?$/i;
const NUMERO = /^\s*(\d+)\s*[.)]\s+(.*)$/;
const REFRAIN = /^\s*(?:R\s*[/:]|Réf?\s*[.:/])\s*(.*)$/;

export function lireEtiquette(ligne) { // « REFRAIN (x2) », « 2e couplet », « [Chorus] », « Refrain : paroles » -> { nom, reste } ; sinon null
  let m = ligne.match(TITRE_PARTIE);
  if (m) {
    const nom = /^pr/i.test(m[2]) ? "Pré-refrain" : NOMS[m[2].toLowerCase().replace("œ", "oe")], num = m[1] || m[3];
    const paroles = SANS_PAROLES.test(m[4]) ? "" : m[4].match(/^[\s\])*_]*(?:\([^)]*\)\s*)?[:\])]\s*(\S.*)$/)?.[1];
    if (paroles !== undefined) return { nom: num ? `${nom} ${num}` : nom, reste: paroles };
  }
  if ((m = ligne.match(NUMERO))) return { nom: `Couplet ${m[1]}`, reste: m[2] };
  if ((m = ligne.match(REFRAIN))) return { nom: "Refrain", reste: m[1] };
  return null;
}

const CAPITALES = (l) => /\p{Lu}.*\p{Lu}/u.test(l) && !/\p{Ll}/u.test(l);

export const apostrophes = (l) => l // « C ′ est », « m ' appelle » -> « C'est », « m'appelle »
  .replace(/(?<=\p{L})\s*[′´ʹʼ`]\s*(?=\p{L})/gu, "'")
  .replace(/(?<![\p{L}'’])(qu|jusqu|lorsqu|puisqu|quoiqu|[cdjlmnst])\s*(['’])\s+(?=\p{L})|(?<![\p{L}'’])(qu|jusqu|lorsqu|puisqu|quoiqu|[cdjlmnst])\s+(['’])(?=\p{L})/giu, (_, a, b, x, y) => (a || x) + (b || y));

export function separerTitre(lignes) { // « MON CHANT » en capitales collé aux paroles : une ligne vide l'en sépare
  const debut = lignes.findIndex(Boolean);
  let fin = debut;
  while (fin >= 0 && lignes[fin] && CAPITALES(lignes[fin]) && !lireEtiquette(lignes[fin])) fin++;
  if (fin <= debut || fin - debut > 3 || !lignes.slice(fin).some((l) => /\p{Ll}/u.test(l))) return lignes;
  return [lignes.slice(debut, fin).join(" "), "", ...lignes.slice(fin)];
}

export function retrouverParties(lignes) { // texte copié d'un PDF : les lignes vides sont perdues (ou il y en a une après chaque ligne)
  let l = [...lignes];
  while (l.length && !l[0]) l.shift();
  while (l.length && !l.at(-1)) l.pop();
  if (l.length > 6 && l.every((x, i) => !x || i === l.length - 1 || !l[i + 1])) l = l.filter((x, i) => x || !l[i - 1]); // une vide partout : on en retire une
  const titre = l.length > 2 && !l[1] ? 2 : 0, corps = l.slice(titre);
  if (corps.length < 6 || corps.some((x) => !x)) return l;
  const cles = corps.map(normaliser), n = cles.length, coupes = new Set();
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { // passages d'au moins 2 lignes chantés plusieurs fois : une partie commence et finit là
    if (cles[i] !== cles[j] || (i && cles[i - 1] === cles[j - 1])) continue;
    let k = 1;
    while (i + k < j && j + k < n && cles[i + k] === cles[j + k]) k++;
    if (k > 1) for (const x of [i, i + k, j, j + k]) coupes.add(x);
  }
  const sortie = l.slice(0, titre); let debut = 0;
  corps.forEach((x, i) => {
    if (coupes.has(i) && i - debut > 1 && n - i > 1) { sortie.push(""); debut = i; }
    sortie.push(x);
  });
  return sortie;
}

export function structurer(lignes, parDiapo = 2, memoire = []) {
  lignes = separerTitre(lignes.map(apostrophes));
  const blocs = []; let courant = null;
  const nouveau = (e) => { courant = [e, []]; blocs.push(courant); };
  if (!lignes.some(lireEtiquette)) lignes = retrouverParties(lignes);
  const lues = lignes.map(lireEtiquette), aDesEtiquettes = lues.some(Boolean);
  const coupletsEcrits = lues.some((e) => e && sorte(e.nom) === "Couplet");
  lignes.forEach((l, i) => {
    const e = lues[i];
    if (e) { nouveau(e.nom); if (e.reste) courant[1].push(e.reste); }
    else if (!l) { if (!coupletsEcrits && courant?.[1].length) courant = null; } // seul « Refrain » est écrit : la ligne vide le termine
    else { if (!courant) nouveau(aDesEtiquettes && coupletsEcrits ? "Titre" : null); courant[1].push(l); }
  });
  blocs.forEach((b, i) => { // « Refrain » écrit seul = on rechante le dernier refrain
    if (b[1].length || sorte(b[0]) !== "Refrain") return;
    const avant = blocs.slice(0, i).filter((x) => x[1].length && sorte(x[0]) === "Refrain").at(-1);
    if (avant) b[1] = [...avant[1]];
  });
  const pleins = blocs.filter((b) => b[1].length);
  if (!aDesEtiquettes) etiqueter(pleins.map((b) => b[1].join("\n")), memoire).forEach((e, i) => (pleins[i][0] = e));
  let num = 0;
  pleins.forEach((b, i) => { // parties sans nom, et couplets sans numéro
    if (!b[0]) b[0] = i === 0 && b[1].length === 1 ? "Titre" : "Couplet";
    if (b[0] === "Couplet") b[0] = `Couplet ${++num}`;
    else if (sorte(b[0]) === "Couplet") num = Math.max(num, +b[0].match(/\d+/)?.[0] || 0);
  });
  return enTexte(pleins, parDiapo);
}

const enTexte = (parties, parDiapo) => parties.map(([e, ls]) => { // [nom, lignes] -> [Nom], puis une diapo toutes les « parDiapo » lignes
  const d = []; for (let i = 0; i < ls.length; i += parDiapo) d.push(ls.slice(i, i + parDiapo).join("\n"));
  return `[${e}]\n` + d.join("\n\n");
}).join("\n\n") + "\n";

export const redecouper = (texte, parDiapo) => enTexte(lireStructure(texte).map(([e, ds]) => [e || "Couplet 1", ds.join("\n").split("\n")]), parDiapo);

export function lireStructure(texte) {
  const sections = [];
  for (const morceau of texte.trim().split(/\n\s*\n/)) {
    let lignes = morceau.trim().split(/\r?\n/);
    if (lignes.length && /^\[.+\]$/.test(lignes[0].trim())) { sections.push([lignes[0].trim().slice(1, -1), []]); lignes = lignes.slice(1); }
    if (lignes.length && lignes.join("")) { if (!sections.length) sections.push(["", []]); sections.at(-1)[1].push(lignes.join("\n")); }
  }
  return sections;
}

// ---------- IA maison : Titre / Couplet / Refrain / Pont ----------
const RESSEMBLE = 0.75, RECONNU = 0.85;
const ANGLAIS = { verse: "Couplet", chorus: "Refrain", bridge: "Pont" };

export function normaliser(t) {
  return (t.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}_]+/gu) || []).join(" ");
}

function blocsCommuns(a, b) { // difflib.SequenceMatcher.get_matching_blocks (sans « junk »)
  const res = [], pile = [[0, a.length, 0, b.length]];
  while (pile.length) {
    const [alo, ahi, blo, bhi] = pile.pop();
    let bi = alo, bj = blo, bk = 0, j2len = {};
    for (let i = alo; i < ahi; i++) {
      const nouv = {};
      for (let j = blo; j < bhi; j++) if (a[i] === b[j]) {
        const k = (nouv[j] = (j2len[j - 1] || 0) + 1);
        if (k > bk) { bi = i - k + 1; bj = j - k + 1; bk = k; }
      }
      j2len = nouv;
    }
    if (bk) {
      res.push(bk);
      if (alo < bi && blo < bj) pile.push([alo, bi, blo, bj]);
      if (bi + bk < ahi && bj + bk < bhi) pile.push([bi + bk, ahi, bj + bk, bhi]);
    }
  }
  return res.reduce((s, x) => s + x, 0);
}

export function ressemblance(x, y) {
  const a = normaliser(x).split(" ").filter(Boolean), b = normaliser(y).split(" ").filter(Boolean);
  if (!a.length || !b.length) return 0;
  const commun = blocsCommuns(a, b), mi = Math.min(a.length, b.length), ma = Math.max(a.length, b.length);
  return Math.max(2 * commun / (a.length + b.length), commun / mi * Math.min(1, 1.5 * mi / ma));
}

export function sorte(etiq) {
  const mot = ((etiq || "").trim().split(/\s+/)[0] || "").toLowerCase();
  return ANGLAIS[mot] || ["Couplet", "Refrain", "Pré-refrain", "Pont", "Titre"].find((s) => s.toLowerCase() === mot) || null;
}

function contientTitre(titre, bloc) { // au moins 3 mots du titre à la suite, et plus de la moitié : « C'est toi que mon coeur aime »
  const t = normaliser(titre).split(" "), b = ` ${normaliser(bloc)} `, k = Math.max(3, Math.ceil(t.length * 0.6));
  return t.some((_, i) => i + k <= t.length && b.includes(` ${t.slice(i, i + k).join(" ")} `));
}

// Chaque partie écrite une seule fois (rien ne se répète) : le refrain est la 2e partie, ou deux strophes voisines qui finissent par le titre ; la dernière est le pont.
// Règle mesurée sur 67 vrais chants. Renvoie { indice du bloc: sorte }.
function devinerParties(blocs, titre) {
  const debut = titre ? 1 : 0, n = blocs.length - debut, r = {};
  if (n < 3) return r;
  const t = titre ? normaliser(blocs[0]) : "", places = blocs.map((_, i) => i).filter((i) => i > debut);
  const citent = t.includes(" ") ? places.filter((i) => ` ${normaliser(blocs[i])} `.includes(` ${t} `)) : [];
  const finit = (i) => normaliser(blocs[i].split("\n").at(-1)) === t;
  const paire = citent.find((i) => citent.includes(i + 1) && finit(i) && finit(i + 1)); // refrain en deux strophes, qui finissent par le titre
  if (paire && n > 3) return { [paire]: "Refrain", [paire + 1]: "Refrain" };
  if (n > 8) return r; // strophes trop morcelées pour deviner
  const refrain = debut + 1;
  r[refrain] = "Refrain";
  if (n > 3 && refrain < blocs.length - 1) r[blocs.length - 1] = "Pont";
  return r;
}

export function etiqueter(blocs, memoire = []) {
  const n = blocs.length, famille = [...Array(n).keys()];
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++)
    if (famille[j] === j && ressemblance(blocs[i], blocs[j]) >= RESSEMBLE) { famille[i] = j; break; }
  const occ = {}; famille.forEach((f) => (occ[f] = (occ[f] || 0) + 1));
  const fams = Object.keys(occ).map(Number), connu = {};
  for (const f of fams) {
    if (normaliser(blocs[f]).length < 25) continue;
    let meilleur = [0, null];
    for (const m of memoire) { const r = ressemblance(blocs[f], m.texte); if (r > meilleur[0]) meilleur = [r, m.sorte]; }
    if (meilleur[0] >= RECONNU) connu[f] = meilleur[1];
  }
  const titre = n > 0 && !blocs[0].trim().includes("\n") && occ[famille[0]] === 1;
  const ouverture = famille[titre ? 1 : 0]; // à égalité, la partie qui ouvre le chant est un couplet, pas le refrain
  const toutes = fams.filter((f) => occ[f] > 1 && connu[f] !== "Pré-refrain").sort((x, y) => occ[y] - occ[x] || (x === ouverture) - (y === ouverture) || blocs[y].length - blocs[x].length || x - y);
  if (toutes.length && (toutes.length === 1 || occ[toutes[0]] > occ[toutes[1]] || !Object.values(connu).includes("Refrain")))
    connu[toutes[0]] = "Refrain"; // la partie la plus chantée de CE chant
  if (titre) for (const f of toutes) if (f !== ouverture && contientTitre(blocs[0], blocs[f])) connu[f] = "Refrain"; // une partie répétée qui cite le titre
  if (!toutes.length && !Object.values(connu).includes("Refrain"))
    for (const [i, s] of Object.entries(devinerParties(blocs, titre))) connu[famille[i]] ??= s;
  const refrains = [...Array(n).keys()].filter((i) => connu[famille[i]] === "Refrain");
  let pontPris = false;
  for (const f of toutes) {
    if (connu[f] === "Refrain") continue;
    const places = [...Array(n).keys()].filter((i) => famille[i] === f);
    if (f !== ouverture && refrains.length && places[0] < refrains[0] + 2 && places.every((i) => refrains.includes(i - 1) || refrains.includes(i + 1))) connu[f] = "Refrain";
    else if (!pontPris && refrains.length > 1 && places[0] > refrains[1]) { connu[f] = "Pont"; pontPris = true; }
    else connu[f] = "Couplet";
  }
  const sortie = [], numeros = {}; let num = 0;
  blocs.forEach((b, i) => {
    let s = connu[famille[i]];
    if (i === 0 && titre) s = "Titre";
    if (!s || s === "Couplet") { if (!(famille[i] in numeros)) numeros[famille[i]] = ++num; s = `Couplet ${numeros[famille[i]]}`; }
    sortie.push(s);
  });
  return sortie;
}

export function etiqueterDiapos(blocs, memoire = []) { // une diapo PowerPoint = un bloc ; diapos voisines de même sorte = une seule partie
  if (blocs.some((b) => b.split("\n").some(lireEtiquette))) return structurer(blocs.flatMap((b) => [...b.split("\n"), ""]), 2, memoire);
  const parties = []; let couplet = 0;
  etiqueter(blocs, memoire).forEach((e, i) => {
    const s = sorte(e);
    if (parties.at(-1)?.sorte === s) parties.at(-1).diapos.push(blocs[i]);
    else parties.push({ sorte: s, nom: s === "Couplet" ? `Couplet ${++couplet}` : s, diapos: [blocs[i]] });
  });
  return parties.map((p) => `[${p.nom}]\n${p.diapos.join("\n\n")}`).join("\n\n") + "\n";
}

export function avecEtiquettes(texte, parDiapo = 2, memoire = []) { // texte collé ou tapé sans [Refrain]… : on les trouve
  if (!texte.trim()) return texte;
  if (/^\s*\[.+\]\s*$/m.test(texte)) // déjà étiqueté : seules les lignes « Refrain », « Couplet 2 »… ajoutées à la main sont converties
    return texte.split("\n").map((l) => {
      const e = /^\s*\[.+\]\s*$/.test(l) || !TITRE_PARTIE.test(l) ? null : lireEtiquette(l);
      return e && !e.reste && ["Couplet", "Refrain", "Pré-refrain", "Pont"].includes(sorte(e.nom)) ? `\n[${e.nom}]` : l;
    }).join("\n");
  return structurer(texte.split(/\r?\n/).map((l) => l.trim()), parDiapo, memoire);
}

// ---------- modification diapo par diapo : [{ nom, partie, texte }], « partie » = groupe ProPresenter ----------
export const aplatir = (sections) => sections.flatMap(([nom, ds], partie) => ds.map((texte) => ({ nom: nom || "Couplet 1", partie, texte })));

export const versTexte = (diapos) => diapos.map((d, i) => (i && diapos[i - 1].partie === d.partie ? "" : `[${d.nom}]\n`) + d.texte).join("\n\n") + "\n";

export function changerNom(diapos, i, nom, toute) { // toute la partie, ou cette diapo seule (la partie est alors coupée autour d'elle)
  const { partie } = diapos[i], neuve = Math.max(...diapos.map((d) => d.partie)) + 1;
  if (diapos[i].nom === nom) return diapos;
  let debut = i, fin = i;
  if (toute) { while (diapos[debut - 1]?.partie === partie) debut--; while (diapos[fin + 1]?.partie === partie) fin++; }
  const r = diapos.map((d, k) => k >= debut && k <= fin ? { ...d, nom, partie: neuve } : k > fin && d.partie === partie ? { ...d, partie: neuve + 1 } : d);
  if (r[debut - 1]?.nom === nom) for (let k = debut; k <= fin; k++) r[k].partie = r[debut - 1].partie; // même type à côté : un seul groupe
  if (r[fin + 1]?.nom === nom) { const p = r[fin + 1].partie; for (let k = fin + 1; r[k]?.partie === p; k++) r[k] = { ...r[k], partie: r[fin].partie }; }
  return r;
}

export function apprendre(memoire, sections) { // corrections de David -> mémoire (dans ce navigateur seulement)
  const connus = new Map(memoire.map((m) => [m.texte, m]));
  for (const [etiq, texte] of sections) {
    const s = sorte(etiq), n = normaliser(texte);
    if (!s || s === "Titre" || !n) continue;
    if (connus.has(n)) connus.get(n).sorte = s; // la dernière correction l'emporte
    else { const m = { texte: n, sorte: s }; memoire.push(m); connus.set(n, m); }
  }
  return memoire;
}

// ---------- découpage final des diapos ----------
export const LARGEUR_SURE = 1700; // sans modèle ; sinon le site donne la largeur de son cadre
const PONCT = ",;:.!?";

export function couperJoliment(ligne, mesure, largeur = LARGEUR_SURE) {
  const mots = ligne.split(/\s+/).filter(Boolean), total = mesure(ligne);
  if (mots.length < 2) return [ligne];
  const g = (i) => mots.slice(0, i).join(" "), d = (i) => mots.slice(i).join(" ");
  if (total <= largeur) {
    const bonnes = [];
    for (let i = 1; i < mots.length; i++) {
      const w = mesure(g(i));
      if (PONCT.includes(mots[i - 1].at(-1)) && w / total > 0.3 && w / total < 0.7) bonnes.push([Math.abs(w - total / 2), i]);
    }
    if (total < 0.55 * largeur || !bonnes.length) return [ligne];
    const i = bonnes.sort((x, y) => x[0] - y[0] || x[1] - y[1])[0][1];
    return [g(i), d(i)];
  }
  const coupes = [];
  for (let i = 1; i < mots.length; i++) coupes.push([PONCT.includes(g(i).at(-1)) ? 0 : 1, Math.max(mesure(g(i)), mesure(d(i))), g(i), d(i)]);
  coupes.sort((x, y) => x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0));
  const [, , gg, dd] = coupes[0];
  return [...couperJoliment(gg, mesure, largeur), ...couperJoliment(dd, mesure, largeur)];
}

export const majuscule = (d) => d.split("\n").map((l) => l.replace(/^([^\p{L}\p{N}_]*)([\p{L}\p{N}_])/u, (_, a, b) => a + b.toUpperCase())).join("\n");

// ---------- texte tout en majuscules, fautes ----------
const NOMS_PROPRES = new Map("Jésus Christ Dieu Seigneur Éternel Saint-Esprit Esprit Emmanuel Messie Sauveur Yahvé Yahweh Yeshoua Jéhovah Adonaï Elohim Sion Jérusalem Israël Juda Bethléem Golgotha Calvaire Marie Abraham Isaac Jacob David Moïse Noël Pâques"
  .split(" ").map((n) => [sansAccents(n.toLowerCase()), n]));
function sansAccents(t) { return t.normalize("NFD").replace(/\p{M}/gu, ""); }
const horsEtiquettes = (texte, f) => texte.split("\n").map((l) => /^\s*\[.+\]\s*$/.test(l) ? l : f(l)).join("\n");

export const sansMajuscules = (texte) => horsEtiquettes(texte.normalize("NFC"), (l) => /\p{Lu}{2}/u.test(l) && !/\p{Ll}/u.test(l) // une ligne déjà en minuscules ne change pas
  ? majuscule(l.toLowerCase().replace(/saint-esprit|\p{L}+/gu, (m) => NOMS_PROPRES.get(sansAccents(m)) || m)) : l);

const LETTRES = [..."abcdefghijklmnopqrstuvwxyzéèêëàâùûîïôç"], ACCENTS = { a: "aàâ", e: "eéèêë", i: "iîï", o: "oô", u: "uùû", c: "cç" };
function accentsPossibles(mot, mots) { // « lumiere » -> [« lumière »]
  if (NOMS_PROPRES.has(sansAccents(mot))) return [NOMS_PROPRES.get(sansAccents(mot)).toLowerCase()];
  let r = [""];
  for (const c of sansAccents(mot)) r = r.flatMap((d) => [...(ACCENTS[c] || c)].map((x) => d + x)).slice(0, 4000);
  return r.filter((x) => mots.has(x) && !(/[^t]és?$/.test(x) && /es?$/.test(mot))); // « appele » : appelé ou appelle ? on ne tranche pas
}
function aUneLettre(mot, mots) { // une lettre en trop, oubliée, fausse, ou deux inversées
  const r = new Set();
  for (let i = 0; i <= mot.length; i++) {
    const a = mot.slice(0, i), b = mot.slice(i);
    r.add(a + b.slice(1)).add(a + (b[1] || "") + (b[0] || "") + b.slice(2));
    for (const c of LETTRES) r.add(a + c + b).add(a + c + b.slice(1));
  }
  return [...r].filter((x) => mots.has(x));
}

const COURANTS = new Set("après été être même tête tempête péché péchés grâce âme".split(" ")); // préférés quand plusieurs accents sont possibles
// Corrige seulement les mots absents du dictionnaire qui n'ont qu'une correction possible ; les autres sont signalés (doutes).
export function corriger(texte, mots) { // -> { texte, corriges: [« faux → juste »], doutes: [mot] }
  texte = texte.normalize("NFC"); // certains PDF écrivent « é » en deux caractères
  const origine = texte, repares = [];
  texte = horsEtiquettes(texte, (l) => l.replace(/(?<![\p{L}'’])([ldjmnscLDJMNSC]|[Qq]u|QU|[Qq]uoiqu|QUOIQU|[Ll]orsqu|LORSQU|[Pp]uisqu|PUISQU|[Jj]usqu|JUSQU|[tT](?! (?:il|elle|on|IL|ELLE|ON)[sS]?(?!\p{L}))) (?=[yY] |[aeiouyhàâéèêëîïôûœAEIOUYHÀÂÉÈÊËÎÏÔÛŒ]\p{L})(\p{L}+)/gu,
    (tout, a, b) => { repares.push(`${tout} → ${a}'${b}`); return `${a}'${b}`; })); // « l univers »
  const connu = (m) => mots.has(m) || mots.has(m.replace(/œ/g, "oe")) || NOMS_PROPRES.get(sansAccents(m))?.toLowerCase() === m || /(.)\1\1/u.test(m);
  const avis = new Map(); let vus = 0, etrangers = 0;
  for (const mot of new Set(texte.replace(/^\s*\[.+\]\s*$/gm, "").match(/\p{L}+(?![\p{L}'’])/gu) || [])) {
    const m = mot.toLowerCase();
    if (m.length < 3) continue;
    vus++;
    if (connu(m)) continue;
    let choix = accentsPossibles(m, mots);
    const debut = choix.length ? null : texte.match(new RegExp(`(?<![\\p{L}'’])(\\p{L}{1,4}) ${mot}(?!\\p{L})`, "u"))?.[1]; // « lu miere »
    const entier = debut ? accentsPossibles(debut.toLowerCase() + m, mots) : [];
    if (entier.length === 1 && entier[0].length > 5) {
      const juste = debut === debut.toUpperCase() && mot === mot.toUpperCase() ? entier[0].toUpperCase() : debut[0] + entier[0].slice(1);
      texte = texte.replaceAll(`${debut} ${mot}`, juste); repares.push(`${debut} ${mot} → ${juste}`); continue;
    }
    if (choix.length > 1) choix = choix.filter((x) => COURANTS.has(x));
    if (!choix.length) {
      etrangers++;
      if (mot === m && m.length > 5) choix = aUneLettre(m, mots); // majuscule : peut-être un nom propre, on n'y touche pas
    }
    avis.set(mot, choix.length === 1 ? (mot === m ? choix[0] : mot === mot.toUpperCase() ? choix[0].toUpperCase() : choix[0][0].toUpperCase() + choix[0].slice(1)) : null);
  }
  if (etrangers > vus * 0.2) return { texte: origine, corriges: [], doutes: [] }; // chant dans une autre langue
  const sur = [...avis].filter(([, j]) => j);
  const accords = accorder(horsEtiquettes(texte, (l) => l.replace(/\p{L}+(?![\p{L}'’])/gu, (m) => avis.get(m) || m)), mots);
  return {
    texte: accords.texte,
    corriges: [...new Set(repares), ...sur.map(([f, j]) => `${f} → ${j}`), ...accords.corriges], doutes: [...avis].filter(([, j]) => !j).map(([f]) => f),
  };
}

// Accords et confusions dont la correction ne fait aucun doute ; le reste (participes accordés, futur ou conditionnel…) n'est pas touché.
const AVOIR = "ai|as|aies?|ait|avons|avez|ont|avais|avait|avions|aviez|avaient|aura|auras|aurai|aurons|aurez|auront";
const PRONOMS = "(?:(?:ne|me|te|se|nous|vous|le|la|les|lui|leur|y|en) |[nmtsl]['’])";
const PAS_PLURIEL = new Set("bien tout même mille plus moins trop".split(" ")), PAS_VERBE = new Set("même comme entre encore contre toute seule autre une notre votre elle être faire dire vivre mettre rendre prendre".split(" "));
const TU = { est: "es", a: "as", ai: "as", ais: "aies", ait: "aies", peut: "peux", veut: "veux", fait: "fais", dit: "dis", vient: "viens", tient: "tiens", voit: "vois", sait: "sais", soit: "sois", va: "vas", vit: "vis", met: "mets", prend: "prends", rend: "rends", reçoit: "reçois", connaît: "connais", était: "étais", avait: "avais" };
const JE = { peut: "peux", veut: "veux", vient: "viens", tient: "tiens", voit: "vois", sait: "sais", soit: "sois", croit: "crois", dit: "dis", met: "mets", prend: "prends", rend: "rends", reçoit: "reçois", était: "étais", avait: "avais" };
export function accorder(texte, mots) { // -> { texte, corriges }
  const corriges = [], a = (m) => mots.has(m) || mots.has(m.replace(/œ/g, "oe"));
  const casse = (m, j) => m === m.toUpperCase() ? j.toUpperCase() : m[0] === m[0].toUpperCase() ? j[0].toUpperCase() + j.slice(1) : j;
  // motif : (contexte)(mot) ; f(mot en minuscules) -> mot juste, ou rien
  const regle = (motif, f) => { texte = texte.replace(new RegExp(`(?<![\\p{L}'’-])(${motif[0]})(${motif[1]})(?![\\p{L}'’-])`, "giu"), (tout, avant, mot) => {
    const j = f(mot.toLowerCase());
    if (!j || j === mot.toLowerCase()) return tout;
    const neuf = avant + casse(mot === "A" && /\p{Ll}/u.test(avant) ? "a" : mot, j);
    corriges.push(`${tout} → ${neuf}`.replace(/\n/g, " ")); return neuf;
  }); };
  const pluriel = (m) => { if (m.length < 3 || /[sxz]$/.test(m) || PAS_PLURIEL.has(m)) return; const p = [m + "s", m + "x", m.replace(/al$/, "aux")].filter((x) => x !== m && a(x)); return a(m) && p.length === 1 ? p[0] : null; };
  regle(["(?:des|mes|tes|ses|nos|vos|ces|toutes|plusieurs|(?:tous|toutes|sur|sous|dans|devant|vers|entre|contre|parmi) les) ", "\\p{L}+"], pluriel); // « les » seul peut être un pronom : « je les aime »
  const sansSujet = "(?<!(?:as|es|a|vas|peux|veux|auras|seras|avais|étais|suis|ai|puis|dois) )"; // « as tu fait »
  regle([`${sansSujet}tu ${PRONOMS}{0,2}`, "\\p{L}+"], (m) => TU[m] || (m.length > 3 && !PAS_VERBE.has(m) && /(?:e|ra)$/.test(m) && a(m) && a(m + "s") ? m + "s" : null));
  regle([`${sansSujet}(?:je ${PRONOMS}{0,2}|j['’])`, "\\p{L}+"], (m) => JE[m] || (m.length > 4 && /[^èéê]es$/.test(m) && a(m.slice(0, -1)) ? m.slice(0, -1) : null));
  regle(["(?:il|elle|on) (?:ne |n['’])?", "es|sois"], (m) => m === "es" ? "est" : "soit");
  regle(["qu['’](?:il|elle|on) (?:n['’]|l['’])?", "ais?|aies?"], () => "ait");
  regle(["que (?:mon|ton|son|ma|ta|sa|notre|votre|le|la) \\p{L}+ ", "sois"], () => "soit");
  const participe = (m) => ({ dis: "dit", fais: "fait", écris: "écrit" })[m] || (m.length > 4 && /er$/.test(m) && a(m.replace(/er$/, "é")) ? m.replace(/er$/, "é") : null);
  regle([`(?:(?:${AVOIR})|(?:il|elle|on|qui|nous|vous|dieu|jésus) a|[jmtln]['’](?:ai|as?|avais|avait)) (?:tout |tant |déjà |jamais |toujours |pas )?`, "\\p{L}+"], participe);
  regle(["(?:pour|sans|de|à|viens|venons|veux|voulons|peux|pouvons) (?:(?:me|te|se|nous|vous) |[mts]['’])", "\\p{L}+é"], (m) => a(m + "r") ? m + "r" : a(m.slice(0, -1) + "er") ? m.slice(0, -1) + "er" : null);
  regle(["(?:veux|voulons|peux|pouvons) ", "\\p{L}+é"], (m) => a(m.slice(0, -1) + "er") ? m.slice(0, -1) + "er" : null);
  regle(["(?:là|ciel|cieux|jour|lieu|moment|monde|endroit|terre|heure|maison|pays|partout),?(?: |\\n)|d['’]", "ou(?= (?:je|tu|il|elle|on|nous|vous|ils|elles|j['’]))"], () => "où");
  regle(["d['’]", "ou"], () => "où");
  regle(["", "a(?= (?:jamais|toi|moi|lui|nous|vous|genoux|travers|nouveau)(?!\\p{L}))"], () => "à");
  regle(["(?:gloire|grâce|honneur|louanges?|merci|face|jusqu['’]) ?", "a"], () => "à");
  regle(["", "se(?= (?:monde|jour|dieu|roi|nom|lieu|qui|que)(?!\\p{L}))"], () => "ce");
  return { texte, corriges: [...new Set(corriges)] };
}

const INDICATION = /^\((instru[\p{L}\p{N}_]*|bis|x ?\d+|\d+ ?x)\)$/iu;

export function nettoyer(l) {
  l = l.replace(/\s*(?:…|\.{2,})[….]*\s*/g, " ").replace(/\s+,/g, ",");
  return l.replace(/,(?=[^\s\d])/g, ", ").trim();
}

export function sansLigneSeule(diapos, maxi = 3) {
  const d = diapos.map((x) => x.split("\n"));
  let i = 0;
  while (d.length > 1 && i < d.length) {
    if (d[i].length === 1) {
      const j = i > 0 ? i - 1 : i + 1;
      if (d[j].length + 1 <= maxi) { const a = Math.min(i, j), b = Math.max(i, j); d[a] = d[a].concat(d[b]); d.splice(b, 1); i = 0; continue; }
      if (d[j].length > 2) d[i] = j < i ? [d[j].pop(), ...d[i]] : [...d[i], d[j].shift()];
    }
    i++;
  }
  return d.map((x) => x.join("\n"));
}

const LIAISON = /(?<!\p{L})(que|qui|sur|sous|de|des|du|et|ou|où|à|au|aux|le|la|les|un|une|dans|par|pour|avec|sans|en|je|tu|il|mon|ton|son|ma|ta|sa|mes|tes|ses|ce|cette)$/u; // la phrase continue à la ligne suivante
const suite = (l) => /\p{Ll}/u.test(l) ? l.replace(/^\p{L}+/u, (m) => NOMS_PROPRES.has(sansAccents(m.toLowerCase())) || /^(T(u|oi|on|a|es|e)|Il|Lui|Roi)$/.test(m) ? m : m[0].toLowerCase() + m.slice(1)) : l;
// Mode 4 lignes : une 5e ligne seule -> deux lignes courtes voisines n'en font qu'une, sinon 2 + 3 (une phrase de 2 lignes reste entière).
export function cinqLignes(diapos, mesure, largeur) {
  const r = [];
  for (const dia of diapos) {
    const l = dia.split("\n"), avant = r.at(-1)?.split("\n") || [];
    if (l.length > 1 || avant.length !== 4) { r.push(dia); continue; }
    const cinq = [...avant, ...l], jointe = (i) => `${cinq[i]} ${suite(cinq[i + 1])}`, continue_ = (l) => +LIAISON.test(l.toLowerCase());
    const i = [3, 2, 1, 0].filter((k) => mesure(jointe(k)) <= largeur && !continue_(jointe(k))).sort((a, b) => continue_(cinq[b]) - continue_(cinq[a]) || mesure(jointe(a)) - mesure(jointe(b)))[0];
    if (i !== undefined) r[r.length - 1] = [...cinq.slice(0, i), jointe(i), ...cinq.slice(i + 2)].join("\n");
    else r.splice(-1, 1, cinq.slice(0, 2).join("\n"), cinq.slice(2).join("\n"));
  }
  return r;
}

export function diaposFinales(texte, mesure, { maxi = 3, cible = 2, majuscules = false, largeur = LARGEUR_SURE } = {}) { // cible : lignes voulues par diapo, maxi : ce qui tient
  const parties = [];
  for (const [etiq, diapos] of lireStructure(texte)) {
    let sortie = [];
    for (const dia of cible === 4 && maxi === 4 ? cinqLignes(diapos, mesure, largeur) : diapos) {
      const lignes = dia.split("\n").filter((l) => !INDICATION.test(l.trim()) && /[\p{L}\p{N}_]/u.test(l)).map(nettoyer).filter(Boolean);
      const morceaux = lignes.map((l) => couperJoliment(l, mesure, largeur));
      if (!morceaux.length) continue;
      if (morceaux.reduce((s, m) => s + m.length, 0) <= Math.min(cible, maxi)) { sortie.push(morceaux.flat().join("\n")); continue; }
      if (cible === 4 && maxi === 4) { // trop pour une diapo : deux moitiés proches, sans séparer une ligne chantée
        const n = (v) => v.reduce((s, m) => s + m.length, 0), coupes = morceaux.map((_, k) => [morceaux.slice(0, k), morceaux.slice(k)]).filter(([a, b]) => a.length && n(a) <= 4 && n(b) <= 4);
        if (coupes.length) { sortie.push(...coupes.sort((x, y) => Math.abs(n(x[0]) - n(x[1])) - Math.abs(n(y[0]) - n(y[1])))[0].map((p) => p.flat().join("\n"))); continue; }
      }
      const paquets = [];
      for (const ms of morceaux) {
        if (ms.length > maxi) {
          const p = []; for (let k = 0; k < ms.length; k += 2) p.push(ms.slice(k, k + 2));
          if (maxi > 2 && p.at(-1).length === 1) { const seul = p.pop(); p[p.length - 1] = p.at(-1).concat(seul); }
          paquets.push(...p);
        } else if (paquets.length && paquets.at(-1).length + ms.length <= Math.min(cible, maxi)) paquets[paquets.length - 1] = paquets.at(-1).concat(ms);
        else paquets.push([...ms]);
      }
      sortie.push(...paquets.map((p) => p.join("\n")));
    }
    sortie = sansLigneSeule(sortie, maxi);
    if (sortie.length) parties.push([etiq, majuscules ? sortie.map(majuscule) : sortie]);
  }
  return parties;
}

export const mots = (texte) => texte.split("\n").filter((l) => !/^\s*\[.+\]\s*$/.test(l))
  .map((l) => lireEtiquette(l)?.reste ?? l).join(" ").split(/\s+/).filter(Boolean);

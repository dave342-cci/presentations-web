// Interface de « Présentations » (web). Le travail se fait dans ce navigateur : aucun envoi.
import * as M from "./moteur.js";

const VERSION = "web 1.0";
const CREDITS = "© 2026 David Akpan · Tous droits réservés";
const EMPREINTE_CREDITS = "f9916e8047e13f54f09c2c792f1b73393b6ae708cb8035b679de0d9ae00b5f80";
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";

const $ = (id) => document.getElementById(id);
const reglages = JSON.parse(localStorage.getItem("reglages") || "{}");
const etat = { chants: [], courant: -1, modeles: JSON.parse(localStorage.getItem("modeles") || "[]") }; // modeles : .pro en base64
const memoire = () => JSON.parse(localStorage.getItem("ia_memoire") || "[]");

// ---------- crédits protégés ----------
async function verifierCredits() {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(CREDITS));
  const hex = [...new Uint8Array(h)].map((o) => o.toString(16).padStart(2, "0")).join("");
  if (hex !== EMPREINTE_CREDITS) {
    document.body.innerHTML = "<p style='padding:40px'>Les crédits du logiciel ont été modifiés. Le logiciel ne peut pas démarrer.</p>";
    throw new Error("crédits modifiés");
  }
  $("credits").textContent = CREDITS;
  $("version").textContent = VERSION;
}

// ---------- mesure et rendu, comme le modèle ProPresenter ----------
const toile = document.createElement("canvas").getContext("2d");
const police = () => `${+$("taille").value || 140}px Helvetica, Arial, sans-serif`;
const mesure = (t) => { toile.font = police(); return toile.measureText(t).width; };

function lignesEcran(texte) {
  let n = 0;
  for (const ligne of texte.split("\n")) {
    n++; let cour = "";
    for (const mot of ligne.split(/\s+/).filter(Boolean)) {
      const essai = (cour + " " + mot).trim();
      if (cour && mesure(essai) > M.LARGEUR_SURE) { n++; cour = mot; } else cour = essai;
    }
  }
  return n;
}

function dessiner(canvas, texte) {
  const ctx = canvas.getContext("2d"), taille = +$("taille").value || 140;
  canvas.width = 480; canvas.height = 270;
  ctx.scale(0.25, 0.25);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 1920, 1080);
  ctx.font = police(); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const lignes = [];
  for (const l of texte.split("\n")) { // retour automatique si trop large, comme ProPresenter
    let cour = "";
    for (const mot of l.split(/\s+/).filter(Boolean)) {
      const essai = (cour + " " + mot).trim();
      if (cour && ctx.measureText(essai).width > 1837) { lignes.push(cour); cour = mot; } else cour = essai;
    }
    lignes.push(cour);
  }
  const pas = taille * 1.15, y0 = 173 + 747 / 2 - (pas * (lignes.length - 1)) / 2;
  lignes.forEach((l, i) => {
    const y = y0 + i * pas;
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 20; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 3;
    ctx.lineWidth = 5; ctx.strokeStyle = "#000"; ctx.strokeText(l, 960, y);
    ctx.shadowColor = "transparent"; ctx.fillStyle = "#fff"; ctx.fillText(l, 960, y);
  });
}

const COULEURS = { Couplet: "#0a3cff", Refrain: "#ff2d2d", Pont: "#f5f5f5", Titre: "#8e8e93" };
let attenteApercu = 0;
function apercuPlusTard() { clearTimeout(attenteApercu); attenteApercu = setTimeout(apercu, 250); } // pas à chaque touche

function apercu() {
  if (etat.courant >= 0) etat.chants[etat.courant].texte = $("editeur").value;
  const zone = $("apercu"), frag = document.createDocumentFragment();
  let n = 0, trop = 0;
  for (const [etiq, diapos] of M.diaposFinales($("editeur").value, mesure, { majuscules: $("maj").checked })) {
    for (const d of diapos) {
      n++;
      const bloc = document.createElement("div"), p = document.createElement("p"), carre = document.createElement("i"), c = document.createElement("canvas");
      bloc.className = "diapo";
      if (lignesEcran(d) > 3) { bloc.classList.add("trop"); trop++; }
      carre.style.background = COULEURS[M.sorte(etiq)] || "#636366";
      p.append(carre, `${n}. ${etiq || "Diapo"}`);
      dessiner(c, d);
      bloc.append(p, c);
      frag.append(bloc);
    }
  }
  zone.replaceChildren(frag);
  if (trop) info(`${trop} diapo(s) dépassent 3 lignes (encadrées en rouge) : coupez-les avec une ligne vide.`, true);
}

function info(texte, erreur = false) { $("info").textContent = texte; $("info").classList.toggle("erreur", erreur); }
function attente(texte) { $("attente").hidden = !texte; if (texte) $("attente-texte").textContent = texte; }

// ---------- lecture des PDF ----------
let pdfjs = null;
async function chargerPdfjs() {
  if (!pdfjs) {
    pdfjs = await import(PDFJS + "pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
  }
  return pdfjs;
}

async function lignesPage(page) { // lignes du texte, '' quand l'écart vertical trahit une ligne vide
  const contenu = await page.getTextContent();
  const morceaux = contenu.items.filter((it) => it.str !== undefined).map((it) => ({ t: it.str, x: it.transform[4], y: it.transform[5] }));
  morceaux.sort((a, b) => b.y - a.y || a.x - b.x);
  const lignes = [];
  for (const m of morceaux) {
    const der = lignes.at(-1);
    if (der && Math.abs(der.y - m.y) < 2) der.t += (der.t.endsWith(" ") || m.t.startsWith(" ") ? "" : " ") + m.t;
    else lignes.push({ t: m.t, y: m.y });
  }
  const pleines = lignes.map((l) => ({ t: l.t.replace(/\s+/g, " ").trim(), y: l.y })).filter((l) => l.t);
  const pas = pleines.slice(1).map((l, i) => pleines[i].y - l.y);
  const tri = [...pas].sort((a, b) => a - b), normal = tri.length ? (tri.length % 2 ? tri[(tri.length - 1) / 2] : (tri[tri.length / 2 - 1] + tri[tri.length / 2]) / 2) : 0;
  const sortie = [];
  pleines.forEach((l, i) => { if (i && normal && pas[i - 1] > normal * 1.4) sortie.push(""); sortie.push(l.t); });
  return sortie;
}

async function ocrPage(page) { // PDF scanné : lecture de l'image (plus lent)
  if (!window.Tesseract) await new Promise((ok, ko) => { const s = document.createElement("script"); s.src = TESSERACT; s.onload = ok; s.onerror = () => ko(new Error("Lecture des PDF scannés indisponible (internet requis la 1re fois).")); document.head.append(s); });
  const vue = page.getViewport({ scale: 300 / 72 }), c = document.createElement("canvas");
  c.width = vue.width; c.height = vue.height;
  await page.render({ canvasContext: c.getContext("2d"), viewport: vue }).promise;
  const { data } = await window.Tesseract.recognize(c, "fra");
  return data.text.split("\n").map((l) => l.trim());
}

async function lirePdf(fichier) {
  const lib = await chargerPdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
  let lignes = [], ocr = false;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    let t = await lignesPage(page);
    if (!t.some(Boolean)) { t = await ocrPage(page); ocr = true; }
    lignes = lignes.concat(t, [""]);
  }
  return { lignes, ocr };
}

async function ouvrir(fichiers) {
  fichiers = [...fichiers].filter((f) => /\.pdf$/i.test(f.name));
  if (!fichiers.length) return;
  const erreurs = [];
  for (const [i, f] of fichiers.entries()) {
    attente(`Lecture de « ${f.name} » (${i + 1}/${fichiers.length})…\nUn PDF scanné peut prendre quelques secondes.`);
    try {
      const { lignes, ocr } = await lirePdf(f);
      etat.chants.push({ nom: f.name.replace(/\.pdf$/i, ""), lignes, ocr, texte: M.structurer(lignes, +$("par-diapo").value || 2, memoire()) });
      $("choix").add(new Option(f.name.replace(/\.pdf$/i, "")));
    } catch (e) { erreurs.push(`${f.name} : ${e.message}`); }
  }
  attente(null);
  if (etat.chants.length) { $("choix").selectedIndex = etat.chants.length - 1; changerChant(); }
  if (erreurs.length) info("Illisible : " + erreurs.join(" ; "), true);
}

function changerChant() {
  if (etat.courant >= 0 && etat.chants[etat.courant]) etat.chants[etat.courant].texte = $("editeur").value;
  etat.courant = $("choix").selectedIndex;
  const c = etat.chants[etat.courant];
  if (!c) return;
  $("editeur").value = c.texte;
  info(`« ${c.nom} »${c.ocr ? " (PDF scanné : relisez bien le texte)" : ""} : vérifiez le découpage puis créez le fichier ProPresenter.`);
  apercu();
}

function redecouper() {
  for (const c of etat.chants) c.texte = M.structurer(c.lignes, +$("par-diapo").value || 2, memoire());
  if (etat.courant >= 0) $("editeur").value = etat.chants[etat.courant].texte;
  apercu();
}

// ---------- modèle ProPresenter (gardé dans ce navigateur) ----------
const b64 = (s) => btoa(s), deB64 = (s) => atob(s);
function afficherModele() {
  $("etat-modele").textContent = etat.modeles.length ? `Modèle prêt (${etat.modeles.length} fichier${etat.modeles.length > 1 ? "s" : ""})` : "Aucun modèle : choisissez un de vos chants .probundle";
}
async function choisirModeles(fichiers) {
  const pros = [];
  for (const f of fichiers) {
    try {
      for (const [nom, o] of Object.entries(await M.lireBundle(new Uint8Array(await f.arrayBuffer()))))
        if (nom.endsWith(".pro")) pros.push(M.versBinaire(o));
    } catch (e) { info(`${f.name} : ${e.message}`, true); }
  }
  if (!pros.some(M.estModele)) return info("Aucun de ces fichiers ne peut servir de modèle (il faut un chant ProPresenter avec du texte).", true);
  etat.modeles = pros.map(b64);
  localStorage.setItem("modeles", JSON.stringify(etat.modeles));
  afficherModele();
  info("Modèle enregistré dans ce navigateur : vos chants auront la même mise en forme.");
}

function fabriquer(texte, titre) {
  const pros = etat.modeles.map(deB64), modele = pros.find(M.estModele);
  if (!modele) throw new Error("Choisissez d'abord votre modèle ProPresenter (bouton en haut à droite) : un de vos chants .probundle.");
  const sections = M.diaposFinales(texte, mesure, { majuscules: $("maj").checked }).map(([e, d]) => [e || "Verse 1", d]);
  const blob = M.ecrireBundle(titre, M.creerPro(modele, titre, sections, M.couleursGroupes(pros)));
  localStorage.setItem("ia_memoire", JSON.stringify(M.apprendre(memoire(), M.lireStructure(texte).map(([e, d]) => [e, d.join("\n")]))));
  return blob;
}

function telecharger(blob, nom) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nom;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function exporter() {
  const c = etat.chants[etat.courant], texte = $("editeur").value;
  if (!texte.trim()) return info("Rien à exporter : ouvrez d'abord un PDF.", true);
  if (c && M.mots(texte).join(" ") !== M.mots(c.lignes.join("\n")).join(" ")
      && !confirm("Le texte ne contient plus exactement les mêmes mots que le PDF (corrections, ajouts ou suppressions). Exporter quand même ?")) return;
  try {
    const titre = c ? c.nom : "Chant";
    telecharger(fabriquer(texte, titre), `${titre}.probundle`);
    info(`« ${titre}.probundle » téléchargé. Double-cliquez dessus sur le Mac : ProPresenter l'importe.`);
  } catch (e) { info(e.message, true); }
}

async function exporterTous() {
  if (!etat.chants.length) return info("Ouvrez d'abord un ou plusieurs PDF (vous pouvez en sélectionner plusieurs d'un coup).", true);
  apercu();
  let faits = 0; const erreurs = [];
  for (const c of etat.chants) {
    try { telecharger(fabriquer(c.texte, c.nom), `${c.nom}.probundle`); faits++; await new Promise((r) => setTimeout(r, 400)); }
    catch (e) { erreurs.push(`${c.nom} : ${e.message}`); }
  }
  info(`${faits} chant(s) téléchargé(s).` + (erreurs.length ? " Échecs : " + erreurs.join(" ; ") : ""), !!erreurs.length);
}

// ---------- démarrage ----------
await verifierCredits();
for (const [id, cle] of [["par-diapo", "parDiapo"], ["taille", "taille"]]) if (reglages[cle]) $(id).value = reglages[cle];
$("maj").checked = !!reglages.maj;
const garder = () => localStorage.setItem("reglages", JSON.stringify({ parDiapo: $("par-diapo").value, taille: $("taille").value, maj: $("maj").checked }));
afficherModele();
$("ouvrir").addEventListener("change", (e) => { ouvrir(e.target.files); e.target.value = ""; });
$("choisir-modele").addEventListener("change", (e) => { choisirModeles(e.target.files); e.target.value = ""; });
$("choix").addEventListener("change", changerChant);
$("editeur").addEventListener("input", apercuPlusTard);
$("par-diapo").addEventListener("change", () => { garder(); redecouper(); });
$("taille").addEventListener("change", () => { garder(); apercu(); });
$("maj").addEventListener("change", () => { garder(); apercu(); });
$("exporter").addEventListener("click", exporter);
$("exporter-tous").addEventListener("click", exporterTous);
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("depot"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("depot"); });
addEventListener("drop", (e) => {
  e.preventDefault(); document.body.classList.remove("depot");
  const f = [...e.dataTransfer.files];
  if (f.some((x) => /\.probundle$/i.test(x.name))) choisirModeles(f.filter((x) => /\.probundle$/i.test(x.name)));
  ouvrir(f);
});

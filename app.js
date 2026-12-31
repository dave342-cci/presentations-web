// Interface de « Présentations » (web). Le travail se fait dans ce navigateur : aucun envoi.
import * as M from "./moteur.js?v=1.23";

const VERSION = "Version web 1.23";
const CREDITS = "© 2026 David Akpan · Tous droits réservés";
const EMPREINTE_CREDITS = "f9916e8047e13f54f09c2c792f1b73393b6ae708cb8035b679de0d9ae00b5f80";
const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/";
const TESSERACT = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
const MOTS = "https://cdn.jsdelivr.net/npm/an-array-of-french-words@2.0.0/index.json"; // le dictionnaire vient ici, les chants ne partent pas

// ---------- utilisateurs : chacun a ses modèles, sa mémoire, ses réglages, sa bibliothèque (pas de mot de passe) ----------
const LOGOS = {
  note: '<path d="M38 12v28a9 9 0 1 1-5-8V18l-14 3v23a9 9 0 1 1-5-8V16z" fill="#fff"/>',
  etoile: '<path d="M32 6l7.6 16.4 17.9 2.1-13.2 12.2 3.5 17.7L32 45.5 16.2 54.4l3.5-17.7L6.5 24.5l17.9-2.1z" fill="#fff"/>',
  micro: '<rect x="23" y="6" width="18" height="30" rx="9" fill="#fff"/><path d="M15 30a17 17 0 0 0 34 0M32 47v10M22 57h20" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>',
  couronne: '<path d="M8 22l12 10 12-18 12 18 12-10-5 28H13z" fill="#fff"/><rect x="13" y="52" width="38" height="6" rx="2" fill="#fff"/>',
};
const UTILISATEURS = [
  { nom: "David", couleur: "#0a84ff", logo: "note" },
  { nom: "Céline", couleur: "#ff375f", logo: "etoile" },
  { nom: "Thomas", couleur: "#30d158", logo: "micro" },
  { nom: "Zack", couleur: "#ff9f0a", logo: "couronne" },
  ...JSON.parse(localStorage.getItem("utilisateurs") || "[]"), // créés sur cet appareil
];
let moi = null;
const cle = (k) => `${moi.nom}:${k}`;
const lire = (k, defaut) => JSON.parse(localStorage.getItem(cle(k)) || JSON.stringify(defaut));
const ecrire = (k, v) => {
  try { localStorage.setItem(cle(k), JSON.stringify(v)); return true; }
  catch { info("Plus de place dans ce navigateur : ce travail n'est pas gardé. Bibliothèque › « Vider l'historique » en libère.", true); return false; }
};
const avatar = (u, classe = "avatar") => `<span class="${classe}" style="background:${u.couleur}"><svg viewBox="0 0 64 64">${LOGOS[u.logo]}</svg></span>`;

const $ = (id) => document.getElementById(id);
const etat = { chants: [], courant: -1, modeles: [] }; // modeles : .pro en base64
const memoire = () => lire("ia_memoire", []);

function montrerQui() {
  $("profils").innerHTML = "";
  for (const u of UTILISATEURS) {
    const b = document.createElement("button");
    b.innerHTML = avatar(u) + `<span>${echapper(u.nom)}</span>`;
    b.addEventListener("click", () => choisirUtilisateur(u));
    $("profils").append(b);
  }
  const plus = document.createElement("button");
  plus.innerHTML = `<span class="avatar" style="background:#3a3a3c;font-size:56px;color:#fff">+</span><span>Nouvel utilisateur</span>`;
  plus.addEventListener("click", creerUtilisateur);
  $("profils").append(plus);
  $("qui").hidden = false;
}

const AUTRES_COULEURS = ["#bf5af2", "#64d2ff", "#ffd60a", "#ac8e68", "#5e5ce6", "#ff453a"];
function creerUtilisateur() {
  const nom = (prompt("Prénom du nouvel utilisateur :") || "").trim().slice(0, 24);
  if (!nom) return;
  if (UTILISATEURS.some((u) => u.nom.toLowerCase() === nom.toLowerCase())) return alert(`« ${nom} » existe déjà.`);
  const ajoutes = JSON.parse(localStorage.getItem("utilisateurs") || "[]"), n = ajoutes.length;
  const u = { nom, couleur: AUTRES_COULEURS[n % AUTRES_COULEURS.length], logo: Object.keys(LOGOS)[n % 4] };
  localStorage.setItem("utilisateurs", JSON.stringify([...ajoutes, u]));
  UTILISATEURS.push(u);
  montrerQui();
}

function choisirUtilisateur(u) {
  $("qui").hidden = true;
  if (u === moi) return;
  if (moi) relever();
  moi = u; sessionStorage.setItem("profil", u.nom); // recharger la page garde le même utilisateur
  document.body.style.setProperty("--bleu", u.couleur); // couleur de l'utilisateur partout
  document.body.classList.toggle("rose", u.nom === "Céline");
  const [rouge, vert, bleu] = u.couleur.match(/\w\w/g).map((x) => parseInt(x, 16));
  document.body.classList.toggle("clair", rouge * 0.299 + vert * 0.587 + bleu * 0.114 > 140); // jaune, vert, orange : texte noir sur les boutons
  $("profil").innerHTML = avatar(u, "avatar mini") + `<span>${echapper(u.nom)}<br><small class="doux">Changer</small></span>`;
  etat.modeles = lire("modeles", []); etat.pretePar = "";
  if (!etat.modeles.length) for (const autre of UTILISATEURS) { // pas encore de modèle : celui d'un autre profil de cet appareil, sinon rien ne s'exporte
    const m = JSON.parse(localStorage.getItem(`${autre.nom}:modeles`) || "[]");
    if (m.length) { etat.modeles = m; etat.pretePar = autre.nom; break; }
  }
  afficherModele();
  const r = lire("reglages", {});
  $("par-diapo").value = +r.parDiapo === 4 ? 4 : 2; $("taille").value = r.taille || forme.taille; $("maj").checked = !!r.maj; $("sans-maj").checked = !!r.sansMaj; $("ortho").checked = r.ortho !== false;
  etat.chants = []; etat.courant = -1;
  $("choix").replaceChildren(); $("editeur").value = ""; $("biblio-recherche").value = ""; afficherBiblio();
  const gardes = Object.keys(localStorage).filter((k) => k.startsWith(cle("chant:"))).map((k) => JSON.parse(localStorage.getItem(k))).sort((a, b) => a.id - b.id);
  gardes.forEach(placer); const aRelire = gardes.filter((c) => c.regles !== REGLES); // ouverts avant ce correcteur
  if (gardes.length) changerChant(); else apercu();
  info(`Bonjour ${u.nom} ! ` + (gardes.length ? `Vos chants pas encore exportés sont revenus (${gardes.length}) : continuez où vous en étiez.` : "① Ouvrez un ou plusieurs chants (PDF ou Word). Tout reste sur cet appareil."));
  if (aRelire.length) relireTout(aRelire);
}

// ---------- chants ouverts : gardés sur cet appareil jusqu'à leur export, recharger la page ne perd rien ----------
// shortcut: le même chant ouvert dans deux onglets = le dernier enregistré gagne ; à revoir si cela arrive vraiment
const garderChant = (c) => c.exporte ? localStorage.removeItem(cle("chant:" + c.id)) : ecrire("chant:" + c.id, { ...c, historique: undefined });
function relever() { // ce qui est tapé dans l'éditeur -> le chant ouvert
  const c = etat.chants[etat.courant], texte = $("editeur").value;
  if (c && c.texte !== texte) { c.texte = texte; c.exporte = false; garderChant(c); }
}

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

// ---------- pages ----------
function allerA(page) {
  document.querySelectorAll(".onglet").forEach((b) => b.classList.toggle("actif", b.dataset.page === page));
  document.querySelectorAll(".page").forEach((s) => (s.hidden = s.id !== `page-${page}`));
  if (page === "biblio") afficherBiblio();
  if (page === "probleme") afficherProblemes();
}

// ---------- mesure et rendu, comme le modèle ProPresenter ----------
let forme = M.MISE_EN_FORME; // cadre, police et espacements du modèle de l'utilisateur
const nombre = (id, min, max, defaut) => Math.min(max, Math.max(min, +$(id).value || defaut));
const parDiapo = () => +$("par-diapo").value, tailleChoisie = () => nombre("taille", 20, 300, forme.taille);
let reduite = Infinity; // 4 lignes par diapo : plus grande taille qui les fait tenir, pour le chant en cours
const taille = () => Math.min(tailleChoisie(), reduite);
const toile = document.createElement("canvas").getContext("2d");
const police = () => `${forme.gras ? "bold " : ""}${taille()}px ${forme.polices}`;
const mesure = (t) => { toile.font = police(); return toile.measureText(t).width + forme.espace * t.length; };
const pas = () => taille() * 1.117 + forme.interligne; // d'une ligne à la suivante (Helvetica et Arial : 1,117)
const coupe = () => ({ // limites d'une diapo ; 2 % de marge : la police du Mac n'est pas exactement celle du navigateur
  largeur: forme.l * 0.98, cible: parDiapo(), maxi: Math.min(parDiapo() === 4 ? 4 : 3, Math.max(2, Math.floor((forme.h + forme.interligne) / pas()))),
});

const TAILLE_MINI = 80; // plus petit, illisible de loin : une ligne encore trop longue est alors coupée
function ajusterTaille(texte) { // 4 lignes chantées sur 5 tiennent sans être coupées (une seule très longue ne rapetisse pas tout le chant), et 4 lignes dans la hauteur
  reduite = Infinity;
  if (parDiapo() !== 4) return;
  const t = taille(), parties = M.lireStructure(texte).filter(([e]) => e !== "Titre").map(([, ds]) => ds);
  const enLigne = (v) => v.flatMap((ds) => ds.join("\n").split("\n")).map((l) => l.trim()).filter(Boolean);
  const pour = (l) => { const lettres = forme.espace * l.length; return t * (coupe().largeur - lettres) / (mesure(l) - lettres); }; // taille où cette ligne tient
  const chantees = enLigne(parties), jointes = enLigne(parties.map((ds) => M.cinqLignes(ds, mesure, Infinity))).filter((l) => !chantees.includes(l)); // 5 lignes ramenées à 4
  const tailles = chantees.map(pour).sort((a, b) => a - b);
  reduite = Math.max(TAILLE_MINI, Math.floor(Math.min(tailles[Math.floor(tailles.length / 5)] ?? Infinity, ...jointes.map(pour).filter((x) => x >= TAILLE_MINI), ((forme.h + forme.interligne) / 4 - forme.interligne) / 1.117)));
}

function lignesEcran(texte, largeur = coupe().largeur) { // retour automatique si trop large, comme ProPresenter
  const lignes = [];
  for (const ligne of texte.split("\n")) {
    let cour = "";
    for (const mot of ligne.split(/\s+/).filter(Boolean)) {
      const essai = (cour + " " + mot).trim();
      if (cour && mesure(essai) > largeur) { lignes.push(cour); cour = mot; } else cour = essai;
    }
    lignes.push(cour);
  }
  return lignes;
}

function dessiner(canvas, texte) { // shortcut: aperçu 16:9, à revoir si un modèle a un autre format
  const ctx = canvas.getContext("2d"), f = forme, lignes = lignesEcran(texte, f.l);
  canvas.width = 480; canvas.height = 270;
  ctx.fillRect(0, 0, 480, 270); ctx.scale(480 / f.largeur, 480 / f.largeur);
  ctx.fillStyle = "#fff"; ctx.font = police(); ctx.letterSpacing = `${f.espace}px`;
  ctx.textAlign = { c: "center", r: "right" }[f.align] || "left";
  const x = f.x + f.l * ({ c: 0.5, r: 1 }[f.align] || 0), vide = f.h - lignes.length * pas() + f.interligne; // place libre dans le cadre
  const y = f.y + taille() * 0.905 + vide * ([0, 0.5, 1][f.vertical] || 0); // texte en haut, au milieu ou en bas du cadre
  lignes.forEach((l, i) => ctx.fillText(l, x, y + i * pas()));
}

const COULEURS = { Couplet: "#0a3cff", Refrain: "#ff2d2d", "Pré-refrain": "#ff8c00", Pont: "#f5f5f5", Titre: "#8e8e93" };
let attenteApercu = 0;
function apercuPlusTard() { clearTimeout(attenteApercu); attenteApercu = setTimeout(apercu, 250); } // pas à chaque touche

const etiquete = (texte) => M.avecEtiquettes(texte, parDiapo(), memoire());
function completerEditeur() { // après un collage ou en quittant la case : écrit les étiquettes trouvées
  const t = etiquete($("editeur").value);
  if (t !== $("editeur").value) { $("editeur").value = t; apercu(); }
}

const couperSiTrop = (t) => lignesEcran(t).length > coupe().maxi ? M.diaposFinales(`[Couplet 1]\n${t}`, mesure, coupe())[0]?.[1] ?? [t] : [t];

// Sections affichées et exportées. Chant modifié diapo par diapo (manuel) : ses diapos restent telles quelles, sauf celles qui dépassent.
function sectionsDe(texte, manuel) {
  texte = etiquete(texte); ajusterTaille(texte);
  if (!manuel) return M.diaposFinales(texte, mesure, { ...coupe(), majuscules: $("maj").checked });
  return M.lireStructure(texte).map(([e, ds]) => {
    const d = ds.flatMap(couperSiTrop);
    return [e, $("maj").checked ? d.map(M.majuscule) : d];
  });
}

const CHANT = /\.(pdf|docx)$/i;

function coller(ev) {
  const pdfs = [...(ev.clipboardData?.files || [])].filter((f) => CHANT.test(f.name));
  if (pdfs.length) { ev.preventDefault(); ouvrir(pdfs); return; } // le fichier lui-même a été copié
  const avant = $("editeur").value;
  setTimeout(async () => {
    const colle = $("editeur").value.replace(/[\v\u2028\u2029]/g, "\n"); // Word : retours à la ligne « Maj + Entrée »
    if (!colle.trim() || /^\s*\[.+\]\s*$/m.test(colle)) return completerEditeur();
    const texte = etiquete(colle); // tout le texte est neuf : un nouveau chant
    $("editeur").value = avant;
    const u = moi, r = await relire(texte);
    if (moi !== u) return; // profil changé entre-temps
    ajouterChant({ nom: titreDe(r.texte) || nomPropre(M.lireStructure(r.texte)[0][1][0]) || "Chant", ...r, reprises: reprisesDe(colle.split("\n")) });
    info("Texte collé." + r.relu + " Si vous avez le PDF ou le Word, ouvrez-le plutôt avec « ① Ouvrir des chants… » : le titre et les parties y sont mieux reconnus.");
  });
}

function apercu() {
  if (etat.courant < 0 && $("editeur").value.trim()) return ajouterChant({ nom: "Chant", texte: $("editeur").value, depart: null }); // tapé sans fichier
  relever();
  const frag = document.createDocumentFragment(), chant = etat.chants[etat.courant];
  let n = 0, trop = 0;
  $("defaire").disabled = !chant?.historique?.length; $("renommer").disabled = $("fermer").disabled = !chant;
  const sections = sectionsDe($("editeur").value, chant?.manuel), noms = sections.map(([e]) => e);
  for (const [etiq, diapos] of sections) {
    for (const d of diapos) {
      n++;
      const bloc = document.createElement("div"), p = document.createElement("p"), carre = document.createElement("i"), c = document.createElement("canvas");
      const index = n - 1, type = document.createElement("select");
      bloc.className = "diapo";
      type.append(...choixTypes(noms, etiq || "Diapo")); type.title = "Changer le type de cette diapo (ou des diapos cochées)";
      type.setAttribute("aria-label", `Type de la diapo ${n}`);
      type.addEventListener("change", () => changerType(index, type.value));
      c.tabIndex = 0; c.setAttribute("role", "button"); c.title = "Cliquer pour modifier";
      c.setAttribute("aria-label", `Modifier la diapo ${n}, ${etiq || "Diapo"} : ${d.replace(/\n/g, " ")}`);
      c.addEventListener("click", (ev) => ev.shiftKey || ev.metaKey || ev.ctrlKey ? cocher(index, ev.shiftKey) : modifierDiapo(index));
      const coche = document.createElement("input");
      coche.type = "checkbox"; coche.title = "Sélectionner (Maj + clic : jusqu'ici)"; coche.setAttribute("aria-label", `Sélectionner la diapo ${n}`);
      coche.addEventListener("click", (ev) => cocher(index, ev.shiftKey));
      c.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); modifierDiapo(index); } });
      const lignes = lignesEcran(d);
      if (lignes.length > coupe().maxi || lignes.some((l) => mesure(l) > forme.l)) { bloc.classList.add("trop"); trop++; }
      carre.style.background = COULEURS[M.sorte(etiq)] || "#636366";
      p.append(coche, carre, `${n}.`, type);
      dessiner(c, d);
      bloc.append(p, c);
      frag.append(bloc);
    }
  }
  $("apercu").replaceChildren(frag);
  $("reduite").textContent = taille() < tailleChoisie() ? `réduite à ${taille()} pour ce chant` : "";
  viderSelection();
  if (trop) info(`${trop} diapo(s) encadrée(s) en rouge : un mot est trop long pour cette taille. Baissez la « Taille ».`, true);
}

// ---------- modifier une diapo (clic dans l'aperçu) ----------
let diapos = [], choisie = 0;
const morceauxDe = (texte) => texte.split(/\n\s*\n/).map((t) => t.split("\n").map((l) => l.trim()).filter(Boolean).join("\n")).filter(Boolean).flatMap(couperSiTrop);

function choixTypes(noms, actuel) { // Titre, Couplet 1… (un de plus que le dernier), Refrain, Pont…
  const couplets = Math.max(0, ...noms.map((x) => +x.match(/^Couplet (\d+)/)?.[1] || 0));
  const tous = ["Titre", ...Array.from({ length: couplets + 1 }, (_, k) => `Couplet ${k + 1}`), "Pré-refrain", "Refrain", "Pont", "Intro", "Fin"];
  if (!tous.includes(actuel)) tous.unshift(actuel);
  return tous.map((x) => new Option(x, x, false, x === actuel));
}

function lireDiapos() { relever(); diapos = M.aplatir(sectionsDe($("editeur").value, etat.chants[etat.courant].manuel)); }

function garderDiapos(r) {
  const c = etat.chants[etat.courant], texte = M.versTexte(r.flatMap((d) => couperSiTrop(d.texte).map((t) => ({ ...d, texte: t }))));
  if (texte === M.versTexte(diapos)) return;
  (c.historique ??= []).push([$("editeur").value, !!c.manuel]);
  c.manuel = true; $("editeur").value = texte;
  info("Diapo modifiée. « ↶ Annuler » revient en arrière.");
  apercu();
}

// ---------- sélection de plusieurs diapos ----------
const selection = new Set(); let derniere = 0;

function montrerSelection() {
  [...$("apercu").children].forEach((bloc, i) => {
    bloc.classList.toggle("choisie", selection.has(i));
    bloc.querySelector("input").checked = selection.has(i);
  });
  $("selection").hidden = !selection.size;
  $("sel-nb").textContent = selection.size > 1 ? `${selection.size} diapos sélectionnées` : "1 diapo sélectionnée";
  if (selection.size) {
    const noms = [...document.querySelectorAll(".diapo select")].map((x) => x.value);
    $("sel-type").replaceChildren(new Option("Changer en…", ""), ...choixTypes(noms, "Titre"));
    $("sel-type").value = "";
  }
}
function viderSelection() { selection.clear(); montrerSelection(); }

function cocher(i, jusquIci) { // Maj + clic : toutes les diapos depuis la dernière cochée
  if (jusquIci && selection.size) for (let k = Math.min(i, derniere); k <= Math.max(i, derniere); k++) selection.add(k);
  else if (!selection.delete(i)) selection.add(i);
  derniere = i;
  montrerSelection();
}

function etendreSelection() { // toutes les diapos des parties cochées
  lireDiapos();
  const parties = new Set([...selection].map((i) => diapos[i].partie));
  diapos.forEach((d, i) => parties.has(d.partie) && selection.add(i));
  montrerSelection();
}

function changerTypes(cibles, nom) {
  if (!nom) return;
  lireDiapos();
  garderDiapos([...cibles].sort((a, b) => a - b).reduce((r, i) => M.changerNom(r, i, nom, false), diapos));
}

function supprimerSelection() {
  lireDiapos();
  if (selection.size === diapos.length) return info("Gardez au moins une diapo.", true);
  garderDiapos(diapos.filter((_, i) => !selection.has(i)));
}

function dupliquerSelection() { // copie placée juste après ; au milieu d'une partie elle y reste, sinon c'est une partie de plus
  lireDiapos();
  const i = [...selection].sort((a, b) => a - b), fin = i.at(-1) + 1, neuve = diapos[fin]?.partie === diapos[fin - 1].partie ? 0 : diapos.length;
  garderDiapos([...diapos.slice(0, fin), ...i.map((k) => ({ ...diapos[k], partie: diapos[k].partie + neuve })), ...diapos.slice(fin)]);
}

function changerType(i, nom) { // menu au-dessus d'une diapo : elle seule, ou toutes les cochées si elle en fait partie
  changerTypes(selection.has(i) ? selection : [i], nom);
  $("apercu").children[i]?.querySelector("select").focus({ preventScroll: true });
}

const memeTexte = (a, b) => M.normaliser(a.texte) === M.normaliser(b.texte);

function modifierDiapo(i) {
  lireDiapos();
  choisie = i;
  const d = diapos[i];
  $("ed-nom").replaceChildren(...choixTypes(diapos.map((x) => x.nom), d.nom));
  const taillePartie = diapos.filter((x) => x.partie === d.partie).length;
  $("ed-toute").checked = false; $("ed-toute-ligne").hidden = taillePartie < 2;
  $("ed-toute-nb").textContent = taillePartie;
  const autres = diapos.filter((x) => memeTexte(x, d)).length - 1;
  $("ed-memes").checked = false; $("ed-memes-ligne").hidden = !autres; $("ed-memes-nb").textContent = autres;
  $("ed-titre").textContent = `Diapo ${i + 1} sur ${diapos.length}`;
  $("ed-texte").value = d.texte;
  $("ed-monter").disabled = i === 0; $("ed-descendre").disabled = $("ed-fusionner").disabled = i === diapos.length - 1;
  $("ed-supprimer").disabled = diapos.length === 1;
  apercuDiapo();
  if (!$("ed").open) $("ed").showModal();
}

function apercuDiapo() {
  const morceaux = morceauxDe($("ed-texte").value);
  dessiner($("ed-apercu"), morceaux[0] || "");
  $("ed-note").textContent = morceaux.length > 1 ? `Sera coupée en ${morceaux.length} diapos.` : "Trop long ? Le site coupe tout seul. Une ligne vide coupe où vous voulez.";
  $("ed-note").classList.remove("erreur");
}

function appliquerDiapo(action) { // le type et le texte de la fenêtre sont toujours enregistrés avec l'action
  const textes = morceauxDe($("ed-texte").value);
  if (!textes.length && action !== "supprimer") { $("ed-note").textContent = "Le texte est vide : utilisez « Supprimer » pour enlever la diapo."; $("ed-note").classList.add("erreur"); return; }
  let r = M.changerNom(diapos, choisie, $("ed-nom").value, !$("ed-toute-ligne").hidden && $("ed-toute").checked);
  if (!$("ed-memes-ligne").hidden && $("ed-memes").checked && action !== "supprimer") { // la même correction partout où ce texte est chanté
    const cible = diapos[choisie], place = choisie;
    r = r.flatMap((x, k) => {
      if (k === place || !memeTexte(diapos[k], cible)) return [x];
      if (k < place) choisie += textes.length - 1;
      return textes.map((texte) => ({ ...x, texte }));
    });
  }
  const d = r[choisie], neuves = textes.map((texte) => ({ ...d, texte }));
  r = r.slice();
  let suite = null;
  if (action === "supprimer") r.splice(choisie, 1);
  else if (action === "dupliquer") { r.splice(choisie, 1, ...neuves, ...neuves); suite = choisie + neuves.length; }
  else if (action === "fusionner") r.splice(choisie, 2, ...neuves.slice(0, -1), { ...d, texte: `${neuves.at(-1).texte}\n${r[choisie + 1].texte}` }), suite = choisie;
  else r.splice(choisie, 1, ...neuves);
  if (action === "monter" || action === "descendre") {
    const vers = choisie + (action === "monter" ? -1 : 1);
    if (action === "monter") r.splice(vers, 0, ...r.splice(choisie, neuves.length));
    else r.splice(choisie, 0, ...r.splice(choisie + neuves.length, 1));
    suite = vers;
  }
  garderDiapos(r);
  if (suite === null) { $("ed").close(); $("apercu").children[Math.min(choisie, r.length - 1)]?.querySelector("canvas").focus({ preventScroll: true }); }
  else modifierDiapo(suite);
}

function defaire() {
  const c = etat.chants[etat.courant], avant = c?.historique?.pop();
  if (!avant) return;
  [$("editeur").value, c.manuel] = avant; c.relu = "";
  info("Dernière modification annulée.");
  apercu();
}

function info(texte, erreur = false, id = "info") { $(id).textContent = texte; $(id).classList.toggle("erreur", erreur); }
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
const ouvrirPdf = async (fichier) => (await chargerPdfjs()).getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;

function extraireTitre(lignes) { // retire et renvoie les premières lignes écrites plus gros (ou dans une autre police) que les paroles
  if (lignes.length < 4) return "";
  const milieu = (v) => [...v].sort((a, b) => a - b)[v.length >> 1], corps = milieu(lignes.map((l) => l.h));
  let n = 0;
  while (n < 3 && lignes[n].h > corps * 1.15) n++;
  if (!n && lignes.slice(1).every((l) => l.police !== lignes[0].police)) n = 1;
  if (!n || lignes[n].h > corps * 1.15 || M.lireEtiquette(lignes[0].t)) return ""; // 4 grosses lignes : ce n'est pas un titre
  return lignes.splice(0, n).map((l) => l.t).join(" ");
}

async function lignesPage(page) {
  const contenu = await page.getTextContent();
  const morceaux = contenu.items.filter((it) => it.str).map((it) => ({ t: it.str, x: it.transform[4], y: it.transform[5], l: it.width, h: Math.hypot(it.transform[2], it.transform[3]), police: it.fontName }));
  morceaux.sort((a, b) => b.y - a.y || a.x - b.x);
  const groupes = [];
  for (const m of morceaux) {
    const der = groupes.at(-1);
    if (der && Math.abs(der[0].y - m.y) < 2) der.push(m); else groupes.push([m]);
  }
  const lignes = groupes.map((g) => {
    g.sort((a, b) => a.x - b.x);
    let t = "", fin = null;
    for (const m of g) { // espace seulement s'il y a un vrai blanc : une apostrophe dans une autre police est un morceau à part
      if (fin !== null && m.x - fin > m.h * 0.15) t += " ";
      t += m.t; fin = m.x + m.l;
    }
    return { ...(g.find((m) => m.t.trim()) || g[0]), t };
  });
  return enLignes(lignes, page);
}

function enLignes(lignes, page) { // [{ t, y, h, police }] de haut en bas -> textes, '' quand l'écart vertical trahit une ligne vide
  const pleines = lignes.map((l) => ({ ...l, t: l.t.replace(/\s+/g, " ").trim() })).filter((l) => l.t);
  if (pleines.length > 1 && /^[-–\s]*\d{1,3}[-–\s]*$/.test(pleines.at(-1).t)) pleines.pop(); // numéro de page
  const titre = page.pageNumber === 1 ? extraireTitre(pleines) : "";
  const pas = pleines.slice(1).map((l, i) => pleines[i].y - l.y);
  // interligne normal = quart inférieur : avec des strophes de 2 lignes, la moitié des écarts sont des lignes vides
  const normal = [...pas].sort((a, b) => a - b)[Math.floor(pas.length / 4)] || 0;
  const sortie = titre ? [titre, ""] : [];
  pleines.forEach((l, i) => { if (i && normal && Math.abs(pas[i - 1]) > normal * 1.4) sortie.push(""); sortie.push(l.t); });
  return sortie;
}

async function ocrPage(page) { // PDF scanné : lecture de l'image (plus lent)
  if (!window.Tesseract) await new Promise((ok, ko) => { const s = document.createElement("script"); s.src = TESSERACT; s.onload = ok; s.onerror = () => ko(new Error("Lecture des PDF scannés indisponible (internet requis la 1re fois).")); document.head.append(s); });
  const vue = page.getViewport({ scale: 300 / 72 }), c = document.createElement("canvas");
  c.width = vue.width; c.height = vue.height;
  await page.render({ canvasContext: c.getContext("2d"), viewport: vue }).promise;
  const { data } = await window.Tesseract.recognize(c, "fra");
  return enLignes(data.lines.map((l) => ({ t: l.text, y: -l.baseline.y0, h: l.rowAttributes?.row_height || 0, police: "" })), page);
}

async function lirePdf(fichier) {
  const doc = await ouvrirPdf(fichier);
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
  const recus = [...fichiers];
  fichiers = recus.filter((f) => CHANT.test(f.name));
  if (!fichiers.length) { if (recus.some((f) => !/\.(probundle|json)$/i.test(f.name))) info("Ouvrez un PDF ou un Word (.docx). Un ancien .doc : enregistrez-le d'abord en .docx.", true); return; }
  const erreurs = [];
  for (const [i, f] of fichiers.entries()) {
    attente(`Lecture de « ${f.name} » (${i + 1}/${fichiers.length})…\nUn PDF scanné peut prendre quelques secondes.`);
    try {
      const { lignes, ocr } = /\.docx$/i.test(f.name) ? { lignes: await M.lireDocx(new Uint8Array(await f.arrayBuffer())), ocr: false } : await lirePdf(f);
      const r = await relire(M.structurer(lignes, parDiapo(), memoire()));
      const deja = etat.chants.findIndex((c) => c.source === f.name && c.texte === c.depart); // rouvert sans avoir été corrigé : le nouveau le remplace
      if (deja >= 0) retirer(deja);
      ajouterChant({ nom: titreDe(r.texte) || f.name.replace(CHANT, ""), source: f.name, ocr, ...r, reprises: reprisesDe(lignes) });
    } catch (e) { erreurs.push(`${f.name} : ${e.message}`); }
  }
  attente(null);
  if (erreurs.length) info("Illisible : " + erreurs.join(" ; "), true);
}

const nomPropre = (t) => t.replace(/[\\/:*?"<>|\s]+/g, " ").slice(0, 80).trim();
function titreDe(texte) { const [etiq, d] = M.lireStructure(texte)[0] || []; return etiq === "Titre" ? nomPropre(d.join(" ")) : ""; }

const REPRISE = /(?<!\p{L})[x×]\s*\d|\d\s*[x×](?!\p{L})|(?<!\p{L})bis(?!\p{L})/iu;
const reprisesDe = (lignes) => lignes.filter((l) => REPRISE.test(l) || (/[x×]\s*\d/i.test(l) && M.lireEtiquette(l))).slice(0, 5).map((l) => `« ${l.trim().slice(0, 40)} »`).join(", ");

// Un chant : nom, source (fichier d'origine), ocr, texte, depart (texte proposé par le site ; null : tapé à la main), manuel, reprises, exporte
function placer(c) {
  etat.chants.push(c);
  $("choix").add(new Option(c.nom)); $("choix").selectedIndex = etat.chants.length - 1;
}
function ajouterChant(c) {
  c = { id: Math.max(Date.now(), (etat.chants.at(-1)?.id || 0) + 1), depart: c.texte, ...c };
  placer(c); changerChant(); garderChant(c);
}

function changerChant() {
  relever();
  etat.courant = $("choix").selectedIndex;
  const c = etat.chants[etat.courant];
  if (!c) return;
  $("editeur").value = c.texte;
  info(`« ${c.nom} »${c.ocr ? " (PDF scanné : relisez bien le texte)" : ""} : vérifiez le découpage puis créez le fichier ProPresenter.`
    + (c.reprises ? ` À répéter d'après le texte : ${c.reprises} (cochez les diapos, puis « Dupliquer »).` : "") + (c.relu || ""));
  apercu();
}

function renommer() {
  const c = etat.chants[etat.courant], nom = nomPropre(prompt("Nom du chant dans ProPresenter :", c.nom) || "");
  if (!nom || nom === c.nom) return;
  c.nom = nom; c.exporte = false; garderChant(c);
  $("choix").options[etat.courant].text = nom;
  info(`Ce chant s'appelle maintenant « ${nom} ».`);
}

function retirer(i) { // à l'appelant d'afficher un autre chant
  relever();
  localStorage.removeItem(cle("chant:" + etat.chants[i].id));
  etat.chants.splice(i, 1); $("choix").remove(i); etat.courant = -1;
}
function fermer() {
  relever();
  const i = etat.courant, c = etat.chants[i];
  if (!c.exporte && c.texte !== c.depart && !confirm(`« ${c.nom} » a des corrections pas encore exportées. Le fermer et les perdre ?`)) return;
  retirer(i);
  $("choix").selectedIndex = Math.min(i, etat.chants.length - 1);
  if (etat.chants.length) return changerChant();
  $("editeur").value = ""; apercu();
  info("① Ouvrez un ou plusieurs chants (PDF ou Word).");
}

// ---------- majuscules et fautes : à l'ouverture, au collage, ou en cochant la case ----------
const REGLES = 2; // à augmenter quand le correcteur apprend de nouvelles règles : les chants en cours sont relus
let mots = null;
async function relire(texte) { // -> { texte, relu (message), historique (texte d'avant) }
  let neuf = $("sans-maj").checked ? M.sansMajuscules(texte) : texte, relu = "";
  if ($("ortho").checked) {
    const liste = (v) => v.slice(0, 8).join(", ") + (v.length > 8 ? "…" : "");
    try {
      if (!mots) {
        const rep = await fetch(MOTS);
        if (!rep.ok) throw new Error(rep.status);
        mots = new Set(await rep.json());
      }
      const r = M.corriger(neuf, mots);
      neuf = r.texte;
      if (r.corriges.length) relu += ` Fautes corrigées : ${liste(r.corriges)} (« ↶ Annuler » remet le texte d'avant).`;
      if (r.doutes.length) relu += ` Mots à vérifier : ${liste(r.doutes)}.`;
    } catch { relu = " Correcteur indisponible : il lui faut internet."; }
  }
  return { texte: neuf, relu, regles: REGLES, historique: neuf === texte ? [] : [[texte, false]] };
}

async function relireTout(chants = etat.chants) { // case cochée : les chants déjà ouverts aussi
  relever();
  const u = moi;
  for (const c of [...chants]) {
    const avant = c.texte, r = await relire(avant);
    if (moi !== u) return; // profil changé entre-temps : ne rien écrire chez l'autre
    if (c.texte !== avant) continue; // modifié pendant le chargement du dictionnaire
    c.relu = r.relu; c.regles = r.regles;
    if (r.texte === avant) { garderChant(c); continue; }
    (c.historique ??= []).push([avant, !!c.manuel]);
    if (c.depart === avant) c.depart = r.texte;
    c.texte = r.texte; c.exporte = false; garderChant(c);
    if (c === etat.chants[etat.courant]) $("editeur").value = c.texte;
  }
  if (etat.chants.length) changerChant();
}

function redecouper() { // autre nombre de lignes par diapo : les parties et les corrections restent
  relever();
  for (const c of etat.chants) {
    if (c.manuel) { // diapos réglées à la main : seul le chant affiché est redécoupé, « ↶ Annuler » les rend
      if (c !== etat.chants[etat.courant]) continue;
      (c.historique ??= []).push([c.texte, true]); c.manuel = false;
    }
    c.texte = M.redecouper(etiquete(c.texte), parDiapo()); c.depart &&= M.redecouper(c.depart, parDiapo());
    garderChant(c);
  }
  $("editeur").value = etat.chants[etat.courant]?.texte ?? "";
  apercu();
}

// ---------- modèle ProPresenter (gardé dans ce navigateur, par utilisateur) ----------
const deB64 = (s) => atob(s);
function afficherModele() {
  const modele = etat.modeles.map(deB64).find(M.estModele);
  forme = modele ? M.miseEnForme(modele) : M.MISE_EN_FORME;
  $("etat-modele").textContent = etat.modeles.length ? etat.pretePar ? `Modèle de ${etat.pretePar} (choisissez le vôtre pour changer)` : `Modèle prêt (${etat.modeles.length} fichier${etat.modeles.length > 1 ? "s" : ""})` : "Aucun modèle : choisissez un de vos chants .probundle";
}
async function choisirModeles(fichiers) {
  const pros = [], mem = memoire(), avant = mem.length;
  for (const f of fichiers) {
    try {
      if (/\.json$/i.test(f.name)) { // ia_memoire.json de l'appli : reste dans ce navigateur
        const lu = JSON.parse(await f.text());
        if (!Array.isArray(lu) || !lu.every((m) => typeof m?.texte === "string" && ["Couplet", "Refrain", "Pré-refrain", "Pont"].includes(m.sorte))) throw new Error("ce n'est pas une mémoire de chants.");
        const connus = new Set(mem.map((m) => m.texte));
        for (const { texte, sorte } of lu) if (!connus.has(texte)) { mem.push({ texte, sorte }); connus.add(texte); }
        continue;
      }
      for (const [nom, o] of Object.entries(await M.lireBundle(new Uint8Array(await f.arrayBuffer()))))
        if (nom.endsWith(".pro")) pros.push(M.versBinaire(o));
    } catch (e) { return info(`${f.name} : ${e.message}`, true); }
  }
  for (const p of pros) M.apprendre(mem, M.lireChant(p).map(([g, d]) => [g, d.join("\n")]));
  if (mem.length > avant) ecrire("ia_memoire", mem);
  const appris = mem.length > avant ? ` ${mem.length - avant} parties de chants apprises : rouvrez vos PDF pour en profiter.` : "";
  if (!pros.length) return info(appris.trim() || "Rien de nouveau à apprendre dans ce fichier.");
  if (!pros.some(M.estModele)) return info("Aucun de ces fichiers ne peut servir de modèle (il faut un chant ProPresenter avec du texte).", true);
  etat.modeles = pros.map((p) => btoa(p)); etat.pretePar = "";
  const garde = ecrire("modeles", etat.modeles);
  afficherModele();
  $("taille").value = forme.taille; garder(); apercu();
  if (garde) info("Modèle enregistré : vos chants auront la même mise en forme." + appris);
}

function creerFichier(c) { // chant -> .probundle téléchargé et noté dans la bibliothèque ; les étiquettes corrigées sont apprises
  const pros = etat.modeles.map(deB64), modele = pros.find(M.estModele), texte = etiquete(c.texte);
  if (!modele) throw new Error("Choisissez d'abord votre modèle ProPresenter (bouton en haut à droite) : un de vos chants .probundle.");
  const sections = sectionsDe(texte, c.manuel).map(([e, d]) => [e || "Verse 1", d]);
  telecharger(M.ecrireBundle(c.nom, M.creerPro(modele, c.nom, sections, M.couleursGroupes(pros), taille())), `${c.nom}.probundle`);
  if (c.depart === null ? c.manuel : c.texte !== c.depart) ecrire("ia_memoire", M.apprendre(memoire(), M.lireStructure(texte).map(([e, d]) => [e, d.join("\n")])));
  c.exporte = true; garderChant(c);
  noter(c.source || c.nom, `${c.nom}.probundle`, "chant → ProPresenter", { nom: c.nom, source: c.source, texte: c.texte, manuel: c.manuel });
}

function telecharger(blob, nom) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nom;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function noter(source, cree, conversion, chant) { // chant : de quoi le rouvrir, gardé pour les 100 derniers
  const b = [{ date: new Date().toLocaleString("fr-FR"), source, cree, conversion, chant }, ...lire("biblio", [])].slice(0, 500);
  ecrire("biblio", b.map((x, i) => (i < 100 ? x : { ...x, chant: undefined })));
}

function exporter() {
  apercu();
  const c = etat.chants[etat.courant];
  if (!c?.texte.trim()) return info("Rien à exporter : ouvrez d'abord un chant.", true);
  try {
    creerFichier(c);
    const change = c.source && c.depart && M.mots(c.texte).join(" ") !== M.mots(c.depart).join(" ");
    info(`« ${c.nom}.probundle » téléchargé${change ? " (paroles modifiées par rapport au fichier d'origine)" : ""}. Double-cliquez dessus sur le Mac : ProPresenter l'importe.`);
  } catch (e) { info(e.message, true); }
}

async function exporterTous() {
  apercu();
  if (!etat.chants.length) return info("Ouvrez d'abord un ou plusieurs chants (vous pouvez en sélectionner plusieurs d'un coup).", true);
  let faits = 0; const erreurs = [], u = moi;
  for (const c of [...etat.chants]) {
    if (moi !== u) return; // profil changé entre-temps
    try { creerFichier(c); faits++; await new Promise((r) => setTimeout(r, 400)); }
    catch (e) { erreurs.push(`${c.nom} : ${e.message}`); }
  }
  apercu(); // remet la taille du chant affiché
  info(`${faits} chant(s) téléchargé(s).` + (erreurs.length ? " Échecs : " + erreurs.join(" ; ") : ""), !!erreurs.length);
}

// ---------- Convertir ----------
const conv = { fichier: null, info: null, texte: "" };
const echapper = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function choisirConversion(f) {
  if (!f) return;
  conv.fichier = f; conv.info = null; conv.texte = ""; conv.lignes = null;
  $("conv-nom").textContent = f.name;
  attente(`Analyse de « ${f.name} »…`);
  try {
    if (/\.pptx$/i.test(f.name)) {
      const r = await M.lirePptx(new Uint8Array(await f.arrayBuffer()));
      conv.info = r.info; conv.texte = r.texte;
    } else {
      const doc = await ouvrirPdf(f);
      const pages = []; conv.lignes = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const t = await lignesPage(await doc.getPage(p));
        conv.lignes.push(...t, ""); pages.push(t.filter(Boolean).join("\n"));
      }
      conv.info = { diapos: doc.numPages, pdf: true };
      conv.texte = pages.map((t, i) => t && `[Diapo ${i + 1}]\n${t}`).filter(Boolean).join("\n\n") + "\n";
    }
    const i = conv.info, lignes = [`<strong>${i.diapos}</strong> ${i.pdf ? "page(s)" : "diapo(s)"}${i.format ? " · " + i.format : ""}`];
    if (!i.pdf) lignes.push(`${i.images} image(s) · ${i.videos} vidéo(s) · ${i.animations} diapo(s) animée(s) · ${i.transitions} transition(s)`);
    const avert = M.risques(i, "texte");
    $("conv-analyse").innerHTML = lignes.join("<br>") + (avert.length ? "<ul>" + avert.map((a) => `<li>${echapper(a)}</li>`).join("") + "</ul>" : "");
    $("conv-analyse").hidden = false; $("conv-cibles").hidden = false;
    $("conv-cibles").querySelector('[data-cible="images"]').hidden = !i.pdf;
    info(i.pdf ? "PDF : chaque page peut devenir une image pour ProPresenter, ou son texte être repris."
      : "PowerPoint : le texte peut être repris (les images d'un .pptx demandent l'appli Windows).", false, "conv-info");
  } catch (e) { info(`${f.name} : ${e.message}`, true, "conv-info"); }
  attente(null);
}

async function convertir(cible) {
  const f = conv.fichier, base = f.name.replace(/\.[^.]+$/, "");
  if (cible !== "chants" && !confirm(["Avant de convertir :", ...M.risques(conv.info, cible)].join("\n• ") + "\n\nContinuer ?")) return;
  try {
    if (cible === "images") {
      const doc = await ouvrirPdf(f), fichiers = [];
      for (let p = 1; p <= doc.numPages; p++) {
        attente(`Image ${p}/${doc.numPages}…`);
        const page = await doc.getPage(p), vue = page.getViewport({ scale: 1920 / page.getViewport({ scale: 1 }).width }), c = document.createElement("canvas");
        c.width = Math.round(vue.width); c.height = Math.round(vue.height);
        await page.render({ canvasContext: c.getContext("2d"), viewport: vue }).promise;
        const png = await new Promise((r) => c.toBlob(r, "image/png"));
        fichiers.push([`${base}/${base} ${String(p).padStart(3, "0")}.png`, new Uint8Array(await png.arrayBuffer())]);
      }
      telecharger(M.ecrireZip(fichiers), `${base} (images).zip`);
      noter(f.name, `${base} (images).zip`, "→ ProPresenter (images)");
      info("Images téléchargées (zip). Dans ProPresenter : décompressez, puis glissez le dossier d'images dans une présentation.", false, "conv-info");
    } else if (cible === "texte") {
      telecharger(new Blob([M.texteProPresenter(conv.texte)], { type: "text/plain;charset=utf-8" }), `${base}.txt`);
      noter(f.name, `${base}.txt`, "→ ProPresenter (texte)");
      info("Texte téléchargé. Dans ProPresenter : Fichier › Importer › Fichier.", false, "conv-info");
    } else {
      if (!conv.texte.trim()) throw new Error("Aucun texte dans ce fichier (images ou scan). Un PDF scanné s'ouvre depuis la page Chants.");
      ajouterChant({ nom: base, source: f.name, texte: conv.lignes ? M.structurer(conv.lignes, parDiapo(), memoire())
        : M.etiqueterDiapos(M.lireStructure(conv.texte).map(([, d]) => d.join("\n")), memoire()) });
      allerA("chants");
    }
  } catch (e) { info(e.message, true, "conv-info"); }
  attente(null);
}

// ---------- Bibliothèque ----------
let montres = []; // lignes affichées, dans l'ordre
function afficherBiblio() {
  const q = $("biblio-recherche").value.toLowerCase();
  montres = lire("biblio", []).filter((b) => !q || [b.date, b.source, b.cree, b.conversion, b.chant?.texte].join(" ").toLowerCase().includes(q));
  $("biblio-liste").innerHTML = montres.length ? montres.map((b, i) => `<tr><td>${echapper(b.date)}</td><td>${echapper(b.source)}</td><td>${echapper(b.cree)}</td><td>${echapper(b.conversion)}</td><td>${b.chant ? `<button data-rouvrir="${i}">Rouvrir</button>` : ""}</td></tr>`).join("")
    : `<tr><td colspan="5" class="doux">${q ? "Aucun résultat." : "Rien pour l'instant."}</td></tr>`;
}
function rouvrir(i) {
  const { chant } = montres[i], deja = etat.chants.findIndex((c) => c.nom === chant.nom && c.texte === chant.texte);
  if (deja < 0) ajouterChant({ ...chant, exporte: true }); else { $("choix").selectedIndex = deja; changerChant(); }
  allerA("chants");
}

// ---------- Signaler un problème (liste commune à tous les profils de cet appareil) ----------
const problemes = () => JSON.parse(localStorage.getItem("problemes") || "[]");
function afficherProblemes() {
  const l = problemes();
  $("pb-liste").innerHTML = l.length ? l.map((p) => `<tr><td>${echapper(p.date)}</td><td>${echapper(p.par)}</td><td style="white-space:pre-wrap">${echapper(p.texte)}</td></tr>`).join("")
    : `<tr><td colspan="3" class="doux">Aucun problème noté.</td></tr>`;
}
function noterProbleme(envoyer) {
  const texte = $("pb-texte").value.trim();
  if (!texte) return info("Écrivez d'abord le problème.", true, "pb-info");
  localStorage.setItem("problemes", JSON.stringify([{ date: new Date().toLocaleString("fr-FR"), par: moi.nom, texte }, ...problemes()].slice(0, 200)));
  $("pb-texte").value = ""; afficherProblemes();
  if (envoyer) { // ticket GitHub pré-rempli sur le dépôt de l'appli (compte GitHub demandé)
    const corps = `${texte}\n\n— ${moi.nom} · ${VERSION} · ${navigator.userAgent}`;
    open(`https://github.com/dave342-cci/presentations-web/issues/new?title=${encodeURIComponent("Problème : " + texte.slice(0, 60))}&body=${encodeURIComponent(corps)}`, "_blank");
    info("Une page GitHub s'est ouverte : cliquez sur « Submit new issue » pour l'envoyer à David. Le problème est aussi noté ci-dessous.", false, "pb-info");
  } else info("Problème noté sur cet appareil.", false, "pb-info");
}

// ---------- démarrage ----------
await verifierCredits();
const garder = () => ecrire("reglages", { parDiapo: parDiapo(), taille: tailleChoisie(), maj: $("maj").checked, sansMaj: $("sans-maj").checked, ortho: $("ortho").checked });
montrerQui();
const connu = UTILISATEURS.find((u) => u.nom === sessionStorage.getItem("profil"));
if (connu) choisirUtilisateur(connu); // page rechargée
$("profil").addEventListener("click", montrerQui);
document.querySelectorAll(".onglet").forEach((b) => b.addEventListener("click", () => allerA(b.dataset.page)));
$("ouvrir").addEventListener("change", (e) => { ouvrir(e.target.files); e.target.value = ""; });
$("choisir-modele").addEventListener("change", (e) => { choisirModeles(e.target.files); e.target.value = ""; });
$("choix").addEventListener("change", changerChant);
$("renommer").addEventListener("click", renommer);
$("fermer").addEventListener("click", fermer);
$("editeur").addEventListener("input", apercuPlusTard);
$("editeur").addEventListener("paste", coller);
$("editeur").addEventListener("change", completerEditeur);
$("par-diapo").addEventListener("change", () => { garder(); redecouper(); });
$("taille").addEventListener("change", () => { $("taille").value = tailleChoisie(); garder(); apercu(); });
$("maj").addEventListener("change", () => { garder(); apercu(); });
for (const id of ["sans-maj", "ortho"]) $(id).addEventListener("change", () => { garder(); if ($(id).checked) relireTout(); else info("Les prochains chants ne seront pas changés. « ↶ Annuler » remet le texte d'avant dans celui-ci."); });
$("defaire").addEventListener("click", defaire);
$("sel-type").addEventListener("change", (e) => changerTypes(selection, e.target.value));
$("sel-partie").addEventListener("click", etendreSelection);
$("sel-dupliquer").addEventListener("click", dupliquerSelection);
$("sel-supprimer").addEventListener("click", supprimerSelection);
$("sel-vider").addEventListener("click", viderSelection);
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("ed").open && selection.size) viderSelection(); });
$("ed-texte").addEventListener("input", apercuDiapo);
$("ed").addEventListener("click", (e) => { if (e.target === $("ed")) $("ed").close(); }); // clic à côté = fermer sans enregistrer
document.querySelectorAll("#ed [data-action]").forEach((b) => b.addEventListener("click", () => b.dataset.action === "fermer" ? $("ed").close() : appliquerDiapo(b.dataset.action)));
$("exporter").addEventListener("click", exporter);
$("exporter-tous").addEventListener("click", exporterTous);
$("conv-fichier").addEventListener("change", (e) => { choisirConversion(e.target.files[0]); e.target.value = ""; });
$("conv-cibles").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => convertir(b.dataset.cible)));
$("pb-envoyer").addEventListener("click", () => noterProbleme(true));
$("pb-garder").addEventListener("click", () => noterProbleme(false));
$("biblio-recherche").addEventListener("input", afficherBiblio);
$("biblio-liste").addEventListener("click", (e) => e.target.dataset.rouvrir && rouvrir(+e.target.dataset.rouvrir));
$("biblio-vider").addEventListener("click", () => { if (confirm(`Effacer l'historique de ${moi.nom} ? Ces chants ne pourront plus être rouverts d'ici (vos fichiers ProPresenter ne bougent pas).`)) { ecrire("biblio", []); afficherBiblio(); } });
addEventListener("dragover", (e) => { e.preventDefault(); document.body.classList.add("depot"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("depot"); });
addEventListener("drop", (e) => {
  e.preventDefault(); document.body.classList.remove("depot");
  if (!moi) return;
  const f = [...e.dataTransfer.files];
  const modeles = f.filter((x) => /\.(probundle|json)$/i.test(x.name));
  if (modeles.length) choisirModeles(modeles);
  if (!$("page-convertir").hidden && f[0] && !/\.docx$/i.test(f[0].name)) return choisirConversion(f[0]);
  allerA("chants");
  ouvrir(f);
});

// ---------- nouvelle version du site : chargée toute seule tant que rien n'est commencé, sinon un bouton la propose ----------
let regarde = 0;
async function chercherVersion() {
  if (document.hidden || Date.now() - regarde < 300000) return;
  regarde = Date.now();
  const page = await fetch(location.pathname, { cache: "reload" }).then((r) => r.text(), () => ""); // hors ligne : rien
  const v = page.match(/app\.js\?v=([\d.]+)/)?.[1];
  if (!v || VERSION.endsWith(" " + v)) return;
  if (moi || sessionStorage.getItem("maj") === v) { $("nouvelle").hidden = false; return; }
  sessionStorage.setItem("maj", v); location.reload();
}
$("nouvelle").addEventListener("click", () => { relever(); location.reload(); });
addEventListener("pagehide", () => moi && relever());
document.addEventListener("visibilitychange", chercherVersion);
chercherVersion();

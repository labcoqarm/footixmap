/* FootixMap : carte des matchs de football (Ligue 1 à National 2) */

let map, stades, chart, lienPlusProche;
let marqueursStade = {};
let matchs = [];
let affiches = [];
let regions = [];
let centreTampon = null;
let cercleTampon = null;
let selectionCarte = false;

const $ = id => document.getElementById(id);

function info(html) {
  $("distance-info").innerHTML = html;
}

// Chargement des données

function urlWfs(couche) {
  const params = new URLSearchParams({
    service: "WFS",
    version: "1.1.0",
    request: "GetFeature",
    typeName: CONFIG.workspace + ":" + couche,
    outputFormat: "application/json",
    srsName: "EPSG:4326"
  });
  return CONFIG.geoserverUrl + "/wfs?" + params;
}

function lireGeojson(url) {
  return fetch(url).then(r => {
    if (!r.ok) throw new Error("Lecture impossible : " + url + " (HTTP " + r.status + ")");
    return r.json();
  });
}

function chargerDonnees() {
  const geoserver = CONFIG.source === "geoserver";
  const urlMatchs = geoserver ? urlWfs(CONFIG.layerMatchs) : CONFIG.fichierMatchs;
  const urlRegions = geoserver ? urlWfs(CONFIG.layerRegions) : CONFIG.fichierRegions;
  return Promise.all([lireGeojson(urlMatchs), lireGeojson(urlRegions)]);
}

function preparerMatchs(geojson) {
  return geojson.features.map(f => {
    const p = f.properties;
    return {
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      categorie: p.categorie,
      journee: p.journee,
      date: p.date,
      heure: p.heure,
      butsDom: p.butsDom,
      butsExt: p.butsExt,
      arrete: p.arrete,
      terrainFFF: p.terrainFFF,
      villeFFF: p.villeFFF,
      homeTeam: p.homeTeam,
      awayTeam: p.awayTeam,
      location: p.location,
      ville: p.ville,
      region: ""
    };
  });
}

// La région de chaque match est calculée une seule fois au chargement
function affecterRegions() {
  matchs.forEach(m => {
    const pt = turf.point([m.lon, m.lat]);
    const r = regions.find(f => turf.booleanPointInPolygon(pt, f));
    m.region = r ? r.properties.nom : "Hors régions françaises";
  });
}

// Carte

function initialiser() {
  map = L.map("mymap", { zoomSnap: 0.25 }).setView(CONFIG.centre, CONFIG.zoom);

  const planIgn = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}";
  const attenue = L.tileLayer(planIgn, {
    maxZoom: 19,
    className: "tuiles-attenuees",
    attribution: "&copy; IGN Géoplateforme"
  }).addTo(map);
  const plan = L.tileLayer(planIgn, { maxZoom: 19, attribution: "&copy; IGN Géoplateforme" });
  const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; contributeurs OpenStreetMap"
  });
  const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 19,
    attribution: "&copy; Esri"
  });
  L.control.layers({ "Plan IGN atténué": attenue, "Plan IGN": plan, "OpenStreetMap": osm, "Satellite": satellite }, {}, { position: "topright" }).addTo(map);

  // un rond par stade plutôt qu'un rond par match regroupé en grappes : 98 stades tiennent sur la carte sans se masquer
  stades = L.featureGroup().addTo(map);
  ajouterLegende();

  map.on("click", e => {
    if (selectionCarte) {
      selectionCarte = false;
      $("mymap").classList.remove("viseur");
      definirCentre(e.latlng.lat, e.latlng.lng);
    } else {
      matchLePlusProche(e.latlng.lat, e.latlng.lng);
    }
  });

  // les filtres s'appliquent dès qu'on les change
  ["dateDebut", "dateFin", "categorie", "homeTeam", "awayTeam", "region"].forEach(id => $(id).onchange = afficherMatchs);
  $("btnReset").onclick = reinitialiser;
  $("btnHasard").onclick = matchAuHasard;
  $("btnExport").onclick = exporterCSV;
  $("btnCarte").onclick = activerSelectionCarte;
  $("btnTampon").onclick = tracerTampon;
  $("btnEffacerTampon").onclick = effacerTampon;
  ["statsTeam", "statsRegion", "statsCategorie"].forEach(id => $(id).onchange = majStats);
  initAutocompletion();

  chargerDonnees().then(([geoMatchs, geoRegions]) => {
    regions = geoRegions.features;
    L.geoJSON(geoRegions, { style: { color: "#6b7178", weight: 0.8, fill: false, dashArray: "3,3" }, interactive: false }).addTo(map);
    matchs = preparerMatchs(geoMatchs);
    affecterRegions();
    remplirListes();
    afficherMatchs();
    info("Cliquez sur un stade pour voir ses matchs, ou ailleurs sur la carte pour trouver le stade le plus proche.");
  }).catch(err => {
    info('<span class="erreur">' + err.message + "</span>");
    throw err;
  });
}

function ajouterLegende() {
  const legende = L.control({ position: "bottomright" });
  legende.onAdd = () => {
    const div = L.DomUtil.create("div", "legende");
    div.innerHTML = "<b>Plus haute division jouée</b>" + Object.entries(CONFIG.couleurs).map(([niv, coul]) => '<i style="background:' + coul + '"></i>' + niv).join("<br>") + "<small>Taille du rond : nombre de matchs<br>affichés dans le stade</small>";
    return div;
  };
  legende.addTo(map);
}

function remplirListes() {
  const tri = arr => [...new Set(arr)].sort((a, b) => a.localeCompare(b, "fr"));
  const cats = Object.keys(CONFIG.niveaux).filter(c => matchs.some(m => m.categorie === c));
  const noms = tri(regions.map(r => r.properties.nom));
  remplir("categorie", cats);
  remplir("statsCategorie", cats);
  remplir("region", noms);
  remplir("statsRegion", noms);
  remplir("homeTeam", tri(matchs.map(m => m.homeTeam)));
  remplir("awayTeam", tri(matchs.map(m => m.awayTeam)));
  remplir("statsTeam", tri(matchs.flatMap(m => [m.homeTeam, m.awayTeam])));
}

function remplir(id, valeurs) {
  valeurs.forEach(v => $(id).appendChild(new Option(v, v)));
}

function dateFr(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function score(m) {
  if (m.butsDom === null || m.butsDom === undefined) return "score non communiqué";
  return m.butsDom + " - " + m.butsExt + (m.arrete ? " (match arrêté)" : "");
}

// Compare deux noms de commune sans accents, casse ni tirets (« Paris 13e » et « PARIS » sont la même ville)
function memeVille(a, b) {
  const norm = v => (v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bst\b/g, "saint").replace(/[^a-z]/g, "");
  const x = norm(a);
  const y = norm(b);
  return x.startsWith(y) || y.startsWith(x);
}

function popup(m) {
  const lignes = [
    "<b>" + m.homeTeam + " " + score(m) + " " + m.awayTeam + "</b>",
    dateFr(m.date) + " à " + m.heure,
    m.categorie + ", journée " + m.journee,
    m.location + " (" + m.ville + ")"
  ];
  if (m.villeFFF && !memeVille(m.ville, m.villeFFF)) lignes.push("<i>Joué selon la FFF à : " + m.terrainFFF + ", " + m.villeFFF + "</i>");
  return lignes.join("<br>");
}

// Stades

const ORDRE_NIVEAUX = Object.keys(CONFIG.couleurs);

function cleStade(m) {
  return m.location + "|" + m.ville;
}

function ficheStade(liste, choisi) {
  const clubs = [...new Set(liste.map(m => m.homeTeam))].join(", ");
  const lignes = liste
    .slice()
    .sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure))
    .map(m => {
      const jour = new Date(m.date + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
      const classe = m === choisi ? ' class="choisi"' : "";
      return "<li" + classe + "><span>" + jour + ", " + m.heure + "</span><div>" + m.homeTeam + " " + score(m) + " " + m.awayTeam + "<br><span>" + m.categorie + ", journée " + m.journee + "</span></div></li>";
    });
  return '<div class="fiche-stade"><h3>' + liste[0].location + "</h3><p>" + liste[0].ville + ", " + clubs + ". " + liste.length + " match" + (liste.length > 1 ? "s" : "") + ".</p><ol>" + lignes.join("") + "</ol></div>";
}

function dessinerStades() {
  stades.clearLayers();
  marqueursStade = {};
  const parStade = {};
  affiches.forEach(m => (parStade[cleStade(m)] = parStade[cleStade(m)] || []).push(m));
  // les petits stades par-dessus les grands, pour qu'on puisse cliquer sur tous
  Object.values(parStade)
    .sort((a, b) => b.length - a.length)
    .forEach(liste => {
      const niveau = ORDRE_NIVEAUX.find(n => liste.some(m => CONFIG.niveaux[m.categorie] === n));
      const marqueur = L.circleMarker([liste[0].lat, liste[0].lon], {
        radius: 3 + 1.6 * Math.sqrt(liste.length),
        fillColor: CONFIG.couleurs[niveau],
        fillOpacity: 0.95,
        color: "#ffffff",
        weight: 1.5
      });
      marqueur.bindPopup(() => ficheStade(liste, marqueur.choisi), { maxWidth: 330 });
      marqueur.bindTooltip(liste[0].location + " (" + liste.length + ")", { direction: "top", offset: [0, -4] });
      marqueur.on("popupclose", () => (marqueur.choisi = null));
      // le match tiré au sort est surligné et amené dans la partie visible de la liste
      marqueur.on("popupopen", e => {
        const ligne = e.popup.getElement().querySelector("li.choisi");
        if (ligne) ligne.scrollIntoView({ block: "center" });
      });
      marqueur.addTo(stades);
      liste.forEach(m => (marqueursStade[cleStade(m)] = marqueur));
    });
}

// Filtres

function dansTampon(m) {
  if (!cercleTampon) return true;
  const rayon = cercleTampon.getRadius() / 1000;
  return turf.distance([centreTampon.lng, centreTampon.lat], [m.lon, m.lat], { units: "kilometers" }) <= rayon;
}

function afficherMatchs() {
  const d1 = $("dateDebut").value;
  const d2 = $("dateFin").value;
  const cat = $("categorie").value;
  const dom = $("homeTeam").value;
  const ext = $("awayTeam").value;
  const reg = $("region").value;

  affiches = matchs.filter(m => {
    if (d1 && m.date < d1) return false;
    if (d2 && m.date > d2) return false;
    if (cat && m.categorie !== cat) return false;
    if (dom && m.homeTeam !== dom) return false;
    if (ext && m.awayTeam !== ext) return false;
    if (reg && m.region !== reg) return false;
    return dansTampon(m);
  });

  dessinerStades();

  if (cercleTampon) {
    map.fitBounds(cercleTampon.getBounds());
  } else if (affiches.length) {
    map.fitBounds(stades.getBounds().pad(0.08));
  }
  majStats();
  return affiches.length;
}

function reinitialiser() {
  ["dateDebut", "dateFin", "categorie", "homeTeam", "awayTeam", "region"].forEach(id => $(id).value = "");
  effacerTampon();
}

// Rayon autour d'une adresse ou d'un point cliqué

function definirCentre(lat, lon) {
  if (centreTampon) map.removeLayer(centreTampon.marqueur);
  centreTampon = L.latLng(lat, lon);
  centreTampon.marqueur = L.marker(centreTampon).addTo(map);
  info("Point choisi. Réglez le rayon puis cliquez sur « Chercher ».");
}

function activerSelectionCarte() {
  selectionCarte = true;
  $("mymap").classList.add("viseur");
  info("Cliquez sur la carte pour placer le centre du rayon.");
}

function tracerTampon() {
  if (!centreTampon) {
    info("Choisissez d'abord une adresse ou un point sur la carte.");
    return;
  }
  const km = parseFloat($("rayonKm").value);
  if (!(km > 0)) {
    info("Le rayon doit être un nombre de kilomètres positif.");
    return;
  }
  if (cercleTampon) map.removeLayer(cercleTampon);
  cercleTampon = L.circle(centreTampon, { radius: km * 1000, color: "#1f2328", weight: 1.5, dashArray: "5,4", fillColor: "#1f2328", fillOpacity: 0.04 }).addTo(map);
  $("btnEffacerTampon").hidden = false;
  const n = afficherMatchs();
  info(n + " match(s) à moins de " + km + " km avec les filtres actuels.");
}

function effacerTampon() {
  if (cercleTampon) map.removeLayer(cercleTampon);
  if (centreTampon) map.removeLayer(centreTampon.marqueur);
  cercleTampon = null;
  centreTampon = null;
  $("btnEffacerTampon").hidden = true;
  afficherMatchs();
}

function matchLePlusProche(lat, lon) {
  if (!affiches.length) return;
  let proche = null;
  let dmin = Infinity;
  affiches.forEach(m => {
    const d = turf.distance([lon, lat], [m.lon, m.lat], { units: "kilometers" });
    if (d < dmin) {
      dmin = d;
      proche = m;
    }
  });
  if (lienPlusProche) map.removeLayer(lienPlusProche);
  lienPlusProche = L.polyline([[lat, lon], [proche.lat, proche.lon]], { color: "#1f2328", weight: 1.5, dashArray: "4,4" }).addTo(map);
  info("Stade le plus proche : " + proche.location + " (" + proche.ville + "), à " + dmin.toFixed(1).replace(".", ",") + " km à vol d'oiseau");
  marqueursStade[cleStade(proche)].openPopup();
}

// Statistiques

function majStats() {
  const team = $("statsTeam").value;
  const reg = $("statsRegion").value;
  const cat = $("statsCategorie").value;

  const sel = affiches.filter(m => {
    if (team && m.homeTeam !== team && m.awayTeam !== team) return false;
    if (reg && m.region !== reg) return false;
    if (cat && m.categorie !== cat) return false;
    return true;
  });

  const joues = sel.filter(m => m.butsDom !== null && m.butsDom !== undefined);
  const buts = joues.reduce((t, m) => t + m.butsDom + m.butsExt, 0);
  $("nbMatchs").textContent = sel.length;
  $("nbStades").textContent = new Set(sel.map(m => m.location + "|" + m.ville)).size;
  $("nbButs").textContent = joues.length ? (buts / joues.length).toFixed(2).replace(".", ",") : "-";
  $("ligneBilan").style.display = team ? "block" : "none";
  if (team) {
    let v = 0, n = 0, d = 0, bp = 0, bc = 0;
    joues.forEach(m => {
      const pour = m.homeTeam === team ? m.butsDom : m.butsExt;
      const contre = m.homeTeam === team ? m.butsExt : m.butsDom;
      bp += pour;
      bc += contre;
      if (pour > contre) v++;
      else if (pour === contre) n++;
      else d++;
    });
    $("bilan").textContent = v + " victoires, " + n + " nuls, " + d + " défaites ; " + bp + " buts marqués, " + bc + " encaissés";
  }

  // Nombre de matchs par mois, empilé par niveau, avec les couleurs de la carte
  const mois = [...new Set(sel.map(m => m.date.slice(0, 7)))].sort();
  const niveaux = ORDRE_NIVEAUX.filter(n => sel.some(m => CONFIG.niveaux[m.categorie] === n));
  const series = niveaux.map(n => ({
    label: n,
    backgroundColor: CONFIG.couleurs[n],
    borderColor: "#ffffff",
    borderWidth: { top: 1 },
    data: mois.map(mm => sel.filter(m => CONFIG.niveaux[m.categorie] === n && m.date.startsWith(mm)).length)
  }));
  const etiquettes = mois.map(mm => new Date(mm + "-15").toLocaleDateString("fr-FR", { month: "short" }));

  if (chart) chart.destroy();
  Chart.defaults.font.family = "Arial, Helvetica, sans-serif";
  Chart.defaults.color = "#59606a";
  chart = new Chart($("statsChart"), {
    type: "bar",
    data: { labels: etiquettes, datasets: series },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        title: { display: true, text: "Matchs par mois", align: "start", color: "#1f2328", font: { weight: "bold", size: 13 } },
        legend: { display: false }
      },
      scales: {
        x: { stacked: true, grid: { display: false } },
        y: { stacked: true, ticks: { precision: 0 }, grid: { color: "#eceef0" }, border: { display: false } }
      }
    }
  });
}

// Actions

function exporterCSV() {
  if (!affiches.length) {
    info("Aucun match à exporter.");
    return;
  }
  const champs = ["date", "heure", "categorie", "journee", "homeTeam", "awayTeam", "butsDom", "butsExt", "location", "ville", "region", "lat", "lon"];
  const lignes = affiches.map(m => champs.map(c => String(m[c] ?? "").replace(/;/g, ",")).join(";"));
  const csv = "﻿" + [champs.join(";"), ...lignes].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "footixmap_matchs.csv";
  a.click();
}

function matchAuHasard() {
  if (!affiches.length) {
    info("Aucun match avec ces filtres.");
    return;
  }
  const m = affiches[Math.floor(Math.random() * affiches.length)];
  const marqueur = marqueursStade[cleStade(m)];
  marqueur.choisi = m;
  map.setView(marqueur.getLatLng(), Math.max(map.getZoom(), 9));
  marqueur.openPopup();
  info("Match tiré au sort : " + m.homeTeam + " " + score(m) + " " + m.awayTeam + ", " + dateFr(m.date));
}

// Autocomplétion d'adresse avec la Base Adresse Nationale (géocodage de la Géoplateforme, qui remplace api-adresse.data.gouv.fr)

function initAutocompletion() {
  const champ = $("adresseTampon");
  const liste = $("adresse-suggestions");
  let minuteur;

  champ.addEventListener("input", () => {
    clearTimeout(minuteur);
    const q = champ.value.trim();
    if (q.length < 3) {
      liste.style.display = "none";
      return;
    }
    minuteur = setTimeout(() => chercherAdresses(q), 300);
  });

  document.addEventListener("click", e => {
    if (!champ.contains(e.target) && !liste.contains(e.target)) liste.style.display = "none";
  });
}

function chercherAdresses(q) {
  const liste = $("adresse-suggestions");
  fetch("https://data.geopf.fr/geocodage/search?q=" + encodeURIComponent(q) + "&limit=5")
    .then(r => r.json())
    .then(data => {
      liste.innerHTML = "";
      data.features.forEach(f => {
        const div = document.createElement("div");
        div.className = "suggestion";
        div.textContent = f.properties.label;
        div.onclick = () => {
          $("adresseTampon").value = f.properties.label;
          liste.style.display = "none";
          const [lon, lat] = f.geometry.coordinates;
          map.setView([lat, lon], 11);
          definirCentre(lat, lon);
        };
        liste.appendChild(div);
      });
      liste.style.display = data.features.length ? "block" : "none";
    });
}

document.addEventListener("DOMContentLoaded", initialiser);

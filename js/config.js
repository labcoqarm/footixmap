/* FootixMap : paramètres de l'application */

const CONFIG = {
  // "fichier" lit les GeoJSON du dossier data/ (GitHub Pages)
  // "geoserver" interroge le WFS d'un GeoServer local (architecture 3-tiers d'origine)
  source: "fichier",

  fichierMatchs: "data/matchs.geojson",
  fichierRegions: "data/regions.geojson",

  geoserverUrl: "http://localhost:8080/geoserver",
  workspace: "footix",
  layerMatchs: "matchs",
  layerRegions: "regions",

  // une teinte par niveau, du plus foncé (Ligue 1) au plus clair (National 2) : l'ordre des divisions se lit dans la couleur
  niveaux: {
    "Ligue 1": "Ligue 1",
    "Ligue 2": "Ligue 2",
    "National 1": "National 1",
    "National 2A": "National 2",
    "National 2B": "National 2",
    "National 2C": "National 2"
  },
  couleurs: {
    "Ligue 1": "#14324f",
    "Ligue 2": "#2f6d9e",
    "National 1": "#6fa3c8",
    "National 2": "#b9d3e6"
  },

  centre: [46.6, 2.5],
  zoom: 6
};

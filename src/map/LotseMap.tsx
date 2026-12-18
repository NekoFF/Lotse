import { huellenEbene, type HuellenModus } from "../gebaeude/huellenEbene";
import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MlMap, type Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { DIENSTE } from "../config";
import type { LngLat } from "../data/praxen";
import { ortArt, symboleEinsetzen } from "./kartenSymbole";

const STIL = DIENSTE.kartenStil;
/** Ohne Startpunkt: Wetzlar (Schulort) */
const UEBERBLICK = { center: [8.5044, 50.5558] as LngLat, zoom: 13.6 };

const FARBE = {
  light: { accent: "#2f5bff", rand: "#1a36a8", casing: "#ffffff", rad: "#18a058", planb: "#8597e6", alt: "#a9b8f5" },
  dark: { accent: "#6f8cff", rand: "#24357d", casing: "#15161a", rad: "#3ccf82", planb: "#5a6db5", alt: "#3d4a80" },
};

export interface Pin {
  id: string;
  lngLat: LngLat;
  label: string;
  aktiv: boolean;
}

export interface Route {
  linie: LngLat[];
  planb: LngLat[] | null;
  modus: "fuss" | "rad" | "auto";
  /** weitere echte Routen, blass gezeichnet */
  alternativen?: LngLat[][];
  /** Bus & Bahn: Abschnitte (Fußwege gepunktet, Fahrten durchgezogen) */
  abschnitte?: { line: LngLat[]; art: "fuss" | "oepnv" }[];
}

export interface Abstand { top: number; right: number; bottom: number; left: number }

interface Props {
  theme: "light" | "dark";
  start: LngLat | null;
  pins: Pin[];
  route: Route | null;
  /** Punkte, die sichtbar sein sollen; neu eingepasst, wenn sich rahmenSchluessel ändert */
  rahmen: LngLat[];
  rahmenSchluessel: string;
  abstand: Abstand;
  onPin?: (id: string) => void;
  onPinHover?: (id: string | null) => void;
  /** 3D-Gebäude und geneigte Ansicht */
  dreiD?: boolean;
  /** Tipp auf einen Kartenpunkt (Haltestelle, Praxis, Laden …) aus OpenStreetMap */
  /** Tipp irgendwo auf die Karte; poi = getroffenes Kartensymbol (Name/Art aus OpenStreetMap) */
  onKarteTipp?: (lngLat: LngLat, poi: { name: string; art: string } | null) => void;
  /** Kartenmitte nach jeder Bewegung (für „in der Nähe“) */
  onMitte?: (lngLat: LngLat) => void;
  /** Klick auf eine leere Stelle */
  onLeer?: () => void;
  /** Treffpunkt: Wege mehrerer Personen (eigene Farbe), werden animiert abgefahren */
  gruppe?: { personId: string; name: string; farbe: string; line: LngLat[]; s: number }[] | null;
  /** Gebäude von innen in 3D (Hülle + Etage); peilung = Kamera-Richtung */
  innen3d?: { daten: GeoJSON.FeatureCollection; mitte: LngLat; peilung: number; /** Höhe der gewählten Etage (Oberkante Boden) in m */ boden: number; /** echte Hülle: geschlossen oder aufgeschnitten */ modus: HuellenModus } | null;
  /** Antippen in der 3D-Ansicht: Punkt auf dem Boden der gewählten Etage */
  onInnenTipp?: (lngLat: LngLat | null) => void;
}

/** Ebenen mit antippbaren Kartenpunkten (aus public/karte/stil-*.json) */
const ORT_EBENEN = ["lotse-poi-oepnv", "lotse-poi-medizin", "lotse-poi-orte"];
const LIZENZ_URL = `${import.meta.env.BASE_URL}karte/LIZENZ.txt`;

export function LotseMap({ theme, start, pins, route, rahmen, rahmenSchluessel, abstand, onPin, onPinHover, dreiD = false, onKarteTipp, onMitte, onLeer, gruppe, innen3d, onInnenTipp }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [bereit, setBereit] = useState(false);
  const [fehlt, setFehlt] = useState(false);
  const map = useRef<MlMap | null>(null);
  const markers = useRef(new Map<string, { m: Marker; el: HTMLButtonElement }>());
  const routeRef = useRef(route);
  const themeRef = useRef(theme);
  const meRef = useRef<Marker | null>(null);
  const startRef = useRef(start);
  startRef.current = start;
  const cb = useRef({ onPin, onPinHover, onKarteTipp, onMitte, onLeer, onInnenTipp });
  cb.current = { onPin, onPinHover, onKarteTipp, onMitte, onLeer, onInnenTipp };
  const innenRef = useRef(innen3d);
  innenRef.current = innen3d;
  const dreiDRef = useRef(dreiD);
  dreiDRef.current = dreiD;
  routeRef.current = route;
  themeRef.current = theme;

  // Karte einmal anlegen
  useEffect(() => {
    if (!box.current) return;
    let m: MlMap;
    try {
      m = new maplibregl.Map({
        container: box.current,
        style: STIL[themeRef.current],
        center: start ?? UEBERBLICK.center,
        zoom: start ? 14.2 : UEBERBLICK.zoom,
        // Bedingung von FOSSGIS: Link „Kartenfehler melden“; OSM-Quellenangabe kommt aus dem Kartenstil
        // Kartenstil nach BSD/CC BY: Herkunft und Lizenzen verlinkt
        attributionControl: {
          compact: true,
          customAttribution: [
            '<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">Kartenfehler melden</a>',
            `<a href="${LIZENZ_URL}" target="_blank" rel="noopener noreferrer">Kartenstil: OpenMapTiles, CARTO (CC BY)</a>`,
          ],
        },
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch {
      setFehlt(true);
      return;
    }
    const vorhandeneMarker = markers.current;
    m.touchZoomRotate.disableRotation();
    m.once("idle", () => setBereit(true));
    m.on("style.load", () => {
      symboleEinsetzen(m, themeRef.current);
      zeige3D(m, dreiDRef.current && !innenRef.current);
      zeichneRoute(m, routeRef.current, themeRef.current);
      innenZeichnen(m, innenRef.current?.daten ?? null);
      huelleSetzen(m, innenRef.current?.modus ?? "aus");
    });
    // falls ein Symbol vor dem Einsetzen gebraucht wird
    m.on("styleimagemissing", (e) => { if (e.id.startsWith("lotse-")) symboleEinsetzen(m, themeRef.current); });
    // Kartenpunkte antippen: Name und Art aus OpenStreetMap
    m.on("moveend", () => { const c = m.getCenter(); cb.current.onMitte?.([c.lng, c.lat]); });
    m.on("click", (e) => {
      if (innenRef.current) {
        // in der 3D-Schule: Strahl von der Kamera bis zur Bodenhöhe der Etage (die Hülle würde die Abfrage verdecken)
        cb.current.onInnenTipp?.(punktAufHoehe(m, e.point, innenRef.current.boden));
        return;
      }
      const ebenen = ORT_EBENEN.filter((id) => m.getLayer(id));
      const f = ebenen.length ? m.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ebenen })[0] : undefined;
      const p = f?.properties;
      const name = p ? String(p["name:de"] ?? p.name_de ?? p.name ?? "") : "";
      const poi = name ? { name, art: ortArt(String(p!.class ?? ""), String(p!.subclass ?? "")) } : null;
      const g = f?.geometry.type === "Point" ? (f.geometry.coordinates as LngLat) : null;
      // Wie Google Maps: ein Klick öffnet nur echte Kartensymbole; leere Stellen erst per Doppelklick / langem Drücken
      if (poi && g) cb.current.onKarteTipp?.([g[0], g[1]], poi);
      else cb.current.onLeer?.();
    });
    m.doubleClickZoom.disable();
    const punkt = (e: maplibregl.MapMouseEvent) => { e.preventDefault(); cb.current.onKarteTipp?.([e.lngLat.lng, e.lngLat.lat], null); };
    m.on("dblclick", punkt);
    m.on("contextmenu", punkt); // Rechtsklick bzw. langes Drücken am Telefon
    for (const id of ORT_EBENEN) {
      m.on("mouseenter", id, () => { m.getCanvas().style.cursor = "pointer"; });
      m.on("mouseleave", id, () => { m.getCanvas().style.cursor = ""; });
    }
    // OSMF-Richtlinie: beim Start sichtbar, darf nach 5 s einklappen (MapLibre klappt beim Verschieben ohnehin ein; „i“ öffnet wieder)
    m.once("load", () => window.setTimeout(() => box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"), 5000));

    const me = document.createElement("div");
    me.className = "me";
    me.setAttribute("aria-label", "Startpunkt");
    meRef.current = new maplibregl.Marker({ element: me }).setLngLat(start ?? UEBERBLICK.center);
    if (start) meRef.current.addTo(m);

    const zumStart = () => { const s = startRef.current; if (s) m.easeTo({ center: s, zoom: Math.max(m.getZoom(), 14.5), duration: 600 }); };
    const zoom = (e: Event) => m.easeTo({ zoom: m.getZoom() + (e as CustomEvent<number>).detail, duration: 300 });
    window.addEventListener("lotse:start", zumStart);
    window.addEventListener("lotse:zoom", zoom);

    map.current = m;
    // nur im Entwicklungsmodus: Karte in der Konsole prüfen (fehlt im fertigen Build)
    if (import.meta.env.DEV) (window as unknown as { __lotseKarte?: MlMap }).__lotseKarte = m;
    return () => {
      window.removeEventListener("lotse:start", zumStart);
      window.removeEventListener("lotse:zoom", zoom);
      m.remove(); map.current = null; vorhandeneMarker.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Startpunkt setzen oder verschieben
  useEffect(() => {
    const m = map.current, me = meRef.current;
    if (!m || !me) return;
    if (start) me.setLngLat(start).addTo(m); else me.remove();
  }, [start]);

  // 3D an/aus
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (innenRef.current) return; // Schule in 3D hat eigene Kamera und blendet OSM-Gebäude aus
    if (m.isStyleLoaded()) zeige3D(m, dreiD);
    m.easeTo({ pitch: dreiD ? 50 : 0, zoom: dreiD ? Math.max(m.getZoom(), 15.8) : m.getZoom(), duration: 700 });
  }, [dreiD]);

  // Gebäude innen in 3D: Daten tauschen; beim Einschalten Kamera schräg aufs Gebäude
  const innenAn = !!innen3d;
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const setzen = () => { innenZeichnen(m, innenRef.current?.daten ?? null); huelleSetzen(m, innenRef.current?.modus ?? "aus"); };
    if (m.isStyleLoaded()) setzen();
    else m.once("idle", setzen);
  }, [innen3d]);
  const vorInnen = useRef<{ center: maplibregl.LngLatLike; zoom: number } | null>(null);
  useEffect(() => {
    const m = map.current, i = innenRef.current;
    if (!m) return;
    if (innenAn && i) {
      vorInnen.current = { center: m.getCenter(), zoom: m.getZoom() };
      m.touchZoomRotate.enableRotation();
      // schmale Handys: etwas weiter weg, damit das ganze Gebäude ins Bild passt
      m.easeTo({ center: i.mitte, zoom: m.getContainer().clientWidth < 600 ? 17.6 : 18.4, pitch: 58, bearing: i.peilung, duration: 900 });
    } else if (vorInnen.current) {
      m.touchZoomRotate.disableRotation();
      m.easeTo({ ...vorInnen.current, pitch: dreiDRef.current ? 50 : 0, bearing: 0, duration: 700 });
      vorInnen.current = null;
    }
    if (m.getLayer("lotse-3d")) m.setLayoutProperty("lotse-3d", "visibility", innenAn ? "none" : dreiDRef.current ? "visible" : "none");
  }, [innenAn]);

  // Hell/Dunkel
  useEffect(() => {
    const m = map.current;
    if (m) m.setStyle(STIL[theme]);
  }, [theme]);

  // Route: immer zeichnen – isStyleLoaded() ist auch beim bloßen Nachladen von Kacheln false,
  // dann ging die Linie beim Wechsel des Verkehrsmittels verloren
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const zeichne = () => zeichneRoute(m, routeRef.current, themeRef.current);
    if (m.getSource("route") || m.isStyleLoaded()) zeichne();
    else m.once("idle", zeichne);
  }, [route, theme]);

  // Treffpunkt: Wege aller Personen + animierte Punkte (echte Reisezeiten im Verhältnis, 5 Sekunden Gesamtdauer)
  const gruppeMarker = useRef<Marker[]>([]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    gruppeMarker.current.forEach((x) => x.remove());
    gruppeMarker.current = [];
    const daten = (fortschritt: number[]): GeoJSON.FeatureCollection => ({
      type: "FeatureCollection",
      features: (gruppe ?? []).flatMap((g, i) => [
        { type: "Feature", properties: { farbe: g.farbe, art: "rest" }, geometry: { type: "LineString", coordinates: g.line } },
        { type: "Feature", properties: { farbe: g.farbe, art: "weg" }, geometry: { type: "LineString", coordinates: teilLinie(g.line, fortschritt[i] ?? 0) } },
      ]),
    });
    const setzen = (d: GeoJSON.FeatureCollection) => {
      const q = m.getSource("gruppe") as maplibregl.GeoJSONSource | undefined;
      if (q) { q.setData(d); return; }
      if (!m.isStyleLoaded()) return;
      m.addSource("gruppe", { type: "geojson", data: d });
      const vor = m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
      m.addLayer({ id: "gruppe-rest", type: "line", source: "gruppe", filter: ["==", ["get", "art"], "rest"], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "farbe"], "line-width": breite(3, 8), "line-opacity": 0.28 } }, vor);
      m.addLayer({ id: "gruppe-weg", type: "line", source: "gruppe", filter: ["==", ["get", "art"], "weg"], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "farbe"], "line-width": breite(4, 10) } }, vor);
    };
    if (!gruppe?.length) { setzen(daten([])); return; }
    const smax = Math.max(...gruppe.map((g) => g.s));
    gruppeMarker.current = gruppe.map((g) => {
      const el = document.createElement("div");
      el.className = "gruppe-punkt";
      el.style.background = g.farbe;
      el.textContent = g.name.slice(0, 1).toUpperCase();
      el.title = g.name;
      return new maplibregl.Marker({ element: el }).setLngLat(g.line[0]).addTo(m);
    });
    const dauer = 5000, t0 = performance.now();
    let frame = 0;
    const schritt = (t: number) => {
      const f = gruppe.map((g) => Math.min(1, (t - t0) / (dauer * (g.s / smax || 1))));
      setzen(daten(f));
      gruppe.forEach((g, i) => { const l = teilLinie(g.line, f[i]); gruppeMarker.current[i]?.setLngLat(l[l.length - 1]); });
      if (f.some((x) => x < 1)) frame = requestAnimationFrame(schritt);
    };
    frame = requestAnimationFrame(schritt);
    return () => cancelAnimationFrame(frame);
  }, [gruppe]);

  // Pins als HTML-Marker (bleiben beim Stilwechsel erhalten)
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const neu = new Set(pins.map((p) => p.id));
    for (const [id, { m: mk }] of markers.current) {
      if (!neu.has(id)) { mk.remove(); markers.current.delete(id); }
    }
    // Viele Treffer: nur die nächsten 8 mit Namen, der Rest als Punkt (sonst überdecken sich die Schilder)
    const mitNamen = pins.length > 10 ? 8 : pins.length;
    pins.forEach((p, i) => {
      let e = markers.current.get(p.id);
      if (!e) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "pin";
        el.addEventListener("click", (ev) => { ev.stopPropagation(); cb.current.onPin?.(p.id); });
        el.addEventListener("mouseenter", () => cb.current.onPinHover?.(p.id));
        el.addEventListener("mouseleave", () => cb.current.onPinHover?.(null));
        const mk = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(p.lngLat).addTo(m);
        e = { m: mk, el };
        markers.current.set(p.id, e);
      }
      e.el.textContent = p.label;
      e.el.setAttribute("aria-label", p.label);
      e.el.classList.toggle("aktiv", p.aktiv);
      e.el.classList.toggle("klein", i >= mitNamen && !p.aktiv);
      e.el.title = p.label;
      e.el.style.zIndex = p.aktiv ? "3" : i < mitNamen ? "2" : "1";
    });
  }, [pins]);

  // Ausschnitt einpassen – nur wenn sich der Inhalt ändert (nicht bei jeder Größenänderung des Blatts: das ruckelte)
  const abstandRef = useRef(abstand);
  abstandRef.current = abstand;
  useEffect(() => {
    const m = map.current;
    if (!m || rahmen.length === 0) return;
    const a = abstandRef.current;
    const pad = { top: a.top + 70, right: a.right + 50, bottom: a.bottom + 40, left: a.left + 50 };
    // Kein m.setPadding und kein „padding“ in easeTo: MapLibre merkt sich das, und das spätere Zurücksetzen
    // ließ die Karte springen. Stattdessen Kamera vorab berechnen und EINE weiche Bewegung machen.
    if (rahmen.length === 1) {
      // Ein Punkt (angetippt): nur verschieben, wenn er verdeckt wäre – wie Apple/Google Maps
      const p = m.project(rahmen[0]), c = m.getCanvas();
      const sichtbar = p.x > pad.left && p.x < c.clientWidth - pad.right && p.y > pad.top && p.y < c.clientHeight - pad.bottom;
      if (!sichtbar) m.easeTo({ center: rahmen[0], zoom: Math.max(m.getZoom(), 15), offset: [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2], duration: 450 });
      return;
    }
    const b = new maplibregl.LngLatBounds(rahmen[0], rahmen[0]);
    rahmen.forEach((p) => b.extend(p));
    const ziel = m.cameraForBounds(b, { padding: pad, maxZoom: 16 });
    if (ziel) m.easeTo({ center: ziel.center, zoom: ziel.zoom, bearing: m.getBearing(), duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rahmenSchluessel]);

  return (
    <>
      <div ref={box} className="karte" aria-label="Karte" />
      {!bereit && <div className="karte-laedt" role="status">{fehlt ? "Karte nicht verfügbar. Termine bleiben nutzbar." : <><span className="karte-laedt-punkt" />Karte lädt …</>}</div>}
    </>
  );
}

const INNEN_EBENEN: [string, string, number][] = [
  ["innen-boden-unten", "boden-unten", 0.35],
  ["innen-boden", "boden", 0.95],
  ["innen-wand", "wand", 0.92],
  ["innen-huelle", "huelle", 0.16],
];

/** Schule innen: eine Quelle, je Art eine Ebene (Deckkraft ist je Ebene fest) */
function innenZeichnen(m: MlMap, daten: GeoJSON.FeatureCollection | null) {
  const leer: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
  const q = m.getSource("innen") as maplibregl.GeoJSONSource | undefined;
  if (q) { q.setData(daten ?? leer); return; }
  if (!daten) return;
  m.addSource("innen", { type: "geojson", data: daten });
  for (const [id, art, deck] of INNEN_EBENEN) {
    m.addLayer({
      id, type: "fill-extrusion", source: "innen", filter: ["==", ["get", "art"], art],
      paint: {
        "fill-extrusion-color": ["get", "farbe"],
        "fill-extrusion-base": ["get", "basis"],
        "fill-extrusion-height": ["get", "hoehe"],
        "fill-extrusion-opacity": deck,
        "fill-extrusion-vertical-gradient": art !== "huelle",
      },
    });
  }
}

/** Echte Gebäudehülle (eigene WebGL-Ebene) – je Karte ein Objekt, nach Stilwechsel neu einhängen */
const huellen = new WeakMap<MlMap, ReturnType<typeof huellenEbene>>();
function huelleSetzen(m: MlMap, modus: HuellenModus) {
  let e = huellen.get(m);
  if (!e) { e = huellenEbene(); huellen.set(m, e); }
  if (modus !== "aus" && !m.getLayer(e.id)) m.addLayer(e);
  e.setModus(modus);
}

/** Bildschirmpunkt → Kartenpunkt auf einer Ebene in `hoehe` Metern (Schnitt des Kamerastrahls mit der Ebene) */
function punktAufHoehe(m: MlMap, p: maplibregl.Point, hoehe: number): LngLat {
  const g = m.unproject(p);
  const hoeheKamera = m.transform.getCameraAltitude();
  if (!hoehe || !(hoeheKamera > hoehe)) return [g.lng, g.lat];
  const boden = maplibregl.MercatorCoordinate.fromLngLat(g, 0);
  const kamera = maplibregl.MercatorCoordinate.fromLngLat(m.transform.getCameraLngLat(), 0);
  const t = (hoeheKamera - hoehe) / hoeheKamera; // Anteil des Weges Kamera → Gelände bis zur Etagenhöhe
  const q = new maplibregl.MercatorCoordinate(kamera.x + (boden.x - kamera.x) * t, kamera.y + (boden.y - kamera.y) * t, 0).toLngLat();
  return [q.lng, q.lat];
}

function zeige3D(m: MlMap, an: boolean) {
  if (m.getLayer("lotse-3d")) m.setLayoutProperty("lotse-3d", "visibility", an ? "visible" : "none");
}

/** Breite wächst mit dem Zoom (wie bei Apple/Google Maps) */
const breite = (bei12: number, bei18: number) => ["interpolate", ["exponential", 1.5], ["zoom"], 12, bei12, 18, bei18] as unknown as number;

function zeichneRoute(m: MlMap, r: Route | null, theme: "light" | "dark") {
  const f = FARBE[theme];
  const daten: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: !r ? [] : r.abschnitte?.length
      ? r.abschnitte.filter((a) => a.line.length > 1).map((a) => linie(a.line, a.art === "fuss" ? "fuss" : "auto"))
      : [...(r.alternativen ?? []).map((l) => linie(l, "alt")), ...(r.planb ? [linie(r.planb, "planb")] : []), linie(r.linie, r.modus)],
  };
  const quelle = m.getSource("route") as maplibregl.GeoJSONSource | undefined;
  if (quelle) { quelle.setData(daten); return; }
  m.addSource("route", { type: "geojson", data: daten });
  // unter die Beschriftungen legen, damit Straßennamen lesbar bleiben
  const vor = m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
  const rund = { "line-cap": "round", "line-join": "round" } as const;
  const ist = (art: string) => ["==", ["get", "art"], art] as maplibregl.FilterSpecification;
  const ebene = (id: string, art: string, paint: Record<string, unknown>) =>
    m.addLayer({ id, type: "line", source: "route", filter: ist(art), layout: rund, paint } as maplibregl.LineLayerSpecification, vor);

  ebene("alt", "alt", { "line-color": f.alt, "line-width": breite(4, 11), "line-opacity": 0.85 });
  ebene("planb", "planb", { "line-color": f.planb, "line-width": breite(3, 7), "line-dasharray": [1.4, 1.4], "line-opacity": 0.9 });
  // Auto: kräftige Linie mit dunklerem Rand
  ebene("auto-rand", "auto", { "line-color": f.rand, "line-width": breite(7, 18) });
  ebene("auto", "auto", { "line-color": f.accent, "line-width": breite(4.5, 13) });
  // Rad: grün mit hellem Rand
  ebene("rad-rand", "rad", { "line-color": f.casing, "line-width": breite(6, 15) });
  ebene("rad", "rad", { "line-color": f.rad, "line-width": breite(3.5, 10) });
  // Zu Fuß: runde Punkte auf zarter Spur
  ebene("fuss-spur", "fuss", { "line-color": f.accent, "line-opacity": 0.16, "line-width": breite(4, 10) });
  // Zu Fuß: gleichmäßige runde Punkte als Symbole entlang der Linie (Strichmuster wird in Kurven ungleichmäßig)
  if (!m.hasImage("lotse-wegpunkt")) m.addImage("lotse-wegpunkt", wegpunkt(f.accent), { pixelRatio: 2 });
  m.addLayer({
    id: "fuss", type: "symbol", source: "route", filter: ist("fuss"),
    layout: {
      "symbol-placement": "line", "symbol-spacing": ["interpolate", ["linear"], ["zoom"], 12, 9, 18, 18] as unknown as number,
      "icon-image": "lotse-wegpunkt", "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.55, 18, 1.1] as unknown as number,
      "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-rotation-alignment": "map",
    },
  } as maplibregl.SymbolLayerSpecification, vor);
}

/** Anfangsstück einer Linie bis zum Anteil f (nach Länge) */
function teilLinie(line: LngLat[], f: number): LngLat[] {
  if (line.length < 2 || f >= 1) return line;
  const d = (a: LngLat, b: LngLat) => Math.hypot((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]);
  const laengen = line.slice(1).map((p, i) => d(line[i], p));
  let rest = laengen.reduce((a, b) => a + b, 0) * Math.max(0, f);
  const aus: LngLat[] = [line[0]];
  for (let i = 0; i < laengen.length; i++) {
    if (rest >= laengen[i]) { aus.push(line[i + 1]); rest -= laengen[i]; continue; }
    const k = laengen[i] ? rest / laengen[i] : 0;
    aus.push([line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k]);
    break;
  }
  return aus.length > 1 ? aus : [line[0], line[0]];
}

/** runder Wegpunkt (weißer Rand) für die Fußroute */
function wegpunkt(farbe: string): ImageData {
  const c = document.createElement("canvas"); c.width = c.height = 24;
  const x = c.getContext("2d")!;
  x.fillStyle = "#ffffff"; x.beginPath(); x.arc(12, 12, 11, 0, Math.PI * 2); x.fill();
  x.fillStyle = farbe; x.beginPath(); x.arc(12, 12, 8, 0, Math.PI * 2); x.fill();
  return x.getImageData(0, 0, 24, 24);
}

function linie(coords: LngLat[], art: string): GeoJSON.Feature {
  return { type: "Feature", properties: { art }, geometry: { type: "LineString", coordinates: coords } };
}

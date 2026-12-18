import { useEffect, useRef, useState } from "react";
import { MODI, type Start } from "../data/praxen";
import { fehlerText } from "../services/dienste";
import { suchen, type Ort } from "../services/orte";
import { gesundheitlich } from "../core/absicht";
import { DEMO_DAUER, DEMO_START } from "../lib/demoWeg";
import { ART_NAME, PUFFER, VORLAUF, losgehzeit, plane, type Planung, type Termin, type TerminArt, type Verkehr } from "../lib/termine";
import { Bus, Kalender, Plus, Standort, Uhr } from "../ui/icons";
import { Kopf, MODUS_ICON, tagKurz, uhr } from "./Inhalte";

const VERKEHR_NAME: Record<Verkehr, string> = { fuss: "Zu Fuß", rad: "Rad", auto: "Auto", oepnv: "Bus & Bahn" };
const z = (n: number) => String(n).padStart(2, "0");
const alsWert = (d: Date) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;

/* ---------- Termin anlegen / bearbeiten ---------- */

export function TerminForm({ vorhanden, ort, vorschlag, start, onStartGps, onSpeichern, onLoeschen, onKalender, onRoute, onZurueck, onZu }: {
  vorhanden: Termin | null; ort: Ort | null; vorschlag: Date; start: Start | null;
  onStartGps: () => void; onSpeichern: (t: Termin) => void; onLoeschen: () => void; onKalender: (t: Termin) => void;
  onRoute: (ort: Ort, start: Start | null, verkehr: Verkehr) => void;
  onZurueck?: () => void; onZu: () => void;
}) {
  const [o, setOrt] = useState(vorhanden?.ort ?? ort);
  const [suche, setSuche] = useState("");
  const [treffer, setTreffer] = useState<Ort[]>([]);
  const [sucheStatus, setSucheStatus] = useState("");
  const [startText, setStartText] = useState("");
  const [eigenerStart, setEigenerStart] = useState<Start | null>(null);
  const demoWeg = vorhanden?.demo && !!o;
  const [art, setArt] = useState<TerminArt>(vorhanden?.art ?? (o?.fach || /arzt|praxis|klinik/i.test(o?.art ?? "") ? "arzt" : o ? "treffen" : "erinnerung"));
  const [titel, setTitel] = useState(vorhanden?.titel ?? (o?.name ?? ""));
  const [wert, setWert] = useState(alsWert(vorhanden ? new Date(vorhanden.zeit) : vorschlag));
  const [notiz, setNotiz] = useState(vorhanden?.notiz ?? "");
  const [vorlauf, setVorlauf] = useState(vorhanden?.erinnerungTage ?? 1);
  const [verkehr, setVerkehr] = useState<Verkehr>(vorhanden?.verkehr ?? "fuss");
  const [puffer, setPuffer] = useState(vorhanden?.puffer ?? 10);
  const [plan, setPlan] = useState<{ key: string; p: Planung | null; laden: boolean; fehler?: string }>({ key: "", p: null, laden: false });
  const zeit = new Date(wert);
  const gueltig = !isNaN(zeit.getTime()) && titel.trim().length > 0;
  const planStart = demoWeg ? DEMO_START : eigenerStart ?? vorhanden?.start ?? start;
  const ortSuchen = async (istStart: boolean) => {
    const eingabe = (istStart ? startText : suche).trim();
    if (eingabe.length < 3 || sucheStatus === "Suche läuft …") return;
    if (gesundheitlich(eingabe)) {
      setSucheStatus("Gib nur einen Ortsnamen oder eine Adresse ein.");
      return;
    }
    setTreffer([]);
    setSucheStatus("Suche läuft …");
    try {
      const liste = await suchen(eingabe, o?.lngLat ?? start?.lngLat ?? null);
      if (istStart && liste[0]) {
        const [lng, lat] = liste[0].lngLat.map((n) => Number(n.toFixed(4)));
        setEigenerStart({ lngLat: [lng, lat], name: liste[0].adresse ?? liste[0].name, quelle: "adresse" });
        setStartText("");
      } else setTreffer(liste);
      setSucheStatus(liste.length ? "" : "Kein Ort gefunden.");
    } catch (e) { setSucheStatus(fehlerText(e)); }
  };

  // Weg live berechnen (leicht verzögert, damit nicht jede Eingabe eine Anfrage auslöst)
  const key = !demoWeg && o && planStart && gueltig ? `${o.id}|${planStart.lngLat.join()}|${wert}|${verkehr}|${puffer}` : "";
  const keyRef = useRef(key);
  keyRef.current = key;
  useEffect(() => {
    if (!key || !o || !planStart) return;
    setPlan({ key, p: null, laden: true });
    const t = window.setTimeout(() => {
      plane(o, planStart, zeit, verkehr, puffer).then(
        (p) => { if (keyRef.current === key) setPlan({ key, p, laden: false }); },
        (e) => { if (keyRef.current === key) setPlan({ key, p: null, laden: false, fehler: fehlerText(e) }); },
      );
    }, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const p = demoWeg && gueltig ? { los: losgehzeit(zeit, DEMO_DAUER, puffer), dauerS: DEMO_DAUER, weg: "Beispielroute · zu Fuß", hinweis: null } : plan.key === key ? plan.p : null;
  const plant = !!key && (plan.key !== key || plan.laden);

  const entwurf = (): Termin => ({
    id: vorhanden?.id ?? crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, "0")).join(""), art, titel: titel.trim(), ort: art === "erinnerung" && !o ? null : o, zeit: zeit.toISOString(),
    notiz: notiz.trim(), erinnerungTage: vorlauf, demo: vorhanden?.demo,
    start: o ? planStart : null, verkehr: o ? (demoWeg ? "fuss" : verkehr) : null, puffer,
    los: p?.los?.toISOString() ?? null, dauerS: p?.dauerS ?? null, weg: p?.weg ?? null, hinweis: p?.hinweis ?? null, geprueft: p ? new Date().toISOString() : null,
  });

  return (
    <div className="inhalt termin-form">
      <Kopf titel={vorhanden ? "Termin" : "Neuer Termin"} unter={vorhanden?.demo ? "Beispieltermin" : o?.name} onZurueck={onZurueck} onZu={onZu} />
      <div className="chips">
        {(Object.keys(ART_NAME) as TerminArt[]).map((a) => (
          <button key={a} type="button" className={`chip${art === a ? " an" : ""}`} onClick={() => setArt(a)}>{ART_NAME[a]}</button>
        ))}
      </div>
      <div className="infos formular">
        <label className="info"><span>Titel</span><input value={titel} maxLength={90} onChange={(e) => setTitel(e.target.value)} placeholder={art === "treffen" ? "z. B. Kino mit Anna" : art === "arzt" ? "z. B. Zahnarzt" : "Woran erinnern?"} /></label>
        <label className="info"><span>Wann</span><input type="datetime-local" value={wert} onChange={(e) => setWert(e.target.value)} /></label>
        <label className="info"><span>Vorab erinnern</span><select value={vorlauf} onChange={(e) => setVorlauf(Number(e.target.value))}>
          <option value={0}>Aus</option>
          {VORLAUF.map((x) => <option key={x} value={x}>{x} {x === 1 ? "Tag" : "Tage"} vorher</option>)}
        </select></label>
        {o && <div className="info"><span>Wo</span><b>{o.name}{o.adresse ? <span className="leise">{o.adresse}</span> : null}</b></div>}
      </div>

      {!vorhanden?.demo && <div className="formular ort-formular">
        {o ? <button className="link" type="button" onClick={() => { setOrt(null); setTreffer([]); setSucheStatus(""); }}>Ziel ändern oder entfernen</button> : <>
          <form className="mini-suche" onSubmit={(e) => { e.preventDefault(); void ortSuchen(false); }}>
            <input aria-label="Zieladresse" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="Zieladresse (optional)" enterKeyHint="search" />
            <button type="submit" className="link">Suchen</button>
          </form>
          {treffer.map((t) => <button key={t.id} type="button" className="zeile" onClick={() => { setOrt(t); setTreffer([]); setSuche(""); }}><span className="zeile-t"><b>{t.name}</b><span>{t.adresse}</span></span></button>)}
        </>}
        {sucheStatus && <p className="fein" role="status">{sucheStatus}</p>}
      </div>}
      <section className="vorbereitung">
        <h3>Vorbereitung</h3>
        <p>{art === "arzt" ? "Prüfe die Hinweise der Praxis und lege Unterlagen bereit." : art === "treffen" ? "Bestätige Uhrzeit und Treffpunkt." : "Lege bereit, was du für diesen Termin brauchst."}</p>
        <textarea aria-label="Eigene Notiz" value={notiz} onChange={(e) => setNotiz(e.target.value)} maxLength={400} rows={2} placeholder="Eigene Notiz hinzufügen" />
      </section>

      {o && (
        <>
          <div className="start-wahl">
            <span className="punkt-ic"><Standort size={15} /></span>
            {planStart ? <span className="start-name">ab {planStart.name}</span> : <span className="start-name leise">Startpunkt fehlt</span>}
            {!demoWeg && !eigenerStart && !vorhanden?.start && <button type="button" className="link" onClick={onStartGps}>{planStart?.quelle === "gps" ? "Aktualisieren" : "Mein Standort"}</button>}
          </div>
          {!demoWeg && <>
          <form className="mini-suche ort-formular" onSubmit={(e) => { e.preventDefault(); void ortSuchen(true); }}>
            <input aria-label="Startadresse" value={startText} onChange={(e) => setStartText(e.target.value)} placeholder="Startadresse eingeben" enterKeyHint="search" />
            <button type="submit" className="link">Suchen</button>
          </form>
          <div className="modi" role="radiogroup" aria-label="Wie kommst du hin?">
            {[...MODI, "oepnv" as const].map((m) => (
              <button key={m} type="button" role="radio" aria-checked={verkehr === m} className={`modus${verkehr === m ? " an" : ""}`} onClick={() => setVerkehr(m)}>
                {m === "oepnv" ? <Bus size={17} /> : MODUS_ICON[m]}<span>{VERKEHR_NAME[m]}</span>
              </button>
            ))}
          </div>
          </>}
          <div className="segment" role="radiogroup" aria-label="Puffer">
            {PUFFER.map((x) => (
              <button key={x.min} type="button" role="radio" aria-checked={puffer === x.min} className={puffer === x.min ? "an" : ""} onClick={() => setPuffer(x.min)}>{x.name} · {x.min} Min</button>
            ))}
          </div>
          {planStart && (
            <div className={`los-box breit${p?.hinweis ? " warnung" : ""}`}>
              <Uhr size={20} />
              {plant && <span>Weg wird berechnet …</span>}
              {!plant && p?.los && <span>Los um <b className="mono">{uhr(p.los)}</b>{p.dauerS ? ` · ${Math.ceil(p.dauerS / 60)} Min unterwegs` : ""}{p.weg ? <><br /><span className="leise">{p.weg}</span></> : null}{p.hinweis ? <><br /><b className="rot-t">{p.hinweis}</b></> : null}</span>}
              {!plant && !p?.los && <span>{(plan.key === key ? plan.fehler : null) ?? p?.hinweis ?? "Kein Weg berechenbar."}</span>}
            </div>
          )}
        </>
      )}

      <button type="button" className="btn primaer" disabled={!gueltig || plant} onClick={() => onSpeichern(entwurf())}>{vorhanden ? "Speichern" : "Termin merken"}</button>
      {o && <button type="button" className="btn zweit" onClick={() => onRoute(o, planStart, verkehr)}>Route auf der Karte</button>}
      {vorhanden && (
        <div className="zwei">
          <button type="button" className="btn zweit" disabled={!gueltig || plant} onClick={() => onKalender(entwurf())}><Kalender size={17} /> In Kalender</button>
          <button type="button" className="btn zweit" onClick={onLoeschen}>Löschen</button>
        </div>
      )}
      <p className="fein">{o ? "Bus & Bahn prüft Lotse bei geöffneter App kurz vor der Abfahrt erneut. Den Termin vereinbarst du direkt beim Ort." : "Erinnerungen in Lotse laufen bei geöffneter App. Für Erinnerungen bei geschlossener App importiere die Kalenderdatei."}</p>
    </div>
  );
}

/* ---------- Alle Termine ---------- */

export function TermineListe({ termine, onTermin, onNeu, onZu, onDemo, onDemoLoeschen }: { termine: Termin[]; onTermin: (t: Termin) => void; onNeu: () => void; onZu: () => void; onDemo: () => void; onDemoLoeschen: () => void }) {
  const jetzt = new Date();
  const heute = jetzt.toDateString();
  const naechsterTag = new Date(jetzt);
  naechsterTag.setDate(naechsterTag.getDate() + 1);
  const morgen = naechsterTag.toDateString();
  const [filter, setFilter] = useState<TerminArt | "alle">("alle");
  const sichtbar = filter === "alle" ? termine : termine.filter((t) => t.art === filter);
  const naechster = sichtbar.find((t) => new Date(t.zeit) >= jetzt);
  const demo = termine.some((t) => t.demo);
  const gruppe = (t: Termin) => { const d = new Date(t.zeit).toDateString(); return d === heute ? "Heute" : d === morgen ? "Morgen" : "Später"; };
  const gruppen = ["Heute", "Morgen", "Später"].map((g) => ({ g, l: sichtbar.filter((t) => gruppe(t) === g) })).filter((x) => x.l.length);
  return (
    <div className="inhalt termine-liste">
      <Kopf titel="Meine Termine" unter={termine.length ? `${termine.length} im Kalender` : undefined} onZu={onZu} />
      {naechster && <button type="button" className="kalender-naechster" onClick={() => onTermin(naechster)}>
        <span>Nächster Termin{naechster.demo ? " · Beispiel" : ""}</span>
        <strong>{naechster.titel}</strong>
        <span>{tagKurz(new Date(naechster.zeit))}, {uhr(new Date(naechster.zeit))} Uhr{naechster.los ? ` · Los um ${uhr(new Date(naechster.los))}` : ""}</span>
      </button>}
      <button type="button" className="btn primaer" onClick={onNeu}><Plus size={16} /> Neuer Termin</button>
      {termine.length > 0 && <div className="chips" aria-label="Termine filtern">
        {(["alle", ...Object.keys(ART_NAME)] as (TerminArt | "alle")[]).map((art) => (
          <button type="button" key={art} aria-pressed={filter === art} className={`chip${filter === art ? " an" : ""}`} onClick={() => setFilter(art)}>{art === "alle" ? "Alle" : ART_NAME[art]}</button>
        ))}
      </div>}
      {gruppen.length === 0 && <div className="box"><b>{termine.length ? "Keine Termine in dieser Kategorie." : "Dein Kalender ist leer."}</b><span>Lege einen Termin an oder wähle auf der Karte einen Ort und tippe dort auf „Termin“.</span></div>}
      {gruppen.map(({ g, l }) => (
        <section key={g}>
          <h3 className="abschnitt">{g}</h3>
          <div className="zeilen">
            {l.map((t) => {
              const d = new Date(t.zeit);
              return (
                <button key={t.id} type="button" className="zeile" onClick={() => onTermin(t)}>
                  <span className="zeile-ic akzent-ic"><Kalender size={16} /></span>
                  <span className="zeile-t">
                    <b>{t.titel}</b>
                    <span>{ART_NAME[t.art]}{t.demo ? " · Beispiel" : ""} · {tagKurz(d)}, {uhr(d)}</span>
                    {t.los && <span className="termin-aufbruch">Los um <b className="mono">{uhr(new Date(t.los))}</b>{t.weg ? ` · ${t.weg}` : ""}</span>}
                    {t.hinweis && <span className="rot-t">{t.hinweis}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <button type="button" className="link termine-demo" onClick={() => { setFilter("alle"); if (demo) onDemoLoeschen(); else onDemo(); }}>
        {demo ? "Beispieltermine entfernen" : "Beispieltermine anzeigen"}
      </button>
    </div>
  );
}

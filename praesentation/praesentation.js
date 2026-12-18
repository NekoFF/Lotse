const scenes = [...document.querySelectorAll(".scene")];
const image = document.querySelector("#story-image");
const caption = document.querySelector("#story-caption");
const progress = [...document.querySelectorAll(".progress i")];
let current = -1;
let scheduled = false;

function updateStory() {
  scheduled = false;
  const anchor = window.innerHeight * .74;
  let next = 0;
  scenes.forEach((scene, index) => {
    if (scene.getBoundingClientRect().top <= anchor) next = index;
  });
  if (next === current) return;
  current = next;
  const { image: file, alt, caption: title } = scenes[next].dataset;
  image.src = `bilder/${file}`;
  image.alt = alt;
  caption.textContent = title;
  progress.forEach((bar, index) => bar.classList.toggle("on", index === next));
  image.classList.remove("changing");
  requestAnimationFrame(() => image.classList.add("changing"));
}
addEventListener("scroll", () => {
  if (!scheduled) {
    scheduled = true;
    requestAnimationFrame(updateStory);
  }
}, { passive: true });
addEventListener("resize", updateStory);
updateStory();
if ("IntersectionObserver" in window) {
  const reveals = new IntersectionObserver((entries) => entries.forEach((item) => {
    if (item.isIntersecting) {
      item.target.classList.add("in");
      reveals.unobserve(item.target);
    }
  }), { threshold: .12 });
  document.querySelectorAll(".reveal").forEach((item) => reveals.observe(item));
}
const form = document.querySelector("#survey");
const submit = document.querySelector("#feedback-submit");
const status = document.querySelector("#feedback-status");
// Zwei Betriebsarten: öffentlich (GitHub Pages → Supabase, EU) oder Vorführrechner (Start-Lotse.py)
const OEFFENTLICH = location.protocol === "https:" && location.hostname.endsWith(".github.io");
const SB_URL = "https://wigbijqzdrplwfwgczxl.supabase.co";
// Öffentlicher Schlüssel (Rolle "anon"): darf nur eine Bewertung einfügen und die Gesamtzahlen lesen (Row Level Security)
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndpZ2JpanF6ZHJwbHdmd2djenhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMzNTgyMzIsImV4cCI6MjEwODkzNDIzMn0.ISzRFJZ5NRbKTy7_elLh3-OcaLmKtBfnhkYbR75t6-A";
const sbKopf = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };
let feedbackAktiv = false;
const INFO_LOKAL = "Freiwillig. Bewertung und Kommentar werden nur auf dem Vorführrechner gespeichert (ohne IP-Adresse); hier erscheinen nur die Gesamtzahlen. Keine Namen oder Gesundheitsdaten eintragen.";
const INFO_OEFFENTLICH = "Freiwillig und ohne Anmeldung. Bewertung, Kommentar und Zeitpunkt werden bei Supabase (Server in Frankfurt) gespeichert – ohne Namen und ohne IP-Adresse in der Datenbank. Kommentare liest nur das Projektteam; hier erscheinen nur die Gesamtzahlen. Keine Namen oder Gesundheitsdaten eintragen. Mehr unter „Impressum & Datenschutz“.";
function feedbackAn(info) {
  feedbackAktiv = true;
  submit.textContent = "Feedback abgeben";
  document.querySelector("#feedback-info").textContent = info;
  ergebnisLaden();
  setInterval(ergebnisLaden, OEFFENTLICH ? 8000 : 4000);
}
if (OEFFENTLICH) feedbackAn(INFO_OEFFENTLICH);
else fetch("feedback-status").then((response) => response.ok && response.json()).then((daten) => {
  if (daten?.aktiv) feedbackAn(INFO_LOKAL);
}).catch(() => { /* Auf dem statischen Server bleibt der Download verfügbar. */ });

async function senden(note, kommentar) {
  if (OEFFENTLICH) {
    return fetch(`${SB_URL}/rest/v1/praesentation_feedback`, {
      method: "POST", headers: { ...sbKopf, Prefer: "return=minimal" },
      body: JSON.stringify({ note, kommentar }),
    });
  }
  return fetch("feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note, kommentar }) });
}
async function ergebnisHolen() {
  if (OEFFENTLICH) {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/praesentation_ergebnis`, { method: "POST", headers: sbKopf, body: "{}", cache: "no-store" });
    if (!r.ok) return null;
    const e = await r.json();
    return { aktiv: true, anzahl: e.anzahl, mittel: e.mittel, verteilung: e.verteilung };
  }
  const r = await fetch("feedback-ergebnis", { cache: "no-store" });
  return r.ok ? r.json() : null;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const rating = Number(new FormData(form).get("note"));
  const comment = document.querySelector("#feedback-text").value.trim();
  if (feedbackAktiv) {
    submit.disabled = true;
    try {
      const response = await senden(rating, comment);
      if (response.status === 429) { status.textContent = "Danke – von diesem Gerät sind schon genug Antworten da."; return; }
      if (!response.ok) throw new Error("Feedback nicht gespeichert");
      form.reset();
      status.textContent = "Danke, deine Antwort wurde gespeichert.";
      ergebnisLaden();
    } catch {
      status.textContent = "Die Antwort konnte nicht gespeichert werden. Versuch es erneut.";
    } finally { submit.disabled = false; }
    return;
  }
  const file = new Blob([`Lotse – Feedback\nBewertung: ${rating} von 5\nKommentar: ${comment || "—"}\n`], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "Lotse-Feedback.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  status.textContent = "Antwort zum Download bereitgestellt.";
});

// Ergebnis der Umfrage: nur Anzahl, Mittelwert und Verteilung (keine Kommentare am Beamer)
function ergebnisLaden() {
  ergebnisHolen().then((e) => {
    if (!e?.aktiv) return;
    document.querySelector("#ergebnis").hidden = false;
    document.querySelector("#ergebnis-mittel").textContent = e.mittel == null ? "–" : `${e.mittel.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / 5`;
    document.querySelector("#ergebnis-anzahl").textContent = e.anzahl === 1 ? "1 Antwort" : e.anzahl ? `${e.anzahl} Antworten` : "noch keine Antworten";
    const max = Math.max(1, ...e.verteilung);
    document.querySelector("#ergebnis-balken").replaceChildren(...e.verteilung.map((n, i) => {
      const zeile = document.createElement("div");
      zeile.className = "balken-zeile";
      const name = document.createElement("span"); name.textContent = String(i + 1);
      const bahn = document.createElement("i"); bahn.style.setProperty("--anteil", `${(n / max) * 100}%`);
      const zahl = document.createElement("span"); zahl.textContent = String(n);
      zeile.append(name, bahn, zahl);
      return zeile;
    }));
  }).catch(() => { /* statischer Server: kein Ergebnis */ });
}

// Handy-Zugang: öffentlich die eigene Adresse, am Vorführrechner nur mit --lan
function qrZeigen(url) {
  if (!url || !window.lotseQr) return;
  const svg = window.lotseQr(url);
  document.querySelectorAll(".qr-bild").forEach((el) => { el.innerHTML = svg; });
  document.querySelectorAll(".qr-link").forEach((el) => { el.textContent = url.replace(/^https?:\/\//, ""); });
  document.querySelectorAll(".qr").forEach((el) => { el.hidden = false; });
  if (OEFFENTLICH) document.querySelectorAll(".qr small").forEach((el) => { el.textContent = el.closest("#qr") ? "Bitte nur erfundene Daten verwenden." : ""; });
}
if (OEFFENTLICH) qrZeigen(`${location.origin}/Lotse/`);
else fetch("netz", { cache: "no-store" }).then((r) => r.ok && r.json()).then((d) => qrZeigen(d?.url)).catch(() => { /* ohne Server kein QR-Code */ });

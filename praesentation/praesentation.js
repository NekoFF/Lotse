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
let feedbackAktiv = false;
fetch("feedback-status").then((response) => response.ok && response.json()).then((daten) => {
  if (!daten?.aktiv) return;
  feedbackAktiv = true;
  submit.textContent = "Feedback abgeben";
  ergebnisLaden();
  setInterval(ergebnisLaden, 4000);
  document.querySelector("#feedback-info").textContent = "Freiwillig. Bewertung und Kommentar werden nur auf dem Vorführrechner gespeichert (ohne IP-Adresse); hier erscheinen nur die Gesamtzahlen. Keine Namen oder Gesundheitsdaten eintragen.";
}).catch(() => { /* Auf dem statischen Server bleibt der Download verfügbar. */ });

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const rating = Number(new FormData(form).get("note"));
  const comment = document.querySelector("#feedback-text").value.trim();
  if (feedbackAktiv) {
    submit.disabled = true;
    try {
      const response = await fetch("feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: rating, kommentar: comment }),
      });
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
  fetch("feedback-ergebnis", { cache: "no-store" }).then((r) => r.ok && r.json()).then((e) => {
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

// Handy-Zugang: QR-Code nur, wenn der Starter mit --lan läuft
fetch("netz", { cache: "no-store" }).then((r) => r.ok && r.json()).then((d) => {
  if (!d?.url || !window.lotseQr) return;
  const svg = window.lotseQr(d.url);
  document.querySelectorAll(".qr-bild").forEach((el) => { el.innerHTML = svg; });
  document.querySelectorAll(".qr-link").forEach((el) => { el.textContent = d.url.replace(/^http:\/\//, ""); });
  document.querySelectorAll(".qr").forEach((el) => { el.hidden = false; });
}).catch(() => { /* ohne Server kein QR-Code */ });

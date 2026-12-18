"""Zählt eingegangene Bewertungen. Kommentare nur mit --kommentare (nicht am Beamer zeigen)."""

import sys

import json
from collections import Counter
from pathlib import Path

datei = Path.home() / "Lotse-Feedback" / "Feedback-lokal.jsonl"
if not datei.exists():
    raise SystemExit("Bisher keine eingegangenen Antworten.")
zeilen = [json.loads(zeile) for zeile in datei.read_text(encoding="utf-8").splitlines() if zeile.strip()]
werte = Counter(eintrag["note"] for eintrag in zeilen)
print(f"Antworten: {len(zeilen)}")
if zeilen:
    print(f"Mittelwert: {sum(note * anzahl for note, anzahl in werte.items()) / len(zeilen):.2f} von 5")
for note in range(1, 6):
    print(f"{note}: {werte[note]}")
print(f"Mit Kommentar: {sum(bool(eintrag['kommentar']) for eintrag in zeilen)}")
if "--kommentare" in sys.argv:
    print("\nKommentare:")
    for eintrag in zeilen:
        if eintrag["kommentar"]:
            text = "".join(c if c.isprintable() else " " for c in eintrag["kommentar"])
            print(f"- ({eintrag['note']}) {text}")

#!/bin/bash
# Baut App + Präsentation in abgabe/ (nicht im Git) und startet sie auf Wunsch.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build >/dev/null
rm -rf abgabe && mkdir -p abgabe/web/Lotse/app
cp praesentation/*.html praesentation/*.css praesentation/*.js praesentation/favicon.png abgabe/web/Lotse/
cp -R praesentation/bilder abgabe/web/Lotse/
[ -d praesentation/dokumente ] && cp -R praesentation/dokumente abgabe/web/Lotse/
cp -R dist/. abgabe/web/Lotse/app/
# Impressum der Präsentationsseite aus derselben Quelle wie in der App (src/rechtliches.ts)
python3 - <<'PY'
import re, html, pathlib
ts = pathlib.Path("src/rechtliches.ts").read_text(encoding="utf-8")
werte = {k: html.escape(re.search(rf'{k}:\s*"([^"]*)"', ts).group(1)) for k in ("name", "anschrift", "email", "rahmen")}
p = pathlib.Path("abgabe/web/Lotse/impressum.html")
t = p.read_text(encoding="utf-8")
for k, v in werte.items():
    t = t.replace("{{" + k.upper() + "}}", v)
assert "{{" not in t
p.write_text(t, encoding="utf-8")
PY
cp praesentation/Start-Lotse.py praesentation/Start-Lotse.command praesentation/Feedback-Auswerten.py abgabe/
echo "fertig: abgabe/"

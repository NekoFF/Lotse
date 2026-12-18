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
cp praesentation/Start-Lotse.py praesentation/Start-Lotse.command praesentation/Feedback-Auswerten.py abgabe/
echo "fertig: abgabe/"

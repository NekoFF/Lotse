"""Startet das gebaute Abgabepaket mit Python 3 (ohne Zusatzpakete)."""

import argparse
import json
import socket
import time
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock, Timer
from urllib.parse import urlparse


# Antworten liegen außerhalb des Pakets: kein Verlust beim Neubauen, nicht versehentlich in einer Abgabe-ZIP
FEEDBACK_DATEI = Path.home() / "Lotse-Feedback" / "Feedback-lokal.jsonl"
MAX_POSTS, FENSTER_S = 3, 600  # je Gerät höchstens 3 Antworten in 10 Minuten (nur im Arbeitsspeicher)
_posts = {}


class LotseHandler(SimpleHTTPRequestHandler):
    timeout = 10  # hängende Verbindungen nach 10 s schließen
    server_version = "Lotse"
    sys_version = ""

    def __init__(self, *args, feedback=None, guard=None, netz=None, hosts=(), **kwargs):
        self.hosts = hosts
        self.feedback = feedback
        self.guard = guard
        self.netz = netz
        super().__init__(*args, **kwargs)

    def json_antwort(self, status, daten):
        body = json.dumps(daten).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != "/Lotse/feedback" or self.feedback is None:
            self.send_error(404)
            return
        origin = urlparse(self.headers.get("Origin", ""))
        host = self.headers.get("Host", "")
        if origin.scheme != "http" or origin.netloc != host or host not in self.hosts:
            self.send_error(403)
            return
        ip = self.client_address[0]
        if not ip.startswith("127."):
            jetzt = time.monotonic()
            with self.guard:
                zeiten = [t for t in _posts.get(ip, []) if jetzt - t < FENSTER_S]
                if len(zeiten) >= MAX_POSTS:
                    _posts[ip] = zeiten
                    self.json_antwort(429, {"gespeichert": False})
                    return
                _posts[ip] = zeiten + [jetzt]
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 4096 or self.headers.get_content_type() != "application/json":
                raise ValueError
            daten = json.loads(self.rfile.read(size))
            note = daten["note"]
            kommentar = daten.get("kommentar", "")
            if type(note) is not int or not 1 <= note <= 5 or not isinstance(kommentar, str) or len(kommentar) > 400:
                raise ValueError
            if any(ord(c) < 32 and c not in "\n\t" for c in kommentar) or any(0x7f <= ord(c) < 0xa0 for c in kommentar):
                raise ValueError
        except (ValueError, KeyError, TypeError, AttributeError):
            self.json_antwort(400, {"gespeichert": False})
            return
        with self.guard:
            try:
                if self.feedback.is_file() and self.feedback.stat().st_size >= 256_000:
                    self.json_antwort(507, {"gespeichert": False})
                    return
                with self.feedback.open("a", encoding="utf-8") as f:
                    f.write(json.dumps({"note": note, "kommentar": kommentar.strip()}) + "\n")
            except OSError:
                self.json_antwort(503, {"gespeichert": False})
                return
        self.json_antwort(201, {"gespeichert": True})

    def ergebnis(self):
        """Nur Zahlen (Anzahl, Mittelwert, Verteilung) – keine Kommentare, keine Einzelantworten."""
        verteilung = [0] * 5
        if self.feedback is not None and self.feedback.is_file():
            with self.guard:
                for zeile in self.feedback.read_text(encoding="utf-8").splitlines():
                    try:
                        note = json.loads(zeile)["note"]
                        if type(note) is int and 1 <= note <= 5:
                            verteilung[note - 1] += 1
                    except (ValueError, KeyError, TypeError):
                        continue
        anzahl = sum(verteilung)
        mittel = round(sum((i + 1) * n for i, n in enumerate(verteilung)) / anzahl, 2) if anzahl else None
        return {"aktiv": self.feedback is not None, "anzahl": anzahl, "mittel": mittel, "verteilung": verteilung}

    def do_GET(self):
        if self.path == "/Lotse/feedback-status":
            self.json_antwort(200, {"aktiv": self.feedback is not None})
        elif self.path == "/Lotse/netz":
            # Link für Handys im selben Netz (nur mit --lan), sonst null
            self.json_antwort(200, {"url": self.netz})
        elif self.path == "/Lotse/feedback-ergebnis":
            self.json_antwort(200, self.ergebnis())
        elif self.path == "/":
            self.send_response(302)
            self.send_header("Location", "/Lotse/")
            self.end_headers()
        else:
            super().do_GET()

    def log_message(self, fmt, *args):
        # Keine IP-Adressen oder Requestpfade der Klasse protokollieren.
        return

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        super().end_headers()


def netzadresse():
    try:
        # Die Route zum Internet verrät die lokale Schnittstelle. UDP connect sendet hier nichts.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("192.0.2.1", 80))
            return sock.getsockname()[0]
    except OSError:
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lan", action="store_true", help="Auch aus demselben lokalen Netz erreichbar machen")
    parser.add_argument("--umfrage", action="store_true", help="Freiwilliges Feedback lokal als JSONL annehmen")
    parser.add_argument("--port", type=int, default=5175)
    parser.add_argument("--kein-browser", action="store_true")
    args = parser.parse_args()
    public = Path(__file__).resolve().parent / "web"
    if not (public / "Lotse" / "app" / "index.html").is_file():
        parser.exit(1, "Das gebaute Paket fehlt. Bitte zuerst die Abgabe-ZIP vollständig entpacken.\n")
    feedback = FEEDBACK_DATEI if args.umfrage else None
    if feedback is not None:
        feedback.parent.mkdir(mode=0o700, exist_ok=True)
    ip = netzadresse() if args.lan else None
    netz = f"http://{ip}:{args.port}/Lotse/" if ip else None
    hosts = {f"127.0.0.1:{args.port}", f"localhost:{args.port}"} | ({f"{ip}:{args.port}"} if ip else set())
    handler = partial(LotseHandler, directory=public, feedback=feedback, guard=Lock(), netz=netz, hosts=frozenset(hosts))
    try:
        server = ThreadingHTTPServer(("0.0.0.0" if args.lan else "127.0.0.1", args.port), handler)
    except OSError as err:
        parser.exit(1, f"Start fehlgeschlagen: {err}. Bei belegtem Port hilft --port 5180.\n")
    with server:
        url = f"http://127.0.0.1:{server.server_port}/Lotse/"
        print(f"Präsentation am Rechner: {url}", flush=True)
        if args.lan:
            print(f"Link im selben Netz (auch als QR-Code auf der Seite): {netz}" if netz else "LAN-Adresse in den Netzwerkeinstellungen nachsehen.", flush=True)
        if feedback is not None:
            print(f"Umfrage aktiv. Antworten: {feedback}", flush=True)
        print("Dieses Fenster geöffnet lassen. Beenden mit Strg+C.", flush=True)
        if not args.kein_browser:
            Timer(0.35, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()

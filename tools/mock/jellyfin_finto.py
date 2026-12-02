#!/usr/bin/env python3
"""Finto server Jellyfin per provare la musica della plancia (0.8.5.3). Nessun dato vero.

Imita l'endpoint che usa Home Assistant per i brani di Jellyfin, `/Audio/<id>/universal`, come si comporta Jellyfin:
- senza `Container` Jellyfin non può mandare il file com'è e lo converte; senza `TranscodingContainer` il formato
  della conversione non è indicato: qui risponde con un errore, come succede sul Jellyfin di Giovanni;
- con `Container` manda il file com'è se il suo formato è nell'elenco («flac» oppure «m4a|aac»), altrimenti la versione mp3;
- `/Audio/<id>/stream.mp3` manda sempre la versione mp3.
Vuole `api_key=finto`. Risponde con CORS aperto, come Jellyfin.
Con JF_MODO=rotto ogni brano risponde 500 (Jellyfin che non riesce a convertire), con JF_MODO=chiave risponde 401.

    python3 tools/mock/jellyfin_finto.py 8766 &
    LS='{"mockJF":"http://127.0.0.1:8766"}' node tools/mock/shot.mjs musica 1280 900 jf.png
"""
import http.server, os, re, subprocess, sys, tempfile, urllib.parse

DIR = os.path.join(tempfile.gettempdir(), "nduja_jf_finto")
# id → (file, contenitore, codec, mime): brani inventati, note generate con ffmpeg
BRANI = {
    "0a0a0a0a000000000000000000000001": ("uno.mp3", "mp3", "mp3", "audio/mpeg"),
    "0a0a0a0a000000000000000000000002": ("due.flac", "flac", "flac", "audio/flac"),
    "0a0a0a0a000000000000000000000003": ("tre.m4a", "m4a", "alac", "audio/mp4"),
}
LOG = []
MODO = os.environ.get("JF_MODO", "")


def prepara():
    os.makedirs(DIR, exist_ok=True)
    for i, (f, cont, cod, _) in enumerate(BRANI.values()):
        p = os.path.join(DIR, f)
        src = ["-f", "lavfi", "-i", f"sine=frequency={330 + 110 * i}:duration=20"]
        if not os.path.exists(p):
            enc = {"mp3": ["-c:a", "libmp3lame", "-b:a", "128k"], "flac": ["-c:a", "flac"], "alac": ["-c:a", "alac"]}[cod]
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *src, *enc, p], check=True)
        m = p + ".conv.mp3"
        if not os.path.exists(m):
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *src, "-c:a", "libmp3lame", "-b:a", "128k", m], check=True)


class H(http.server.BaseHTTPRequestHandler):
    def cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Expose-Headers", "Content-Type, Content-Range")

    def do_OPTIONS(self):
        self.send_response(204); self.cors(); self.end_headers()

    def errore(self, n, msg):
        self.send_response(n); self.cors(); self.send_header("Content-Type", "text/plain"); self.end_headers(); self.wfile.write(msg.encode())

    def manda(self, path, mime):
        data = open(path, "rb").read()
        rng = re.match(r"bytes=(\d+)-(\d*)", self.headers.get("Range") or "")
        if rng:
            a = int(rng.group(1)); b = int(rng.group(2)) if rng.group(2) else len(data) - 1
            self.send_response(206); self.send_header("Content-Range", f"bytes {a}-{b}/{len(data)}"); data = data[a:b + 1]
        else:
            self.send_response(200)
        self.cors(); self.send_header("Content-Type", mime); self.send_header("Accept-Ranges", "bytes"); self.send_header("Content-Length", str(len(data))); self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = {k.lower(): v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        LOG.append(self.path); print("JF", self.path, flush=True)
        m = re.match(r"^/Audio/([0-9a-f]+)/(universal|stream\.mp3)$", u.path, re.I)
        if not m or m.group(1) not in BRANI: return self.errore(404, "not found")
        if q.get("api_key") != "finto" or MODO == "chiave": return self.errore(401, "unauthorized")
        if MODO == "rotto": return self.errore(500, "ffmpeg exited with code 1")
        f, cont, cod, mime = BRANI[m.group(1)]; p = os.path.join(DIR, f)
        if m.group(2) == "stream.mp3": return self.manda(p + ".conv.mp3", "audio/mpeg")
        lista = [x for x in (q.get("container") or "").split(",") if x]
        if not lista and not q.get("transcodingcontainer"):
            return self.errore(500, "Failed to find an appropriate file extension")
        if any(x.split("|")[0] == cont and (len(x.split("|")) == 1 or cod in x.split("|")[1:]) for x in lista):
            return self.manda(p, mime)
        return self.manda(p + ".conv.mp3", "audio/mpeg")

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    prepara()
    http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8766), H).serve_forever()

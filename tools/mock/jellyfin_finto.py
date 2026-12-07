#!/usr/bin/env python3
"""Finto server Jellyfin per provare la musica della plancia (0.8.5.3). Nessun dato vero.

Imita l'endpoint che usa Home Assistant per i brani di Jellyfin, `/Audio/<id>/universal`, come si comporta Jellyfin:
- senza `Container` Jellyfin non può mandare il file com'è e lo converte; senza `TranscodingContainer` il formato
  della conversione non è indicato: qui risponde con un errore, come succede sul Jellyfin di Giovanni;
- con `Container` manda il file com'è se il suo formato è nell'elenco («flac» oppure «m4a|aac»), altrimenti la versione mp3;
- `/Audio/<id>/stream.mp3` manda sempre la versione mp3.
Vuole `api_key=finto`. Risponde con CORS aperto, come Jellyfin.

Film e TV (0.8.16): anche la libreria video, con l'intestazione `Authorization: MediaBrowser Token="finto"` come la manda 'Nduja:
/Users/<u>/Views, /Users/<u>/Items (filtri, ordine, pagine), /Items/Resume, /Items/Latest, /Users/<u>/Items/<id>, /Genres,
/Shows/<id>/Episodes, /Shows/NextUp, /LiveTv/Channels e /Items/<id>/Images/<tipo> (PNG disegnati al volo). Titoli, trame e canali inventati.
La usa tools/mock/jellyfin_ha.py (prova del backend con il pacchetto Home Assistant).
Con JF_MODO=rotto ogni brano risponde 500 (Jellyfin che non riesce a convertire), con JF_MODO=chiave risponde 401 (anche la libreria).

    python3 tools/mock/jellyfin_finto.py 8766 &
    LS='{"mockJF":"http://127.0.0.1:8766"}' node tools/mock/shot.mjs musica 1280 900 jf.png
"""
import http.server, json, os, re, struct, subprocess, sys, tempfile, urllib.parse, zlib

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
        if not u.path.startswith("/Audio/"):
            return self.video(u.path, q)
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

    def video(self, path, q):
        """La libreria video finta (0.8.16)."""
        if 'Token="finto"' not in (self.headers.get("Authorization") or "") or MODO == "chiave":
            return self.errore(401, "unauthorized")
        m = re.match(r"^/Items/([0-9a-f]{32})/Images/(Primary|Backdrop|Thumb|Logo)$", path)
        if m:
            it = TUTTI.get(m.group(1))
            if not it or m.group(2) not in it["_img"]: return self.errore(404, "no image")
            data = png(int(m.group(1)[-6:], 16)); self.send_response(200); self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(data))); self.end_headers(); return self.wfile.write(data)
        r = rispondi(path, q)
        if r is None: return self.errore(404, "not found")
        data = json.dumps(r).encode(); self.send_response(200); self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

    def log_message(self, *a):
        pass


# ---------------- libreria video inventata ----------------
UTENTE = "u" * 32
def _id(n): return f"{n:032x}"
GENERI = ["Commedia", "Avventura", "Fantascienza", "Giallo", "Animazione", "Documentario", "Dramma"]
TUTTI = {}
def _metti(it, img=("Primary", "Backdrop")):
    it["_img"] = list(img); it["ImageTags"] = {k: "t" + it["Id"][-6:] for k in img if k != "Backdrop"}
    it["BackdropImageTags"] = ["b" + it["Id"][-6:]] if "Backdrop" in img else []
    TUTTI[it["Id"]] = it; return it
FILM = [_metti({"Id": _id(0x100 + i), "Type": "Movie", "Name": f"Film di prova {i + 1:02d}", "SortName": f"film di prova {i + 1:02d}",
                "ProductionYear": 1990 + i * 2, "Genres": [GENERI[i % 7], GENERI[(i + 3) % 7]], "CommunityRating": round(5 + (i * 7 % 40) / 10, 1),
                "RunTimeTicks": (85 + i * 3) * 600_000_000, "OfficialRating": ["T", "VM14", "VM18"][i % 3], "Overview": f"Trama inventata numero {i + 1}.",
                "DateCreated": f"2026-{1 + i % 12:02d}-10T10:00:00Z",
                "UserData": {"Played": i % 5 == 0, "PlayedPercentage": 37.5 if i == 3 else None, "PlaybackPositionTicks": 40 * 600_000_000 if i == 3 else 0}})
        for i in range(16)]
SERIE, EPISODI = [], {}
for s_i in range(3):
    sid = _id(0x200 + s_i)
    SERIE.append(_metti({"Id": sid, "Type": "Series", "Name": f"Serie di prova {s_i + 1}", "SortName": f"serie di prova {s_i + 1}", "ProductionYear": 2015 + s_i,
                         "Genres": [GENERI[s_i + 1]], "CommunityRating": 7.5 + s_i / 10, "Overview": "Serie inventata.", "ChildCount": 2,
                         "DateCreated": "2026-11-0%dT10:00:00Z" % (s_i + 1), "UserData": {"UnplayedItemCount": 6 - s_i}}))
    EPISODI[sid] = [_metti({"Id": _id(0x3000 + s_i * 100 + st * 10 + e), "Type": "Episode", "Name": f"Episodio {e}", "SeriesName": f"Serie di prova {s_i + 1}",
                            "SeriesId": sid, "SeriesPrimaryImageTag": "t" + sid[-6:], "ParentIndexNumber": st, "IndexNumber": e, "SeasonName": f"Stagione {st}",
                            "RunTimeTicks": 42 * 600_000_000, "Overview": f"Episodio {e} inventato.",
                            "UserData": {"Played": st == 1 and e <= s_i + 1, "PlayedPercentage": 50.0 if (st == 1 and e == s_i + 2) else None}}, ("Primary",))
                    for st in (1, 2) for e in (1, 2, 3)]
CANALI = [_metti({"Id": _id(0x500 + i), "Type": "TvChannel", "Name": f"Canale {i + 1}", "ChannelNumber": str(i + 1),
                  "CurrentProgram": {"Name": f"Programma {i + 1}", "StartDate": "2026-12-07T20:00:00Z", "EndDate": "2026-12-07T21:30:00Z"}}, ("Primary",))
          for i in range(6)]

def _filtra(L, q):
    if q.get("searchterm"): L = [x for x in L if q["searchterm"].lower() in x["Name"].lower()]
    if q.get("genres"): L = [x for x in L if q["genres"] in x.get("Genres", [])]
    s = (q.get("sortby") or "SortName").split(",")[0]
    L = sorted(L, key=lambda x: (x.get(s) is None, x.get(s) or 0) if s != "SortName" else x["SortName"], reverse=q.get("sortorder") == "Descending")
    return L

def _pubblico(x): return {k: v for k, v in x.items() if not k.startswith("_")}

def rispondi(path, q):
    if os.environ.get("JF_NUOVO") == "1":   # un Jellyfin senza le vie «/Users/<utente>/…»: solo quelle nuove
        if path.startswith("/Users/"): return None
        if q.get("userid") == UTENTE:
            path = {"/UserViews": f"/Users/{UTENTE}/Views", "/UserItems/Resume": f"/Users/{UTENTE}/Items/Resume"}.get(path, f"/Users/{UTENTE}" + path if path.startswith("/Items") else path)
    if path == f"/Users/{UTENTE}/Views":
        return {"Items": [{"Id": _id(1), "Name": "Film", "CollectionType": "movies"}, {"Id": _id(2), "Name": "Serie TV", "CollectionType": "tvshows"},
                          {"Id": _id(3), "Name": "Diretta TV", "CollectionType": "livetv"}]}
    if path == f"/Users/{UTENTE}/Items":
        tipi = (q.get("includeitemtypes") or "Movie,Series").split(",")
        L = _filtra([x for x in FILM + SERIE if x["Type"] in tipi], q)
        a, n = int(q.get("startindex") or 0), int(q.get("limit") or 100)
        return {"TotalRecordCount": len(L), "Items": [_pubblico(x) for x in L[a:a + n]]}
    if path == f"/Users/{UTENTE}/Items/Resume":
        return {"Items": [_pubblico(FILM[3])] + [_pubblico(e) for L in EPISODI.values() for e in L if e["UserData"].get("PlayedPercentage")]}
    if path == f"/Users/{UTENTE}/Items/Latest":
        return [_pubblico(x) for x in sorted(FILM + SERIE, key=lambda x: x["DateCreated"], reverse=True)][: int(q.get("limit") or 16)]
    m = re.match(rf"^/Users/{UTENTE}/Items/([0-9a-f]{{32}})$", path)
    if m: return _pubblico(TUTTI[m.group(1)]) if m.group(1) in TUTTI else None
    if path == "/Genres": return {"Items": [{"Name": g} for g in sorted(GENERI)]}
    m = re.match(r"^/Shows/([0-9a-f]{32})/Episodes$", path)
    if m: return {"Items": [_pubblico(e) for e in EPISODI.get(m.group(1), [])]} if m.group(1) in EPISODI else None
    if path == "/Shows/NextUp":
        L = [e for e in EPISODI.get(q.get("seriesid"), []) if not e["UserData"].get("Played")]
        return {"Items": [_pubblico(L[0])] if L else []}
    if path == "/LiveTv/Channels":
        a, n = int(q.get("startindex") or 0), int(q.get("limit") or 100)
        return {"TotalRecordCount": len(CANALI), "Items": [_pubblico(c) for c in CANALI[a:a + n]]}
    return None

def png(seme):
    """Un PNG 40×60 di un colore che dipende dall'id (la locandina finta)."""
    w, h = 40, 60; col = bytes([(seme * 37) % 256, (seme * 91) % 256, (seme * 53) % 256])
    raw = b"".join(b"\x00" + col * w for _ in range(h))
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")


if __name__ == "__main__":
    if os.environ.get("JF_SOLO_VIDEO") != "1": prepara()
    http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8766), H).serve_forever()

"""Attack / acceptance tests for the Beyond Words ward hub."""
import json, re, subprocess, threading, time, uuid, urllib.request, urllib.error, http.client

BASE = "localhost:3100"
HOST = "192.168.1.20:3100"          # pretend the tablet uses the laptop's LAN IP
ORIGIN = "http://" + HOST
results = []

def check(name, ok, detail=""):
    results.append((ok, name, detail))
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))

def req(method, path, body=None, cookie=None, origin=ORIGIN, ctype="application/json", raw=None, headers=None):
    c = http.client.HTTPConnection(BASE, timeout=10)
    h = {"Host": HOST}
    if origin: h["Origin"] = origin
    if ctype: h["Content-Type"] = ctype
    if cookie: h["Cookie"] = cookie
    if headers: h.update(headers)
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    c.request(method, path, body=data, headers=h)
    r = c.getresponse()
    text = r.read().decode()
    cookies = [v.split(";")[0] for k, v in r.getheaders() if k.lower() == "set-cookie"]
    return r.status, text, cookies, dict(r.getheaders())

def msg(tile="water", **kw):
    m = {"id": str(uuid.uuid4()), "tileId": tile, "urgent": tile in ("pain", "help"), "bed": "Bed 1",
         "language": "en", "text": "x", "time": int(time.time() * 1000)}
    m.update(kw)
    return m

# Touch the API so the store initialises and prints the setup code.
req("GET", "/api/tablet/session")
time.sleep(1)
log = open("/tmp/hub.log").read()
setup = re.search(r"Tablet setup code: ([A-Z0-9]{4}-[A-Z0-9]{4})", log).group(1)

# --- request hygiene on setup ---
s, *_ = req("POST", "/api/tablet/setup", {"setupCode": setup, "bed": "Bed 12"}, origin="http://evil.example")
check("Wrong Origin rejected (CSRF)", s == 403, s)
s, *_ = req("POST", "/api/tablet/setup", {"setupCode": setup, "bed": "Bed 12"}, origin=None)
check("Missing Origin rejected", s == 403, s)
s, *_ = req("POST", "/api/tablet/setup", raw=b"setupCode=x", ctype="text/plain")
check("Non-JSON body rejected", s == 415, s)
s, *_ = req("POST", "/api/tablet/setup", raw=json.dumps({"setupCode": "A" * 5000, "bed": "B"}).encode())
check("Oversized body (>2 KB) rejected", s == 413, s)
s, *_ = req("POST", "/api/tablet/setup", {"setupCode": setup, "bed": "<script>"})
check("Malicious bed label rejected", s == 400, s)

# --- tablet setup ---
s, t, ck, hd = req("POST", "/api/tablet/setup", {"setupCode": setup, "bed": "Bed 12"})
tablet = ck[0] if ck else None
check("Tablet set up with correct code (LAN origin accepted)", s == 200 and tablet and tablet.startswith("bw_tablet_session="), s)
sc = [v for k, v in hd.items() if k.lower() == "set-cookie"]
check("Cookie is HttpOnly + Secure + SameSite=Strict",
      bool(sc) and all(x in sc[0].lower() for x in ("httponly", "secure", "samesite=strict")), sc[0][:80] if sc else "")
s, *_ = req("POST", "/api/tablet/setup", {"setupCode": setup, "bed": "Bed 99"})
check("Setup code is single-use", s == 401, s)

# --- messages without auth ---
s, *_ = req("POST", "/api/tablet/message", msg())
check("Message without tablet cookie -> 401", s == 401, s)
s, *_ = req("POST", "/api/tablet/message", msg(), cookie="bw_tablet_session=forged")
check("Message with forged token -> 401", s == 401, s)

# --- nurse pairing ---
s, t, *_ = req("POST", "/api/tablet/pair-code", {}, cookie=tablet)
code = json.loads(t).get("code") if s == 200 else None
check("Tablet gets a 6-digit pair code", bool(code and re.fullmatch(r"\d{6}", code)), s)
s, t, ck, _ = req("POST", "/api/nurse/pair", {"code": code})
nurse = ck[0] if ck else None
check("Nurse pairs with the code", s == 200 and nurse and nurse.startswith("bw_nurse_session="), s)
s, *_ = req("POST", "/api/nurse/pair", {"code": code}, headers={"X-Forwarded-For": "10.0.0.9"})
check("Pair code is single-use", s == 401, s)

s, *_ = req("POST", "/api/tablet/message", msg(), cookie=nurse.replace("bw_nurse_session", "bw_tablet_session"))
check("Nurse token cannot send as a tablet", s == 401, s)

# --- open the nurse stream and capture events ---
events = []
def stream():
    c = http.client.HTTPConnection(BASE, timeout=30)
    c.request("GET", "/api/nurse/stream", headers={"Host": HOST, "Cookie": nurse})
    r = c.getresponse()
    events.append(("status", r.status))
    buf = b""
    try:
        while True:
            chunk = r.read1(4096) if hasattr(r, "read1") else r.read(1)
            if not chunk: events.append(("closed", None)); break
            buf += chunk
            while b"\n\n" in buf:
                block, buf = buf.split(b"\n\n", 1)
                for line in block.decode().splitlines():
                    if line.startswith("data: "): events.append(("data", json.loads(line[6:])))
    except Exception as e:
        events.append(("closed", str(e)))
threading.Thread(target=stream, daemon=True).start()
time.sleep(1.5)
s, *_ = req("GET", "/api/nurse/stream", cookie=None)
check("Stream without nurse cookie -> 401", s == 401, s)

# fake bed + fake urgent are overwritten by the hub
m = msg("pain", bed="HACKED", urgent=False)
t0 = time.time()
s, *_ = req("POST", "/api/tablet/message", m, cookie=tablet)
time.sleep(1)
got = [e[1] for e in events if e[0] == "data"]
check("Valid message relayed to paired nurse", s == 200 and any(g["id"] == m["id"] for g in got), s)
g = next((g for g in got if g["id"] == m["id"]), {})
check("Fake bed replaced with tablet's real bed", g.get("bed") == "Bed 12", g.get("bed"))
check("Fake urgent flag corrected by hub", g.get("urgent") is True, g.get("urgent"))

s, *_ = req("POST", "/api/tablet/message", msg("hack"), cookie=tablet)
check("Unknown tile rejected", s == 400, s)
s, *_ = req("POST", "/api/tablet/message", dict(msg(), cmd="rm -rf"), cookie=tablet)
check("Extra/injected field rejected", s == 400, s)
s, *_ = req("POST", "/api/tablet/message", msg(time=int(time.time() * 1000) - 3600_000), cookie=tablet)
check("Old (replayed) message rejected", s == 400, s)
before = len([e for e in events if e[0] == "data"])
req("POST", "/api/tablet/message", m, cookie=tablet)
time.sleep(0.5)
check("Duplicate id not delivered twice", len([e for e in events if e[0] == "data"]) == before)

# rate limit: 1 already sent; send until 429
codes = [req("POST", "/api/tablet/message", msg(), cookie=tablet)[0] for _ in range(10)]
check("Flood: 11th message in a minute -> 429", codes[:9] == [200] * 9 and codes[9] == 429, codes)

# --- brute force on pairing (spoofing X-Forwarded-For to dodge per-IP limits) ---
statuses = []
for i in range(12):
    s, *_ = req("POST", "/api/nurse/pair", {"code": f"{i:06d}"}, headers={"X-Forwarded-For": f"10.9.9.{i}"})
    statuses.append(s)
locked = statuses.index(429) if 429 in statuses else -1
check("Brute force with faked IPs still locked out (global limit)", locked != -1 and locked <= 10, statuses)

# --- unpair all closes the nurse stream ---
s, *_ = req("POST", "/api/tablet/unpair-all", {}, cookie=tablet)
time.sleep(1)
check("Unpair-all closes nurse stream", s == 200 and any(e[0] == "closed" for e in events), s)
s, t, *_ = req("GET", "/api/nurse/session", cookie=nurse)
check("Nurse session invalid after unpair", json.loads(t).get("paired") is False, t)

# --- headers and logs ---
_, _, _, hd = req("GET", "/api/nurse/session")
check("API responses are no-store", "no-store" in hd.get("Cache-Control", hd.get("cache-control", "")))
log = open("/tmp/hub.log").read()
leaks = [x for x in (code, tablet.split("=", 1)[1], nurse.split("=", 1)[1], "HACKED", '"text"') if x and x in log]
check("Server log contains no codes, tokens or message text", not leaks, leaks)

print(f"\n{sum(r[0] for r in results)}/{len(results)} checks passed")

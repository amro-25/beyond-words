"""Beyond Words message hub.

Every module connects to ws://<host>:8765/<module-name> and sends JSON messages.
The hub forwards each message to all OTHER connected modules and logs it.

Run:  python integration/hub.py            (logs everything except gaze.sample)
      python integration/hub.py --log-gaze (also logs gaze samples; large files)
"""
import argparse
import asyncio
import json
import pathlib
import time

from websockets.asyncio.server import broadcast, serve
from websockets.exceptions import ConnectionClosed

CLIENTS = {}  # websocket -> module name


def now_ms():
    return int(time.time() * 1000)


def make(type_, **fields):
    return json.dumps({"type": type_, "v": 1, "ts": now_ms(), "source": "hub", **fields})


def announce_presence():
    broadcast(list(CLIENTS), make("hub.presence", clients=sorted(CLIENTS.values())))


async def main(args):
    log_dir = pathlib.Path(__file__).resolve().parent.parent / "logs"
    log_dir.mkdir(exist_ok=True)
    log_path = log_dir / time.strftime("session-%Y%m%d-%H%M%S.jsonl")
    log = open(log_path, "a", encoding="utf-8")

    async def handler(ws):
        name = ws.request.path.strip("/") or "anon"
        CLIENTS[ws] = name
        print(f"+ {name} connected  ({len(CLIENTS)} clients)")
        announce_presence()
        try:
            async for raw in ws:
                try:
                    msg = json.loads(raw)
                    if not isinstance(msg, dict) or not isinstance(msg.get("type"), str):
                        raise ValueError
                except ValueError:
                    await ws.send(make("hub.error", error="message must be a JSON object with a string 'type'"))
                    continue
                msg.setdefault("v", 1)
                msg.setdefault("ts", now_ms())
                msg.setdefault("source", name)
                out = json.dumps(msg, ensure_ascii=False)
                if args.log_gaze or msg["type"] != "gaze.sample":
                    log.write(out + "\n")
                    log.flush()
                broadcast([c for c in CLIENTS if c is not ws], out)
        except ConnectionClosed:
            pass  # module crashed or was killed; treat as a normal disconnect
        finally:
            CLIENTS.pop(ws, None)
            print(f"- {name} disconnected ({len(CLIENTS)} clients)")
            announce_presence()

    async with serve(handler, args.host, args.port):
        print(f"Hub on ws://{args.host}:{args.port}  - logging to {log_path}")
        await asyncio.get_running_loop().create_future()  # run forever


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="localhost", help="use 0.0.0.0 to accept other laptops on the same Wi-Fi")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--log-gaze", action="store_true")
    try:
        asyncio.run(main(p.parse_args()))
    except KeyboardInterrupt:
        pass

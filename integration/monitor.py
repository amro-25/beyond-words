"""Prints every message passing through the hub.

Run:  python integration/monitor.py           (hides gaze.sample)
      python integration/monitor.py --gaze    (shows gaze.sample too)
"""
import argparse
import asyncio
import json

from websockets.asyncio.client import connect


async def main(args):
    async with connect(f"ws://{args.host}:{args.port}/monitor") as ws:
        print("monitor connected")
        async for raw in ws:
            msg = json.loads(raw)
            if msg.get("type") == "gaze.sample" and not args.gaze:
                continue
            print(json.dumps(msg, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="localhost")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--gaze", action="store_true")
    try:
        asyncio.run(main(p.parse_args()))
    except KeyboardInterrupt:
        pass

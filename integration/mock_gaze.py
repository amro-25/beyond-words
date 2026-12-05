"""Fake eye tracker: looks at each board target for a while, with jitter and blinks.

Uses the GUI's board.layout if one arrives; otherwise assumes a 2 x 4 grid.
Run:  python integration/mock_gaze.py [--dwell 2.0] [--hz 30]
"""
import argparse
import asyncio
import json
import random

from websockets.asyncio.client import connect


def default_layout():
    targets, cols, rows = [], 4, 2
    for r in range(rows):
        for c in range(cols):
            targets.append({"id": f"cell{r * cols + c}", "x": c / cols, "y": r / rows, "w": 1 / cols, "h": 1 / rows})
    return targets


async def main(args):
    layout = default_layout()
    async with connect(f"ws://{args.host}:{args.port}/mock-gaze") as ws:

        async def listen():
            nonlocal layout
            async for raw in ws:
                msg = json.loads(raw)
                if msg.get("type") == "board.layout" and msg.get("targets"):
                    layout = msg["targets"]
                    print(f"got board.layout with {len(layout)} targets")

        asyncio.create_task(listen())
        await ws.send(json.dumps({"type": "gaze.status", "state": "tracking", "detail": "mock"}))
        print("sending mock gaze... Ctrl+C to stop")
        while True:
            t = random.choice(layout)
            cx, cy = t["x"] + t["w"] / 2, t["y"] + t["h"] / 2
            print(f"looking at {t['id']}")
            for _ in range(int(args.dwell * args.hz)):
                blink = random.random() < 0.02
                await ws.send(json.dumps({
                    "type": "gaze.sample",
                    "x": round(min(max(cx + random.gauss(0, 0.02), 0), 1), 4),
                    "y": round(min(max(cy + random.gauss(0, 0.02), 0), 1), 4),
                    "conf": 0.0 if blink else 0.9,
                    "valid": not blink,
                }))
                await asyncio.sleep(1 / args.hz)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="localhost")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--dwell", type=float, default=2.0, help="seconds spent on each target")
    p.add_argument("--hz", type=float, default=30)
    try:
        asyncio.run(main(p.parse_args()))
    except KeyboardInterrupt:
        pass

"""Fake switch: press Enter in this terminal to send switch.press.

Run:  python integration/mock_switch.py
"""
import argparse
import asyncio
import json

from websockets.asyncio.client import connect


async def main(args):
    async with connect(f"ws://{args.host}:{args.port}/mock-switch") as ws:
        print("Press Enter to send a switch press (Ctrl+C to quit)")
        loop = asyncio.get_running_loop()
        while True:
            await loop.run_in_executor(None, input)
            await ws.send(json.dumps({"type": "switch.press", "switch_id": "main"}))
            print("switch.press sent")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--host", default="localhost")
    p.add_argument("--port", type=int, default=8765)
    try:
        asyncio.run(main(p.parse_args()))
    except (KeyboardInterrupt, EOFError):
        pass

"""Generate the narration L01..L20 from SCRIPT.md with a Microsoft neural voice (edge-tts).

python tts.py                  -> voice/L01.mp3 ... voice/L20.mp3
python tts.py --voice en-US-GuyNeural --rate -5%
"""
import asyncio, argparse
from pathlib import Path
import edge_tts

ROOT = Path(__file__).parent
VOICE_DIR = ROOT / "voice"
VOICE_DIR.mkdir(exist_ok=True)

# Spoken forms so the voice reads product names and numbers naturally.
SAY = {"PRD": "P R D", "Rovo": "Rovo", "Forge SQL": "Forge S Q L", "LLMs": "L L Ms"}


def script_lines():
    lines = {}
    for block in (ROOT / "SCRIPT.md").read_text(encoding="utf-8").split("**L")[1:]:
        lid, rest = block.split("**", 1)
        text = " ".join(rest.strip().split("\n\n")[0].split()).lstrip("—- ").strip()
        for k, v in SAY.items():
            text = text.replace(k, v)
        lines["L" + lid.strip()] = text
    return lines


async def main(voice, rate):
    for lid, text in script_lines().items():
        out = VOICE_DIR / f"{lid}.mp3"
        if out.exists() and out.stat().st_size > 2000:
            continue
        for attempt in range(1, 6):
            try:
                await edge_tts.Communicate(text, voice, rate=rate).save(str(out))
                if out.stat().st_size > 2000:
                    break
            except Exception as e:  # transient service errors
                print(lid, "retry", attempt, type(e).__name__)
                await asyncio.sleep(2 * attempt)
        else:
            raise SystemExit(f"{lid}: could not generate audio. Text was: {text}")
        print(lid, out.stat().st_size, "bytes")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="en-US-AndrewNeural")
    ap.add_argument("--rate", default="-4%")
    a = ap.parse_args()
    asyncio.run(main(a.voice, a.rate))

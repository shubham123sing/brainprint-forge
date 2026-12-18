"""Record the voiceover line by line with the PC microphone.

Run:  python record_voice.py          (all lines L01-L20)
      python record_voice.py L07      (start from / redo one line)

For each line: press Enter to START, read the line, press Enter to STOP.
Then: Enter = keep and go to next, p = play back, r = record again, q = quit.
Files are saved as voice/L01.wav, voice/L02.wav, ...
"""
import os, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).parent
VOICE = ROOT / "voice"
VOICE.mkdir(exist_ok=True)
FF = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe")
FFPLAY = FF.replace("ffmpeg.exe", "ffplay.exe")
MIC = "audio=Microphone Array (2- Intel® Smart Sound Technology for Digital Microphones)"

lines = {}
for block in (ROOT / "SCRIPT.md").read_text(encoding="utf-8").split("**L")[1:]:
    lid, rest = block.split("**", 1)
    lines["L" + lid.strip()] = " ".join(rest.strip().split("\n\n")[0].split()).lstrip("—- ").strip()

ids = list(lines)
if len(sys.argv) > 1 and sys.argv[1] in lines:
    ids = ids[ids.index(sys.argv[1]):]


def record(out):
    p = subprocess.Popen([FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "dshow", "-i", MIC,
                          "-ac", "1", "-ar", "48000", str(out)], stdin=subprocess.PIPE)
    start = time.time()
    input("   ● RECORDING… press Enter when you finish the line ")
    p.communicate(b"q")
    return time.time() - start


def play(path):
    subprocess.run([FFPLAY, "-nodisp", "-autoexit", "-loglevel", "error", str(path)])


print("\nBrainPrint Panel voiceover — speak slowly and clearly. Leave a short pause before and after.\n")
for i, lid in enumerate(ids):
    out = VOICE / f"{lid}.wav"
    print("=" * 78)
    print(f"{lid}  ({i + 1}/{len(ids)})\n\n   {lines[lid]}\n")
    while True:
        input("   Press Enter to START recording ")
        secs = record(out)
        print(f"   saved {out.name} ({secs:.1f}s)")
        choice = input("   Enter = next · p = play back · r = redo · q = quit: ").strip().lower()
        while choice == "p":
            play(out)
            choice = input("   Enter = next · p = play back · r = redo · q = quit: ").strip().lower()
        if choice == "r":
            continue
        if choice == "q":
            print("Stopped. Run again later with: python record_voice.py", lid)
            sys.exit(0)
        break
print("\nAll lines recorded. Tell Claude: 'voice done'.")

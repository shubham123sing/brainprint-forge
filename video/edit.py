"""Assemble the BrainPrint Panel demo video with ffmpeg.

python edit.py            -> out/draft.mp4 (captions burned in, no voice) + out/captions.srt
python edit.py --voice    -> out/final.mp4 using voice/L01..L20.* (each scene stretches to fit its lines)
"""
import json, subprocess, sys, glob, os
from pathlib import Path

ROOT = Path(__file__).parent
RAW, CARDS, OUT, VOICE, TMP = ROOT / "raw", ROOT / "cards", ROOT / "out", ROOT / "voice", ROOT / "out" / "seg"
FF = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe")
FP = FF.replace("ffmpeg.exe", "ffprobe.exe")
FPS = 30
# raw capture is 1070x776; place it at height 900 on the 1920x1080 canvas
APP_H = 830
APP_W = round(1070 * APP_H / 776 / 2) * 2
APP_X, APP_Y = (1920 - APP_W) // 2, 104   # leaves ~140px at the bottom for captions

# Each scene: budget (s), lines (voice ids), segments.
# Segment: (src, start, end, opts) opts: speed (playback factor), lt (lower-third card), fixed (don't auto-scale)
SCENES = [
    dict(name="1 cold open", budget=20, lines=["L01", "L02"], anchors={"L01": 1, "L02": 2}, segs=[
        ("card:title", 0, 5, {}),
        ("s5_panel", 100, 110, {"lt": "fictional"}),
        ("s5_panel", 116, 123, {}),
    ]),
    dict(name="2 problem", budget=18, lines=["L03", "L04"], segs=[
        ("s6_premortem", 0, 5, {"lt": "fictional"}),
        ("s5_panel", 0, 12, {}),
    ]),
    dict(name="3 build a brain", budget=32, lines=["L05", "L06"], anchors={"L06": 1}, segs=[
        ("s3_library_talk", 0, 8, {}),
        ("s3_library_talk", 11, 23, {}),
        ("s3_library_talk", 36, 50, {"lt": "quote"}),
    ]),
    dict(name="4 measured", budget=34, lines=["L07", "L08", "L09"], anchors={"L08": 2}, segs=[
        ("s4_quiz", 8, 22, {}),
        ("s4_quiz", 25, 33, {}),
        ("s4_quiz", 40, 59, {"lt": "weak", "fixed": True}),
    ]),
    dict(name="5 ask the panel", budget=62, lines=["L10", "L11", "L12", "L13"], anchors={"L11": 3, "L12": 5, "L13": 6}, segs=[
        ("s5_panel", 13, 24, {}),
        ("s5_panel", 24, 62, {"speed": 5, "lt": "speed", "fixed": True}),
        ("s5_panel", 85, 97, {}),
        ("s5_panel", 100, 112, {}),
        ("s5_panel", 115, 123, {}),
        ("s5_panel", 126, 146, {}),
        ("s5_panel", 146, 153, {}),
    ]),
    dict(name="6 epic pre-mortem", budget=42, lines=["L14", "L15"], anchors={"L15": 2}, segs=[
        ("s6_premortem", 8, 21, {}),
        ("s6_premortem", 21, 60, {"speed": 5, "lt": "speed", "fixed": True}),
        ("s6_premortem", 60, 68, {}),
        ("s6_premortem", 117, 132, {}),
        ("s6_premortem", 138, 150, {"lt": "issue"}),
    ]),
    dict(name="7 rovo agent", budget=44, lines=["L16", "L17"], anchors={"L16": 1, "L17": 4}, segs=[
        ("s7_rovo", 22, 28, {}),
        ("s7_rovo", 38, 50, {}),
        ("s7_rovo", 58, 76, {"lt": "confirm"}),
        ("s7_rovo", 76, 136, {"speed": 6, "lt": "speed", "fixed": True}),
        ("s7_rovo", 138, 158, {}),
    ]),
    dict(name="8 under the hood", budget=15, lines=["L18"], segs=[("card:architecture", 0, 15, {})]),
    dict(name="9 close", budget=9, lines=["L19", "L20"], segs=[("card:close", 0, 9, {})]),
]

SCRIPT = {}  # line id -> text, parsed from SCRIPT.md
for block in (ROOT / "SCRIPT.md").read_text(encoding="utf-8").split("**L")[1:]:
    lid, rest = block.split("**", 1)
    SCRIPT["L" + lid.strip()] = " ".join(rest.strip().split("\n\n")[0].replace("—", "-").split()).lstrip("- ").strip()


def run(args):
    r = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr)


def duration(path):
    return float(subprocess.check_output([FP, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]).strip())


def voice_file(lid):
    hits = [p for p in glob.glob(str(VOICE / f"{lid}.*")) if not p.endswith(".txt")]
    return Path(hits[0]) if hits else None


def render_segment(i, src, a, b, speed, lt, out):
    """Render one 1920x1080 segment of (b-a)/speed seconds."""
    length = (b - a) / speed
    if src.startswith("card:"):
        run(["-loop", "1", "-t", f"{length:.3f}", "-i", str(CARDS / f"{src[5:]}.png"),
             "-vf", f"fps={FPS},format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "18", str(out)])
        return length
    inputs = ["-loop", "1", "-i", str(CARDS / "canvas.png"), "-ss", f"{a}", "-to", f"{b}", "-i", str(RAW / f"{src}.mp4")]
    fc = (f"[1:v]setpts=(PTS-STARTPTS)/{speed},scale={APP_W}:{APP_H}:flags=lanczos,"
          f"pad={APP_W + 8}:{APP_H + 8}:4:4:color=0x7B61FF[app];"
          f"[0:v][app]overlay={APP_X - 4}:{APP_Y - 4}:shortest=1[v0]")
    last = "v0"
    if lt:
        inputs += ["-loop", "1", "-i", str(CARDS / f"lt_{lt}.png")]
        fc += f";[{last}][2:v]overlay=0:0:shortest=1[v1]"
        last = "v1"
    fc += f";[{last}]fps={FPS},format=yuv420p,trim=duration={length:.3f}[out]"
    run([*inputs, "-filter_complex", fc, "-map", "[out]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", str(out)])
    return length


def fmt(t):
    h, m = int(t // 3600), int(t % 3600 // 60)
    s = t % 60
    return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}"


def main(with_voice):
    OUT.mkdir(exist_ok=True); TMP.mkdir(parents=True, exist_ok=True)
    seg_files, srt, audio, t0 = [], [], [], 0.0
    plan = []
    for si, sc in enumerate(SCENES):
        voice_len = 0.0
        if with_voice:
            for lid in sc["lines"]:
                vf = voice_file(lid)
                if not vf:
                    raise SystemExit(f"missing voice file for {lid}")
                voice_len += duration(vf) + 0.35
        target = max(sc["budget"], voice_len + 1.0) if with_voice else sc["budget"]
        natural = [((b - a) / o.get("speed", 1), o.get("fixed", False)) for _, a, b, o in sc["segs"]]
        fixed = sum(l for l, f in natural if f)
        flex = sum(l for l, f in natural if not f)
        anchors = sc.get("anchors", {})
        line_lens = {lid: (duration(voice_file(lid)) if with_voice else max(2.5, len(SCRIPT.get(lid, "").split()) / 2.6))
                     for lid in sc["lines"]}
        for _ in range(30):  # grow the scene until anchored lines fit inside it
            k = max(0.5, flex / max(1.0, target - fixed))  # >1 speeds flexible segments up, <1 slows them
            seg_lens = [l if f else l / k for l, f in natural]
            seg_starts = [sum(seg_lens[:i]) for i in range(len(seg_lens))]
            starts, cur = {}, 0.4
            for lid in sc["lines"]:
                if lid in anchors:
                    cur = max(cur, seg_starts[anchors[lid]] + 0.3)
                starts[lid] = cur
                cur += line_lens[lid] + 0.35
            if cur <= sum(seg_lens) + 0.2 or len(sc["segs"]) == 1 and sc["segs"][0][0].startswith("card:"):
                break
            target += cur - sum(seg_lens) + 0.3
        scene_len = 0.0
        for gi, (src, a, b, o) in enumerate(sc["segs"]):
            speed = o.get("speed", 1) * (1 if o.get("fixed") else k)
            if src.startswith("card:"):
                speed = 1
                b = a + (target - fixed - (flex - (b - a)) / k) if len(sc["segs"]) == 1 else b
            out = TMP / f"s{si}_{gi}.mp4"
            scene_len += render_segment(gi, src, a, b, speed, o.get("lt"), out)
            seg_files.append(out)
        # captions: spread the scene's lines across the scene (or align to voice)
        for lid in sc["lines"]:
            cursor, ln = t0 + starts[lid], line_lens[lid]
            if with_voice:
                audio.append((voice_file(lid), cursor))
            srt.append((cursor, cursor + ln, SCRIPT.get(lid, "")))
        plan.append(dict(scene=sc["name"], start=round(t0, 1), length=round(scene_len, 1), speedup=round(k, 2)))
        t0 += scene_len

    (OUT / "captions.srt").write_text(
        "\n".join(f"{i + 1}\n{fmt(a)} --> {fmt(min(b, t0))}\n{txt}\n" for i, (a, b, txt) in enumerate(srt)), encoding="utf-8")
    lst = OUT / "list.txt"
    lst.write_text("".join(f"file '{p.as_posix()}'\n" for p in seg_files), encoding="utf-8")
    video = OUT / "video_only.mp4"
    run(["-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(video)])

    if with_voice:
        # 1) mix all voice lines into one WAV exactly as long as the video
        inputs, parts = [], []
        for j, (vf, start) in enumerate(audio):
            inputs += ["-i", str(vf)]
            parts.append(f"[{j}:a]aresample=48000,aformat=channel_layouts=mono,"
                         f"loudnorm=I=-16:TP=-1.5:LRA=11,adelay={int(start * 1000)}:all=1[a{j}]")
        mix = (";".join(parts) + ";" + "".join(f"[a{j}]" for j in range(len(audio)))
               + f"amix=inputs={len(audio)}:normalize=0,apad,atrim=0:{t0:.3f},aresample=48000[aout]")
        wav = OUT / "voice_mix.wav"
        run([*inputs, "-filter_complex", mix, "-map", "[aout]", str(wav)])
        # 2) mux video + voice
        run(["-i", str(video), "-i", str(wav), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
             "-movflags", "+faststart", str(OUT / "final.mp4")])
        # 3) optional version with burned-in captions
        srt_path = (OUT / "captions.srt").as_posix().replace(":", "\\:")
        style = ("FontName=Segoe UI,FontSize=12,PrimaryColour=&H00FFFFFF,BackColour=&H00000000,BorderStyle=4,"
                 "Outline=0,Shadow=0,MarginV=6,MarginL=40,MarginR=40")
        run(["-i", str(OUT / "final.mp4"), "-vf", f"subtitles='{srt_path}':force_style='{style}'", "-c:v", "libx264",
             "-preset", "medium", "-crf", "20", "-c:a", "copy", "-movflags", "+faststart", str(OUT / "final_captioned.mp4")])
        result = OUT / "final.mp4"
    else:
        srt_path = (OUT / "captions.srt").as_posix().replace(":", "\\:")
        style = "FontName=Segoe UI,FontSize=12,PrimaryColour=&H00FFFFFF,BackColour=&H00000000,BorderStyle=4,Outline=0,Shadow=0,MarginV=6,MarginL=40,MarginR=40"
        run(["-i", str(video), "-vf", f"subtitles='{srt_path}':force_style='{style}'", "-c:v", "libx264", "-preset", "medium",
             "-crf", "20", str(OUT / "draft.mp4")])
        result = OUT / "draft.mp4"
    print(json.dumps(plan, indent=1))
    print(f"TOTAL {t0:.1f}s -> {result}")


if __name__ == "__main__":
    main("--voice" in sys.argv)

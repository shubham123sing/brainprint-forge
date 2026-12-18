"""Render 1920x1080 title/architecture/closing cards and the background canvas for the demo video."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent / "cards"
OUT.mkdir(exist_ok=True)
W, H = 1920, 1080
BG = (24, 20, 46)          # deep indigo
ACCENT = (123, 97, 255)    # purple (matches app icon)
TEXT = (245, 244, 255)
MUTED = (178, 172, 214)
F = "C:/Windows/Fonts/"
def font(name, size): return ImageFont.truetype(F + name, size)
BOLD, SEMI, REG = "segoeuib.ttf", "seguisb.ttf", "segoeui.ttf"


def base():
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    # soft diagonal glow
    for i in range(0, 900, 6):
        a = int(26 * (1 - i / 900))
        d.ellipse([W - 700 - i // 2, -500 - i // 2, W + 400 + i // 2, 500 + i // 2], outline=(BG[0] + a, BG[1] + a // 2, BG[2] + a * 2))
    return im, d


def logo(d, x, y, s=1.0):
    r = int(54 * s)
    d.rounded_rectangle([x, y, x + 2 * r, y + 2 * r], radius=int(22 * s), fill=ACCENT)
    pts = [(x + int(0.66 * r), y + int(0.75 * r)), (x + int(1.34 * r), y + int(0.75 * r)), (x + r, y + int(1.33 * r))]
    for a in pts:
        for b in pts:
            d.line([a, b], fill=TEXT, width=max(2, int(4 * s)))
    for p in pts:
        d.ellipse([p[0] - int(9 * s), p[1] - int(9 * s), p[0] + int(9 * s), p[1] + int(9 * s)], fill=TEXT)


def centered(d, y, text, f, fill):
    w = d.textlength(text, font=f)
    d.text(((W - w) / 2, y), text, font=f, fill=fill)


def title_card():
    im, d = base()
    logo(d, W // 2 - 54, 250)
    centered(d, 400, "BrainPrint Panel", font(BOLD, 110), TEXT)
    centered(d, 545, "Rehearse the review before the review.", font(SEMI, 52), MUTED)
    centered(d, 680, "Forge app for Confluence · Jira · Rovo", font(REG, 38), ACCENT)
    centered(d, 940, "Demo uses Halden Works, a fictional company with synthetic data.", font(REG, 30), MUTED)
    im.save(OUT / "title.png")


def close_card():
    im, d = base()
    logo(d, W // 2 - 54, 260)
    centered(d, 410, "BrainPrint Panel", font(BOLD, 100), TEXT)
    centered(d, 545, "Rehearse the review before the review.", font(SEMI, 50), MUTED)
    d.rounded_rectangle([360, 690, W - 360, 790], radius=24, outline=ACCENT, width=3)
    centered(d, 712, "Rehearsal, not a substitute for asking the real people.", font(SEMI, 40), TEXT)
    centered(d, 930, "github.com/shubham123sing/brainprint-forge   ·   Codegeist 2026", font(REG, 30), MUTED)
    im.save(OUT / "close.png")


def box(d, x, y, w, h, title, lines, fill=(40, 34, 78)):
    d.rounded_rectangle([x, y, x + w, y + h], radius=22, fill=fill, outline=ACCENT, width=3)
    d.text((x + 28, y + 22), title, font=font(BOLD, 38), fill=TEXT)
    for i, ln in enumerate(lines):
        d.text((x + 28, y + 82 + i * 44), ln, font=font(REG, 30), fill=MUTED)


def arrow(d, x1, y1, x2, y2):
    d.line([x1, y1, x2, y2], fill=ACCENT, width=6)
    import math
    ang = math.atan2(y2 - y1, x2 - x1)
    for s in (-0.45, 0.45):
        d.line([x2, y2, x2 - 26 * math.cos(ang + s), y2 - 26 * math.sin(ang + s)], fill=ACCENT, width=6)


def arch_card():
    im, d = base()
    d.text((120, 80), "Under the hood — 100% Atlassian Forge", font=font(BOLD, 64), fill=TEXT)
    d.text((120, 172), "Runs on Atlassian · no egress · no API keys · no data leaves Atlassian", font=font(SEMI, 34), fill=ACCENT)
    box(d, 120, 300, 520, 300, "Surfaces (UI Kit)", ["Confluence: Brain Library,", "  Ask the panel (byline)", "Jira: Epic pre-mortem", "Rovo agent + 6 actions + skill"])
    box(d, 760, 300, 480, 300, "Async queue", ["Forge events consumer", "≤ 5 brains + 1 synthesis", "= max 6 LLM calls / panel", "progress polled every 2 s"])
    box(d, 1360, 300, 440, 300, "Forge LLMs", ["Claude Haiku per brain", "Claude Sonnet synthesis", "JSON validated in code"])
    box(d, 760, 680, 1040, 290, "Forge SQL belief graph", ["brain · belief(verbatim quote) · message · probe · check_run", "panel · response · edge (HOLDS, CITES, DERIVED_FROM…)", "Quote checked as a substring · citations filtered to supplied ids", "Accuracy vs majority baseline · 4-fold cross-validation"])
    box(d, 120, 680, 520, 290, "Honesty rules", ["Roles, never named colleagues", "Weak brains flagged", "Writes only on explicit click", "Rehearsal label everywhere"], fill=(52, 30, 70))
    arrow(d, 640, 450, 752, 450)
    arrow(d, 1240, 450, 1352, 450)
    arrow(d, 1000, 600, 1000, 672)
    im.save(OUT / "architecture.png")


def lower_third(text, name):
    """Transparent PNG caption bar for overlays (1920x1080)."""
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = font(SEMI, 32)
    w = d.textlength(text, font=f)
    x0 = (W - w) / 2 - 30
    d.rounded_rectangle([x0, 18, x0 + w + 60, 84], radius=16, fill=(123, 97, 255, 255))
    d.text((x0 + 30, 28), text, font=f, fill=(255, 255, 255))
    im.save(OUT / f"lt_{name}.png")


def canvas():
    im, d = base()
    d.text((48, 30), "BrainPrint Panel", font=font(BOLD, 34), fill=TEXT)
    f = font(REG, 24)
    note = "Halden Works · fictional, synthetic data"
    d.text((W - 48 - d.textlength(note, font=f), 38), note, font=f, fill=MUTED)
    im.save(OUT / "canvas.png")


if __name__ == "__main__":
    title_card(); close_card(); arch_card(); canvas()
    for name, text in {
        "fictional": "Halden Works is fictional · synthetic data",
        "speed": "AI response time cut for length (real run ≈ 60 s)",
        "quote": "Every belief keeps its verbatim quote, checked in code",
        "weak": "Weak brain flagged — not better than baseline",
        "confirm": "Rovo asks for confirmation before running an action",
        "issue": "Risk issue lists the brains + exact quotes behind it",
    }.items():
        lower_third(text, name)
    print("cards:", sorted(p.name for p in OUT.iterdir()))

from PIL import Image, ImageDraw, ImageFont
W,H=1500,1000; BG=(24,20,46); AC=(123,97,255); TX=(245,244,255); MU=(178,172,214)
F="C:/Windows/Fonts/"; f=lambda n,s: ImageFont.truetype(F+n,s)
items=[
 ("scorecard","1  Every brain is measured","Accuracy vs a majority baseline. Support lead does not beat it, so it is flagged weak."),
 ("talk","2  Build a brain by talking as a role","Each belief keeps its verbatim quote, highlighted in your own words. The quote is checked in code."),
 ("quiz","3  Predict first, then reveal","The brain locks its prediction before you answer; the check counts toward accuracy."),
 ("security","4  Ask the panel on a Confluence PRD","Each brain answers in its own voice and cites only beliefs it actually holds."),
 ("synthesis","5  Agreements, clashes, a joint solution","Plus the questions to ask the real stakeholders. Posted as a labelled page comment."),
 ("risks","6  Epic pre-mortem in Jira","\"Imagine this epic failed. Why?\" Risks raised by named role-brains."),
 ("issue","7  Risks become Jira issues","Created only on an explicit click, listing the brains and exact quotes behind each risk."),
 ("rovo","8  BrainPrint Panel Rovo agent","6 Forge actions + a reusable rovo:skill. Starts a panel from chat, asks for confirmation."),
]
for i,(fr,title,sub) in enumerate(items,1):
    im=Image.new("RGB",(W,H),BG); d=ImageDraw.Draw(im)
    d.text((60,40),title,font=f("segoeuib.ttf",52),fill=TX)
    d.text((60,112),sub,font=f("segoeui.ttf",29),fill=MU)
    shot=Image.open(f"out/frames/{fr}.png").convert("RGB")
    h=800; w=int(shot.width*h/shot.height)
    if w>W-120: w=W-120; h=int(shot.height*w/shot.width)
    shot=shot.resize((w,h),Image.LANCZOS)
    x=(W-w)//2; y=170+(H-170-h)//2
    d.rounded_rectangle([x-5,y-5,x+w+5,y+h+5],radius=10,fill=AC)
    im.paste(shot,(x,y))
    d.text((W-60-d.textlength("Halden Works · fictional, synthetic data",font=f("segoeui.ttf",22)),62),"Halden Works · fictional, synthetic data",font=f("segoeui.ttf",22),fill=MU)
    im.save(f"out/gallery/{i:02d}_{fr}.png")
import shutil; shutil.copy("cards/architecture.png","out/gallery/09_architecture.png")
im=Image.open("out/gallery/09_architecture.png").convert("RGB"); 
c=Image.new("RGB",(W,H),BG); im=im.resize((1500,844),Image.LANCZOS); c.paste(im,(0,78)); c.save("out/gallery/09_architecture.png")
print("done")

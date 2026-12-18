from PIL import Image, ImageDraw, ImageFont
W,H=1500,1000; BG=(24,20,46); AC=(123,97,255); TX=(245,244,255); MU=(178,172,214)
F="C:/Windows/Fonts/"; f=lambda n,s: ImageFont.truetype(F+n,s)
im=Image.new("RGB",(W,H),BG); d=ImageDraw.Draw(im)
for i in range(0,700,5):
    a=int(30*(1-i/700)); d.ellipse([W-600-i//2,-420-i//2,W+350+i//2,420+i//2],outline=(BG[0]+a,BG[1]+a//2,BG[2]+a*2))
# logo
x,y,r=110,110,60
d.rounded_rectangle([x,y,x+2*r,y+2*r],radius=26,fill=AC)
pts=[(x+40,y+45),(x+80,y+45),(x+60,y+80)]
for a in pts:
    for b in pts: d.line([a,b],fill=TX,width=5)
for p in pts: d.ellipse([p[0]-10,p[1]-10,p[0]+10,p[1]+10],fill=TX)
d.text((265,118),"BrainPrint Panel",font=f("segoeuib.ttf",92),fill=TX)
d.text((110,290),"Rehearse the review",font=f("segoeuib.ttf",74),fill=TX)
d.text((110,380),"before the review.",font=f("segoeuib.ttf",74),fill=AC)
# panel cards
cards=[("Security reviewer","skeptical","75% vs 58% baseline",(236,180,60)),
       ("Finance approver","skeptical","69% vs 46% baseline",(236,180,60)),
       ("Support lead","weak · unproven","50% vs 50% baseline",(230,110,110))]
for i,(n,rx,acc,c) in enumerate(cards):
    cx=110+i*440; cy=540
    d.rounded_rectangle([cx,cy,cx+410,cy+230],radius=22,fill=(40,34,78),outline=AC,width=3)
    d.text((cx+26,cy+22),n,font=f("segoeuib.ttf",38),fill=TX)
    d.rounded_rectangle([cx+26,cy+82,cx+26+d.textlength(rx,font=f("seguisb.ttf",28))+28,cy+124],radius=10,fill=c)
    d.text((cx+40,cy+85),rx,font=f("seguisb.ttf",28),fill=(30,24,50))
    d.text((cx+26,cy+150),acc,font=f("segoeui.ttf",32),fill=MU)
d.text((110,830),"“If customer data leaves our boundary I need the vendor's DPA.”",font=f("segoeuii.ttf",38),fill=MU)
d.text((110,900),"Confluence · Jira · Rovo agent  ·  Forge LLMs + Forge SQL  ·  cited quotes, measured accuracy",font=f("segoeui.ttf",30),fill=AC)
im.save("out/devpost_thumbnail.png"); print("saved")

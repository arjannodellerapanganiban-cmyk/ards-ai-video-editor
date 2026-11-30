#!/usr/bin/env python3
"""Render a 30s 9:16 N&N Toyota Hiace promo using FFmpeg."""
import os, sys, subprocess, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W,H,FPS = 720,1280,30
ROOT = os.path.join(os.path.dirname(__file__), "assets")
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_R = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_C = "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf"
SCENES = [
 (0,"N&N CAR RENTAL","READY FOR YOUR\nNEXT JOURNEY?","Meet the Toyota Hiace Commuter Deluxe"),
 (5,"TOYOTA HIACE","A SMARTER WAY\nTO TRAVEL","A clean, practical ride for your next trip"),
 (11,"DRIVER COMFORT","COMFORT STARTS\nAT THE FRONT","A welcoming cabin for the road ahead"),
 (25,"PASSENGER SPACE","ROOM TO BRING\nEVERYONE ALONG","Enjoy a spacious passenger cabin"),
 (36,"GROUP TRAVEL","MORE ROOM FOR\nSHARED MOMENTS","Ideal for family outings and group journeys"),
 (55,"PRACTICAL DESIGN","SPACE FOR THE\nTRAVEL ESSENTIALS","Get ready for your next destination"),
 (65,"READY WHEN YOU ARE","MAKE THE NEXT\nTRIP HAPPEN","Reserve your ride with N&N Car Rental"),
]

def centered(draw, text, y, fnt, color):
    b=draw.textbbox((0,0),text,font=fnt)
    draw.text(((W-(b[2]-b[0]))//2,y),text,font=fnt,fill=color)

def make_assets():
    os.makedirs(ROOT,exist_ok=True)
    for i,(_,kicker,title,sub) in enumerate(SCENES,1):
        im=Image.new("RGBA",(W,H),(0,0,0,0)); d=ImageDraw.Draw(im)
        for y in range(390):
            d.line((0,y,W,y),fill=(4,8,16,int(145*(1-y/390))))
        for y in range(930,H):
            d.line((0,y,W,y),fill=(4,8,16,int(155*((y-930)/(H-930)))))
        d.rounded_rectangle((38,55,340,96),17,fill=(5,9,17,170),outline=(226,180,83,230),width=2)
        d.text((55,65),kicker.upper(),font=ImageFont.truetype(FONT_B,19),fill=(247,211,142,255))
        y=155
        for line in title.split("\n"):
            f=ImageFont.truetype(FONT_C,49)
            while d.textbbox((0,0),line,font=f,stroke_width=2)[2]>640 and f.size>22:
                f=ImageFont.truetype(FONT_C,f.size-2)
            b=d.textbbox((0,0),line,font=f,stroke_width=2)
            d.text(((W-(b[2]-b[0]))//2,y),line,font=f,fill="white",stroke_width=2,stroke_fill=(0,0,0,160)); y+=59
        d.rounded_rectangle((65,y+12,655,y+17),3,fill=(226,180,83,245))
        f=ImageFont.truetype(FONT_R,23)
        while d.textbbox((0,0),sub,font=f)[2]>640: f=ImageFont.truetype(FONT_R,f.size-1)
        b=d.textbbox((0,0),sub,font=f)
        d.text(((W-(b[2]-b[0]))//2,1105),sub,font=f,fill="white",stroke_width=2,stroke_fill=(0,0,0,160))
        im.save(os.path.join(ROOT,f"scene{i}.png"))
    # Branded booking end card
    yy=np.mgrid[0:H,0:W][0]; t=(yy/H)[:,:,None]
    arr=((1-t)*np.array([20,25,34])+t*np.array([3,5,10])).astype("uint8")
    im=Image.fromarray(arr).convert("RGBA"); d=ImageDraw.Draw(im)
    d.rounded_rectangle((28,28,W-28,H-28),28,outline=(226,180,83,230),width=3)
    d.rounded_rectangle((43,43,W-43,H-43),22,outline=(205,35,45,170),width=2)
    centered(d,"N&N",185,ImageFont.truetype(FONT_B,78),"white")
    centered(d,"CAR & MOTORCYCLE RENTAL SERVICES",285,ImageFont.truetype(FONT_B,27),(226,180,83))
    d.rounded_rectangle((105,355,615,362),4,fill=(205,35,45))
    centered(d,"YOUR JOURNEY, OUR PRIORITY!",425,ImageFont.truetype(FONT_B,30),"white")
    centered(d,"Book your Toyota Hiace Commuter Deluxe",500,ImageFont.truetype(FONT_R,22),(230,230,235))
    d.rounded_rectangle((70,625,650,885),22,fill=(16,22,32,255),outline=(226,180,83,200),width=2)
    centered(d,"CALL OR MESSAGE TO RESERVE",670,ImageFont.truetype(FONT_B,25),(226,180,83))
    centered(d,"0927 403 4617",735,ImageFont.truetype(FONT_B,44),"white")
    centered(d,"0916 506 5410",800,ImageFont.truetype(FONT_B,44),"white")
    centered(d,"POB. MABINAY, NEGROS ORIENTAL",970,ImageFont.truetype(FONT_B,24),"white")
    centered(d,"nn-rentals-mabinay.netlify.app",1030,ImageFont.truetype(FONT_R,22),(226,180,83))
    centered(d,"TRAVEL WITH COMFORT. DRIVE WITH CONFIDENCE.",1120,ImageFont.truetype(FONT_R,16),(220,225,232))
    im.save(os.path.join(ROOT,"endcard.png"))
    # Original low-volume instrumental bed (no third-party track).
    sr=48000; dur=30; t=np.arange(sr*dur)/sr; audio=np.zeros_like(t)
    chords=[(130.81,164.81,196.0),(98.0,123.47,146.83),(110.0,130.81,164.81),(87.31,110.0,130.81)]
    for i,fs in enumerate(chords):
        m=(t>=i*7.5)&(t<(i+1)*7.5); x=t[m]-i*7.5; env=np.minimum(1,x/1.2)*np.minimum(1,(7.5-x)/1.0)
        audio[m]+=sum((.11/(j+1))*np.sin(2*np.pi*f*x+.15*j)+(.025/(j+1))*np.sin(4*np.pi*f*x+.15*j) for j,f in enumerate(fs))*env
    phase=t%0.5; audio+=.07*np.exp(-phase*16)*np.sin(2*np.pi*58*t)
    audio*=np.minimum(1,t/.7)*np.minimum(1,(dur-t)/1.0)
    stereo=np.stack([audio,audio*.96],axis=1); pcm=(np.clip(stereo,-.8,.8)*32767).astype("<i2")
    with wave.open(os.path.join(ROOT,"music.wav"),"wb") as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(sr); f.writeframes(pcm.tobytes())

def run(cmd): subprocess.run(cmd,check=True)

def main(src,dst):
    make_assets()
    clips=os.path.join(ROOT,"clips"); os.makedirs(clips,exist_ok=True)
    for i,(start,*_) in enumerate(SCENES,1):
        run(["ffmpeg","-hide_banner","-loglevel","error","-y","-ss",str(start),"-i",src,
             "-loop","1","-i",os.path.join(ROOT,f"scene{i}.png"),"-t","4",
             "-filter_complex", "[0:v]scale=720:1280:flags=lanczos,eq=contrast=1.05:saturation=1.06,fps=30,setsar=1[b];[b][1:v]overlay=0:0:format=auto,format=yuv420p[v]",
             "-map","[v]","-an","-c:v","libx264","-preset","veryfast","-crf","20","-r","30",os.path.join(clips,f"scene{i}.mp4")])
    run(["ffmpeg","-hide_banner","-loglevel","error","-y","-loop","1","-i",os.path.join(ROOT,"endcard.png"),"-t","3.75",
         "-vf","scale=720:1280:flags=lanczos,fps=30,format=yuv420p","-an","-c:v","libx264","-preset","veryfast","-crf","20","-r","30",os.path.join(clips,"endcard.mp4")])
    inputs=[]
    for i in range(1,8): inputs += ["-i",os.path.join(clips,f"scene{i}.mp4")]
    inputs += ["-i",os.path.join(clips,"endcard.mp4"),"-i",os.path.join(ROOT,"music.wav")]
    chain="[0:v][1:v]xfade=transition=fade:duration=0.25:offset=3.75[x1];[x1][2:v]xfade=transition=fade:duration=0.25:offset=7.5[x2];[x2][3:v]xfade=transition=fade:duration=0.25:offset=11.25[x3];[x3][4:v]xfade=transition=fade:duration=0.25:offset=15[x4];[x4][5:v]xfade=transition=fade:duration=0.25:offset=18.75[x5];[x5][6:v]xfade=transition=fade:duration=0.25:offset=22.5[x6];[x6][7:v]xfade=transition=fade:duration=0.25:offset=26.25,format=yuv420p[v];[8:a]afade=t=in:st=0:d=1,afade=t=out:st=28.5:d=1,volume=0.75[a]"
    run(["ffmpeg","-hide_banner","-loglevel","error","-y",*inputs,"-filter_complex",chain,"-map","[v]","-map","[a]","-t","30",
         "-c:v","libx264","-preset","veryfast","-crf","19","-r","30","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",dst])

if __name__=="__main__":
    if len(sys.argv)<3: raise SystemExit("Usage: render_hiace_promo.py input.mp4 output.mp4")
    main(sys.argv[1],sys.argv[2])

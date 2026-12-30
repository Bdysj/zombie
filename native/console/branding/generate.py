"""Regenerate the desktop marks and resource bundles with Pillow."""
from pathlib import Path
from io import BytesIO
from PIL import Image,ImageDraw
import struct
root=Path(__file__).resolve().parent
def mark(console):
    canvas=Image.new("RGBA",(1024,1024)); d=ImageDraw.Draw(canvas)
    d.rounded_rectangle((20,20,1003,1003),232,fill="#142434",outline="#365457",width=16)
    d.rounded_rectangle((48,48,976,976),205,outline="#263f48",width=6)
    d.ellipse((140,175,873,897),fill="#ffcb71")
    d.ellipse((319,90,953,731),fill="#142434")
    d.ellipse((348,116,938,692),fill="#142434")
    def star(x,y,r):
        d.polygon([(x+dx*r,y+dy*r) for dx,dy in ((0,-1),(.21,-.23),(1,0),(.21,.23),(0,1),(-.21,.23),(-1,0),(-.21,-.23))],fill="#fff0bf")
    star(571,210,99);star(820,192,37);star(162,231,44)
    def curve(a,b,c):
        return [tuple(round((1-t)**2*v+2*t*(1-t)*w+t*t*z) for v,w,z in zip(a,b,c)) for t in (i/90 for i in range(91))]
    a,b=(356,713),(884,307)
    leaf=curve(a,(375,319),b)+curve(b,(799,763),a)
    d.polygon(leaf,fill="#8cf1bd");d.line(leaf,fill="#142434",width=38,joint="curve")
    d.polygon(curve((381,693),(704,688),(846,339))+curve((846,339),(572,552),(381,693)),fill="#35b690")
    d.polygon(curve((304,750),(477,546),(752,416))+curve((752,416),(490,604),(340,776)),fill="#143537")
    if console:
        d.rounded_rectangle((606,618,950,950),100,fill="#142434",outline="#8cf1bd",width=22)
        for x,h in [(686,85),(755,147),(824,212)]:d.rounded_rectangle((x,884-h,x+44,884),18,fill="#8cf1bd")
    return canvas
def resource(kind,n,data):
    return struct.pack("<IIHHHHIHHII",len(data),32,65535,kind,65535,n,0,0x1030 if n else 0,0,0,0)+data+b"\x00"*(-len(data)%4)
for name in ("garden","console"):
    img=mark(name=="console"); entries=[]; res=resource(0,0,b"")
    for i,s in enumerate((16,20,24,32,40,48,64,128,256),1):
        thumb=img.resize((s,s),Image.Resampling.LANCZOS); buf=BytesIO(); thumb.save(buf,"PNG"); data=buf.getvalue()
        if s==64: (root/(name+".rgba")).write_bytes(thumb.tobytes())
        if s==256: thumb.save(root/(name+".png") if name=="garden" else root.parent/"public/logo.png")
        res+=resource(3,i,data);entries.append(struct.pack("<BBBBHHIH",s%256,s%256,0,0,1,32,len(data),i))
    res+=resource(14,1,struct.pack("<HHH",0,1,len(entries))+b"".join(entries))
    (root/(name+".res")).write_bytes(res)
    if name=="console": img.save(root/"NightGarden.icns")

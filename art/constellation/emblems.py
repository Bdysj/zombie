"""One-colour, alpha-masked ultimate emblems. Distinct at 32 and 128 pixels."""
from math import sin, cos, tau
from PIL import Image, ImageDraw


def icon(name):
    k=6
    mask=Image.new("L",(128*k,128*k))
    ink=ImageDraw.Draw(mask)
    def coords(points):
        return [(round(k*x),round(k*y)) for x,y in points]
    def shape(*points,p=255):
        ink.polygon(coords(points),p)
    def circle(x,y,r,p=255):
        ink.ellipse(coords([(x-r,y-r),(x+r,y+r)]),p)
    def stroke(*points,w=10,p=255):
        ink.line(coords(points),p,round(w*k),joint="curve")
        for (x,y) in points[0],points[-1]:
            circle(x,y,w*.5,p)
    def ray(x,y,r,n=4,p=255):
        shape(*[(x+r*a*sin(tau*i/(2*n)),y-r*a*cos(tau*i/(2*n)))
                for i,a in enumerate([1,.38]*n)],p=p)
    def hexagon(x,y,r,p=255):
        shape(*[(x+r*sin(tau*i/6),y-r*cos(tau*i/6)) for i in range(6)],p=p)
    if name=="chrono-bloom":
        # Broken dial, clockwise hands, and the reverse-time arrow.
        stroke(*[(63+44*cos(i*.058),66+44*sin(i*.058)) for i in range(-18,66)],w=13)
        shape((8,28),(43,61),(60,19))
        circle(62,65,9)
        stroke((62,42),(62,65),(81,77),w=10)
        ray(98,26,18)
    elif name=="snare-vine":
        shape((10,21),(36,30),(30,40),(54,48),(39,60),(54,77),(37,71),(64,106),
              (46,106),(18,81),(11,50))
        shape((118,21),(92,30),(98,40),(74,48),(89,60),(74,77),(91,71),(64,106),
              (82,106),(110,81),(117,50))
        ray(64,23,18)
        circle(64,98,17)
        circle(64,98,7,0)
    elif name=="hive-tree":
        for x,y in [(64,34),(38,80),(90,80)]:
            hexagon(x,y,28)
            hexagon(x,y,16,0)
        ray(65,63,19)
        shape((51,108),(64,121),(77,108))
    elif name=="mirror-orchid":
        shape((65,9),(101,45),(65,114),(29,45))
        shape((65,25),(87,48),(65,90),(43,48),p=0)
        shape((58,50),(68,36),(72,50),(62,73))
        shape((9,33),(19,49),(37,95),(11,73))
        shape((119,33),(109,49),(91,95),(117,73))
    elif name=="void-cap":
        circle(64,65,39)
        circle(64,65,25,0)
        points=[(64+52*cos(tau*i/96),65+20*sin(tau*i/96)-23*cos(tau*i/96)) for i in range(97)]
        stroke(*points,w=10)
        ray(39,21,15)
        ray(95,103,13)
    elif name=="stitch-doc":
        shape((22,39),(43,19),(84,19),(106,39),(106,77),(87,101),(86,114),
              (42,114),(41,101),(22,77))
        stroke((34,81),(53,71),w=9,p=0)
        stroke((34,71),(52,81),w=9,p=0)
        circle(83,76,12,0)
        stroke((64,29),(64,56),w=9,p=0)
        stroke((50,43),(78,43),w=9,p=0)
        stroke((60,98),(60,115),w=8,p=0)
        stroke((74,98),(74,115),w=8,p=0)
    elif name=="swap-mage":
        shape((12,40),(64,40),(64,17),(116,55),(12,55))
        shape((116,87),(64,87),(64,110),(12,72),(116,72))
        ray(28,22,14)
        ray(103,104,14)
    elif name=="puppet-master":
        stroke((24,14),(104,39),w=12)
        stroke((104,14),(24,39),w=12)
        stroke((22,38),(22,84),w=7)
        stroke((105,39),(105,84),w=7)
        circle(64,63,15)
        stroke((64,80),(64,102),w=17)
        stroke((23,83),(47,93),(64,85),(81,93),(105,83),w=9)
        stroke((43,114),(64,102),(85,114),w=11)
    elif name=="blast-engineer":
        circle(54,77,41)
        shape((49,36),(66,18),(90,33),(78,54))
        shape((51,46),(30,82),(49,82),(39,108),(77,64),(55,64),(65,46),p=0)
        stroke((81,28),(96,23),(107,29),w=7)
        ray(104,26,19,6)
    elif name=="dirge-bard":
        shape((31,34),(84,9),(84,39),(31,58))
        stroke((37,48),(37,101),w=13)
        circle(25,101,17)
        stroke((78,23),(78,78),w=13)
        circle(66,78,17)
        for x in (93,107):
            stroke((x,53),(x+7,68),(x,84),w=7)
        ray(90,106,13)
    else:
        raise KeyError(name)
    pic=Image.new("RGBA",(128,128),"white")
    pic.putalpha(mask.resize(pic.size,Image.Resampling.LANCZOS))
    return pic

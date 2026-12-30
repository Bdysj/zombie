"""Monochrome alpha silhouettes; the HUD applies the team and cooldown tints."""
from math import cos, sin, tau
from PIL import Image, ImageDraw


def icon(actor):
    scale = 6
    mask = Image.new("L", (128*scale,128*scale))
    draw = ImageDraw.Draw(mask)

    def points(coords):
        return [(round(scale*x),round(scale*y)) for x,y in coords]

    def shape(*coords, fill=255):
        draw.polygon(points(coords),fill)

    def dot(x,y,r,fill=255):
        draw.ellipse(points([(x-r,y-r),(x+r,y+r)]),fill)

    def stroke(*coords,width=10,fill=255):
        draw.line(points(coords),fill,round(width*scale),joint="curve")
        for x,y in (coords[0],coords[-1]):
            dot(x,y,width/2,fill)

    def star(x,y,r,n=4,fill=255):
        shape(*[(x+sin(i*tau/(2*n))*rad,y-cos(i*tau/(2*n))*rad)
                for i,rad in enumerate([r,r*.46]*n)],fill=fill)

    if actor == "ember-pea":
        shape((10,42),(57,50),(30,34),(73,36),(88,59),(74,94),(24,98),(46,81),
              (10,79),(38,65))
        dot(84,65,33)
        star(84,65,24,5,0)
        star(55,17,11)
        dot(49,110,6)

    elif actor == "jade-wall":
        shape((64,8),(110,26),(106,74),(94,97),(64,120),(34,97),(22,74),(18,26))
        shape((64,23),(96,36),(92,70),(83,87),(64,102),(45,87),(36,70),(32,36),fill=0)
        shape((64,31),(84,58),(64,88),(44,58))

    elif actor == "tide-bloom":
        dot(64,52,17)
        for i in range(-2,3):
            a = i*.89
            stroke((64+29*sin(a),52-29*cos(a)),(64+40*sin(a),52-40*cos(a)),width=15)
        for y in (79,101):
            stroke((17,y+5),(33,y-3),(48,y-3),(73,y+8),(89,y+8),(110,y-2),width=12)

    elif actor == "comet-gourd":
        shape((12,18),(90,39),(62,69),(34,84))
        stroke((18,62),(24,74),width=9)
        dot(77,74,34)
        stroke((16,103),(45,94),(99,61),(116,43),width=18,fill=0)
        stroke((16,103),(45,94),(99,61),(116,43),width=8)
        star(96,20,13)

    elif actor == "moon-bell":
        dot(56,54,43)
        dot(76,39,39,0)
        star(83,39,22)
        stroke((30,96),(58,105),(89,100),(110,83),width=11)
        dot(68,113,9)

    elif actor == "ash-walker":
        shape((44,17),(62,35),(71,6),(91,36),(92,54),(73,82),(40,74),(30,58),(30,38),(48,48))
        shape((59,76),(52,58),(66,40),(75,56),(70,77),fill=0)
        stroke((22,83),(38,96),(55,102),(83,102),(104,91),width=13)
        dot(18,57,6)
        dot(108,66,8)
        dot(68,118,5)

    elif actor == "copper-guard":
        dot(64,61,40)
        shape((19,58),(32,44),(96,44),(109,58),(111,75),(17,75))
        shape((18,66),(110,66),(110,98),(80,115),(80,76),(48,76),(48,115),(18,98))
        stroke((13,67),(115,67),width=11)
        shape((63,9),(78,31),(63,56),(49,31),fill=0)
        shape((63,4),(71,30),(63,43),(55,30))
        shape((26,73),(102,73),(91,87),(37,87),fill=0)
        shape((64,68),(74,69),(68,106),(60,106),(54,69))

    elif actor == "rift-miner":
        stroke((22,105),(80,37),width=14)
        shape((21,16),(52,14),(79,24),(100,42),(112,66),(113,87),(94,64),(63,37),(41,25))
        shape((82,66),(74,88),(91,88),(73,119),(77,97),(60,97))
        star(29,49,15)

    elif actor == "thunder-ram":
        shape((64,8),(41,66),(62,66),(51,119),(88,48),(68,48),(85,8))
        for side in (-1,1):
            shape(*[(64+side*x,y) for x,y in [(26,78),(43,68),(57,42),(53,18),(42,45),(28,58),(20,84)]])

    elif actor == "dusk-hurler":
        dot(40,91,25)
        dot(40,91,10,0)
        shape((15,59),(77,28),(90,59),(72,73),(55,61),(34,59))
        stroke((79,27),(92,56),width=12)
        stroke((76,96),(105,96),width=12)
        star(103,22,16)
        dot(112,52,6)
    else:
        raise ValueError(actor)

    mark = Image.new("RGBA", (128,128), "white")
    mark.putalpha(mask.resize(mark.size,Image.Resampling.LANCZOS))
    return mark

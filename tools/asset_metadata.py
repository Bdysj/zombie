"""Read image headers, GIF timing and original PvZ reanim dependencies."""
import struct
import xml.etree.ElementTree as ET

def image_info(b, ext):
    if ext == '.png':
        assert b[:8] == b'\x89PNG\r\n\x1a\n', 'Invalid PNG'
        w,h=struct.unpack_from('>II',b,16)
        return dict(width=w,height=h,frame_count=1)
    if ext == '.psd':
        assert b[:4] == b'8BPS', 'Invalid PSD'
        h,w=struct.unpack_from('>II',b,14)
        return dict(width=w,height=h)
    if ext in ('.jpg','.jpeg'):
        assert b[:2] == b'\xff\xd8', 'Invalid JPEG'
        p=2
        while p+4<len(b):
            if b[p]!=255:
                p+=1;continue
            while b[p]==255:p+=1
            marker=b[p];p+=1
            if marker in (0xd8,0xd9) or 0xd0<=marker<=0xd7:continue
            n=struct.unpack_from('>H',b,p)[0]
            if marker in (0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf):
                h,w=struct.unpack_from('>HH',b,p+3)
                return dict(width=w,height=h,frame_count=1)
            assert n>=2, 'Invalid JPEG segment'
            p+=n
        raise ValueError('No JPEG dimensions')
    if ext!='.gif':return {}
    assert b[:6] in (b'GIF87a',b'GIF89a'), 'Invalid GIF'
    w,h=struct.unpack_from('<HH',b,6)
    p=13+(3*2**((b[10]&7)+1) if b[10]&128 else 0)
    durations=[];delay=0;transparent=False;trailer=False;loop=None
    while p<len(b):
        marker=b[p];p+=1
        if marker==0x3b:trailer=True;break
        if marker==0x21:
            label=b[p];p+=1;blocks=[]
            while True:
                n=b[p];p+=1
                if not n:break
                assert p+n<=len(b), 'Truncated GIF extension'
                blocks.append(b[p:p+n]);p+=n
            if label==0xf9 and blocks:
                delay=struct.unpack_from('<H',blocks[0],1)[0]*10
                transparent|=bool(blocks[0][0]&1)
            if label==0xff and len(blocks)>1 and blocks[0]==b'NETSCAPE2.0':
                loop=struct.unpack_from('<H',blocks[1],1)[0]
        elif marker==0x2c:
            packed=b[p+8];p+=9
            if packed&128:p+=3*2**((packed&7)+1)
            p+=1
            while True:
                n=b[p];p+=1
                if not n:break
                assert p+n<=len(b), 'Truncated GIF image'
                p+=n
            durations.append(delay);delay=0
        else:raise ValueError('Unknown GIF block '+str(marker))
    assert trailer and durations, 'Incomplete GIF'
    return dict(width=w,height=h,frame_count=len(durations),duration_ms=sum(durations),
                frame_durations_ms=durations,has_transparency=transparent,loop_count=loop)

def resource_map(manifest,case_paths):
    result={}
    for relative in case_paths.values():
        if relative.startswith('assets/pvz1/raw/original/reanim/') and relative.lower().endswith(('.png','.jpg')):
            key='IMAGE_REANIM_'+relative.rsplit('/',1)[-1].rsplit('.',1)[0].upper()
            result[key]=dict(path=relative,derived_from_filename=True)
    for group in ET.parse(manifest).getroot().findall('Resources'):
        directory='';prefix=''
        for node in group:
            if node.tag=='SetDefaults':
                directory=node.get('path',directory).replace('\\','/').strip('/')
                prefix=node.get('idprefix',prefix)
            elif node.tag=='Image':
                stem='assets/pvz1/raw/original/'+directory+'/'+node.get('path','').replace('\\','/')
                found=next((case_paths[(stem+e).casefold()] for e in ('','.png','.jpg','.gif') if (stem+e).casefold() in case_paths),None)
                result[(prefix+node.get('id','')).upper()]=dict(path=found,attributes=dict(node.attrib))
    return result

def animation_info(path,relative,resources):
    doc=ET.fromstring('<root>'+path.read_text(encoding='utf-8-sig')+'</root>')
    tracks=[];images=set()
    for node in doc.findall('track'):
        name=node.findtext('name','');frames=node.findall('t')
        refs=sorted({i.text for i in node.iter('i') if i.text});images.update(refs)
        track=dict(name=name,frame_count=len(frames),image_ids=refs)
        if name.startswith('anim_'):
            active=False;start=None;segments=[]
            for i,frame in enumerate(frames):
                value=frame.findtext('f')
                if value is not None:active=float(value)>=0
                if active and start is None:start=i
                if not active and start is not None:
                    segments.append(dict(start=start,end_exclusive=i));start=None
            if start is not None:segments.append(dict(start=start,end_exclusive=len(frames)))
            track['segments']=segments
        tracks.append(track)
    refs=[dict(id=i,path=resources.get(i.upper(),{}).get('path')) for i in sorted(images)]
    return dict(path=relative,name=path.name,fps=float(doc.findtext('fps','12')),
                frame_count=max((t['frame_count'] for t in tracks),default=0),tracks=tracks,
                image_refs=refs,unresolved_image_ids=[i['id'] for i in refs if not i['path']])

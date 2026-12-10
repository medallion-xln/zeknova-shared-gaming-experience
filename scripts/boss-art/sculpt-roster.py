"""Create regional carapaces, garments, tools and heraldry in the bind space of each guardian."""
import bpy
import json
import math
import sys
from pathlib import Path
from math import sin, cos, pi
from mathutils import Vector, Quaternion

work = Path(sys.argv[sys.argv.index('--')+1])
V = Vector
TAU = 2*pi
# The pigment ramps follow the corresponding terrain, plant tissue and regional landmark.
recipes = {
 'sunscar-colossus': ('Sun Gate kiln custodian','544039 af6948 e0b781 68a499 ffe19b'),
 'mire-siren': ('Tidal choir','293f48 467a70 9bc4a4 b79473 9bffdb'),
 'stormback': ('Armillary storm receiver','333b48 536371 9caaa4 aa866a 9decff'),
 'ancient-thornwarden': ('Mother Tree symbiont','443e36 766650 769779 b3827b b9f4af'),
 'obsidian-knight': ('Glass Flats herald','26232f 483c45 c88e65 ab6150 ffa568'),
 'insect-king': ('Reed city regalia','354038 676943 b69b68 85ac95 f0d696'),
 'archive-shade': ('Climate Vault index keeper','303c50 5c7588 c0cfd0 a58c75 b7f2fd'),
 'serephina': ('Choir garden vestments','514758 8c749c e7ce9c 90b5a0 f4c6ed'),
 'drowned-tremor': ('Tide Engine salvage','374740 677268 b49170 70968a a3eed0'),
 'max-orphanage': ('Watch garden regrowth','524439 7b674c 99a56f bb8382 ffe6a1'),
 'sentinel-prime': ('Final Simulation prism chassis','1d2930 38454e 849a94 82b4ac 75f4eb'),
 'white-screecher': ('Auroral ice organ','3c5061 718c9a bfd9d5 8793b8 d8f6ff')
}

def linear(h):
    c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in c)+(1,)

def material(label,h,metal,rough,emission=False):
    m=bpy.data.materials.new(label);m.use_nodes=True
    col=linear(h);m.diffuse_color=col
    p=m.node_tree.nodes.get('Principled BSDF')
    for k,val in [('Base Color',col),('Metallic',metal),('Roughness',rough)]:p.inputs[k].default_value=val
    if emission:
        p.inputs['Emission Color'].default_value=col;p.inputs['Emission Strength'].default_value=.65
    return m

def mount(bone,label):
    global batch
    batch=(bone,label)
    batches.setdefault(batch,([],[],[]))

def add(points,faces,colors):
    vs,fs,ms=batches[batch];off=len(vs);vs.extend(tuple(p) for p in points)
    for i,f in enumerate(faces):
        fs.append(tuple(off+j for j in f));ms.append(colors[i%len(colors)] if isinstance(colors,list) else colors)

def tube(pts,radii,mat=1,sides=9,flat=1):
    pts=list(map(V,pts));vs=[];fs=[];u=None
    for i,p in enumerate(pts):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
        if u is None:u=d.cross(V((0,0,1)) if abs(d.z)<.85 else V((0,1,0))).normalized()
        else:u=(u-d*d.dot(u)).normalized()
        w=d.cross(u)
        for k in range(sides):
            a=TAU*k/sides
            vs.append(p+radii[i]*(u*cos(a)+w*sin(a)*flat))
    for j in range(len(pts)-1):
        for i in range(sides):
            k=j*sides+i;h=j*sides+(i+1)%sides;fs.append((k,h,h+sides,k+sides))
    fs += [tuple(reversed(range(sides))),tuple(range(len(vs)-sides,len(vs)))]
    add(vs,fs,mat)

def rod(a,b,r,mat=1,end=None):
    tube([a,b],[r,r if end is None else end],mat,8)

def eye(c,r,mat=4,aspect=(1,.63,1)):
    c=V(c);vs=[];fs=[];n=12
    for j in range(7):
        a=-pi/2+pi*j/6
        for i in range(n):
            b=TAU*i/n
            vs.append(c+V((aspect[0]*cos(b)*cos(a),aspect[1]*sin(b)*cos(a),aspect[2]*sin(a)))*r)
    for j in range(6):
        for i in range(n):
            a=j*n+i;b=j*n+(i+1)%n;fs.append((a,b,b+n,a+n))
    add(vs,fs,mat)

def arc(c,rx,rz,r,lo=0,hi=TAU,mat=2,tilt=0):
    c=V(c);n=max(5,int(46*(hi-lo)/TAU));pts=[]
    for i in range(n+1):
        a=lo+(hi-lo)*i/n
        pts.append(c+V((rx*cos(a),rx*cos(a)*tilt,rz*sin(a))))
    tube(pts,[r]*len(pts),mat,7)

def leaf(base,tip,width,mat=2,rib=3,bow=.03,twist=0):
    """Ridged, edged blade with a returning underside; long axis and curvature follow the mount."""
    a,b=V(base),V(tip);d=(b-a).normalized();u=d.cross(V((0,-1,0)))
    if u.length<.1:u=d.cross(V((0,0,1)))
    u.normalize();u.rotate(Quaternion(d,twist));v=d.cross(u);vs=[];fs=[];cols=[];centers=[]
    for t,w in [(0,.10),(.16,.59),(.39,1),(.64,.87),(.84,.52),(1,.025)]:
        p=a.lerp(b,t)+v*bow*sin(pi*t);centers.append(p+v*width*w*.24)
        vs.extend([p-u*w*width,p+v*width*w*.25,p+u*w*width,p-v*width*w*.16])
    for j in range(5):
        for k in range(4):
            m=4*j+k;n=4*j+(k+1)%4;fs.append((m,n,n+4,m+4));cols.append(mat if k!=3 else rib)
    fs.extend([(3,2,1,0),(20,21,22,23)]);cols.extend([mat,mat]);add(vs,fs,cols)
    tube(centers,[width*v for v in (.07,.094,.080,.06,.035,.009)],rib,6)

def fan(c,side,n,span,length,width,mat=2,rib=3,reverse=False):
    c=V(c)
    for k in range(n):
        t=k/(n-1);a=span[0]+(span[1]-span[0])*t
        p=c+V((side*.025*t,.012*k,.026*t))
        tip=p+V((side*cos(a),.18*sin(k*1.4),sin(a)))*length*(.78+.22*sin(pi*t))
        leaf(p,tip,width*(.82+.18*cos(k)),mat if k%3 else 1,rib,.026,(-.24 if reverse else .24)*sin(k))

def rosette(c,r,n=7):
    c=V(c)
    for k in range(n):
        a=k*TAU/n
        leaf(c,c+V((r*cos(a),-.15*r,r*sin(a))),r*.205,3 if k%2 else 2,2,r*.14)
    eye(c+V((0,-r*.15,0)),r*.19,4)

def medallion(c,r,pattern=0):
    c=V(c);eye(c,r,0,(1,.32,1));f=c+V((0,-.30*r,0))
    arc(f,r*.91,r*.91,.073*r);arc(f,r*.70,r*.70,.03*r,mat=3)
    for j in range(12):
        a=TAU*j/12;d=V((cos(a),0,sin(a)))
        rod(f+d*r*.73,f+d*r*(.98 if j%3==0 else .86),.023*r,2)
    if pattern==0:eye(f,r*.28,4)
    else:
        for j in range(3):
            a=TAU*j/3;d=V((cos(a),-.19,sin(a)));leaf(f,f+d*r*.61,r*.13,3,4,r*.12)

def joint(n):
    return joints[n].copy()

def front(n,dx=0,dz=0):
    p=joint(n)+V((dx,0,dz))
    near=[q.y for q in surface if abs(q.x-p.x)<.068 and abs(q.z-p.z)<.062]
    if near:p.y=sorted(near)[min(2,len(near)-1)]-.009
    return p

def trailing(p,q,r=.012,mat=3,sag=.16):
    p,q=V(p),V(q);pts=[p.lerp(q,t)+V((0,-.024*sin(pi*t),-sag*sin(pi*t))) for t in (0,.15,.32,.5,.68,.85,1)]
    tube(pts,[r]*len(pts),mat,7)
    return pts

def solar():
    mount('Spine','Segmented sun gate yoke');c=joint('Spine')+V((0,.17,.23))
    for j in range(10):
        a=TAU*j/10
        arc(c,.38,.38,.033,a+.034,a+.55,1);arc(c+V((0,-.031,0)),.381,.381,.009,a+.07,a+.50,2)
        d=V((cos(a),0,sin(a)));leaf(c+d*.38,c+d*(.49 if j%2==0 else .43),.024,2,3)
    mount('Spine','Solar kiln escutcheon');medallion(front('Spine',dz=-.035),.121)
    for s,b in sides:
        mount(b+'ForeArm','Laminated kiln gauntlet '+b)
        c=joint(b+'ForeArm')
        for j in range(4):
            p=c+V((s*.050*j,-.055,.052));leaf(p,p+V((s*(.09+j*.015),-.035,.105-j*.012)),.049,1,2)
        mount(b+'UpLeg','Ceramic tassets '+b);p=front(b+'UpLeg',dz=-.10)
        for j in range(3):leaf(p+V((s*.032*j,-.018*j,0)),p+V((s*(.015+.047*j),-.025,-.28+.045*j)),.048,1,2)

def siren():
    for s,b in sides:
        mount(b+'Arm','Gill mantle '+b);p=joint(b+'Arm')+V((s*.045,.03,.025))
        fan(p,s,7,(-.15,1.15),.34,.041,2,3)
        for j in range(3):
            root=p+V((s*(.07+.04*j),0,.01));tip=root+V((s*.095,.07,-(.27+.06*j)))
            trailing(root,tip,.008,3,.06);eye(tip,.025-j*.003,4)
        mount('Hips','Watershed fins '+b);p=joint('Hips')+V((s*.07,.065,-.01))
        fan(p,s,5,(-1.45,-.42),.43,.047,2,3)
        mount('Head','Singing operculum '+b);p=joint('Head')+V((s*.064,-.032,.05))
        for j in range(3):arc(p+V((s*.013*j,.014*j,.01*j)),.062+j*.012,.092+j*.012,.008,-1.3,1.7,3)
    mount('Spine','Tidal resonance pearl');medallion(front('Spine'),.065,1)

def storm():
    for s,b in sides:
        mount('Spine','Lightning collector '+b);p=joint(b+'Arm')+V((s*.012,.17,.005))
        for j in range(3):
            q=p+V((s*(.048+j*.12),.07,.21+.16*j))
            tube([p,p+V((s*.08*j,.04,.16)),q],[.074,.048,.019],1,8)
            for k in range(3):
                z=q+V((0,0,-.06+.023*k));eye(z,.035,2,(1,1,.37))
            tip=q+V((s*.054,0,.105));rod(q,tip,.013,3,.005);eye(tip,.014,4)
        mount(b+'ForeArm','Ridge shale lamellae '+b);p=joint(b+'ForeArm')
        fan(p,s,5,(-.65,.37),.232,.053,1,2)
    mount('Spine','Storm survey dial');medallion(front('Spine',dz=-.015),.114,1)

def thorn():
    for s,b in sides:
        mount('Spine','Mother tree crown '+b);p=joint(b+'Arm')+V((s*.02,.12,.035))
        for j in range(3):
            q=p+V((s*(.19+.095*j),.11,.19+.035*j));t=q+V((s*.095,.04,.21-.04*j))
            tube([p,p.lerp(q,.46)+V((0,0,.04)),q,t],[.054,.046,.033,.005],1,8)
            for k in range(4):
                f=q.lerp(t,k/4);leaf(f,f+V((s*(.13-.018*k),(-1)**k*.064,.08+.02*k)),.035,2,1)
            down=q+V((s*.025,-.024,-.18+.022*j));trailing(q,down,.007,1,.014);eye(down,.028,4,(.72,.75,1.25))
        mount(b+'ForeArm','Bark bracer with shelf fungi '+b);p=joint(b+'ForeArm')+V((0,-.085,0))
        for j in range(4):
            c=p+V((s*.038*j,-.018*j,-.023*j));r=.070-.007*j
            eye(c,r,1,(1,.83,.33));eye(c+V((0,-.004,.010)),r*.92,3,(1,.83,.24))
            for k in range(5):
                a=pi*(k+1)/6;f=c+V((r*.10*cos(a),-.08*r,-.012))
                rod(f,f+V((r*.76*cos(a),-r*.61*sin(a),.002)),.0025,2)
    mount('Spine','Spiral seed cradle');rosette(front('Spine'),.113,9)

def knight():
    for s,b in sides:
        mount(b+'Arm','Glassy siege pauldron '+b);p=joint(b+'Arm')+V((s*.04,.008,.05))
        for j in range(4):
            q=p+V((s*.028*j,-.033*j,-.02*j));leaf(q,q+V((s*(.23-.02*j),-.022,.15-.055*j)),.058,0,2)
        mount('Head','Furnace antler '+b);p=joint('Head')+V((s*.065,.004,.065))
        tube([p,p+V((s*.11,.036,.11)),p+V((s*.155,.01,.25)),p+V((s*.09,-.025,.33))],[.055,.046,.026,.003],0,6)
    mount('LeftForeArm','Ash command buckler');p=joint('LeftForeArm')+V((.02,-.12,.03))
    for k in range(5):
        q=p+V(((k-2)*.045,-.018*(2-abs(k-2)),.10-.012*abs(k-2)))
        leaf(q,q+V((.04*(k-2),-.03,-.33+.035*abs(k-2))),.05,0,2)
    medallion(p+V((0,-.054,.045)),.083)
    mount('Hips','Ash marshal tabard');p=front('Hips')
    for k in (-1,0,1):leaf(p+V((k*.044,-.022,0)),p+V((k*.085,-.038,-.32+.050*abs(k))),.044,3,2)

def insect():
    for s,b in sides:
        mount('Spine','Reed glass elytra '+b);p=joint(b+'Arm')+V((s*.008,.095,-.035))
        for j in range(2):
            end=p+V((s*(.61 if j==0 else .40),.20+j*.10,(-.13 if j==0 else -.48)))
            d=end-p;w=V((s*.05,0,.16 if j==0 else .11))
            outline=[p,p+d*.31+w*.58,p+d*.65+w*.63,end,p+d*.67-w*.52,p+d*.33-w*.54]
            add(outline,[(0,1,5),(1,2,5),(2,4,5),(2,3,4)],3)
            tube(outline+[p],[.011]*7,2,6);rod(p,end,.009,2,.003)
            for k in (.24,.45,.65):
                mid=p+d*k;rod(mid,mid+d*.13+w*.53,.006,2,.002);rod(mid,mid+d*.17-w*.36,.006,2,.002)
        mount('Head','Royal feeler '+b);p=joint('Head')+V((s*.072,-.058,.10))
        q=p+V((s*.19,.05,.25));tube([p,p+V((s*.087,.015,.14)),q,q+V((s*.042,-.045,-.045))],[.022,.018,.012,.006],2);eye(q,.019,4)
    mount('Spine','Reed city thoracic seal');medallion(front('Spine'),.085,1)

def shade():
    mount('Spine','Climate Vault index wheel');c=joint('Spine')+V((0,.205,.26))
    for j in range(8):
        a=TAU*j/8
        arc(c,.352,.36,.024,a+.034,a+.71,1);arc(c+V((0,-.027,0)),.326,.337,.008,a+.096,a+.62,4)
        p=c+V((.35*cos(a),-.018,.36*sin(a)));eye(p,.031,2,(1,.6,1))
    for s,b in sides:
        mount('Spine','Etched archive leaves '+b)
        p=joint(b+'Arm')+V((0,.11,.05))
        for j in range(4):
            start=p+V((s*.037*j,.008*j,-.02*j))
            end=start+V((s*(.11+.032*j),-.016,-(.30+.045*j)))
            leaf(start,end,.040,1,2)
            for k in range(4):
                mid=start.lerp(end,.29+.125*k)+V((0,-.016,0));rod(mid-V((.013,0,0)),mid+V((.012-.002*(k%2),0,.002)),.0026,4)
    mount('Spine','Vault access seal');medallion(front('Spine'),.101,1)

def drowned():
    for s,b in sides:
        mount(b+'Arm','Salvaged tide impeller '+b);p=joint(b+'Arm')+V((s*.05,-.13,.07))
        eye(p,.184,0,(1,.54,1));p.y-=.095
        arc(p,.161,.161,.019,mat=2);arc(p,.125,.125,.008,mat=3)
        for j in range(6):
            a=j*TAU/6;q=p+V((.032*cos(a),-.007,.032*sin(a)));tip=p+V((.128*cos(a+.48),0,.128*sin(a+.48)));leaf(q,tip,.029,3,2,.01)
        eye(p,.037,4)
        mount(b+'ForeArm','Brackish shell bed '+b);p=joint(b+'ForeArm')+V((s*.07,-.09,0))
        for j in range(9):
            q=p+V((s*(.065*sin(j*2.4)),.025*cos(2.4*j),-.035*j))
            eye(q,.034+.012*(j%3),2,(1,.8,.75));arc(q+V((0,-.023,0)),.019,.018,.004,mat=0)
    mount('Spine','Waterworks pressure vessel');p=joint('Spine')+V((-.16,.19,.08))
    for j in range(3):
        a=p+V((-.064*j,.018*j,0));q=a+V((-.09,.04,.26+.055*j));tube([a,a.lerp(q,.65),q],[.055,.064,.061],3)
        arc(q,.061,.028,.009,mat=2)

def screecher():
    for s,b in sides:
        mount('Spine','Rime coral pinion '+b);p=joint(b+'Arm')+V((s*.034,.11,.014))
        for j in range(5):
            angle=.30+.25*j
            q=p+V((s*cos(angle)*(.48+.045*j),.12+.034*j,sin(angle)*(.40+.026*j)))
            tube([p,p.lerp(q,.55)+V((0,.025,-.04)),q],[.044,.025,.002],2,7)
            for k in (.43,.67):
                f=p.lerp(q,k);leaf(f,f+V((s*.112,.018,.115+.03*j)),.019,2,4)
        mount('Head','Auroral resonator '+b);p=joint('Head')+V((s*.070,-.10,.070))
        for j in range(4):
            q=p+V((s*.029*j,-.008*j,0));tube([q,q+V((s*.04,.018,.085)),q+V((s*(.081+.02*j),.050,.19+.042*j))],[.025,.022,.003],3 if j%2 else 2,7)
    mount('Spine','Glacial keystone');rosette(front('Spine'),.105,6)

def goddess():
    for s,b in [(1,'L'),(-1,'R')]:
        mount('Arm'+b,'Choir garden shoulder flowers '+b);p=joint('Arm'+b)+V((s*.038,-.061,.019))
        for j in range(3):
            root=p+V((s*.061*j,-.018*j,-.013*j));rosette(root,.057-.008*j)
            leaf(root,root+V((s*.068,.012,.061)),.022,3,2)
        mount('Spine','Embroidered leaf stole '+b)
        a=V((s*.094,-.135,1.42));q=V((s*.32,-.195,.34))
        strand=trailing(a,q,.008,2,.042)
        for j in range(1,6):
            o=strand[j]
            leaf(o,o+V((s*.051,-.008,.076)),.020,3,2,.006)
            if j%2:rosette(o+V((0,-.016,-.026)),.032)
    mount('Head','Laurel and garden lights');c=V((0,.035,2.08))
    for s in (-1,1):
        for j in range(5):
            a=.10+j*.196;root=c+V((s*.208*cos(a),-.04,.208*sin(a)))
            leaf(root,root+V((-s*.024,.003,.065)),.016,3,2,.009)
            eye(root+V((s*.016,-.014,.025)),.009,4)
    mount('Staff','Heartstaff blossom');p=joint('Staff')+V((.04,0,.53))
    for j in range(6):
        a=TAU*j/6;leaf(p,p+V((.090*cos(a),.041*sin(a),.14+.025*sin(a))),.023,3,2)

def max_guardian():
    for s,b in [(1,'L'),(-1,'R')]:
        mount('Shoulder_'+b,'Orphanage window garden '+b)
        c=joint('Shoulder_'+b)+V((s*.04,-.55,.60))
        for j in range(6):
            p=c+V((s*.125*j,.070*sin(j*1.4),.037*sin(j)))
            for k in range(5):
                a=TAU*k/5+j;leaf(p,p+V((.13*cos(a),.11*sin(a),.075+.035*cos(a))),.035,2,1)
            if j%2==0:rosette(p+V((0,-.07,.07)),.078)
        mount('Elbow_'+b,'Orphanage shelter tile and orchard badge '+b)
        pos=joint('Elbow_'+b)+V((s*.39,-.608,0))
        arc(pos,.24,.23,.022,mat=1);arc(pos+V((0,-.01,0)),.211,.208,.011,mat=2)
        for k in range(5):
            a=TAU*k/5;f=pos+V((.20*cos(a),-.018,.20*sin(a)));eye(f,.023,1)
        rosette(pos+V((0,-.025,0)),.153,7)
        mount('Shin_'+b,'Orchard runner '+b)
        base=V((s*.83,-.59,.62));tip=base+V((s*.18,.02,.94))
        pts=[base.lerp(tip,k/6)+V((.08*sin(k*1.2),-.05*sin(k*pi/6),0)) for k in range(7)]
        tube(pts,[.031,.030,.027,.025,.019,.014,.004],1)
        for j,o in enumerate(pts[1:-1]):
            leaf(o,o+V((s*(-1)**j*.125,-.025,.115)),.040,2,1)
        mount('Boot_'+b,'Buttress root boot guards '+b)
        p=joint('Boot_'+b)+V((s*.31,-.23,.16))
        for j in range(5):
            q=p+V((s*(.12+.025*j),-.07*j,-.50+.035*j))
            tube([p,p+V((s*.05,-.07*j,-.19)),q],[.047,.032,.005],1 if j%2 else 2,7)
    mount('Thorax','Hand painted orphanage pennants')
    p=V((-.88,-1.00,5.03));q=V((.81,-1.01,4.88));line=trailing(p,q,.020,1,.20)
    for j,pos in enumerate(line[1:-1]):
        tip=pos+V((.025,-.029,-.18-.06*(j%2)));leaf(pos,tip,.090,3 if j%2==0 else 2,1,.015)
        eye(pos.lerp(tip,.41)+V((0,-.018,0)),.023,4,(1,.4,1))

def sentinel():
    for s,b in [(1,'A'),(-1,'N')]:
        mount('Scapula'+b,'Split aperture vane '+b);p=joint('Scapula'+b)+V((s*.08,.09,.015))
        for j in range(3):
            q=p+V((s*(.44+.12*j),.15+.07*j,.30+.22*j))
            leaf(p,q,.090-.01*j,0,3,.05)
            d=q-p;r=p+d*.65;rod(r,r+d*.24,.011,4,.005)
        mount('ThighPlate'+b,'Simulation ejector inlay '+b);p=joint('ThighPlate'+b)+V((s*.065,-.17,-.06))
        for j in range(3):
            f=p+V((s*.036*j,0,-.022*j));leaf(f,f+V((s*.047,-.015,-.29+.051*j)),.028,1,3)
    mount('CoreOrbit','Five biome aperture segments');p=joint('CoreOrbit')+V((0,-.11,0))
    for j in range(5):
        a=TAU*j/5;arc(p,.215,.215,.022,a+.085,a+.96,1)
        arc(p+V((0,-.014,0)),.219,.219,.005,a+.18,a+.83,4)
        o=p+V((.214*cos(a),0,.214*sin(a)));eye(o,.020,3)
    mount('Thorax','Fractured simulation aperture')
    c=V((0,.43,4.0))
    for a,b in [(0.14,.68),(.75,1.14),(1.22,1.42),(1.70,1.92),(2.00,2.38),(2.46,3.0)]:
        arc(c,1.12,.89,.045,a,b,1,.15)
        arc(c+V((0,-.031,0)),1.12,.89,.013,a+.024,b-.024,4,.15)
        o=c+V((1.12*cos(a),1.12*cos(a)*.15,.89*sin(a)))
        leaf(o,o+V((.12*cos(a),.025,.12*sin(a))),.035,1,3)
    mount('Aegis','Armillary counterpoise');p=joint('Aegis')+V((.11,-.09,0))
    for j in range(3):arc(p,.30+j*.037,.34+j*.032,.015,1.7+j*.12,4.7-j*.12,3 if j==1 else 1,tilt=.38)

programs=[solar,siren,storm,thorn,knight,insect,shade,goddess,drowned,max_guardian,sentinel,screecher]
sides=[(1,'Left'),(-1,'Right')]
for (name,(label,palette)),design in zip(recipes.items(),programs):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    entries=json.loads((work/(name+'.json')).read_text())
    convert=lambda p:V((p[0],-p[2],p[1]))
    joints={k:convert(v) for k,v in entries['joints'].items()}
    surface=[convert(p) for p in entries['surface']]
    batches={};design()
    slots=[material(label+' | '+kind,h,m,r,glow) for h,(kind,m,r,glow) in zip(palette.split(),[
        ('substrate',.28,.72,False),('weathered shell',.20,.58,False),('mineral rim',.42,.38,False),
        ('inlay',.24,.45,False),('phosphor',.08,.29,True)])]
    for (bone,title),(vs,fs,ms) in batches.items():
        mesh=bpy.data.meshes.new(title);mesh.from_pydata(vs,[],fs);mesh.materials.clear()
        for m in slots:mesh.materials.append(m)
        # Slight facet-to-facet iron staining and edge deposits repeat the mineral faces in the world kit.
        layer=mesh.color_attributes.new(name='Regional patina',type='BYTE_COLOR',domain='CORNER')
        for poly,i in zip(mesh.polygons,ms):
            poly.material_index=i
            grain=.93+.07*sin(poly.index*11.71+poly.center.x*13)
            for li in poly.loop_indices:layer.data[li].color=(grain,grain*.99,grain*.96,1)
        mesh.update()
        obj=bpy.data.objects.new(title,mesh);bpy.context.scene.collection.objects.link(obj)
        obj['mount']=bone
    bpy.ops.export_scene.gltf(filepath=str(work/(name+'.glb')),export_format='GLB',export_extras=True,export_animations=False)

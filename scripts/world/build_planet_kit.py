"""Build the ZEK_WORLD editable library and four browser LODs. Run in Blender from repo root."""
import bpy, math, random, sys
from pathlib import Path
from math import sin, cos, pi
from mathutils import Vector
from mathutils.bvhtree import BVHTree
ROOT = Path.cwd()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
library = bpy.data.collections.new("ZEK_WORLD")
scene.collection.children.link(library)
groups = {}
for n in "TERRAIN ROCKS CLIFFS VEGETATION TREES ROOTS WATER BUILDINGS RUINS BRIDGES ROADS PROPS LIGHTS TECHNOLOGY LANDMARKS SETTLEMENTS MISSION_ARENAS BOSS_ARENAS SIMULATION VFX".split():
    groups[n]=bpy.data.collections.new(n); library.children.link(groups[n])
def mat(name, metal, rough, glow=0):
    m=bpy.data.materials.new(name);m.use_nodes=True;nt=m.node_tree;p=nt.nodes['Principled BSDF'];a=nt.nodes.new('ShaderNodeVertexColor');a.layer_name="Mineral pigment"
    nt.links.new(a.outputs['Color'],p.inputs['Base Color']);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    if glow:nt.links.new(a.outputs['Color'],p.inputs['Emission Color']);p.inputs['Emission Strength'].default_value=glow
    return m
mats=[mat('Stratified mineral and plant tissue',.06,.79),mat('Hammered metal and polished ice',.54,.32),mat('Phosphor and occupied windows',.15,.34,1.35)]
v=[];f=[];paint=[];mi=[];order=[];assets=[]
def col(h,b=1):
    return tuple(min(1,max(0,int(h[i:i+2],16)/255*b)) for i in (0,2,4))+(1,)
def add(verts,faces,h,material=0,grain=.055):
    off=len(v);v.extend(verts)
    for face in faces:
        f.append(tuple(off+i for i in face));paint.append(col(h,1+rng.uniform(-grain,grain)));mi.append(material)
def tube(points,radii,h,sides=8,material=0,ell=1):
    p=list(map(Vector,points));verts=[];faces=[];n=max(3,round(sides*detail));u=None
    for j,point in enumerate(p):
        d=(p[min(j+1,len(p)-1)]-p[max(j-1,0)]).normalized()
        if u is None:u=d.cross(Vector((0,0,1)) if abs(d.z)<.9 else Vector((0,1,0))).normalized()
        else:u=(u-d*d.dot(u)).normalized()
        w=d.cross(u)
        for i in range(n):
            a=i*2*pi/n;verts.append(point+radii[j]*(u*cos(a)+w*sin(a)*ell))
    for j in range(len(p)-1):
        for i in range(n):faces.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
    faces.extend([tuple(reversed(range(n))),tuple(range((len(p)-1)*n,len(p)*n))]);add(verts,faces,h,material)
def rod(p,q,r,h,material=0,r2=None):
    tube([p,q],[r,r if r2 is None else r2],h,8,material)
def ring(c,r,normal,h,t=.085,sweep=2*pi,material=1,phase=0):
    c=Vector(c);d=Vector(normal).normalized();u=d.cross(Vector((0,0,1)) if abs(d.z)<.9 else Vector((0,1,0))).normalized();w=d.cross(u)
    n=max(8,round(52*detail*sweep/(2*pi)));pts=[c+r*(u*cos(phase+sweep*k/n)+w*sin(phase+sweep*k/n)) for k in range(n+1)];tube(pts,[t]*(n+1),h,7,material)
def box(c,dim,h,angle=0,material=0):
    x,y,z=c;a,b,d=[n*.5 for n in dim];ps=[]
    for k in [-d,d]:
        for i,j in [(-a,-b),(a,-b),(a,b),(-a,b)]:ps.append((x+i*cos(angle)-j*sin(angle),y+i*sin(angle)+j*cos(angle),z+k))
    add(ps,[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],h,material)
def shell(c,rings,colors,n=18,material=0,irreg=.07):
    x,y,z=c;n=max(5,int(n*detail));angs=[i*2*pi/n for i in range(n)];dist=[1+rng.uniform(-irreg,irreg) for _ in angs]
    levels=[[(x+dx+rad*cos(a)*dist[i],y+dy+rad*aspect*sin(a)*dist[i],z+hh) for i,a in enumerate(angs)] for hh,rad,aspect,dx,dy in rings]
    for j in range(len(levels)-1):
        add(levels[j]+levels[j+1],[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],colors[j%len(colors)],material)
    add(levels[-1],[tuple(range(n))],colors[-1],material)
def ell(c,rs,h,material=0):
    shell(c,[(rs[2]*sin(a),max(.001,rs[0]*cos(a)),rs[1]/rs[0],0,0) for a in [-pi/2,-.83,-.28,.35,.92,pi/2]],[h],12,material,.035)
def leaf(p,d,length,width,rise,bend,h,edge,material=0):
    p=Vector(p);u=Vector((cos(d),sin(d),0));w=Vector((-sin(d),cos(d),0));vv=[];ls=[];rs=[]
    for t in [0,.24,.55,.80,1]:
        mid=p+u*length*t+Vector((0,0,rise*t+bend*sin(pi*t)));gw=width*(sin(pi*t)**.76)*(.93+.07*cos(7*t))
        vv.extend([mid-w*gw,mid+Vector((0,0,.26*gw)),mid+w*gw]);ls.append(mid-w*gw);rs.append(mid+w*gw)
    add(vv,[(i,i+3,i+4,i+1) for i in (0,3,6,9)],edge,material);add(vv,[(i,i+3,i+4,i+1) for i in (1,4,7,10)],h,material)
def frond(origin, angle, length, lift, color, underside):
    """A curved rachis with paired, tapered leaflets. Keep the outer fan across LODs."""
    origin = Vector(origin)
    axis = Vector((cos(angle), sin(angle), 0))
    pairs = (7, 5, 3, 2)[lod]
    def spine(t):
        return origin + axis * length * t + Vector((0, 0, length * (.22*sin(pi*t) + lift*t)))
    tube([spine(t) for t in (0, .4, .72, 1)], [length*r for r in (.018, .014, .009, .002)], underside, 4)
    for j in range(pairs):
        t = .10 + .82 * j / pairs
        reach = length * (.10 + .32*sin(pi*t)**.8)
        for side in (-1, 1):
            yaw = angle + side*(1.08-.48*t)
            along = Vector((cos(yaw), sin(yaw), 0))
            across = Vector((-sin(yaw), cos(yaw), 0))
            base = spine(t)
            shoulder = base + along*reach*.44
            width = reach*(.26 if lod < 2 else .33)
            blade = [base, shoulder-across*width, shoulder+Vector((0,0,reach*.10)),
                     shoulder+across*width, base+along*reach-Vector((0,0,reach*.22))]
            add(blade, [(0,1,2),(1,4,2)], color)
            add(blade, [(0,2,3),(2,4,3)], underside)

def crystal(p,rad,height,h,lean=.2):
    shell(p,[(0,rad*.55,.65,0,0),(.13*height,rad,.73,0,0),(.74*height,rad*.83,.68,lean*.6,0),(height,.008,.7,lean,0)],[h,h,'b4d3ce'],6,1,.08)
def plate(c,r,h):
    x,y,z=c;shell(c,[(0,r,.76,0,0),(.12*r,r*1.04,.76,0,0),(.18*r,r*.9,.75,0,0)],[h,'887861'],16)
def root_spokes(n,r,h,bark):
    for j in range(n):
        a=2*pi*j/n+.23*sin(j*5);u=Vector((cos(a),sin(a),0))
        pts=[u*(r*t)+Vector((0,0,z)) for t,z in [(0,h),(.23,h*.64),(.49,h*.21),(.75,.19),(1,-.12)]]
        tube(pts,[.14*r,.135*r,.090*r,.055*r,.01*r],bark,9)
def fungus(p,scale,h='ae7b61'):
    x,y,z=p;rod((x,y,z),(x+.055*scale,y,z+.7*scale),.12*scale,'c1bba2',0,.07*scale)
    shell((x+.055*scale,y,z+.67*scale),[(0,.09*scale,1,0,0),(.08*scale,.48*scale,.8,0,0),(.19*scale,.42*scale,.77,0,0),(.29*scale,.14*scale,.7,0,0)],['92c7a4',h,h],12)
def vegetation(name):
    if lod==3 and name in ['CrownFern','MotherTree','StiltPalm','GlassAcacia','RimeCoral','AntennaPine']:
        H={'MotherTree':14,'CrownFern':4.7,'StiltPalm':4.35,'GlassAcacia':3.4,'RimeCoral':3.35,'AntennaPine':4.2}[name]
        bark='98afaf' if name=='RimeCoral' else '645749'
        tube([(0,0,0),(.10,0,H*.49),(0,0,H*.91)],[H*.09,H*.065,H*.025],bark,10)
        for j in range(6):
            a=j*2.40;h=H*(.57+.07*(j%4));x=H*.22*cos(a);y=H*.22*sin(a)
            rod((0,0,h-H*.13),(x,y,h+H*.07),H*.044,bark,0,H*.018)
            if name=='RimeCoral':crystal((x,y,h+.1),H*.045,H*.21,'b8d3d6')
            else:
                frond((x*.72,y*.72,h+.04),a,H*.34,.09,'527260','849474')
                leaf((x*.72,y*.72,h+.04),a+1.25,H*.17,H*.054,H*.075,H*.056,'687d68','778973')
        return
    if name in ['CrownFern','MotherTree']:
        hero=name=='MotherTree';H=14 if hero else 4.7;R=H*.087
        root_spokes(9 if hero else 6,H*.34,H*.42,'534b43')
        tube([(0,0,0),(-R*.24,0,H*.35),(R*.32,0,H*.68),(0,0,H*.91)],[R*1.35,R,R*.71,R*.34],'514940',13)
        for j in range(3 if lod>1 else 6):
            a=j*2.39;pts=[(R*(1.19-.38*t)*cos(a+t*1.7),R*(1.19-.38*t)*sin(a+t*1.7),H*t) for t in [0,.24,.43,.67,.86]]
            tube(pts,[R*.18,R*.20,R*.14,R*.12,R*.04],'82735b',5)
        for j in range(6 if lod>1 else 10):
            a=j*2.40;z=H*(.61+.31*(j%4)/3);w=H*(.14+.095*(j%3));tip=(w*cos(a),w*sin(a),z+H*.105)
            tube([(0,0,z-H*.21),(w*.43*cos(a),w*.43*sin(a),z-H*.03),tip],[R*.61,R*.35,R*.13],'645748',7)
            # Fan-veined canopy rosettes, with wine-colored undersides and pendant tendrils.
            for k in range(6 if lod<2 else 4):
                b=a+k*1.04;frond(tip,b,H*(.20+.05*cos(j+k)),.11,['456855','738a58','526e57'][j%3],['8c9869','779675'][k%2])
            if j%2==0 and lod<2:
                x,y,h=tip;tube([tip,(x+.13,y,h-H*.14),(x-.08,y+.12,h-H*.31)],[.035*H,.014*H,.004*H],'62857b',4)
                ell((x-.08,y+.12,h-H*.31),(.032*H,.032*H,.045*H),'92deaf',2)
        if hero:
            for j in range(13):fungus((cos(j*2.4)*R,sin(j*2.4)*R,H*.037*j),H*.075,'a38485')
    elif name=='GlassAcacia':
        root_spokes(4,1.4,1.15,'705141')
        for j in range(5):
            a=j*2.39;r=.7+.24*(j%3);z=2.2+j*.29;x,y=r*cos(a),r*sin(a)
            tube([(0,0,0),(.16,-.05,1.34),(x*.55,y*.55,z-.27),(x,y,z)], [.33,.25,.20,.10],'745643',7)
            for k in range(6 if lod<2 else 4):
                yaw=a+k*2*pi/(6 if lod<2 else 4)
                tip=(x+.48*cos(yaw), y+.48*sin(yaw), z+.17)
                rod((x,y,z),tip,.055,'776349',0,.017)
                frond(tip,yaw,1.10+.14*sin(j+k),.04,'737f59','b0a474')
            crystal((x,y,z),.12,.64,'78b7a9')
    elif name=='AntennaPine':
        tube([(0,0,0),(.12,0,2.1),(-.12,.05,4.15)],[.31,.23,.06],'524d54',9)
        for j in range(13 if lod<2 else 7):
            a=j*2.39;z=.7+(j%7)*.46;l=1.25*(1-.12*(j%6))
            leaf((0,0,z),a,l,.26,.58,.27,'536b72','87908b');leaf((l*.4*cos(a),l*.4*sin(a),z+.31),a+.65,l*.54,.16,.47,.2,'707e7a','9a9f90')
        crystal((-.12,.05,4),.09,.56,'98bacc')
    elif name=='RimeCoral':
        for j in range(7 if lod<2 else 4):
            a=j*2.39;x,y=cos(a),sin(a);h=2+.4*(j%5)
            tube([(0,0,0),(x*.37,y*.37,1),(x*.62,y*.62,h*.7),(x*.97,y*.97,h)], [.25,.20,.13,.045],'92aaa9',7)
            for k in [0,1]:
                b=a+(-1 if k else 1)*.88;tube([(x*.51,y*.51,h*.53),(x*.69+.37*cos(b),y*.69+.37*sin(b),h*.7),(x*.8+.52*cos(b),y*.8+.52*sin(b),h*.91)],[.12,.088,.014],'bed6d0',6)
            crystal((x*.97,y*.97,h-.12),.083,.40,'bbd9df')
    elif name=='StiltPalm':
        root_spokes(8,1.9,2.05,'675342')
        tube([(0,0,.88),(-.22,0,2.70),(.23,.1,4.35)],[.42,.32,.22],'746653',11)
        for j in range(10 if lod<2 else 6):
            a=j*2.39;z=4.03+.15*(j%3)
            leaf((.23,.1,z),a,2.0,.33,-.24,.78,'416353','789670')
            if lod<2:
                for k in [1,2,3,4]:
                    t=k/5;leaf((.23+2*t*cos(a),.1+2*t*sin(a),z-.24*t+.78*sin(pi*t)),a+.80,.68*(1-t*.5),.09,-.32,.14,'507867','869877')
        for j in range(6):ell((.23+.28*cos(j),.1+.28*sin(j),3.71+j%2*.2),(.17,.15,.25),'d6a872')
    elif name=='TidalLily':
        for j in range(4):
            a=2.39*j;r=.6*(j>0);x,y=r*cos(a),r*sin(a)
            shell((x,y,0),[(0,.47,.83,0,0),(.065,.59,.86,0,0),(.095,.50,.85,0,0),(.06,.12,.83,0,0)],['425b50','72967c','75937f'],16)
        for j in range(9):leaf((0,0,.10),j*.70,.58,.18,.45,.05,'c59991','ddc1a1')
        ell((0,0,.33),(.18,.17,.22),'c7dfae',2)
    elif name=='ChoirFlower':
        for j in range(5):
            a=j*2.39;x,y=.45*cos(a),.45*sin(a);h=.47+.18*(j%3);rod((x*.3,y*.3,0),(x,y,h),.045,'4a7160')
            for k in range(6):leaf((x,y,h),a+k*1.047,.37,.13,.24,.11,'867995','c3a6bd')
            ell((x,y,h+.11),(.075,.075,.12),'e9c494',2)
    else:
        hues={'GlassRosette':('649f99','a1beb1'),'RelayBloom':('536574','9aa3bd'),'IceFans':('8bb5c4','cde4dd')}
        h,e=hues[name]
        for j in range(13 if lod<2 else 7):
            a=j*2.399;leaf((0,0,0),a,.4+.37*(j%3),.14+.06*(j%2),.44+.22*(j%4),.06,h,e,1)
        crystal((0,0,0),.14,1.08,h)
def arch(cx,cy,width,h,thick,color,base=0,normal=0):
    # A catenary flares into two buttresses, leaving a clear opening.
    pts=[];rr=[]
    for j in range(17):
        a=pi*j/16;xx=width*.5*cos(a);pts.append((cx+xx*cos(normal),cy+xx*sin(normal),base+h*sin(a)));rr.append(thick*(1+.72*abs(cos(a))**4))
    tube(pts,rr,color,8)
def hut(x,y,s,colors,style=0):
    wall,roof,trim=colors
    def p(dx,dy,dz):return (x+s*dx,y+s*dy,s*dz)
    base=.85 if style==4 else .13
    for j in range(8):
        a=j*pi/4;xx=1.53*cos(a);yy=1.29*sin(a)
        rod(p(xx,yy,-.55),p(xx,yy,base+.56),s*.14,trim)
    shell(p(0,0,base),[(s*z,s*r,asp,0,0) for z,r,asp in [(0,1.66,.85),(.23,1.73,.85),(.38,1.54,.85),(1.50,1.42,.85),(1.61,1.52,.85)]],[trim,wall,wall,trim],20)
    # Recesses and translucent panes follow the radial wall, each flanked by uprights.
    for j in range(10 if lod<2 else 6):
        a=j*2*pi/(10 if lod<2 else 6);xx=1.48*cos(a);yy=1.26*sin(a);ang=a+pi/2
        box(p(xx,yy,base+.93),(s*.66,s*.19,s*.68),'383e40',ang)
        box(p(xx*1.06,yy*1.06,base+.98),(s*.44,s*.055,s*.36),'c98f53',ang,2)
        rod(p(xx*.95,yy*.96,base+.22),p(xx*.96,yy*.96,base+1.57),s*.070,trim)
    top=base+1.56
    shell(p(0,0,top),[(s*z,s*r,asp,s*dx,0) for z,r,asp,dx in [(0,1.84,.86,0),(.13,1.92,.86,0),(.33,1.62,.86,0),(.78,1.11,.79,.13),(1.14,.53,.71,.23),(1.20,.32,.68,.24)]],[trim,roof,roof,roof,trim],20,0,.027)
    for j in range(10 if lod<2 else 5):
        a=j*2.399;xx,yy=cos(a),sin(a)
        tube([p(1.88*xx,1.6*yy,top+.10),p(1.61*xx,1.38*yy,top+.37),p(1.10*xx+.13,.89*yy,top+.79),p(.54*xx+.23,.4*yy,top+1.14)],[s*.064]*4,trim,5)
    box(p(0,-1.36,base+.68),(.76*s,.26*s,1.30*s),'373b39')
    for j in range(3):
        box(p(0,-1.60-j*.16,base*.7+.08-j*.08),(1.10*s,s*.40,s*.16),trim)
    rod(p(.23,0,top+1.12),p(.23,0,top+1.48),s*.095,trim,1)
    if style in [1,4]:
        for j in range(2):
            xx=-1.04+j*2.08
            rod(p(xx,-2.22,base),p(xx,-2.22,base+1.86),s*.05,trim)
        add([p(-1.18,-1,base+1.62),p(1.18,-1,base+1.62),p(1.08,-2.31,base+1.87),p(0,-2.26,base+1.69),p(-1.08,-2.31,base+1.87)],[(0,1,2,3),(0,3,4)],roof)
    elif style==3:
        for j in range(4):crystal(p(1.68*cos(j*1.57),1.45*sin(j*1.57),base),.19*s,.93*s,'bdd7da')
houses={'BarkHouse':('8a7962','667967','554e41'),'KilnHouse':('b79570','975f49','705f51'),'RelayHouse':('879191','5b6d79','4e5356'),'IceHouse':('b7c9c7','849fa9','728186'),'WeirHouse':('97846d','697e70','63564b')}
def fossil():
    for j in range(12 if lod<2 else 8):
        x=-7+j*1.16;sz=1-sin((j+1)*.24)*.13-j*.023;y=.55*sin(j*.38)
        ell((x,y,.51),(.8,.43,.48),'a18e70')
        for side in [-1,1]:
            pts=[(x,y,.54),(x+.14,y+side*1.4*sz,.96),(x+.19,y+side*2.06*sz,2.31*sz),(x-.04,y+side*1.80*sz,3.61*sz),(x-.64,y+side*.92*sz,4.28*sz)]
            tube(pts,[.31,.33,.27,.16,.035],'ccad83',9)
    ell((-7.9,-.03,.85),(1.45,.95,.85),'bca07f');crystal((-8.45,-.43,1.12),.22,1.79,'ae8c6d',-.8)
def mesa(x,y,r,h,palette,aspect=.72):
    data=[(-.035,1.1),(.09,1.03),(.16,.90),(.22,.90),(.25,.87),(.43,.74),(.47,.79),(.53,.82),(.61,.72),(.74,.69),(.83,.74),(.89,.71),(.95,.73),(1,.64)]
    shell((x,y,0),[(z*h,w*r,aspect,.12*r*z,.05*r*sin(z*4)) for z,w in data],palette,19,0,.18)
def gate():
    stone=['a17758','c69668','ae7e58','b47751','ad7953','986b51','d1a270','a87b59','ba8961']
    for s in [-1,1]:
        mesa(s*3.9,.3,2.33,7.0 if s<0 else 8.0,stone)
        for j in range(3):mesa(s*(5.1+j*.55),.52+j*.25,1.1,4.7-j*1.1,stone)
    pts=[(-4.35,0,4.73),(-3.90,.06,6.37),(-2.79,.14,7.44),(-1.62,.24,8.03),(.13,.30,8.34),(2.35,.35,8.18),(3.74,.29,7.42),(4.29,.20,5.77)]
    for z,r,h in [(0,1.01,'996e52'),(.48,.97,'bf8f65'),(.88,.79,'d8a778')]:
        tube([(x,y,zz+z) for x,y,zz in pts],[r*(1+.20*cos(i)) for i in range(len(pts))],h,9,0,.66)
    for s in [-1,1]:
        for j in range(3):box((s*(3.86-.20*j),-1.43,4.7+j*.43),(.33,.19,.27),'6b9590',0,1)
def tower(x,y,h,base,stone='6a7477',trim='596263'):
    shell((x,y,0),[(0,base,1,0,0),(.11*h,base*.92,1,0,0),(.15*h,base*.68,1,0,0),(.71*h,base*.55,.88,0,0),(.76*h,base*.83,.92,0,0),(.87*h,base*.75,.94,0,0),(.92*h,base*.46,.90,0,0),(h,base*.24,.78,0,0)],[stone,trim,stone,trim,stone,trim],10,0,.016)
    for j in range(7 if lod<2 else 4):
        a=2*pi*j/(7 if lod<2 else 4);u=cos(a);w=sin(a)
        tube([(x+base*.93*u,y+base*.93*w,0),(x+base*.70*u,y+base*.70*w,h*.29),(x+base*.57*u,y+base*.57*w,h*.76)],[base*.14,base*.12,base*.08],trim,6)
def armillary():
    tower(0,0,5,2.8,'66757b','495358');c=(0,0,7.65)
    for r,n,h,t in [(4.15,(0,1,.22),'6b726d',.24),(3.45,(.63,1,-.38),'a39779',.15),(2.61,(1,-.22,.42),'6c948e',.16),(1.82,(.4,.62,.80),'97ad9f',.11)]:
        ring(c,r,n,h,t)
    ell(c,(.61,.61,.61),'94dad8',2)
    for s in [-1,1]:
        tower(s*4.55,.7,4.8,1.02);rod((s*4.55,.7,4.53),(s*3.66,0,7.65),.17,'a5a797',1)
        rod((s*4.55,.7,4.8),(s*4.55,.7,7.45),.085,'8fa0a4',1)
    for j in range(4):box((0,-2.1-j*.36,.63-j*.14),(2.55,.62,.31),'88908c')
def climate():
    for s in [-1,1]:
        for j in range(6):
            x=s*(2.6+.56*j);y=.5*sin(j*2.1);H=4.9+j*.38+1.8*sin(j*1.7)
            shell((x,y,0),[(-.4,1.3,.99,0,0),(H*.33,1.35,1,0,0),(H*.67,1.12,.82,s*.3,.13),(H*.90,.94,.76,s*.45,.12),(H,.60,.66,s*.65,.21)],['42667c','709bab','9dbbc4','d4dfd8'],7,1)
    arch(0,0,5.8,5.4,.64,'81979b');arch(0,-.44,5.3,5.15,.19,'b6d7d1')
    for j in range(12):
        x=(j-5.5)*.39;z=5.09*math.sqrt(max(0,1-(x/2.68)**2));crystal((x,.10,z-.85*(1+j%2)),.12,.91*(1+j%2),'81b4bd')
    box((0,.9,1.81),(3.65,.62,3.82),'536d79');ring((0,.52,2.08),1.46,(0,1,0),'a3bcb6',.12)
    for j in range(5):box(((j-2)*.36,.53,1.40),(.12,.25,1.02+.13*(j%3)),'9bc9c6',0,2)
def tide():
    for x in [-4,0,4]:
        for y in [-1.3,1.3]:tube([(x,y,-1.4),(x,y,1.1),(x*.96,y,3.4)],[.47,.33,.25],'70604b',8)
    box((0,0,3.22),(9.77,3.10,.39),'8a7659')
    for j in range(19 if lod<2 else 8):box((-4.4+j*(8.8/(18 if lod<2 else 7)),0,3.45),(.26,3.08,.12),'a0906e')
    for s in [-1,1]:
        arch(s*2.1,.28,3.8,3.65,.28,'7b7764',3.55)
        for j in range(4):
            x=s*(.80+j*.65);tube([(x,-.37,3.6),(x,-.4,4.3),(x,-.33,5.2+.5*sin(j))],[.14,.15,.10],'8c9a83',7,1)
    ring((0,-1.60,3.59),2.37,(0,1,0),'a18d6d',.20)
    for j in range(12):
        a=j*pi/6;rod((0,-1.6,3.59),(2.24*cos(a),-1.6,3.59+2.24*sin(a)),.087,'736d5c');box((2.19*cos(a),-1.6,3.59+2.19*sin(a)),(.41,.76,.34),'96a48b')
def bunting(x=0,y=0,z=0,width=5):
    for s in [-1,1]:rod((x+s*width*.5,y,z),(x+s*width*.5,y,z+2.36),.078,'897353')
    pts=[(x+width*(j/12-.5),y,z+2.29-.47*sin(pi*j/12)) for j in range(13)]
    tube(pts,[.024]*13,'ae9478',5)
    for j in range(11):
        xx,yy,zz=pts[j];add([(xx,yy,zz),(xx+width/15,yy,zz-.025),(xx+width/28,yy+.04,zz-.42)],[(0,1,2)],['d08169','d6b66f','83aaab','afa1c8'][j%4])
def orphanage():
    for j,(x,y,s) in enumerate([(-3.8,1.1,1.32),(1.45,3.0,1.28),(4.28,.23,.98)]):
        hut(x,y,s,('bc9b74',['aa7862','77968b','b49376'][j],'705c50'),1)
    # Open classroom and mess shelter. A stitched sail shades the exposed dining benches.
    for xx,yy in [(-1.6,-.75),(1.83,-.75),(-1.55,1.25),(1.79,1.25)]:rod((xx,yy,0),(xx,yy,2.22),.09,'846c55')
    add([(-1.75,-.89,2.25),(1.98,-.90,2.25),(1.93,1.37,2.53),(-1.70,1.36,2.50),(.11,.21,2.08)],[(0,1,4),(1,2,4),(2,3,4),(3,0,4)],'b88970')
    for j in range(4):
        x=-3.77+j*.56;box((x,3.26,.42),(.41,1.02,.23),'8f826c');box((x,3.54,.57),(.37,.30,.09),'dfc7a1')
    # Shared table, benches, a lesson board, beds, washline and a handpainted guardian dock.
    box((.3,-.26,.76),(2.9,.86,.17),'b68a62')
    for x in [-.8,1.36]:
        for y in [-.57,.05]:rod((x,y,0),(x,y,.71),.072,'806553')
    for y in [-1.03,.49]:box((.3,y,.38),(2.76,.30,.17),'9e775a')
    bunting(-.36,-2.53,0,7.4)
    box((2.7,-1.18,1.25),(1.25,.12,.92),'4f6960')
    for j in range(6):box((2.28+j*.14,-1.255,1.24+.13*sin(j)),(.11,.018,.05),'ddc8a6')
    for j in range(6):box((-2.95+.44*(j%2),-1.39-.41*(j//2),.045),(.38,.36,.035),['c6a178','ba8581','8cb7ac'][j%3])
    for j in range(4):
        x=-3.73+j*.33;ring((x,-2.98,.021),.13,(0,0,1),['c291a0','82aba4','dfc18b','b19dc2'][j],.018,2*pi,0)
    for j in range(3):
        box((-4.91+j*.45,-.48,.69),(.36,.68,.13),'8d7263')
        rod((-4.91+j*.45,-.48,0),(-4.91+j*.45,-.48,.61),.085,'645c53')
    for j in range(5):
        x=3.23+j*.36;box((x,-1.77,.17),(.23,1.06,.28),'8c735a');fungus((x,-1.69,.28),.38,'a7a66f')
    for s in [-1,1]:
        x=-5.66+s*.94;box((x,-1.86,.13),(1.53,2.13,.24),'6b7470')
        for j in range(4):box((x,-2.66+j*.40,.27),(.92,.075,.04),'c7ad74')
    # Swing set and climbing ladder flank the guardian's footprint without enclosing it.
    for yy in [-3.03,-1.57]:
        for xx in [1.95,4.09]:rod((xx,yy,0),(xx, -2.30,2.24),.085,'8d7357')
    rod((1.88,-2.30,2.23),(4.16,-2.30,2.23),.10,'987b58')
    for xx in [2.36,2.87]:
        rod((xx,-2.30,2.20),(xx,-2.39,.64),.020,'d6bca0')
    box((2.615,-2.39,.63),(.68,.30,.11),'b77864')
    for j in range(4):
        xx=-2.28+j*1.29
        rod((xx,-2.58,.92),(xx,-2.58,1.44),.045,'8b7058')
        ell((xx,-2.58,1.56),(.106,.102,.16),'e1ac63',2)
    tower(-6.0,2.14,4.53,.74,'927f66','675d54')
    for j in range(6):rod((-5.88,1.52,.55+j*.39),(-5.45,1.52,.55+j*.39),.034,'b79a75')
def stronghold():
    for x,y in [(-6.3,-2.7),(6.3,-2.7),(-5.1,3.9),(5.1,3.9)]:
        tower(x,y,6.2+(y>0)*1.4,1.66,'74796b','525c57')
    for s in [-1,1]:
        box((s*5.8,.5,1.46),(1.12,6.35,3.1),'797d70',s*.17)
        box((s*4.55,-2.71,1.3),(3.93,1.02,2.85),'858777')
        for j in range(4):box((s*(3.03+.83*j),-2.7,2.99),(.49,.95,.53),'555f57')
    box((0,3.98,1.54),(10.3,1.13,3.48),'6c7568');arch(0,-2.7,5.22,3.95,.38,'969782')
    hut(-2.7,2.1,.77,('8f927a','626c62','505a54'));tower(1.4,3.57,7.62,1.46)
    # Belt courses, arrow ports and layered parapets expose the fort's engineering.
    for side in [-1,1]:
        for j in range(4):
            x=side*(3.18+j*.76)
            box((x,-3.26,1.54),(.59,.10,.38),'696e62')
            box((x,-3.32,1.52),(.08,.06,.30),'404941')
            box((x,-3.25,.43),(.71,.12,.17),'959482')
        for j in range(7):
            y=-2.07+j*.81;xx=side*(6.13-.15*j)
            box((xx,y,3.05),(.94,.58,.38),'697369')
        if side<0:
            for j in range(3):
                y=.65+j*.65;arch(side*3.3,y,2.85,3.41,.25,'6c7167')
    for j in range(8):
        x=-4.51+j*.76;box((x,3.45,2.21),(.63,.16,.34),'8c8c7c')
    for j in range(6):tube([(6.5,-3.1,5.04),(6.13,-3.98,3.2),(6.62,-4.13,1.52),(6.6+j*.21,-4.46,.04)],[.07,.13,.14,.045],'645f49',6)
def more(name):
    if name=='FloodSpillway':
        for side in [-1,1]:
            mesa(side*2.10,.83,1.13,3.9,['696954','8d8268','91836b','a39576'])
        box((0,.83,2.81),(4.22,2.02,.79),'776c56')
        for j in range(9):
            x=-1.67+j*.41;rod((x,.13,3.15),(x,.13,3.79),.065,'8b917a',1)
        rod((-2.05,.13,3.8),(2.05,.13,3.8),.11,'87927e',1)
        # Broken parallel sheets reveal sediment-dark rock behind the fall.
        for j in range(11):
            x=-1.67+j*.31
            add([(x,.11,3.21),(x+.32,.11,3.19),(x+.30,-.14,2.93),(x+.32,-.31,1.72),(x+.35,-.48,.15),(x,-.49,.12),(x-.03,-.31,1.83),(x-.02,-.14,2.96)],[(0,1,2,7),(7,2,3,6),(6,3,4,5)],['88b4ad','6d9e9c','b5cdc1'][j%3],1)
            if j%3==1:ell((x,-.55,.12),(.47,.41,.19),'c6d6c8')
    elif name=='SignalLab':
        for side in [-1,1]:
            box((side*2.28,0,.77),(2.32,3.38,1.82),'52626a')
            box((side*2.28,-1.71,1.07),(1.76,.13,.49),'7ba8a5',0,1)
            for j in range(4):box((side*2.28,-1.82,1.24-j*.12),(1.71,.11,.037),'3c494c')
            for j in range(5):box((side*2.28,-1.35+j*.65,1.85),(2.41,.15,.29),'8e9b97')
            rod((side*2.95,.85,1.8),(side*2.95,.85,3.67),.073,'879694',1)
        arch(0,.53,2.65,2.72,.14,'a7aaa0');ring((0,-.13,1.91),.92,(.2,1,.1),'6bb5ae',.065)
    elif name=='TrailMarker':
        tube([(0,0,-.08),(.05,0,.60),(-.01,.02,1.1)],[.14,.12,.055],'907e66',7)
        ring((0,0,1.06),.20,(0,1,0),'b9ab85',.044,pi*1.72,1)
    elif name=='StoneGallery':
        for j in range(4):
            arch(0,j*.96,4.62+.22*sin(j),3.92+.22*cos(j),.65,'71695c')
        for j in range(5):crystal((1.85,.32+j*.72,.12),.23,.73,'96aeaa')
    elif name=='RootReliquary':
        for j in range(4):
            arch(0,j*1.01,5.5-.31*j,5.8-.42*j,.41,'75654f')
            for s in [-1,1]:fungus((s*(2.6-.14*j),j*.96,.38+j*.09),.83,'a78977')
        ring((0,2.3,4.14),1.27,(0,1,0),'819681',.15)
    elif name=='OrbitalWreck':
        for r in [7.4,8.1]:
            ring((0,0,6.3),r,(.24,1,.15),'8a8f87',.24,pi*1.62,1,.57)
        for j in range(17):
            a=.73+j*.295;box((7.67*cos(a),-.13,6.3+7.67*sin(a)),(.82,1.12,.79),'627c7d',a)
    elif name=='VentField':
        for j in range(8):
            a=j*2.4;r=1.45+(j%3);x=r*cos(a);y=r*sin(a);h=2.6+j%4
            mesa(x,y,.77,h,['576a76','8ca5ac','a1b9bb','d1dad1'])
            ring((x+.09,y,h),.47,(0,0,1),'b5d7d2',.11)
    elif name=='ChoirCrown':
        for j in range(7):
            x=(j-3)*.94;h=4.4+1.7*cos(j*pi/3);tube([(x,0,0),(x,.11,h*.72),(x+.32,.12,h)],[.32,.24,.17],'a69fa2',10,1);crystal((x+.32,.12,h-.12),.27,1.36,'bcb2da')
        for r in [1.8,2.23]:ring((0,.78,4.77),r,(0,1,0),'b59c76',.11)
    elif name=='TideGauge':
        tower(0,0,4.6,1.04,'80735f','5b6860');ring((0,0,4.85),1.10,(0,1,0),'b19e79',.13)
        for j in range(5):box((0,-.73,.84+j*.55),(.55-.054*j,.1,.075),'a9bca5')
    elif name=='RelayMast':
        tower(0,0,5.9,1.03);ring((0,0,5.9),.83,(0,0,1),'81a4a7');crystal((0,0,5.66),.26,2.33,'92bbbb')
    elif name=='SolarDial':
        plate((0,0,0),1.33,'96826b');ring((0,0,1.72),1.31,(.17,1,.28),'bda270',.17);rod((0,0,0),(.1,0,3.55),.14,'7c7462',1,.025)
    elif name=='SimAperture':
        for j in range(3):
            r=4.1+j*.72
            ring((0,j*.57,5.62),r,(.15*j,1,.18*j),'343e46',.30,1.7*pi,1,.51+.72*j)
            ring((0,j*.57-.12,5.62),r-.20,(.15*j,1,.18*j),'57bcb8',.057,1.55*pi,2,.68+.72*j)
        for s in [-1,1]:tower(s*4.72,0,5.4,1.20,'343c46','596c70')
    elif name=='SimFragment':
        for j in range(5):
            x=cos(2.4*j)*.60;y=sin(2.4*j)*.60;crystal((x,y,.35+j*.62),.50+.08*(j%2),1.35,'48666c',-.2)
            ring((x,y,.65+j*.62),.56,(.5,0,1),'58bfb4',.024,1.4*pi,2)
def create(name,group,build):
    global rng,lod,detail
    order.append(name)
    for lod,detail in enumerate([1,.72,.46,.26]):
        rng=random.Random(8431+sum(ord(c) for c in name))
        v.clear();f.clear();paint.clear();mi.clear();build()
        mesh=bpy.data.meshes.new(name+' form '+str(lod));mesh.from_pydata(v,[],f);mesh.update()
        o=bpy.data.objects.new(name+'_L'+str(lod),mesh);groups[group].objects.link(o)
        for m in mats:mesh.materials.append(m)
        colors=mesh.color_attributes.new(name='Mineral pigment',type='BYTE_COLOR',domain='CORNER')
        uv=mesh.uv_layers.new(name='Local surface grain')
        # Per-corner ambient occlusion retains depth on a low-cost WebGL material.
        tree=BVHTree.FromPolygons(v,f) if lod<2 else None
        cache={};values=[];coords=[]
        for poly,color,idx in zip(mesh.polygons,paint,mi):
            poly.material_index=idx
            normal=poly.normal;axis=max(range(3),key=lambda k:abs(normal[k]))
            for vid in poly.vertices:
                pt=mesh.vertices[vid].co;key=(vid,axis,normal[axis]>0)
                if key not in cache:
                    hits=0
                    if tree and idx!=2:
                        for dr in [(0.51,.26,.81),(-.63,.38,.66),(.10,-.81,.58),(-.32,-.21,.92)]:
                            direction=(normal*.49+Vector(dr)).normalized()
                            if direction.dot(normal)<.04:continue
                            hit,_,_,dist=tree.ray_cast(pt+normal*.025,direction,.74 if group in ['TREES','VEGETATION'] else 1.8)
                            if hit is not None:hits+=1
                    cache[key]=1-hits*.089
                fac=cache[key];values.extend((color[0]*fac,color[1]*fac,color[2]*fac,1))
                coords.extend(((pt.y if axis==0 else pt.x)*.89,(pt.y if axis==2 else pt.z)*.89))
        uv.data.foreach_set('uv',coords);colors.data.foreach_set('color_srgb',values)
        assets.append(o)
for name in ['CrownFern','GlassAcacia','AntennaPine','RimeCoral','StiltPalm','ChoirFlower','GlassRosette','RelayBloom','IceFans','TidalLily','MotherTree']:
    create(name,'TREES' if len(order)<5 else 'VEGETATION',lambda:vegetation(name))
for i,(name,colors) in enumerate(houses.items()):create(name,'SETTLEMENTS',lambda:hut(0,0,1,colors,i))
for n,g,fn in [('SunGate','LANDMARKS',gate),('Armillary','TECHNOLOGY',armillary),('ClimateVault','RUINS',climate),('TideEngine','BRIDGES',tide),('Orphanage','BUILDINGS',orphanage),('Stronghold','BOSS_ARENAS',stronghold),('Fossil','ROCKS',fossil),('Bunting','PROPS',bunting)]:create(n,g,fn)
for n,g in [('FloodSpillway','WATER'),('SignalLab','TECHNOLOGY'),('StoneGallery','TERRAIN'),('TrailMarker','ROADS'),('RootReliquary','ROOTS'),('OrbitalWreck','RUINS'),('VentField','CLIFFS'),('ChoirCrown','BOSS_ARENAS'),('SolarDial','MISSION_ARENAS'),('RelayMast','LIGHTS'),('TideGauge','WATER'),('SimAperture','SIMULATION'),('SimFragment','VFX')]:create(n,g,lambda:more(n))
raw_export=Path(sys.argv[sys.argv.index('--')+1]) if '--' in sys.argv else Path('/tmp/zeknova-world-kit.glb')
bpy.ops.export_scene.gltf(filepath=str(raw_export),export_format='GLB',export_yup=True,export_animations=False)
for o in assets:
    name,l=o.name.rsplit('_L',1);idx=order.index(name)
    o.location=((idx%6)*23, (idx//6)*28,0)
    if l!='0':o.hide_set(True);o.hide_render=True
scene.unit_settings.system='METRIC';scene.world=bpy.data.worlds.new('Polarized midday')
for a in bpy.context.screen.areas:
    if a.type=='VIEW_3D':
        a.spaces.active.shading.color_type='VERTEX';a.spaces.active.region_3d.view_distance=114;a.spaces.active.region_3d.view_location=(52,63,3)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/source-art/world/ZEK_WORLD.blend'),compress=True)

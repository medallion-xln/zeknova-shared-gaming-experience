"""Render original ZekNova Foley, creature, machinery and landscape masters.
Run with uv run --with numpy --with scipy --with soundfile scripts/audio/render-library.py
FFmpeg with libopus is required. No external samples or recordings are used.
"""
from pathlib import Path
import hashlib
import json
import subprocess
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import soundfile as sf
from scipy import signal

ROOT = Path(__file__).resolve().parents[2]
MASTER = ROOT / 'assets/source-art/audio/v1'
DELIVERY = ROOT / 'assets/audio/v1'
RATE = 48000
TAU = 2 * np.pi
RECIPES = {}


def event(key, family, duration, frequency, color, gain, bus='effects', priority=4, variants=3, loop=False):
    RECIPES[key] = (family, duration, frequency, color, gain, bus, priority, variants, loop)


# Sole weight, tread scrape and grit are separate layers. Water uses bubbles
# and droplets; metal and indoor tile have tuned plate reflections.
for surface, frequency, color in [
    ('grass', 86, 2150), ('dirt', 81, 1050), ('sand', 67, 3100), ('rock', 124, 2300),
    ('snow', 71, 4600), ('metal', 196, 3200), ('floor', 154, 1600), ('water', 179, 950),
]:
    event('step.'+surface, 'sole', .34, frequency, color, .39, variants=4)
for key, family, length, freq, color, gain in [
    ('move.takeoff','gear',.29,125,1700,.38), ('move.land','impact',.56,75,1100,.56),
    ('move.dodge','gear',.49,112,2450,.41), ('move.fall','air',.66,71,1100,.23),
    ('move.turn','gear',.19,165,2600,.18), ('move.stop','sole',.29,84,1400,.30),
    ('move.contact','impact',.23,140,850,.34),
    ('weapon.pulse','pulse',.41,230,2600,.55), ('weapon.rifle','shot',.57,107,3500,.68),
    ('weapon.minigun','shot',.22,135,2200,.45), ('weapon.spinup','servo',.42,150,2400,.39),
    ('weapon.spindown','servo',.55,190,1700,.31), ('weapon.rotor','machine',1.2,91,890,.27),
    ('weapon.rocket','shot',.55,67,1450,.69), ('weapon.flight','air',.52,95,1500,.45),
    ('weapon.explosion','blast',1.35,58,2100,.75), ('weapon.reload','latch',.51,230,2150,.45),
    ('weapon.empty','latch',.09,510,1900,.29), ('weapon.equip','latch',.21,174,1200,.26),
    ('weapon.special','pulse',.98,91,2300,.59), ('weapon.confirm','ting',.095,1120,2600,.21),
    ('resource.swing','air',.21,99,2200,.42), ('resource.wood','impact',.28,165,1150,.59),
    ('resource.split','fracture',.58,174,2400,.49), ('resource.fall','timber',1.45,63,1200,.55),
    ('resource.ground','blast',.68,69,890,.59), ('resource.stone','impact',.33,350,2900,.54),
    ('resource.ore','plate',.49,528,3400,.48), ('resource.fragments','fracture',.48,405,2100,.32),
    ('resource.collect','latch',.28,315,2600,.29), ('resource.transfer','latch',.33,470,1700,.32),
    ('build.preview','latch',.11,490,2100,.20), ('build.invalid','servo',.17,105,820,.38),
    ('build.complete','assembly',1.02,163,1450,.55), ('build.damage','impact',.48,188,1800,.53),
    ('build.destroy','blast',1.5,57,1250,.68), ('build.repair','assembly',.56,244,2300,.42),
]:
    event(key,family,length,freq,color,gain,priority=7 if key.startswith('weapon.') else 4,loop=key=='weapon.rotor')
for material, family, freq, band in [
    ('flesh','impact',73,680),('armor','plate',363,2300),('shield','pulse',610,1800),
    ('metal','plate',725,4100),('wood','impact',184,1320),('stone','fracture',390,3050),
    ('terrain','sole',81,1390),('structure','assembly',150,1620),
]:
    event('impact.'+material,family,.32,freq,band,.45)
for key, family, length, f, band in [
    ('light','vocal',.35,125,770),('heavy','vocal',.61,92,640),('death','vocal',.96,84,510),
    ('respawn','harmonic',.81,232,1150),('breath','air',1.35,145,830),('heart','heart',.75,59,145),
]:
    event('suit.'+key,family,length,f,band,.49,'voice',8)
for key,f,length in [('select',588,.085),('confirm',784,.18),('error',174,.25),
                     ('mission',392,.53),('complete',494,.72),('rank',587,.96),('warning',277,.37)]:
    event('ui.'+key,'chime',length,f,1500,.41,'ui',8,2)

# Officer loadouts change material as well as silhouette with rank.
for key,family,length,base,band in [
    ('lieutenant.rifle','pulse',.36,310,2100), ('lieutenant.minigun','pulse',.18,166,3200),
    ('lieutenant.pulse','harmonic',.44,560,2600), ('captain.rifle','forge',.42,78,1650),
    ('captain.minigun','shot',.27,79,1430), ('captain.pulse','shot',.46,115,1850),
    ('ensign.special','blast',.88,79,2340), ('lieutenant.special','pulse',.92,118,3300),
    ('captain.special','forge',1.18,64,1700),
]:
    event('weapon.'+key,family,length,base,band,.65,priority=7)
for name,family,f,band in [('ensign','machine',142,920),('lieutenant','machine',86,760),('captain','forge',51,840)]:
    event('support.'+name,family,.7,f,band,.30)
event('resident.traveler','gear',.32,148,1810,.26)
event('resident.villager','sole',.36,116,1340,.27)
event('move.wake','landscape',2.6,400,1600,.39,'ambience',3,1,True)
event('weather.thunder','blast',1.78,42,880,.32,'ambience',4,2)
ENEMIES = {'stalker':(109,830),'saboteur':(151,1430),'spitter':(213,1110),
           'skyray':(379,2100),'burrower':(68,490),'juggernaut':(54,690)}
for actor,(base,band) in ENEMIES.items():
    for cue,family,length,ratio in [('idle','vocal',.81,.8),('alert','vocal',.59,1.38),('attack','vocal',.44,1.08),
                                   ('hurt','vocal',.31,1.52),('death','vocal',1.03,.69),('stride','sole',.32,.94)]:
        event('enemy.'+actor+'.'+cue, family, length, base*ratio, band,.55,'effects' if cue=='stride' else 'voice',5,2)

GUARDIANS = {
    'desert_sunscar_colossus':('forge',67,820),'wetlands_mire_siren':('choir',236,1210),
    'highlands_stormback':('forge',78,2170),'forest_ancient_thornwarden':('timber',80,670),
    'desert_cinder_scrapper':('plate',142,2850),'wetlands_broodwarden':('swarm',184,2120),
    'arctic_archive_shade':('choir',320,2370),'forest_serephina':('choir',392,1760),
    'wetlands_drowned_tremor':('timber',56,420),'forest_max_orphanage':('forge',48,1250),
    'highlands_sentinel_prime':('servo',123,3120),'arctic_white_screecher':('swarm',431,3240),
}
for actor,(family,f,band) in GUARDIANS.items():
    movement={'forge':'impact','timber':'timber','servo':'servo','choir':'harmonic','swarm':'air','plate':'plate'}[family]
    event('boss.'+actor+'.move',movement,.61,f*.8,band,.37,priority=4,variants=2)
    for phase in [1,2,3]:
        event(f'boss.{actor}.{phase}',family,1.02+.14*phase,f*[1,1.25,1.5][phase-1],band,.63,'effects',9,2)
    attack_family={'forge':'blast','choir':'harmonic','servo':'pulse','swarm':'swarm','timber':'fracture','plate':'plate'}[family]
    event('boss.'+actor+'.strike',attack_family,.68,f*.76,band*1.1,.56,priority=8,variants=2)
    event('boss.'+actor+'.defeat',family,1.7,f*.69,band*.77,.56,priority=9,variants=2)
for env,f,band,length in [('forest',460,1650,9),('desert',108,2400,10),('highlands',73,800,9),
                          ('arctic',191,3400,10),('wetlands',650,1900,9),('interior',58,450,6),
                          ('verdant-reclamation',300,1400,8),('shattered-frontier',85,730,8),
                          ('ashfall-meridian',107,1200,8),('ancient-convergence',237,1090,8),('eclipse-basin',156,540,8)]:
    event('env.'+env,'landscape',length,f,band,.26,'ambience',1,1,True)
buildings=json.loads((ROOT/'docs/engine/ZGE_27_SCC_BUILDING_MANIFEST.json').read_text())['buildings']
for i,building in enumerate(buildings):
    family='machine' if building['audience']=='colony' else 'garden'
    event('plant.'+building['id'], family,3.5+i%4*.39,44+7*i,380+91*i,.25,'ambience',2,1,True)


def synth(key, recipe, version):
    family,duration,base,color,*_=recipe
    seed=int.from_bytes(hashlib.sha256(f'{key}/{version}'.encode()).digest()[:8],'little')
    rng=np.random.default_rng(seed)
    n=round(duration*RATE)
    t=np.arange(n)/RATE
    f=base*rng.uniform(.953,1.044)
    def noise(low,high):
        sos=signal.butter(2,[low,high],btype='bandpass',fs=RATE,output='sos')
        a=signal.sosfilt(sos,rng.standard_normal(n))
        return a/(np.std(a)+1e-7)
    def env(decay,attack=.002,delay=0):
        u=np.maximum(t-delay,0)
        return (1-np.exp(-u/attack))*np.exp(-u/decay)
    def tone(hz,end=None):
        freq=hz if end is None else hz+(end-hz)*np.minimum(1,t/duration)
        return np.sin(TAU*(freq*t if end is None else np.cumsum(freq)/RATE))
    def ring(hz):
        return tone(hz)+.39*tone(hz*1.59)+.18*tone(hz*2.71)+.12*tone(hz*4.17)
    low=noise(35,min(color*.75,980))
    mid=noise(max(90,color*.35),color*1.35)
    high=noise(2200,9500)
    if family in ('sole','impact','plate','latch','assembly','fracture'):
        body=ring(f)*env(.068)+.29*low*env(.060)
        grit=mid*env(.04,.003)+.35*high*env(.017)
        if family=='sole':
            body=.75*tone(f*1.4,f*.65)*env(.066,.009)+.39*low*env(.087,.017)
            grit=.48*mid*env(.035,.009)+.20*high*env(.064,.020,.035)
            if key.endswith(('floor','metal')): body+=.42*ring(f*2.2)*env(.11)
            if key.endswith('water'): body+=.6*tone(320,1300)*env(.044,.006,.064)
        if family=='plate': body=ring(f)*env(.16)+.24*ring(f*3.91)*env(.09)
        if family in ('assembly','latch','fracture'):
            for delay in sorted(rng.uniform(.013,duration*.78,8 if family=='fracture' else 4)):
                grit+=(.45*mid+.33*ring(f*rng.uniform(.8,2.1)))*env(.024,.001,delay)
        a=body+.74*grit
    elif family in ('shot','blast','pulse','forge','timber'):
        heavy=family in ('blast','forge','timber')
        a=(.92*tone(f*1.62,f*.56)+.73*low)*env(.21 if heavy else .071)
        a+=1.5*mid*env(.048 if heavy else .023)+.73*high*env(.008)
        a+=.33*ring(f*2.49)*env(.052,.002,.045)+.36*low*env(.19,.027,.038)
        if family=='blast':
            for delay in [.09,.16,.29,.38,.57]: a+=.33*(mid+.4*high)*env(.06,.006,delay)
        if family=='pulse': a+=1.5*tone(f*4.5,f*.38)*env(.12)
        if family=='timber': a+=.8*mid*env(duration*.38,.17)*np.maximum(0,tone(19,5))
        if family=='forge': a+=.7*ring(f*2)*env(.57,.15)+.57*mid*env(.41,.1)*tone(13,38)
        for delay,level in [(.034,.19),(.067,.12),(.117,.075)]:
            k=int(RATE*delay)
            a[k:]+=level*a[:-k].copy()
    elif family in ('vocal','choir','swarm','harmonic','chime','ting','heart'):
        hz=f*(1+.065*np.sin(t*TAU*5.4))*(1.28-.52*t/duration)
        phase=TAU*np.cumsum(hz)/RATE
        if family=='vocal':
            glottis=signal.sawtooth(phase,.38)
            a=.25*low+.15*mid
            for formant in [color*.65,color*1.38,color*2.7]:
                b,c=signal.iirpeak(formant,3.8,fs=RATE)
                a+=4.6*signal.lfilter(b,c,glottis)
            a*=env(duration*.44,.029)
        elif family=='heart':
            a=tone(f)*env(.093,.011)+.67*tone(f*1.17)*env(.057,.009,.19)
        else:
            intervals=[1,1.5,2.005,2.52] if family in ('choir','harmonic') else [1,1.26,1.5]
            a=sum(np.sin(phase*r)*env(duration*(.72-i*.09),.065 if family=='choir' else .004,
                i*duration*(.12 if family=='chime' else .028))/(1+i*.64) for i,r in enumerate(intervals))
            if family=='swarm': a=a*(.55+.45*tone(43,78))+.32*mid*env(.49,.03)
            if family=='choir': a+=.34*np.sin(phase*.5+.4*tone(4.8))*env(.75,.13)
    elif family in ('machine','garden','landscape'):
        # Independent filtered gusts and granular accents, cross-matched at loop end.
        drift=.56+.20*np.sin(TAU*t/duration)+.15*np.sin(TAU*(3*t/duration+.11))
        if family=='machine':
            a=.37*ring(f)*(.75+.25*tone(3.6))+.21*low+.24*mid*(.5+.5*tone(f/14))**4
        else:
            a=low*drift+.27*mid*(1-drift)+.05*tone(f*.53)
            for delay in rng.uniform(.13,duration-.25,max(3,int(duration))):
                if key.endswith(('forest','wetlands','reclamation')) or family=='garden':
                    a+=.43*tone(f*2.4,f*3.4)*env(.12,.025,delay)*(.7+.3*tone(29))
                else: a+=.37*(mid+.22*ring(f*2.1))*env(.18,.018,delay)
        k=int(.2*RATE)
        a[-k:]=a[-k:]*np.linspace(1,0,k)+a[:k]*np.linspace(0,1,k)
        a=a[k:]
    else: # motor acceleration, equipment sweep, breath and aerodynamic rush
        motor=tone(f*.45,f*2.8) if not key.endswith('spindown') else tone(f*2.8,f*.45)
        a=(mid*.49+low*.56+high*.12)*env(duration*.38,duration*.19)
        if family=='servo': a+=motor*(1+.27*ring(f*3))*env(duration*.57,.055)
        if family=='gear': a+=.3*ring(f*2)*env(.038,.003,.08)
    if family not in ('machine','garden','landscape'):
        a*=np.minimum(1,t/.0015)*np.minimum(1,(duration-t)/min(.065,duration*.22))
    a=signal.sosfilt(signal.butter(2,28,'highpass',fs=RATE,output='sos'),a)
    a=np.tanh(a*.85)
    return (.79*a/max(np.max(np.abs(a)),.001)).astype('float32')


def render(item):
    key,recipe=item
    family,_,_,_,gain,bus,priority,count,loop=recipe
    clips=[]; regions=[]; samples=0
    for take in range(count):
        clip=synth(key,recipe,take)
        regions.append([samples/RATE,len(clip)/RATE])
        clips.append(clip)
        samples+=len(clip)
        if take+1<count:
            silence=np.zeros(960,dtype='float32')
            clips.append(silence); samples+=len(silence)
    master=MASTER/(key+'.flac')
    sf.write(master,np.concatenate(clips),RATE,subtype='PCM_24')
    target=DELIVERY/(key+'.ogg')
    subprocess.run(['ffmpeg','-nostdin','-loglevel','error','-y','-i',str(master),'-c:a','libopus','-b:a','72k','-application','audio',str(target)],check=True)
    return key,dict(file=target.name,master=master.name,design=family,gain=gain,bus=bus,priority=priority,
                    loop=loop,regions=regions,sha256=hashlib.sha256(target.read_bytes()).hexdigest(),provenance='original-v1')


def write_manifest(assets):
    manifest=dict(version=1,sampleRate=RATE,masters='assets/source-art/audio/v1/',sources={'original-v1':{
        'creator':'ZekNova project, ZGE-28 sound design','method':'Original deterministic synthesis. No third-party samples.',
        'license':'Original project asset, produced for use and modification in ZekNova. No third-party license dependency.',
        'generator':'scripts/audio/render-library.py'}},assets=assets)
    manifest['sources']['existing-score'] = {
        'creator':'guerrilla_venture (embedded artist tag)', 'method':'Existing MP3 files tagged as created with Suno.',
        'license':'Distribution entitlement is unverified. No license or account receipt was located in this audit.'}
    manifest['score'] = []
    for track in ['weightless-horizons','zeknova-awakens']:
        path = DELIVERY.parent/(track+'.mp3')
        manifest['score'].append({'file':'../'+path.name,'provenance':'existing-score','bus':'music',
                                  'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
    (DELIVERY/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')


if __name__=='__main__':
    MASTER.mkdir(parents=True,exist_ok=True); DELIVERY.mkdir(parents=True,exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool: assets=dict(pool.map(render,RECIPES.items()))
    write_manifest(assets)
    print(len(assets),'files;',sum(len(a['regions']) for a in assets.values()),'rendered takes')

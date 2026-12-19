"""Original performance cues. Run with uv run --with numpy --with scipy scripts/audio/render-performance.py
Requires ffmpeg. Does not modify the separate Creative Claw or Suno recordings.
"""
from pathlib import Path
import json
import subprocess
import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/audio/performance'
OUT.mkdir(exist_ok=True, parents=True)
RATE = 32000
TAU = 2*np.pi
rng = np.random.default_rng(8136)
gains = {}


def clock(seconds):
    return np.arange(round(seconds*RATE))/RATE


def add(track, at, wave, wrap=False):
    start = round(at*RATE)
    if start >= len(track):
        if not wrap:
            return
        start %= len(track)
    size = min(len(track)-start, len(wave))
    track[start:start+size] += wave[:size]
    if wrap and size < len(wave):
        track[:len(wave)-size] += wave[size:]


def noise(t, lo, hi):
    sos = signal.butter(2, (lo, hi), fs=RATE, btype='bandpass', output='sos')
    wave = signal.sosfilt(sos, rng.normal(size=len(t)))
    return wave / (4*wave.std()+1e-8)


def note(f):
    return TAU*np.cumsum(f)/RATE


def export(key, wave, gain, bus='effects', priority=5, loop=False, takes=1):
    # Soften edges on individual cues. Loops have continuous wrapped tails.
    if not loop:
        edge = int(.014*RATE)
        wave[-edge:] *= np.linspace(1, 0, edge)
    size = len(wave)/RATE/takes
    gains[key] = [round(size, 7), gain, bus, priority, loop, takes]
    wave = np.tanh(wave*(.21/np.sqrt(np.mean(wave**2)+1e-10)))
    pcm = (.86*wave).astype('<f4').tobytes()
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(RATE),'-ac','1',
                    '-i','pipe:','-c:a','libmp3lame','-b:a','128k',str(OUT / (key+'.mp3'))],
                   input=pcm, check=True)


# Tonic in MIDI, quarter notes per minute, beats per bar, lead color,
# transpositions per two bars, melodic intervals (-99 is a breath), drum accents.
themes = {
    'desert_sunscar_colossus': (38,88,4,'horn',[0,1,0,-2],[0,-99,1,7,8,7,1,-99],[0,3,6]),
    'wetlands_mire_siren': (45,102,3,'siren',[0,-2,-5,-2],[12,10,7,-99,3,5,10,7,2],[0,4]),
    'highlands_stormback': (40,144,5,'arc',[0,3,5,-2],[0,7,12,15,7,14,10,5,3,2],[0,3,6,8]),
    'forest_ancient_thornwarden': (36,96,4,'wood',[0,5,3,-2],[7,3,0,7,-99,12,10,5,3],[0,2,5]),
    'desert_cinder_scrapper': (42,156,4,'iron',[0,-1,0,3],[0,1,6,7,0,-99,6,3,1,0,7,6],[0,1,4,7]),
    'wetlands_broodwarden': (41,126,3,'swarm',[0,3,-2,1],[3,7,8,7,1,0,7,12,13,12,8,7],[0,2,3]),
    'arctic_archive_shade': (47,78,4,'glass',[0,-5,-2,-7],[19,-99,14,15,7,10,-99,2],[0,5]),
    'forest_serephina': (44,112,3,'choir',[0,5,7,3],[0,5,7,12,15,14,10,12,7],[0,3,5]),
    'wetlands_drowned_tremor': (35,75,4,'depth',[0,-2,3,1],[0,-99,-99,7,6,3,1,0],[0,1,6]),
    'forest_max_orphanage': (43,116,3,'box',[0,-5,3,-2],[12,7,3,2,0,-99,3,7,10,14,7,3],[0,2,4]),
    'highlands_sentinel_prime': (37,148,4,'grid',[0,6,3,1],[0,0,12,6,7,0,13,12,7,6,-99,1],[0,3,4,6]),
    'arctic_white_screecher': (46,135,4,'ice',[0,-2,-5,3],[12,10,7,14,15,17,12,7,5,3,2,7],[0,2,5,7]),
}


def hz(n):
    return 440*2**((n-69)/12)


def voice(name, midi, length):
    t = clock(length)
    f = hz(midi)
    v = TAU*f*t
    w = t/length
    edge = np.minimum(t/.009, 1)*np.minimum((length-t)/.06, 1)
    if name in ('iron','glass','box','wood'):
        ratio = {'wood':3.96,'box':2.01,'iron':1.411,'glass':2.71}[name]
        tone = np.sin(v)+.44*np.sin(ratio*v)*np.exp(-7*t)+.21*np.sin(5.37*v)*np.exp(-9*t)
        return edge*tone*np.exp(-t*{'wood':9,'box':4,'iron':6,'glass':2}[name])
    if name in ('grid','swarm','arc'):
        mod = {'arc':2.01,'swarm':3.98,'grid':1.5}[name]
        buzz = np.sin(v+np.sin(mod*v)*2.7*np.exp(-8*t))
        return edge*np.exp(-2*w)*(buzz+.29*np.sin(v*1.01))
    if name == 'depth':
        return edge*np.exp(-2*w)*np.sin(v+.7*np.sin(v*.5)+.83*np.sin(20*t))
    if name == 'bass':
        return edge*(np.sin(v)+.34*np.sin(2*v)+.19*np.sin(3*v))*np.exp(-2.2*w)
    # Slightly staggered unison, vibrato and formant brightness.
    vibrato = .20*np.sin(30*t)*np.minimum(1,t*4)
    swell = np.sin(np.pi*w)**.64
    color = {'horn':.71,'choir':.26,'siren':.13,'ice':.46,'pad':.16}[name]
    a = v+vibrato-(1.6 if name == 'siren' else .15)*np.exp(-14*t)
    return swell*(np.sin(a)+.56*np.sin(v*.996)+.53*np.sin(v*1.005)+
                  color*(np.sin(a*2)+.61*np.sin(a*3)+.4*np.sin(a*4)+.25*np.sin(a*6)))


def drum(kind, f):
    t = clock(.66 if kind=='low' else .29)
    if kind == 'low':
        wave = np.sin(note(f+124*np.exp(-t*48)))*np.exp(-8*t)
        return wave+noise(t,450,2900)*np.exp(-63*t)
    if kind == 'snare':
        return (.46*np.sin(198*TAU*t)+noise(t,550,6500))*np.exp(-18*t)
    return noise(t,4800,10800)*np.exp(-44*t)


def room(wave, delays, wrap=True):
    out = wave.copy()
    for i, seconds in enumerate(delays):
        add(out, seconds, wave*(.25*.73**i), wrap)
    return out


def score(key, parts):
    root, bpm, beats, lead, changes, motif, accents = parts
    beat = 60/bpm
    bar = beat*beats
    music = np.zeros_like(clock(8*bar))
    drive = np.zeros_like(music)
    for b in range(8):
        at = bar*b
        base = root+changes[b//2]
        for n in (0,7,12,15 if b%2 else 14):
            add(music,at,.12*voice('pad',base+n,bar*1.33),True)
        for step in range(2*beats):
            pos = at+step*beat/2
            if step in accents:
                add(music,pos,.72*voice('bass',base+(7 if step==accents[-1] and b%2 else 0),beat*1.7),True)
                add(drive,pos,drum('low',hz(root-6)),True)
            if step == beats or (b%2 and step==2*beats-1):
                add(drive,pos,.72*drum('snare',0),True)
            add(drive,pos,.6*drum('hat',0),True)
            add(drive,pos+beat/4,.21*drum('hat',0),True)
            add(drive,pos,.38*voice('bass',base+(12 if step%2 else 7),beat*.55),True)
        # A two-bar phrase, answered an octave below or a fifth above.
        for i, n in enumerate(motif):
            if n == -99 or i*2//len(motif)!=b%2:
                continue
            t = (b//2*2+2*i/len(motif))*bar
            span = 2*bar/len(motif)
            pitch = base+n+(24 if lead in ('wood','glass','box','siren','choir','ice') else 12)
            if lead == 'depth':
                pitch -= 5
            add(music,t,.55*voice(lead,pitch,span*1.71),True)
            if b>=4:
                add(music,t+span*.5,.21*voice(lead,pitch-12,span*1.4),True)
    export('score.'+key+'.theme',room(music,[.043,.096,beat*.75,beat*1.5]),.41,'music',10,True)
    export('score.'+key+'.drive',room(drive,[.034,.097]),.33,'music',10,True)
    win = np.zeros_like(clock(3.6))
    for i, offset in enumerate([0,7,12,16,19,24]):
        add(win,.11+i*.166,.62*voice(lead,root+12+offset,1.57))
        add(win,.11+i*.166,.35*voice('glass',root+12+offset,1.45))
    for n in [0,7,12,16,24]:
        add(win,.68,.35*voice('pad',root+n,2.7))
    add(win,.77,drum('low',56))
    export('score.'+key+'.win',room(win,[.05,.148,.36],False),.47,'music',10)


for key, parts in themes.items():
    score(key, parts)

# A neutral percussion layer for skirmishes outside the arenas.
pulse = np.zeros_like(clock(8))
for i in range(32):
    add(pulse,i/4,drum('low',48) if i%8 in (0,3,6) else .44*drum('hat',0),True)
    if i%8==4:
        add(pulse,i/4,.65*drum('snare',0),True)
export('score.threat',room(pulse,[.077,.24]),.28,'music',8,True)

# The reveal transient peaks with the camera lift. Unpitched to fit every tonic.
t = clock(1.84)
reveal = noise(t,145,2000)*np.exp(-((t-.39)/.21)**2)+.43*noise(t,73,170)*np.sin(np.pi*t/1.84)
add(reveal,.41,1.14*drum('low',45))
export('foley.reveal',reveal,.32,priority=8)


def sweep(t, start, end, flutter=0):
    u = np.linspace(0,1,len(t))
    phase = note(start*(end/start)**u*(1+flutter*np.sin(TAU*23*t)))
    return (np.sin(phase)+.19*np.sin(phase*2)+.11*np.sin(phase*3.01))*np.sin(np.pi*u)**.72


# Each entry describes a rhythm as well as an ascending or descending contour.
for kind, phrase in {
    'alert': [(0,.093,840,1140),(.14,.093,840,1140),(.33,.16,870,645)],
    'ready': [(0,.09,510,690),(.12,.21,740,1060)],
    'assist': [(0,.08,630,1030),(.08,.095,1030,830)],
    'concern': [(0,.17,945,745),(.225,.31,775,379)],
    'relief': [(0,.21,678,453),(.24,.23,450,687)],
    'cheer': [(0,.09,550,714),(.12,.1,690,845),(.26,.22,840,1310)],
}.items():
    line = np.zeros_like(clock(phrase[-1][0]+phrase[-1][1]+.16))
    for at, span, a, b in phrase:
        t = clock(span)
        add(line,at,sweep(t,a,b,.029)+.25*sweep(t,a*.5,b*.5,.046)+.04*noise(t,1600,3700))
    export('scout.'+kind,room(line,[.028,.067],False),.22,'voice',7)
gains['scout.victory'] = [1.2,.55,'voice',9,False,1]

for kind, (span, a, b, offsets, air) in {
    'boost': (.38,91,298,[0],920),
    'dash': (.23,380,81,[0],4500),
    'double': (.23,193,545,[0,.125],2000),
    'air': (.35,678,165,[0],5700),
    'vault': (.42,129,680,[0],2800),
    'glide': (.88,322,234,[0],3700),
    'recall': (.34,880,117,[0,.084,.168],1490),
    'echo': (.21,420,128,[0,.134],3400),
    'dive': (.51,573,53,[0],825),
    'spring': (.26,73,380,[0,.115],1850),
    'reset': (.18,371,581,[0,.122,.247],2600),
    'hover': (.92,135,152,[0],1500),
}.items():
    line = np.zeros_like(clock(span+offsets[-1]+.21))
    t = clock(span)
    for i, at in enumerate(offsets):
        shift = 2**(i*5/12)
        wave = sweep(t,a*shift,b*shift,.009)
        jet = noise(t,92,air)*np.sin(np.pi*t/span)
        if kind in ('hover','glide'):
            wave *= .34*(1+.36*np.sin(52*t))
        add(line,at,(wave*.51+jet)*(1-i*.18))
    export('ability.'+kind,room(line,[.044,.087],False),.27,priority=7)

for kind in ('gear','survey','fracture','lock','tail'):
    takes=[]
    for i in range(3):
        t = clock(.32)
        if kind=='gear':
            wave = noise(t,360,2700)*np.exp(-((t-.084)/.054)**2)
            for off in (.019,.07,.118):
                add(wave,off,.2*voice('iron',rng.integers(70,82),.06))
        if kind=='survey':
            wave = np.zeros_like(t)
            add(wave,0,sweep(clock(.104),385,966,.025))
            add(wave,.1,.44*voice('glass',88+i,.18))
        if kind=='fracture':
            wave = noise(t,1760,7450)*np.exp(-12*t)
            for off in rng.uniform(0,.12,6):
                add(wave,off,.22*voice('glass',rng.integers(87,96),.115))
        if kind=='lock':
            wave = noise(t,580,4650)*np.exp(-38*t)
            add(wave,.063,noise(t,140,690)*np.exp(-24*t))
        if kind=='tail':
            wave = noise(t,210,2200)*np.exp(-((t-.09)/.073)**2)
            add(wave,.08,.13*voice('iron',66+i,.195))
        wave[-400:] *= np.linspace(1,0,400)
        takes.append(wave)
    export('foley.'+kind,np.concatenate(takes),.15,priority=4,takes=3)


for region, lo, hi in [('forest',900,3900),('wetlands',1050,6800),('arctic',295,815),
                       ('highlands',460,4800),('desert',4600,8800)]:
    t = clock(10)
    wind = noise(t,55,330)*.72+noise(t,lo,hi)*.64
    wind *= .65+.22*np.sin(TAU*t*.3)+.10*np.sin(TAU*t*.8)
    if region in ('highlands','wetlands'):
        for at in rng.uniform(0,10,870):
            q = clock(.07)
            add(wind,at,noise(q,1320,8250)*np.exp(-95*q)*rng.uniform(.27,1.3),True)
    if region in ('arctic','desert'):
        wind += .071*np.sin(note(380+33*np.sin(TAU*t*.2)))
    if region=='forest':
        for off in rng.uniform(0,10,24):
            add(wind,off,noise(clock(.42),3100,5400)*np.hanning(round(.42*RATE)),True)
    # Short overlap, including de-clicking the noise bed.
    n = round(.07*RATE)
    fade = np.linspace(0,1,n)
    wind[:n] = wind[:n]*fade+wind[-n:]*(1-fade)
    export('climate.'+region,wind[:-n],.25,'ambience',5,True)
    takes = []
    for i in range(3):
        call = np.zeros_like(clock(2.2))
        shift = rng.uniform(.84,1.12)
        if region=='forest':
            for j in range(3+i):
                add(call,j*.18,sweep(clock(.148),1440*shift,(2400 if j%2 else 970)*shift,.032))
        if region=='wetlands':
            for j in range(2+i):
                t = clock(.254)
                add(call,j*.37,sweep(t,219*shift,115*shift,.034)*(.67+.32*np.sin(198*t)))
        if region=='arctic':
            add(call,0,sweep(clock(.43),310,490*shift))
            add(call,.39,sweep(clock(1.4),490*shift,327*shift,.003))
        if region=='highlands':
            for j in range(1+i%2):
                add(call,j*.81,sweep(clock(.71),1630*shift,582*shift,.019))
        if region=='desert':
            for off in np.arange(0,1.32,.053*shift):
                add(call,off,noise(clock(.035),3200,8000)*np.hanning(round(.035*RATE)))
        takes.append(room(call,[.063,.126],False))
    export('wild.'+region,np.concatenate(takes),.47,'ambience',5,takes=3)

catalog = ROOT / 'src/game/audio/PerformanceLibrary.js'
catalog.write_text("""// Generated by scripts/audio/render-performance.py
// Seconds per take, gain, bus, priority, loop, takes.
const cues = """+json.dumps(gains, separators=(', ',': ')).replace('], "',' ],\n  "').replace(' ]',']')+""";

export const PERFORMANCE_CUES = Object.fromEntries(Object.entries(cues).map(([key, spec]) => {
  const [length, gain, bus, priority, loop, takes] = spec;
  const regions = Array.from({length:takes}, (_, i) => [length*i, length]);
  return [key, {file:'../performance/'+key+'.mp3', gain, bus, priority, loop, regions}];
}));
""")

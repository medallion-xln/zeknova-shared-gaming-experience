import sharp from 'sharp';
const out='assets/models/environment/zek-world/';
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=v=>Math.max(0,Math.min(1,v));
function hash(x,y){let i=Math.imul(x,374761393)+Math.imul(y,668265263)|0;i=Math.imul(i^(i>>>13),1274126177);return ((i^(i>>>16))>>>0)/4294967295;}
function noise(x,y,periodX,periodY){let i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);const h=(a,b)=>hash(((a%periodX)+periodX)%periodX,((b%periodY)+periodY)%periodY);return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v);}
function fract(u,v,k,l){let a=0,w=.54;for(let i=0;i<6;i++){a+=w*noise(u*k,v*l,k,l);w*=.49;k*=2;l*=2;}return a;}
async function bake(name,w,h,pixel){const b=Buffer.alloc(w*h*3);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let c=pixel(x/w,y/h,x,y);for(let i=0;i<3;i++)b[(y*w+x)*3+i]=Math.round(Math.max(0,Math.min(255,c[i])));}await sharp(b,{raw:{width:w,height:h,channels:3}}).webp({quality:88}).toFile(out+name+'.webp');}
for(const night of [false,true]){
await bake(night?'upper-atmosphere-night':'upper-atmosphere-day',1536,640,(u,v,x,y)=>{
 const elev=(.5-v)*Math.PI, sinE=Math.sin(elev),t=clamp(Math.max(0,sinE)**.52);
 const horizon=night?[70,84,101]:[213,206,183],zenith=night?[13,24,48]:[67,116,155];
 const sky=horizon.map((c,i)=>mix(c,zenith[i],t));
 const height=Math.max(.02,sinE);const squash=Math.max(.1,1-Math.exp(-height*5));const warp=fract(u,v,6,4)-.42;
 const cover=fract(u+warp*.025,(v+warp*.03)/(.65+.35*squash),15,19);
 const band=clamp((cover-.395)*4.7)*clamp((sinE+.012)*7)*clamp((.94-sinE)*3);
 const edge=clamp((cover-.43)*6);const light=night?[69,81,97]:[237-edge*39,226-edge*32,205-edge*20];const rgb=sky.map((c,i)=>mix(c,light[i],band*(night?.43:.83)));
 if(night&&y<horizon.length*120&&hash(x,y)>.9976){const s=106+hash(x+4,y+2)*100;return rgb.map((c,i)=>c+s*(i===0?.91:1)*clamp(sinE*4));}
 return rgb;
});}
function terrain(u,v){const n=fract(u,v,5,5);return n*.66+.12*Math.sin(2*Math.PI*(u*7+v*3+n*2.1))+.14*noise(u*120,v*120,120,120);}
await bake('stone-grain',512,512,(u,v)=>{const n=terrain(u,v),g=172+81*n+8*hash(Math.round(u*512),Math.round(v*512));return [g+3,g+2,g];});
await bake('weathered-normal',512,512,(u,v)=>{let dx=(terrain(u+.00195,v)-terrain(u-.00195,v))*2,dy=(terrain(u,v+.00195)-terrain(u,v-.00195))*2;let l=Math.hypot(dx,dy,1);return [128+127*dx/l,128+127*dy/l,128+127/l];});
function ripple(u,v){return Math.sin(Math.PI*2*(u*9+v*7+1.3*fract(u,v,6,6)))+.36*Math.sin(Math.PI*2*(u*17-v*6+.7*fract(u,v,7,4)));}
await bake('tidal-normal',256,256,(u,v)=>{const dx=(ripple(u+.0039,v)-ripple(u-.0039,v))*.53,dy=(ripple(u,v+.0039)-ripple(u,v-.0039))*.53,l=Math.hypot(dx,dy,1);return [128+127*dx/l,128+127*dy/l,128+127/l];});

import sharp from 'sharp';
import {regionMix,roadDistance} from '../../src/world/PlanetLayout.js';

const source='assets/source-art/world/ground-material-atlas.png';
const dst='assets/models/environment/zek-world/',size=3072,tile=256;
const {width,height}=await sharp(source).metadata();
const cells=[];
for(let i=0;i<9;i++){
  const cw=Math.floor(width/3),ch=Math.floor(height/3);
  const bytes=await sharp(source).extract({left:(i%3)*cw+3,top:Math.floor(i/3)*ch+3,width:cw-6,height:ch-6}).removeAlpha().resize(tile,tile).raw().toBuffer();
  cells.push(bytes);
}
const mirror=v=>{const a=((Math.floor(v)%(2*tile))+2*tile)%(2*tile);return a<tile?a:2*tile-a-1;};
const river={riverCenterAt:x=>Math.sin(x*.052)*6.4+Math.sin(x*.018+1.15)*2.6};
const image=Buffer.alloc(size*size*3);
for(let j=0;j<size;j++){
 const z=(j/size-.5)*180;
 for(let i=0;i<size;i++){
  const x=(i/size-.5)*180,[a,b,m]=regionMix(x,z);
  const u=(x*31.7+z*8.3+5*Math.sin(z*.27)+12*Math.sin(x*.32+z*.19)),v=(z*30.1-x*7.6+9*Math.cos(z*.41+x*.17));
  const uv=3*(mirror(v)*tile+mirror(u)),uv2=3*(mirror(u*.72+13)*tile+mirror(v*.72+71));
  const trail=Math.max(0,Math.min(1,(1.54-roadDistance(x,z,river))*.81+.16*Math.sin(x*2.4+z*1.6)));
  const accent=[6,7,7,8,6],mix=.08+.11*(.5+.5*Math.cos(x*.26+z*.48))**2;
  for(let k=0;k<3;k++){
    const base=cells[a][uv+k]*(1-m)+cells[b][uv+k]*m,extra=cells[accent[a]][uv2+k]*(1-m)+cells[accent[b]][uv2+k]*m;
    const grain=(base*(1-mix)+extra*mix)*(1-trail)+cells[5][uv2+k]*trail;
    image[3*(j*size+i)+k]=Math.min(255,42+grain*.96);
  }
 }
}
await sharp(image,{raw:{width:size,height:size,channels:3}}).webp({quality:84}).toFile(dst+'campaign-albedo.webp');
const tileColor=cells[7].map(n=>Math.min(255,130+n*.67));
await sharp(tileColor,{raw:{width:tile,height:tile,channels:3}}).webp({quality:88}).toFile(dst+'masonry-grain.webp');

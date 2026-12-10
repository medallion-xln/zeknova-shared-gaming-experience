import sharp from 'sharp';
const root='artifacts/world-rebuild/';
const names=['Forest','Desert','Highlands','Arctic','Wetlands'],views=['front','aerial','eye','landmark','night'];
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
const text=(str,w,h,sz=22)=>Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><text x="0" y="'+(h-7)+'" font-size="'+sz+'" fill="#e8e6d8" font-family="Helvetica Neue,Arial,sans-serif">'+escape(str)+'</text></svg>');
for(const name of names){
  const tiles=[{input:text(name,500,44,34),left:20,top:12}];
  for(const [j,view] of views.entries()){
    tiles.push({input:text(['Front','Aerial','Player eye','Landmark','Night'][j],314,32,20),left:96+j*320,top:55});
    for(const [i,rev] of ['before','after'].entries())tiles.push({input:await sharp(root+rev+'/'+name.toLowerCase()+'-'+view+'.jpg').resize(314,200).toBuffer(),left:96+j*320,top:92+i*213});
  }
  for(const [i,label] of ['Before','After'].entries())tiles.push({input:text(label,80,28,18),left:14,top:168+i*213});
  await sharp({create:{width:1704,height:521,channels:3,background:'#1d292b'}}).composite(tiles).jpeg({quality:91}).toFile(root+name.toLowerCase()+'-comparison.jpg');
}
const shots=[['Forest','Mother of Spores','MotherTree'],['Desert','Strait of the Sun Gates','SunGate'],['Highlands','Horizon Observatory','Armillary'],['Arctic','Archive Beneath the Ice','ClimateVault'],['Wetlands','The Nine Tides','TideEngine'],['Highlands','The Final Simulation','SimAperture']];
let tiles=[];
for(const [i,[region,title,file]] of shots.entries()){
  const x=14+(i%3)*408,y=12+Math.floor(i/3)*325;
  tiles.push({input:await sharp(root+file+'.jpg').resize(398,252).toBuffer(),left:x,top:y},{input:text(region.toUpperCase(),370,22,14),left:x+3,top:y+256},{input:text(title,392,32,22),left:x+3,top:y+280});
}
await sharp({create:{width:1242,height:658,channels:3,background:'#182526'}}).composite(tiles).jpeg({quality:91}).toFile(root+'regional-landmarks.jpg');

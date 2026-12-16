// Draw the three rising strokes of the web wordmark as an opaque RGB app icon.
// Producing the pixels directly also works on headless build machines.
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const n=1024, image=Buffer.alloc(n*(n*3+1));
const strokes=[[212,698,110],[391,698,247],[570,698,390]];
let at=0;
for(let y=0;y<n;y++){
  image[at++]=0;
  for(let x=0;x<n;x++){
    let coverage=0;
    for(const [left,bottom,length] of strokes){
      const dx=length*.57,dy=-length;
      const t=Math.max(0,Math.min(1,((x-left)*dx+(y-bottom)*dy)/(dx*dx+dy*dy)));
      const gap=Math.hypot(x-left-t*dx,y-bottom-t*dy);
      coverage=Math.max(coverage,Math.min(1,54.5-gap));
    }
    const light=(x+n-y)/(2*n);
    image[at++]=Math.round((30+30*light)*(1-coverage)+244*coverage);
    image[at++]=Math.round((69+46*light)*(1-coverage)+247*coverage);
    image[at++]=Math.round((56+34*light)*(1-coverage)+235*coverage);
  }
}
function uint(value){const b=Buffer.alloc(4);b.writeUInt32BE(value);return b}
function chunk(kind,data){
  const body=Buffer.concat([Buffer.from(kind),data]);
  return Buffer.concat([uint(data.length),body,uint(crc32(body))]);
}
const header=Buffer.concat([uint(n),uint(n),Buffer.from([8,2,0,0,0])]);
writeFileSync(new URL('TaskoraNow/Assets.xcassets/AppIcon.appiconset/AppIcon.png',import.meta.url),
  Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(image,{level:9})),chunk('IEND',Buffer.alloc(0))]));

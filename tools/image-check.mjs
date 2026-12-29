import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

export function checkImage(file,format,width,height,{alpha=false,colour=false}={}){
  // Reading the image through magick decodes the pixels. Header probes can
  // accept a container whose compressed data is absent or damaged.
  const info=execFileSync('magick',['-regard-warnings',file,'-format','%m %w %h %[opaque] %[channels]','info:'],{encoding:'utf8'});
  const [type,w,h,opaque,channels]=info.trim().split(/\s+/);
  assert(type===format&&Number(w)===width&&Number(h)===height,`${file}: expected ${format} ${width}x${height}, got ${info}`);
  if(alpha)assert.equal(opaque,'False',file+': missing transparency');
  if(colour)assert.match(channels,/^(s?rgb|cmyk)a?$/i,file+': missing colour channels');
}

// Publish two versions of the same reference guide. Only the local source
// edition reads sibling files. The standalone copy includes the original bytes.
// --check writes only that copy and compares the rest with the tracked files.
// --accept takes new or changed originals into the checksums.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {galleryOutputs,readGuide} from './reference-guide.mjs';

const [option]=process.argv.slice(2),check=option==='--check';
assert(!option||check||option==='--accept','Use --check or --accept');
const guide=readGuide({accept:option==='--accept'});
mkdirSync('dist',{recursive:true});
for(const [file,text] of Object.entries(galleryOutputs(guide))){
  if(!check||file==='dist/cast.html')writeFileSync(file,text);
  else assert(existsSync(file)&&readFileSync(file,'utf8')===text,file+' is out of date. Run npm run gallery');
}
console.log(guide.files.length+' images with credits in references/index.html and dist/cast.html'+(check?', checksums match':''));

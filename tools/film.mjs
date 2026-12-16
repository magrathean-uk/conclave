// Fixed simulation samples, independent of display refresh and machine speed.
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
const output=resolve(process.argv[2]||'build/conclave.mp4');
const width=Number(process.argv[3]||3840),height=width*9/16;
const fps=24, count=16*fps;
if(![1280,1920,2560,3840].includes(width))throw Error('Choose 1280, 1920, 2560 or 3840');
if(fs.existsSync(output))throw Error('Choose a new output filename');
const browser=await chromium.launch({channel:'chrome',headless:true});
let sink;
try{
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.on('pageerror',console.error);
  await page.goto(pathToFileURL(resolve('dist/index.html')).href);
  await page.waitForFunction(()=>document.body.dataset.ready);
  await page.evaluate(([w,h])=>{renderer.resize(w,h);},[width,height]);
  sink=spawn('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-n','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','-','-an','-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-threads','5','-preset','veryfast','-crf','16','-movflags','+faststart','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',output],{stdio:['pipe','ignore','inherit']});
  const done=once(sink,'close');
  let failure;
  sink.stdin.on('error',e=>failure=e);
  for(let i=0;i<count;i++){
    const encoded=await page.evaluate(t=>{
      const shot={id:0,yaw:0,pitch:0,zoom:1};
      if(t<5.25){
        shot.yaw=-.17+.042*t;shot.zoom=1.09-.029*t;shot.pitch=.079-.012*t;
      }else if(t<8.5){
        shot.id=1;shot.yaw=-.48+.17*(t-5.25);shot.zoom=1.07-.032*(t-5.25);
      }else if(t<11.75){
        shot.id=4;shot.yaw=.12-.167*(t-8.5);shot.zoom=.96-.032*(t-8.5);
      }else{
        shot.yaw=.38-.073*(t-11.75);shot.pitch=.021+.052*(t-11.75);shot.zoom=.905+.046*(t-11.75);
      }
      renderer.draw(t,shot,1,60);
      const gl=renderer.gl;
      if(gl.getError()||gl.isContextLost())throw Error('WebGL frame failed');
      return canvas.toDataURL('image/jpeg',.965).split(',')[1];
    },i/fps);
    if(failure||sink.exitCode!==null)throw failure||Error('Video encoder stopped');
    if(!sink.stdin.write(Buffer.from(encoded,'base64')))await once(sink.stdin,'drain');
    if(i%48===0)console.log(i,'/',count);
  }
  sink.stdin.end();
  const [status]=await done;
  if(status!==0)throw Error('ffmpeg exited '+status);
  console.log('Saved',output);
}finally{
  if(sink&&!sink.stdin.writableEnded)sink.kill();
  await browser.close();
}

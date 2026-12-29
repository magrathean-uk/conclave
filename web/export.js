// ISO BMFF writer for two finite WebCodecs tracks. Picture and sound alternate
// in chunks of about half a second, so one read from the start can play the film.
// Fast start metadata, fixed simulation timestamps and no dependency on real time.
function movieFile(video,audio,width,height,fps,seconds,comment){
  const u8=(...v)=>Uint8Array.from(v),u16=v=>u8(v>>>8,v),u32=v=>u8(v>>>24,v>>>16,v>>>8,v);
  const zeros=n=>new Uint8Array(n);
  const text=s=>new TextEncoder().encode(s);
  const size=items=>items.reduce((sum,b)=>sum+b.byteLength,0);
  function concat(...items){
    const result=zeros(size(items));
    let i=0;
    for(const bytes of items){result.set(bytes,i);i+=bytes.length}
    return result;
  }
  const box=(type,...items)=>concat(u32(8+size(items)),text(type),...items);
  const full=(type,version,flags,...items)=>box(type,u8(version,flags>>16,flags>>8,flags),...items);
  const matrix=concat(u32(65536),zeros(12),u32(65536),zeros(12),u32(1073741824));
  const ftyp=box('ftyp',text('isom'),u32(512),text('isomiso2avc1mp41'));
  const duration=Math.round(seconds*1000);
  const mvhd=full('mvhd',0,0,zeros(8),u32(1000),u32(duration),u32(65536),u16(256),zeros(10),matrix,zeros(24),u32(3));
  function avc(){
    const name=text('The Conclave');
    return box('avc1',zeros(6),u16(1),zeros(16),u16(width),u16(height),u32(72*65536),u32(72*65536),
      u32(0),u16(1),u8(name.length),name,zeros(31-name.length),u16(24),u16(65535),box('avcC',video.description));
  }
  function aac(){
    // We always request AAC-LC, 48 kHz, two channels. Form the matching
    // AudioSpecificConfig here. Some Safari builds supply the entire ES
    // descriptor as decoderConfig.description, others supply its two bytes.
    // Nesting an ES descriptor in tag 5 silences those exports.
    const objectType=2,frequencyIndex=3,channels=2;
    const description=u16((objectType<<11)|(frequencyIndex<<7)|(channels<<3));
    const desc=(type,...data)=>concat(u8(type,size(data)),...data);
    const config=desc(4,u8(64,21),zeros(3),u32(192000),u32(192000),desc(5,description));
    const esds=full('esds',0,0,desc(3,u16(2),u8(0),config,desc(6,u8(2))));
    return box('mp4a',zeros(6),u16(1),zeros(8),u16(2),u16(16),zeros(4),u32(48000*65536),esds);
  }
  const dinf=box('dinf',full('dref',0,0,u32(1),full('url ',0,1)));
  // Every chunk of a track holds the same number of samples, except the last.
  function chunks(info,run,step){
    const media=new Blob(info.parts??[]),list=[];
    let from=0;
    for(let i=0;i<info.samples.length;i+=run){
      const bytes=info.samples.slice(i,i+run).reduce((sum,s)=>sum+s.size,0);
      list.push({time:i*step,bytes,data:media.slice(from,from+bytes)});
      from+=bytes;
    }
    return list;
  }
  function track(info,run,list,picture){
    const samples=info.samples;
    const n=samples.length,rest=n%run,scale=picture?fps*1000:48000,step=picture?1000:1024;
    const header=full('tkhd',0,7,zeros(8),u32(picture?1:2),u32(0),u32(duration),zeros(12),
      u16(picture?0:256),u16(0),matrix,u32(picture?width*65536:0),u32(picture?height*65536:0));
    const priming=picture?0:Math.max(0,Math.round(-samples[0].time*48000/1e6));
    const edits=box('edts',full('elst',0,0,u32(1),u32(duration),u32(priming),u16(1),u16(0)));
    const mdhd=full('mdhd',0,0,zeros(8),u32(scale),u32(step*n),u16(0x55c4),u16(0));
    const hdlr=full('hdlr',0,0,u32(0),text(picture?'vide':'soun'),zeros(12),text(picture?'Video\0':'Stereo\0'));
    const mh=picture?full('vmhd',0,1,zeros(8)):full('smhd',0,0,zeros(4));
    const runs=[...n>=run?[u32(1),u32(run),u32(1)]:[],...rest?[u32(list.length),u32(rest),u32(1)]:[]];
    const table=[
      full('stsd',0,0,u32(1),picture?avc():aac()),
      full('stts',0,0,u32(1),u32(n),u32(step)),
      full('stsc',0,0,u32(runs.length/3),...runs),
      full('stsz',0,0,u32(0),u32(n),...samples.map(s=>u32(s.size))),
      full('stco',0,0,u32(list.length),...list.map(chunk=>u32(chunk.offset)))
    ];
    if(picture){
      const sync=samples.flatMap((s,i)=>s.key?[u32(i+1)]:[]);
      table.push(full('stss',0,0,u32(sync.length),...sync));
      const offsets=samples.map((s,i)=>(Math.round(s.time*fps/1e6)-i)*step);
      if(offsets.some(v=>v!==0))table.push(full('ctts',1,0,u32(n),...offsets.map(v=>concat(u32(1),u32(v)))));
    }
    return box('trak',header,edits,box('mdia',mdhd,hdlr,box('minf',mh,dinf,box('stbl',...table))));
  }
  // The comment in the metadata list that players and file managers read. The
  // first letter of its type is the single byte 169, which UTF-8 cannot give.
  const words=box('data',u32(1),u32(0),text(comment));
  const entry=concat(u32(8+words.length),u8(169),text('cmt'),words);
  const udta=box('udta',full('meta',0,0,full('hdlr',0,0,u32(0),text('mdirappl'),zeros(9)),box('ilst',entry)));
  const half=Math.round(fps/2),packets=24;
  const picture=chunks(video,half,1/fps),sound=chunks(audio,packets,1024/48000);
  const order=[...picture,...sound].sort((a,b)=>a.time-b.time);
  const mediaSize=order.reduce((sum,chunk)=>sum+chunk.bytes,8);
  if(mediaSize>=4290000000)throw Error('Shorten this film to keep it under 4 GB.');
  function moov(offset){
    for(const chunk of order){chunk.offset=offset;offset+=chunk.bytes}
    return box('moov',mvhd,track(video,half,picture,true),...(sound.length?[track(audio,packets,sound,false)]:[]),udta);
  }
  const offset=ftyp.length+moov(0).length+8;
  return new Blob([ftyp,moov(offset),u32(mediaSize),text('mdat'),...order.map(chunk=>chunk.data)],{type:'video/mp4'});
}
// Add a comment to a PNG. Text chunks may follow the header, which always ends
// at byte 33. The comment must be Latin-1, and the page's line is plain ASCII.
async function pngWithComment(blob,comment){
  const body=Uint8Array.from('tEXtComment\0'+comment,c=>c.charCodeAt(0));
  let crc=-1;
  for(const byte of body){
    crc^=byte;
    for(let k=0;k<8;k++)crc=crc>>>1^(crc&1?0xedb88320:0);
  }
  const chunk=new DataView(new ArrayBuffer(body.length+8));
  chunk.setUint32(0,body.length-4);
  new Uint8Array(chunk.buffer).set(body,4);
  chunk.setUint32(body.length+4,~crc);
  return new Blob([blob.slice(0,33),chunk,blob.slice(33)],{type:'image/png'});
}
function outputTrack(){
  const result={samples:[],parts:[],description:null,error:null};
  result.output=(chunk,metadata)=>{
    const bytes=new Uint8Array(chunk.byteLength);
    chunk.copyTo(bytes);
    if(metadata?.decoderConfig?.description)result.description=new Uint8Array(metadata.decoderConfig.description).slice();
    result.samples.push({key:chunk.type==='key',time:chunk.timestamp,size:bytes.length});
    result.parts.push(bytes);
    // The browser can keep a Blob outside the memory of the page. Hand over the
    // data every few seconds, because a long 4K film does not fit there twice.
    if(result.samples.length%120===0)result.parts.push(new Blob(result.parts.splice(-120)));
  };
  result.errorHandler=e=>{result.error=e};
  return result;
}
// Browser codec and audio promises cannot be stopped directly. Release their
// callers on cancellation so the encoders close before the player is restored.
function waitForExport(promise,signal){
  if(!signal)return promise;
  let abort;
  const stopped=new Promise((_,reject)=>{
    abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
  });
  return Promise.race([promise,stopped]).finally(()=>signal.removeEventListener('abort',abort));
}
// The AAC settings, or null when this browser cannot encode them.
async function soundConfig(signal){
  signal?.throwIfAborted();
  const config={codec:'mp4a.40.2',numberOfChannels:2,sampleRate:48000,bitrate:192000};
  if(!globalThis.AudioEncoder)return null;
  const support=await waitForExport(AudioEncoder.isConfigSupported(config).catch(()=>null),signal);
  signal?.throwIfAborted();
  return support?.supported?config:null;
}
async function audioTrack(seconds,path,signal){
  const track=outputTrack();
  const config=await soundConfig(signal);
  signal?.throwIfAborted();
  if(!config)return track;
  const sound=await waitForExport(renderScore(seconds,path),signal);
  signal?.throwIfAborted();
  const encoder=new AudioEncoder({output:track.output,error:track.errorHandler});
  try{
    encoder.configure(config);
    const left=sound.getChannelData(0),right=sound.getChannelData(1);
    for(let i=0;i<sound.length;i+=4096){
      signal?.throwIfAborted();
      const n=Math.min(4096,sound.length-i);
      const planes=new Float32Array(2*n);
      planes.set(left.subarray(i,i+n));planes.set(right.subarray(i,i+n),n);
      const chunk=new AudioData({format:'f32-planar',numberOfChannels:2,sampleRate:48000,numberOfFrames:n,
        timestamp:Math.round(i*1e6/48000),data:planes});
      try{encoder.encode(chunk)}finally{chunk.close()}
      while(encoder.encodeQueueSize>24){
        signal?.throwIfAborted();
        if(track.error)throw track.error;
        await new Promise(done=>setTimeout(done,4));
      }
      if(track.error)throw track.error;
    }
    signal?.throwIfAborted();
    await waitForExport(encoder.flush(),signal);
    if(track.error)throw track.error;
  }finally{if(encoder.state!=='closed')encoder.close()}
  return track;
}
// The width names the size of the wide film. An upright film has the same
// pixels turned, and a square one keeps the shorter side.
async function encodeMovie(options,progress=()=>{},signal){
  const {seconds,view,shape='wide',start=view==='ending'?cinema.endingStart:0,speed=1}=options;
  const long=options.width,short=long*9/16,fps=30;
  const width=shape==='wide'?long:short,height=shape==='upright'?long:short;
  if(![1280,1920,2560,3840].includes(long)||!(seconds>0&&seconds<=120)||!Number.isInteger(seconds*fps))throw Error('Invalid video dimensions or duration.');
  if(!globalThis.VideoEncoder)throw Error('Video encoding is unavailable.');
  const config={codec:long>1920?'avc1.640033':'avc1.64002a',width,height,framerate:fps,
    bitrate:Math.round(width*height*6.8),avc:{format:'avc'},latencyMode:'quality'};
  signal?.throwIfAborted();
  const {supported}=await waitForExport(VideoEncoder.isConfigSupported(config),signal);
  signal?.throwIfAborted();
  if(!supported)throw Error('H.264 unavailable at this size. Try a smaller resolution.');
  const count=seconds*fps;
  const initial=activeView();
  const fixed=initial.pose?{...initial,pose:structuredClone(initial.pose)}:{...initial};
  // A saved path starts at scene time 0 and the current view may start before
  // the visit does. Both keep the live distance to it, below 0 while it waits.
  const visit=visitStart!=null&&(view==='path'||view==='current'&&!fixed.followGuest)?sceneTime-visitStart:null;
  const path=[];
  const video=outputTrack();
  const encoder=new VideoEncoder({output:video.output,error:video.errorHandler});
  const engine=renderer;
  const previous={...settings};
  const check=()=>{
    signal?.throwIfAborted();
    if(video.error)throw video.error;
    if(renderer!==engine||engine.errors.length)throw Error('Rendering interrupted.');
  };
  let guest=-1;
  const double=engine.kind==='WebGPU';
  // Two equally weighted quadrature points have this separation for a
  // uniform shutter. Reduced motion still gets two spatial samples.
  const interval=reduced.matches?0:settings.motion/(Math.sqrt(3)*fps);
  const pose=(elapsed,dt)=>{
    const t=start+elapsed*speed;
    let shot=view==='current'?fixed:cinema.evaluate(t,view,dt,engine.engine,start);
    if(view==='current'&&fixed.guest!=null){
      const at=fixed.guest+elapsed*speed;
      shot=fixed.followGuest?{...fixed,...cinema.follow(at,engine.engine)}:{...fixed,guest:at};
    }
    if(!shot)throw Error('Save at least two positions first.');
    if(visit!=null&&visit+elapsed*speed>=0)shot={...shot,guest:visit+elapsed*speed};
    // The lens belongs to the live camera, so another mode must not pass it on.
    if(view==='director'&&mode==='director'&&settings.focal)shot={...shot,focal:settings.focal};
    return {t,shot};
  };
  const sample=(elapsed,film=false)=>{
    const {t,shot}=pose(elapsed,speed/fps);
    guest=shot.guest??-1;
    const pair=film&&double;
    engine.draw(t,shot,1,60,pair?1:0);
    if(pair){
      const later=pose(elapsed+interval,interval*speed);
      // Do not average poses from opposite sides of a director cut.
      const cross=later.shot.edit!==shot.edit||later.shot.id!==shot.id;
      engine.draw(cross?t:later.t,cross?shot:later.shot,1,60,2);
    }
    return t;
  };
  try{
    encoder.configure(config);
    engine.resize(width,height);engine.reset();
    if(view!=='current'){
      settings.since=start;settings.wet=previous.weather===1?.82:previous.weather===2?1:0;
      settings.snow=previous.weather===3?1:0;
      settings.drive=-1;
    }
    for(let k=0;k<5;k++)sample(0);
    await waitForExport(engine.settle(),signal);
    const begun=performance.now();
    for(let i=0;i<count;i++){
      check();
      const t=sample(i/fps,true);
      if(i%2===0||i===count-1)path.push({t,guest,when:i/fps,state:engine.state().slice(),weather:climate(engine.engine,settings,t).slice()});
      // Read immediately, before the browser presents and discards the canvas.
      const timestamp=Math.round(i*1e6/fps);
      const frame=new VideoFrame(canvas,{timestamp,duration:Math.round((i+1)*1e6/fps)-timestamp});
      try{encoder.encode(frame,{keyFrame:i%(fps*2)===0})}finally{frame.close()}
      if(i%3===2){
        const spent=(performance.now()-begun)/1000;
        progress(.92*(i+1)/count,'Rendering '+(i+1)+' / '+count,spent>1?spent*(count-i-1)/(i+1):undefined);
        await waitForExport(engine.settle(),signal);
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      while(encoder.encodeQueueSize>9){check();await new Promise(resolve=>setTimeout(resolve,4))}
    }
    check();
    await waitForExport(encoder.flush(),signal);check();
    if(!video.description||video.samples.length!==count)throw Error('The video encoder dropped frames. Try a smaller size.');
    progress(.94,'Mixing stereo sound');
    // The picture is complete. From here only a cancel may discard it.
    let audio;
    try{audio=await audioTrack(seconds,path,signal)}
    catch(e){
      signal?.throwIfAborted();
      console.warn('Film sound failed',e);
      audio=outputTrack();
    }
    signal?.throwIfAborted();
    progress(.99,'Writing film');
    const blob=movieFile(video,audio,width,height,fps,seconds,byId('figures').textContent);
    progress(1,'Film ready');
    return {blob,stereo:audio.samples.length>0,frames:video.samples.length};
  }finally{
    if(encoder.state!=='closed')encoder.close();
    Object.assign(settings,previous);
    engine.clearShutter?.();engine.reset();
  }
}
// Known once an export has asked the browser for its AAC support.
let silent=false;
const canFilm=()=>typeof VideoEncoder!=='undefined'&&typeof VideoFrame!=='undefined';
function showFilmHint(message){
  byId('film-hint').textContent=message??(!canFilm()?'Video encoding is unavailable in this browser.':
    '30 fps · '+(silent?'No sound in this browser':'Stereo')+(byId('movie-camera').value==='director'?' · Full sequence takes '+cinema.length+' s':''));
}
const timeLeft=s=>s>90?'About '+Math.round(s/60)+' min left':'About '+Math.max(5,Math.ceil(s/5)*5)+' s left';
// The film stays in memory for as long as the button can share it.
function offerFilm(file){
  const button=byId('share-film'),data={files:[file]};
  button.hidden=!file||!navigator.canShare?.(data);
  button.onclick=button.hidden?null:()=>navigator.share(data).catch(e=>{
    if(e.name!=='AbortError')notify('The film could not be shared');
  });
  return !button.hidden;
}
let exportController;
function cancelExport(){exportController?.abort()}
async function startExport(){
  if(!renderer||recording)return;
  const width=+byId('movie-size').value,view=byId('movie-camera').value,shape=byId('movie-shape').value;
  const seconds=view==='path'?cinema.duration:view==='ending'?17:+byId('movie-time').value;
  const wasClean=clean,prior=paused;
  const {signal}=exportController=new AbortController();
  recording=true;paused=true;
  cancelAnimationFrame(pending);pending=0;
  panel.hidden=true;clean=true;update();syncSound();
  const overlay=byId('rendering');
  overlay.hidden=false;
  const blocked=[...overlay.parentElement.children].filter(el=>el!==overlay&&!el.inert);
  for(const el of blocked)el.inert=true;
  byId('stop-export').focus();
  let error,shared=false;
  offerFilm();
  const progress=(amount,message,left)=>{
    byId('progress').value=amount;
    byId('export-left').textContent=left===undefined?'':timeLeft(left);
    byId('export-label').textContent=message+(silent?' · no sound in this browser':'');
  };
  progress(0,'Preparing film');
  try{
    const config=await soundConfig(signal);
    signal.throwIfAborted();
    silent=!config;
    showFilmHint();
    progress(0,'Preparing film');
    const result=await encodeMovie({width,shape,view,seconds,start:view==='current'?sceneTime:undefined,speed:view==='path'||view==='ending'||(view==='director'&&seconds===cinema.length)?1:rate},progress,signal);
    signal.throwIfAborted();
    const name='The-Conclave-'+width+(shape==='wide'?'':'-'+shape)+'.mp4';
    download(result.blob,name);
    shared=offerFilm(new File([result.blob],name,{type:'video/mp4'}));
    notify(result.stereo?'Film saved':'Film saved without audio');
    if(!result.stereo)showFilmHint('Film saved without sound. '+(silent?'This browser cannot encode AAC audio.':'The sound could not be mixed.'));
  }catch(e){
    if(signal.aborted)notify('Export cancelled');
    else error=e.message;
  }finally{
    exportController=undefined;
    overlay.hidden=true;recording=false;clean=wasClean;paused=prior;prev=0;snap=true;
    for(const el of blocked)el.inert=false;
    if(error)showFilmHint(error);
    // On a phone, show the button that shares the film.
    if(error||shared&&mobile){panel.hidden=false;clean=false}
    update();
    // This does nothing while the controls are hidden.
    byId('settings').focus();
    syncSound();resetMeter();resize();redraw();
  }
}

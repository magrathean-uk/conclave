// All sources and the stereo impulse response are synthesised locally.
// The same control curves run against AudioContext or OfflineAudioContext.
function hearthAudio(ctx=new AudioContext()){
  let seed=82749;
  const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296};
  const rate=ctx.sampleRate;
  const gain=(value,to)=>{
    const g=ctx.createGain();g.gain.value=value;if(to)g.connect(to);return g;
  };
  const main=gain(0,ctx.destination);
  const compressor=ctx.createDynamicsCompressor();
  compressor.threshold.value=-12;compressor.knee.value=14;compressor.ratio.value=3.4;
  compressor.attack.value=.008;compressor.release.value=.233;compressor.connect(main);
  const reverb=ctx.createConvolver();
  const impulse=ctx.createBuffer(2,Math.round(rate*2.32),rate);
  for(let c=0;c<2;c++){
    const samples=impulse.getChannelData(c);
    for(let i=0;i<samples.length;i++){
      const t=i/rate;
      const reflections=Math.exp(-Math.abs(t-.133-.019*c)*160)+Math.exp(-Math.abs(t-.236+.023*c)*175);
      samples[i]=t<.034?0:(random()*2-1)*(.64+1.29*reflections)*Math.exp(-2.45*t);
    }
  }
  reverb.buffer=impulse;reverb.connect(gain(.235,compressor));
  function source(){
    const pan=ctx.createStereoPanner();
    const node=gain(0,pan);
    pan.connect(compressor);pan.connect(reverb);
    return {node,pan:pan.pan,level:node.gain};
  }
  const fire=source(),spells=Array.from({length:5},source);
  const wind=gain(.22,compressor),rain=gain(0,compressor),thunder=gain(0,compressor);
  thunder.connect(reverb);
  const len=Math.floor(rate*13.091);
  const noise=ctx.createBuffer(1,len,rate),crackle=ctx.createBuffer(1,len,rate),drops=ctx.createBuffer(1,len,rate);
  const air=noise.getChannelData(0),wood=crackle.getChannelData(0),water=drops.getChannelData(0);
  let hit=0,drop=0;
  for(let i=0;i<len;i++){
    air[i]=random()*2-1;
    hit=random()<11/rate?.29+.71*random()**2:hit*.9943;
    drop=random()<102/rate?random()**2:drop*.9907;
    wood[i]=hit*air[i];water[i]=air[i]*(.12+drop);
  }
  function layer(dest,buf,hz,q,amp,offset=0){
    const s=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),out=gain(amp,dest);
    s.buffer=buf;s.loop=true;
    filter.type='bandpass';filter.frequency.value=hz;filter.Q.value=q;
    s.connect(filter).connect(out);s.start(0,offset);
    return filter.frequency;
  }
  function tone(dest,hz,amp,type='sine',vibrato=0,speed=.7){
    const s=ctx.createOscillator();s.type=type;s.frequency.value=hz;
    if(vibrato){
      const mod=ctx.createOscillator();mod.frequency.value=speed;
      mod.connect(gain(vibrato,s.frequency));mod.start();
    }
    s.connect(gain(amp,dest));s.start();
  }
  for(const [pan,offset] of [[-.66,.566],[.71,5.97]]){
    const bed=ctx.createStereoPanner();bed.pan.value=pan;bed.connect(wind);
    layer(bed,noise,158,.73,.96,offset);layer(bed,noise,901,1.2,.124,offset+1);
    const drizzle=ctx.createStereoPanner();drizzle.pan.value=pan;drizzle.connect(rain);
    layer(drizzle,drops,2810,.6,.73,offset+.13);layer(drizzle,noise,1421,.83,.08,offset);
  }
  layer(thunder,noise,45,.58,2.9,8);layer(thunder,noise,111,1,1.53,7);
  layer(fire.node,crackle,1740,.74,1.32);
  layer(fire.node,crackle,4287,.74,.46,2.5);
  layer(fire.node,noise,326,.68,.25,4.15);
  for(const hz of [55,73.42,110,146.83,220.5])tone(compressor,hz,1.62/hz,'sine',.071,.23);
  // Low beating pair, glass overtones, a harmonic triad, electric hiss, coals.
  tone(spells[0].node,91.3,.127,'sine',1.1,.64);tone(spells[0].node,93.2,.13,'triangle');
  tone(spells[1].node,659.25,.052,'sine',1.14,.46);tone(spells[1].node,987.88,.027,'sine',.73,1.17);
  for(const hz of [220,329.63,440.7])tone(spells[2].node,hz,.047,'sine',.73,.57);
  tone(spells[3].node,293.66,.071,'triangle',2.4,3.1);
  layer(spells[3].node,crackle,6705,2.3,.84,7.52);
  tone(spells[4].node,146.83,.094,'triangle',1.7,.29);
  layer(spells[4].node,crackle,834,.92,.76,6.21);
  let stopTimer;
  function arrange(t,state,weather,when,live){
    const eye=state.slice(30,33);
    const x=state[33]-eye[0],z=state[35]-eye[2];
    const norm=Math.hypot(x,z)||1;
    const slide=(p,val)=>live?p.setTargetAtTime(val,when,.07):p.linearRampToValueAtTime(val,when);
    function place(s,point,value){
      const dx=point[0]-eye[0],dy=point[1]-eye[1],dz=point[2]-eye[2];
      const dist=Math.max(.1,Math.hypot(dx,dy,dz));
      const pan=(-z*dx+x*dz)/(dist*norm);
      slide(s.pan,Math.max(-.98,Math.min(.98,pan)));
      slide(s.level,value/(.64+.292*dist));
    }
    place(fire,[0,.55,0],(.76+.15*Math.sin(t*1.16))*weather[8]);
    spells.forEach((s,j)=>place(s,state.slice(3*j,3*j+3),(.147+.18*state[37])*(.92+.19*Math.cos(t*1.91+2.2*j))));
    slide(wind.gain,.18+.23*Math.hypot(weather[0],weather[1]));
    slide(rain.gain,weather[4]*.56);
    const delay=((Math.max(0,t-settings.since)-3.14)%12.7+12.7)%12.7;
    slide(thunder.gain,weather[4]>.9?Math.exp(-delay*1.3)*.85:0);
  }
  return {
    offline(seconds,path){
      main.gain.linearRampToValueAtTime(.88,Math.min(.48,seconds*.17));
      main.gain.setValueAtTime(.88,seconds-Math.min(1.3,seconds*.2));
      main.gain.linearRampToValueAtTime(0,seconds);
      for(const key of path)arrange(key.t,key.state,key.weather,key.when,false);
    },
    async set(on){
      clearTimeout(stopTimer);
      if(on){
        await ctx.resume();main.gain.setTargetAtTime(.85,ctx.currentTime,.12);
      }else{
        main.gain.setTargetAtTime(0,ctx.currentTime,.025);
        stopTimer=setTimeout(()=>ctx.suspend().catch(()=>{}),195);
      }
    },
    update(t,state,weather){arrange(t,state,weather,ctx.currentTime,true)}
  };
}
async function renderScore(duration,path){
  const ctx=new OfflineAudioContext(2,Math.round(48000*duration),48000);
  hearthAudio(ctx).offline(duration,path);
  return ctx.startRendering();
}

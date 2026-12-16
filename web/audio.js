// Synthesised wind, low harmonics and a bed of wood crackle. No network assets.
function hearthAudio(ctx=new AudioContext()){
  let seed=82749;
  const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
  const main=ctx.createGain();
  main.gain.value=0;
  main.connect(ctx.destination);
  const noise=ctx.createBuffer(1,ctx.sampleRate*13,ctx.sampleRate);
  const crackle=ctx.createBuffer(1,ctx.sampleRate*13,ctx.sampleRate);
  const air=noise.getChannelData(0),wood=crackle.getChannelData(0);
  let hit=0;
  for(let i=0;i<air.length;i++){
    air[i]=2*random()-1;
    hit=random()<6/ctx.sampleRate?random()**3:hit*.995;
    wood[i]=hit*air[i];
  }
  function layer(buf,freq,q,amp){
    const s=ctx.createBufferSource(), filter=ctx.createBiquadFilter(),g=ctx.createGain();
    s.buffer=buf;s.loop=true;
    filter.type='bandpass';filter.frequency.value=freq;filter.Q.value=q;g.gain.value=amp;
    s.connect(filter).connect(g).connect(main);s.start();
    return g;
  }
  layer(noise,120,.55,.52);
  layer(noise,620,1,.044);
  const fire=layer(crackle,1560,.74,.42);
  for(const hz of [73.42,110,146.83,220.5,293.66]){
    const tone=ctx.createOscillator(),g=ctx.createGain();
    tone.frequency.value=hz;g.gain.value=1.35/hz;
    tone.connect(g).connect(main);tone.start();
  }
  const choir=ctx.createGain();choir.gain.value=0;choir.connect(main);
  for(const hz of [293.66,440,554.37,659.25,880.17]){
    const harmonic=ctx.createOscillator();
    harmonic.frequency.value=hz;
    harmonic.connect(choir);harmonic.start();
  }
  let stopTimer;
  const swell=t=>(.5+.5*Math.cos(t*Math.PI/12-.96))**8;
  return {
    offline(seconds){
      main.gain.linearRampToValueAtTime(.67,.45);
      main.gain.setValueAtTime(.67,seconds-1.25);
      main.gain.linearRampToValueAtTime(0,seconds);
      for(let i=0;i<seconds*10;i++){
        const t=i/10;
        choir.gain.linearRampToValueAtTime(.009*swell(t),t);
        fire.gain.linearRampToValueAtTime(t>=5.25&&t<8.5?.66:.32,t);
      }
    },
    async set(on){
      clearTimeout(stopTimer);
      if(on){
        await ctx.resume();
        main.gain.setTargetAtTime(.61,ctx.currentTime,.13);
      }else{
        main.gain.setTargetAtTime(0,ctx.currentTime,.028);
        stopTimer=setTimeout(()=>ctx.suspend().catch(()=>{}),190);
      }
    },
    update(t,id){
      choir.gain.setTargetAtTime(.009*swell(t),ctx.currentTime,.16);
      fire.gain.setTargetAtTime((id===1?.62:.32)+.12*Math.sin(t*.68),ctx.currentTime,.18);
    }
  };
}

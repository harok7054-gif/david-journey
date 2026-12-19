// One game clock drives subtitles, the audio sprite and the 5-second animation.
// A pause stops the nodes. Resuming recreates them at the same position.
export const scenes=[
  {name:"골리앗",place:"엘라 골짜기",first:["그 막대기로","날 이기겠다고?"],last:["덤벼라,","다윗!"]},
  {name:"사울",place:"사울의 궁정",first:["네가 나보다","강하다고?"],last:["어디 한번","피해 봐라!"]}
];
export const cries=["내 창을 받아라","네이놈 다윗","감히 또 피해?","죽어라 다윗!"];
export const duration=5;
export class Drama {
  constructor(random=Math.random){this.random=random;this.reset();}
  reset(stage=-1){
    this.stage=stage;
    this.time=0;this.throws=0;this.shout=null;
    this.deck=[];this.last=-1;
  }
  get intro(){return this.stage>=0 && this.time<duration;}
  get line(){
    if(!this.intro || this.time<.42 || this.time>=4.9)return "";
    return scenes[this.stage][this.time<2.9?"first":"last"].join(" ");
  }
  get voice(){
    if(this.intro)return {id:this.stage,offset:this.stage*5+this.time,length:duration-this.time};
    if(!this.shout)return null;
    const {idx,age}=this.shout;
    return {id:idx+2,offset:10+idx*2+age,length:2-age};
  }
  step(dt){
    if(this.stage<0)return;
    this.time+=dt;
    if(this.shout && (this.shout.age+=dt)>=2)this.shout=null;
  }
  skip(){if(this.intro)this.time=duration;}
  thrown(){
    if(this.stage!==1 || this.intro || this.throws++%2)return;
    // Draw without replacement, including across deck boundaries.
    if(!this.deck.length)this.deck=cries.map((_,i)=>i);
    const choices=this.deck.filter(i=>i!==this.last);
    const idx=choices[Math.floor(this.random()*choices.length)];
    this.deck.splice(this.deck.indexOf(idx),1);
    this.last=idx;
    this.shout={idx,age:0,text:cries[idx]};
  }
}

const urls=["./assets/battle.ogg","./assets/palace.ogg","./assets/voices.ogg"];
export class Soundtrack {
  constructor(){this.buffers=[];}
  load(ctx){
    if(this.ctx===ctx)return;
    this.ctx=ctx;
    urls.forEach(async (url,i)=>{
      try{
        const response=await fetch(url);
        if(!response.ok)throw Error("Audio unavailable");
        const data=await ctx.decodeAudioData(await response.arrayBuffer());
        if(this.ctx===ctx)this.buffers[i]=data;
      }catch{/* The captions and all controls remain available without sound. */}
    });
  }
  stop(key){
    const slot=this[key];
    if(slot){slot.source.stop();slot.source.disconnect();slot.gain.disconnect();this[key]=null;}
  }
  pause(){this.stop("score");this.stop("speech");}
  start(key,id,buffer,offset,volume,length){
    const ctx=this.ctx;
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;gain.gain.value=volume;
    source.connect(gain);gain.connect(ctx.destination);
    if(key==="score"){source.loop=true;source.start(0,offset%buffer.duration);}
    else source.start(0,offset,length);
    this[key]={id,source,gain};
  }
  sync(drama,playing){
    const stage=drama.stage;
    if(!playing || stage<0 || this.ctx?.state!=="running"){this.pause();return;}
    const voice=drama.voice;
    if(this.speech?.id!==voice?.id)this.stop("speech");
    if(this.score?.id!==stage)this.stop("score");
    if(voice && !this.speech && this.buffers[2] && voice.length>.04){
      this.start("speech",voice.id,this.buffers[2],voice.offset,1.05,voice.length);
    }
    // Leave the warning chime and the spoken lines clear above the backing track.
    const volume=this.speech?.source?.buffer ? .22 : .39;
    if(!this.score && this.buffers[stage]){
      this.start("score",stage,this.buffers[stage],drama.time,volume);
    }
    if(this.score && this.score.volume!==volume){
      this.score.gain.gain.setTargetAtTime(volume,this.ctx.currentTime,.085);
      this.score.volume=volume;
    }
  }
}

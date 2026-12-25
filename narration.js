import {questions} from "./engine.js";

// Six-second slots in questions.ogg, each with 50 ms of lead-in. Match
// the spoken words rather than the editor row or the answer key.
const lengths=[5.10,5.81,5.06,4.81,5.46];
export function narration(q){
  const i=questions.findIndex(item=>item.line===q.line && item.answers.every((a,k)=>q.answers[k]===a));
  if(i>=0)return {offset:i*6,length:lengths[i]};
  const line=q.line.replaceAll("□로","빈칸으로").replaceAll("□","빈칸");
  return {text:line+(/[.?!。]$/.test(line)?" ":". ")+"왼쪽은 "+q.answers[0]+", 오른쪽은 "+q.answers[1]+"!"};
}

export function koreanVoice(voices){
  // Operator-written questions stay on the booth computer.
  const local=voices.filter(v=>v.localService===true && /^ko(?:[-_]|$)/i.test(v.lang));
  return local.find(v=>v.default)??local[0];
}

export class QuizReader {
  constructor(){this.reset();}
  get active(){return this.state==="speaking" || this.state==="loading";}
  mouth(now){
    if(this.state!=="speaking")return 0;
    const node=this.node;
    if(!node)return this.began?.5+.4*Math.sin(now*.033):0;
    const pcm=node.buffer.getChannelData(0);
    const at=Math.floor(node.buffer.sampleRate*(this.plan.offset+this.offset+node.context.currentTime-this.started));
    let peak=0;
    for(let i=at;i<at+960 && i<pcm.length;i+=12)peak=Math.max(peak,Math.abs(pcm[i]));
    return Math.min(1,peak*4);
  }
  stop(){
    const node=this.node,system=this.system;
    this.node=null;this.system=null;this.utterance=null;
    if(node){node.onended=null;node.stop();node.disconnect();}
    if(system)system.cancel();
  }
  reset(){
    this.stop();this.question=null;this.state="idle";this.offset=0;
  }
  finish(state="done"){
    this.state=state;this.stop();
  }
  pause(){
    if(!this.active)return;
    if(this.node)this.offset+=Math.max(0,this.node.context.currentTime-this.started);
    this.stop();this.state="resume";
  }
  tick(q,now,ctx,clip,system=globalThis.speechSynthesis,Utterance=globalThis.SpeechSynthesisUtterance){
    if(!q){if(this.question)this.reset();return false;}
    if(q!==this.question){
      this.reset();this.question=q;this.plan=narration(q);this.state="resume";
    }
    if(this.state==="resume"){this.state="loading";this.deadline=now+1500;}
    if(this.state==="speaking"){
      if(now>=this.deadline)this.finish(this.utterance && !this.began?"silent":"done");
      return this.active;
    }
    if(this.state!=="loading")return false;
    try{
      if(!this.plan.text && clip && ctx?.state==="running"){
        const length=this.plan.length-this.offset;
        if(length<.04){this.finish();return false;}
        const node=ctx.createBufferSource();
        node.buffer=clip;node.connect(ctx.destination);
        this.node=node;this.started=ctx.currentTime;this.state="speaking";
        this.deadline=now+length*1000+100;
        node.onended=()=>{if(this.node===node)this.finish();};
        node.start(0,this.plan.offset+this.offset,length);
      }else if(this.plan.text || !ctx || now>=this.deadline){
        const voice=system && Utterance && koreanVoice(system.getVoices());
        if(voice){
          const u=new Utterance(this.plan.text??q.line.replaceAll("□","빈칸")+". 왼쪽은 "+q.answers[0]+", 오른쪽은 "+q.answers[1]+"!");
          u.lang="ko-KR";u.voice=voice;u.rate=.96;
          this.utterance=u;this.system=system;this.state="speaking";this.began=false;
          this.deadline=now+2400;
          u.onstart=()=>{if(this.utterance===u){this.began=true;this.deadline=now+Math.max(12000,u.text.length*360);}};
          u.onend=()=>{if(this.utterance===u)this.finish();};
          u.onerror=()=>{if(this.utterance===u)this.finish("silent");};
          system.speak(u);
        }else if(!system || !Utterance || now>=this.deadline)this.finish("silent");
      }
    }catch{this.finish("silent");}
    return this.active;
  }
}

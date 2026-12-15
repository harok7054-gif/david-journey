import {point,mix,clamp,distance} from "./engine.js";
const upper=[5,6,7,8,9,10,11,12],lower=[13,14,15,16];
export function unpack(d,b) {
  const j=d.joints.map(([x,y,c])=>({x:1-(x-b.px)/b.w,y:(y-b.py)/b.h,c}));
  return {j,center:mix(j[11],j[12],.5),size:d.h/b.h,score:d.confidence};
}
export function choose(people,lock){
  if(lock) {
    const nearest=people.filter(p=>distance(p.center,lock.center)<.30 && p.size/lock.size>.55 && p.size/lock.size<1.7);
    return nearest.sort((a,b)=>distance(a.center,lock.center)-distance(b.center,lock.center))[0];
  }
  const central=people.filter(p=>Math.abs(p.center.x-.5)<.33 && p.size>.27);
  return central.sort((a,b)=>(Math.abs(a.center.x-.5)-.15*a.size)-(Math.abs(b.center.x-.5)-.15*b.size))[0];
}
export function valid(j,seated){return j && [...upper,...(seated?[]:lower)].every(i=>j[i].c>=.50);}
export function baseline(j){
  const hip=mix(j[11],j[12],.5),shoulder=mix(j[5],j[6],.5);
  return {hip,shoulder,width:Math.max(.065,Math.abs(j[6].x-j[5].x))};
}
export function actions(j,b,seated){
  const hip=mix(j[11],j[12],.5),s=mix(j[5],j[6],.5);
  const upL=j[9].y<j[5].y-.025,upR=j[10].y<j[6].y-.025;
  const wrist=((j[9].x+j[10].x)/2-s.x)/b.width;
  const shoulder=((s.x-hip.x)-(b.shoulder.x-b.hip.x))/b.width;
  const shift=(hip.x-b.hip.x)/b.width;
  const dance=Math.abs(wrist)>.26?wrist:Math.abs(shoulder)>.15?shoulder:shift;
  return {hand:upL&&upR?2:upL?0:upR?1:-1,dance:dance>.15?1:dance<-.15?-1:0,
    move:clamp(shift*(seated?1.6:.82)+shoulder*(seated?1.7:.65),-1,1)};
}
export class Vision {
  constructor(video,onResult,onStatus){
    this.video=video;this.result=onResult;this.status=onStatus;
    this.surface=document.createElement("canvas");this.surface.width=this.surface.height=640;
    this.ctx=this.surface.getContext("2d",{willReadFrequently:true});
    this.generation=0;this.worker=null;this.stream=null;this.timer=0;this.sequence=0;
  }
  async start(){
    this.stop();const gen=this.generation;
    if(!navigator.mediaDevices?.getUserMedia)throw Error("로컬 게임 시작 파일로 브라우저를 열어 주세요.");
    this.status("카메라 사용을 허용해 주세요.");
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:960},height:{ideal:540},frameRate:{ideal:30},facingMode:"user"}});
    if(gen!==this.generation){stream.getTracks().forEach(t=>t.stop());return;}
    try{
      this.stream=stream;this.video.srcObject=stream;await this.video.play();
      if(gen!==this.generation)return;
      this.status("YOLO 동작 모델을 여는 중입니다.");
      this.worker=new Worker("./pose-worker.js");const w=this.worker;
      w.onerror=e=>{if(gen===this.generation)this.failed(e.message||"인식 엔진 연결 실패");};
      w.onmessage=({data})=>{
        if(gen!==this.generation)return;
        if(data.type==="error"){this.failed(data.message);return;}
        if(data.type==="ready"){this.status("온몸이 보이도록 중앙에 서 주세요.");}
        else {
          const people=data.people.map(x=>unpack(x,this.box));this.result(people,data.ms);
        }
        this.timer=setTimeout(()=>this.capture(gen),12);
      };
      stream.getVideoTracks()[0].onended=()=>{if(gen===this.generation)this.failed("카메라 연결이 끊겼습니다.");};
      w.postMessage({type:"load"});
    }catch(e){if(gen===this.generation)this.stop();throw e;}
  }
  failed(message){this.stop();this.status(message,true);}
  capture(gen){
    if(gen!==this.generation || !this.worker)return;
    if(this.video.readyState<2){this.timer=setTimeout(()=>this.capture(gen),100);return;}
    const vid=this.video,scale=Math.min(640/vid.videoWidth,640/vid.videoHeight);
    const w=Math.round(vid.videoWidth*scale),h=Math.round(vid.videoHeight*scale);
    const px=Math.floor((640-w)/2),py=Math.floor((640-h)/2);
    this.box={w,h,px,py};this.aspect=vid.videoWidth/vid.videoHeight;
    this.ctx.fillStyle="#727272";this.ctx.fillRect(0,0,640,640);
    this.ctx.drawImage(vid,px,py,w,h);
    const data=this.ctx.getImageData(0,0,640,640);
    this.worker.postMessage({type:"predict",pixels:data.data.buffer,frameId:++this.sequence},[data.data.buffer]);
  }
  stop(){this.generation++;clearTimeout(this.timer);this.worker?.terminate();this.worker=null;
    this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;this.video.srcObject=null;}
}


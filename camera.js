import {unpack} from "./pose.js";

// Draw the whole video at a translated scale. The canvas clips the margins.
// unpack() inverts this exact transform before tracking, so a step still moves
// David even though the crop follows the player. COCO coordinates are mirrored.
export function playerBox(target,aspect,width,height=width){
  const {person,base,seated}=target;
  const {j,center}=person;
  const span=Math.max(.46,Math.min(1,(seated?3.45:4.75)*base.height),
    Math.min(1.4,3.8*base.width*aspect*height/width));
  const h=Math.round(height/span),w=Math.round(h*aspect);
  // Aim for the previous 192 / 5.7 pixels per torso. A tiny
  // subject or weak wrist needs the full detector, including small objects.
  const torso=center.y-(j[5].y+j[6].y)/2;
  if(!(torso*h>=22 && j[9].c>=.7 && j[10].c>=.7))return null;
  const offset=(size,c,limit)=>size<=limit?Math.floor((limit-size)/2):
    Math.max(limit-size,Math.min(0,Math.round(limit/2-c*size)));
  const px=offset(w,1-(center.x*.6+(j[5].x+j[6].x)*.2),width);
  let py=offset(h,center.y-(seated?.68:.25)*base.height,height);
  // Allow a small upward shift to keep a high hand and both feet inside.
  // Never clip a visible limb to keep fast mode active.
  if(h>height){
    const top=Math.min(j[9].y,j[10].y)*h;
    const shift=Math.ceil(.10*height-(py+top));
    if(shift>0)py=Math.min(0,py+Math.min(shift,Math.floor(.06*height)));
  }
  for(let i=5;i<(seated?13:17);i++){
    const p=j[i];
    if(p.c<.35)continue;
    const x=px+(1-p.x)*w,y=py+p.y*h;
    if((px<0 && x<width*.09) || (px+w>width && x>width*.91) ||
       (py<0 && y<height*.08) || (py+h>height && y>height*.92))return null;
  }
  return {w,h,px,py};
}

export class Vision {
  constructor(video,onResult,onStatus){
    this.video=video;
    this.result=onResult;
    this.status=onStatus;
    this.generation=0;
    this.sequence=0;
  }
  async start(){
    this.stop();
    const gen=this.generation;
    if(!navigator.mediaDevices?.getUserMedia)throw Error("로컬 게임 시작 파일로 브라우저를 열어 주세요.");
    this.status("카메라 사용을 허용해 주세요.");
    this.watch(gen,30000,"카메라 권한을 확인한 뒤 다시 연결하세요.");
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{
        width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30},facingMode:"user"
      }});
      if(gen!==this.generation){stream.getTracks().forEach(t=>t.stop());return;}
      this.stream=stream;
      this.watch(gen,10000,"영상이 시작되지 않았습니다. 웹캠을 확인해 주세요.");
      stream.getVideoTracks()[0].onended=()=>{if(gen===this.generation)this.failed("카메라 연결이 끊겼습니다.");};
      this.video.srcObject=stream;
      await this.video.play();
      if(gen!==this.generation)return;
      this.status("YOLO 동작 모델을 여는 중입니다.");
      this.watch(gen,30000,"모델을 불러오지 못했습니다. 실행 폴더와 브라우저를 확인하세요.");
      this.worker=new Worker("./pose-worker.js");const w=this.worker;
      w.onerror=e=>{if(gen===this.generation)this.failed(e.message||"인식 엔진 연결 실패");};
      w.onmessage=({data})=>{
        if(gen!==this.generation)return;
        if(data.type==="error"){this.failed(data.message);return;}
        if(data.type==="ready"){
          this.watch(gen);
          this.courtWidth=data.courtWidth||0;this.courtHeight=data.courtHeight||0;
          this.focusWidth=data.focusWidth||0;
          this.focusHeight=data.focusHeight||0;
          this.width=data.width||640;
          this.height=data.height||640;
          this.bitmap=!!data.bitmap && typeof createImageBitmap==="function";
          this.status("참가자 한 분만 오른손을 들어 주세요.");
        }else if(data.type==="overview" && data.frameId===this.sequence){
          this.focusWidth=this.focusHeight=0;this.target=null;
        }else if(data.type==="courtFallback" && data.frameId===this.sequence){
          this.courtWidth=this.courtHeight=0;this.target=null;
        }else if(data.type==="fallback"){
          this.bitmap=false;
        }else if(data.type==="frame" && data.frameId===this.sequence){
          this.watch(gen);
          // A switch between upper-body and full-body may race one prediction.
          if(this.sentSeated!==this.seated || (this.boxes && !this.target?.court)){this.capture(gen);return;}
          const people=data.people.map(x=>unpack(x,this.box));
          this.target=this.result(people,data.ms,performance.now()-this.captureTime,this.captureTime);
        }else return;
        // Consume the latest frame immediately. Never queue work behind a running inference.
        this.capture(gen);
      };
      const aspect=this.video.videoWidth/this.video.videoHeight;
      w.postMessage({type:"load",aspect});
    }catch(e){
      if(gen!==this.generation)return;
      this.stop();
      throw e;
    }
  }
  watch(gen,ms=6000,message="새 영상이나 동작 인식 결과가 도착하지 않습니다."){
    clearTimeout(this.deadline);
    this.deadline=setTimeout(()=>{if(gen===this.generation)this.failed(message);},ms);
  }
  schedule(gen){
    if(gen!==this.generation)return;
    // A hidden calibration video may stop delivering presentation callbacks.
    const next=()=>{
      if(gen!==this.generation || this.waiting!==next)return;
      this.cancelWait();
      this.capture(gen);
    };
    this.waiting=next;
    if(this.video.requestVideoFrameCallback && this.video.cancelVideoFrameCallback){
      this.frameRequest=this.video.requestVideoFrameCallback(next);
      this.timer=setTimeout(next,40);
    }else this.timer=setTimeout(next,8);
  }
  cancelWait(){
    this.waiting=null;
    clearTimeout(this.timer);
    if(this.frameRequest!=null)this.video.cancelVideoFrameCallback(this.frameRequest);
    this.frameRequest=null;
  }
  failed(message){this.stop();this.status(message,true);}
  async capture(gen){
    if(gen!==this.generation || !this.worker)return;
    const vid=this.video;
    const frames=vid.getVideoPlaybackQuality?.().totalVideoFrames;
    if(vid.readyState<2 || !vid.videoWidth || vid.currentTime===this.mediaTime ||
        (frames>0 && frames===this.frames)){
      this.schedule(gen);return;
    }
    this.mediaTime=vid.currentTime;
    this.frames=frames;
    this.aspect=vid.videoWidth/vid.videoHeight;
    this.captureTime=performance.now();
    // Prefer reviewing the room with hands down. Never let a sustained
    // gesture prevent a room check or allow the previous player to persist.
    const joints=this.target?.person.j;
    const resting=joints && joints[9].y>joints[5].y+.012 && joints[10].y>joints[6].y+.012;
    // Court mode never crops out a turning participant. After three small
    // scans or 280 ms get a fresh pose. Gifts require actual wrist samples.
    const court=this.target?.court;
    this.boxes=!!(court && this.courtWidth && this.courtHeight && court.region &&
      !court.hands && this.boxFrames<3 && this.captureTime-this.poseTime<280);
    if(this.boxes)this.boxFrames++;
    else{this.boxFrames=0;this.poseTime=this.captureTime;}
    // Once a real pose confirms both arms during a gift, use the fast
    // wrist crop until a hand approaches its edge or a room scan is due.
    const allowCrop=!court || (court.hands && !this.target.person.estimated);
    const canFocus=allowCrop && this.focusWidth && this.focusHeight && this.target &&
      this.focusFrames<(resting?22:26) && this.captureTime-this.lastOverview<900;
    const crop=canFocus && playerBox(this.target,this.aspect,this.focusWidth,this.focusHeight);
    this.focused=!!crop;
    const width=this.boxes?this.courtWidth:crop?this.focusWidth:this.width;
    const height=this.boxes?this.courtHeight:crop?this.focusHeight:this.height;
    if(crop){
      this.box=crop;this.focusFrames++;
    }else{
      const scale=Math.min(width/vid.videoWidth,height/vid.videoHeight);
      const w=Math.round(vid.videoWidth*scale),h=Math.round(vid.videoHeight*scale);
      this.box={w,h,px:Math.floor((width-w)/2),py:Math.floor((height-h)/2)};
      this.lastOverview=this.captureTime;this.focusFrames=0;
    }
    this.sentSeated=this.seated;
    const message={type:"predict",box:this.box,frameId:++this.sequence,focused:this.focused,seated:this.sentSeated,boxes:this.boxes,region:court?.region};
    if(this.bitmap){
      let bitmap;
      try{
        bitmap=await createImageBitmap(vid);
        if(gen!==this.generation){bitmap.close();return;}
        this.worker.postMessage({...message,bitmap},[bitmap]);
        return;
      }catch{
        bitmap?.close();
        if(gen!==this.generation)return;
        this.bitmap=false;
      }
    }
    try{
      const key=this.boxes?"courtCtx":this.focused?"focusCtx":"ctx";
      if(!this[key]){
        const surface=document.createElement("canvas");
        surface.width=width;surface.height=height;
        this[key]=surface.getContext("2d",{willReadFrequently:true});
      }
      const ctx=this[key],{px,py,w,h}=this.box;
      ctx.fillStyle="#727272";
      ctx.fillRect(0,0,width,height);
      ctx.drawImage(vid,px,py,w,h);
      const pixels=ctx.getImageData(0,0,width,height).data.buffer;
      this.worker.postMessage({...message,pixels},[pixels]);
    }catch{this.failed("카메라 화면을 읽을 수 없습니다. 다시 연결하세요.");}
  }
  stop(){
    this.generation++;
    this.cancelWait();
    clearTimeout(this.deadline);
    this.worker?.terminate();
    this.worker=null;
    this.stream?.getTracks().forEach(t=>t.stop());
    this.stream=null;
    this.video.srcObject=null;
    this.mediaTime=null;
    this.frames=null;
    this.ctx=this.focusCtx=this.courtCtx=null;
    this.boxes=false;this.boxFrames=0;this.poseTime=0;
    this.courtWidth=this.courtHeight=0;
    this.focusWidth=this.focusHeight=0;this.focused=false;this.target=null;
  }
}

import {mix,clamp} from "./engine.js";

const torso = [5,6,11,12];
const wrists = [9,10];
const upper = [7,8];
const limbs = [7,8,13,14,15,16];
const visible = (p,min) => p && p.c>=min && p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1;

export function unpack(d,b) {
  // Mirror the coordinates, keeping COCO's anatomical right wrist at index 10.
  const j=d.joints.map(([x,y,c])=>({x:1-(x-b.px)/b.w,y:(y-b.py)/b.h,c}));
  const box=Number.isFinite(d.x+d.y+d.w+d.h)?
    {x:1-(d.x-b.px)/b.w,y:(d.y-b.py)/b.h,w:d.w/b.w,h:d.h/b.h}:null;
  const center=j.length?mix(j[11],j[12],.5):box;
  return {j,box,center,size:d.h/b.h,score:d.confidence,colors:d.colors};
}

export function visibleTorso(j){
  return !!j && torso.every(i=>visible(j[i],.5));
}

export function valid(j,seated,strict=false){
  if(!visibleTorso(j) || !wrists.every(i=>visible(j[i],.5)))return false;
  let weak=0;
  for(const i of seated?upper:limbs){
    if(visible(j[i],.50))continue;
    if(strict || !visible(j[i],.35) || ++weak>2)return false;
  }
  return true;
}

export function rightRaised(j,holding=false){
  // The threshold is firmer when selecting than when keeping an established pose.
  if(![5,6,9,10].every(i=>visible(j[i],.5)))return false;
  const width=Math.abs(j[6].x-j[5].x);
  const margin=holding?Math.max(.012,width*.12):Math.max(.025,width*.2);
  return j[10].y<j[6].y-margin && j[9].y>j[5].y+.012;
}

export function uncertainRaisedHand(j){
  const left=visible(j[9],.5),right=visible(j[10],.5);
  return (!left || !right) &&
    (!left || j[9].y>j[5].y) && (!right || j[10].y<j[6].y);
}

export function baseline(j){
  const hip=mix(j[11],j[12],.5),shoulder=mix(j[5],j[6],.5);
  return {hip,shoulder,width:Math.max(.052,Math.abs(j[6].x-j[5].x)),
    height:Math.max(.08,hip.y-shoulder.y),feet:j[15] && j[16]?mix(j[15],j[16],.5):null,
    stride:j[15] && j[16]?Math.abs(j[16].x-j[15].x):0,slope:j[6].y-j[5].y};
}

// Measurements relative to shoulder width and torso height work in both
// seated and standing mode. Classify one pose at a time, without finger,
// wrist rotation or leg tests. A raw low-confidence hand cannot score.
export function danceGesture(j,b,signal=j){
  if(![5,6,9,10].every(i=>visible(signal[i],.50)))return null;
  const mid=mix(j[5],j[6],.5);
  const w=clamp(Math.abs(j[6].x-j[5].x),.83*b.width,1.14*b.width);
  const h=clamp((j[11].y+j[12].y)/2-mid.y,.80*b.height,1.20*b.height);
  const left=(mid.x-j[9].x)/w,right=(j[10].x-mid.x)/w;
  const l=(mid.y-j[9].y)/h,r=(mid.y-j[10].y)/h;
  const span=left+right,low=Math.min(l,r),high=Math.max(l,r);
  // A high V is deliberately distinct from hands by the cheeks.
  if(low>.48 && left>.36 && right>.36 && span>1.26 &&
    (low>.68 || [7,8].every(k=>visible(signal[k],.35) && j[k].y<mid.y-.08*h)))return "sky";
  if(l>.19 && r<-.06 && left>.24)return "helloL";
  if(r>.19 && l<-.06 && right>.24)return "helloR";
  if(left>.84 && right>.84 && span>2.06 && low>-.55 && high<.42)return "open";
  if(low>-.62 && high<.17 && Math.abs(left)<.47 && Math.abs(right)<.47 && Math.abs(span)<.62)return "gather";
  if(left>.14 && right>.14 && span>.65 && span<2.04 &&
      low>-.035 && high>.10 && high<.76)return "sparkle";
  return null;
}

// A gesture is a measurement, not a display sample. Shoulder crossings should
// be seen immediately and a missing wrist must never count as a release.
export function actions(j,b,seated,signal=j){
  const hip=mix(j[11],j[12],.5),s=mix(j[5],j[6],.5);
  const handsVisible=wrists.every(i=>visible(signal[i],.5));
  const upL=signal[9].y<signal[5].y-.025,upR=signal[10].y<signal[6].y-.025;
  const shoulder=((s.x-hip.x)-(b.shoulder.x-b.hip.x))/b.width;
  const shift=(hip.x-b.hip.x)/b.width;
  const gesture=danceGesture(j,b,signal);
  // Unknown wrist positions cannot choose an answer or satisfy the release gate.
  const hand=handsVisible?(upL&&upR?2:upL?0:upR?1:-1):null;
  const lowered=handsVisible && signal[9].y>signal[5].y+.012 && signal[10].y>signal[6].y+.012;
  const axis=.8*(shift*(seated?1.6:.82)+shoulder*(seated?1.7:.65));
  return {hand,lowered,gesture,move:clamp(axis,-1,1),dodge:clamp(axis*.70,-1,1)};
}

function crossing(before,after,wrist){
  const shoulder=wrist-4;
  const up=j=>j[wrist].y<j[shoulder].y-.025;
  return visible(after[wrist],.5) && (!visible(before[wrist],.5) || up(before)!==up(after));
}

export function smoothPose(previous,current,dt){
  if(!previous || dt<=0 || dt>400)return current;
  const scale=Math.max(.08,(current[11].y+current[12].y-current[5].y-current[6].y)/2);
  const fast=[crossing(previous,current,9),crossing(previous,current,10)];
  return current.map((p,i)=>{
    const last=previous[i];
    const min=wrists.includes(i) ? .5 : .35;
    if(!visible(p,min))return {...last,c:0};
    if(!visible(last,min) || (i>=5 && i<=10 && fast[(i-5)%2]))return p;
    // Dampen sub-joint jitter, follow intentional motion without a long filter tail.
    const change=Math.hypot(p.x-last.x,p.y-last.y)/scale;
    const motion=clamp((change-.012)/.105,0,1);
    const quiet=clamp(1-Math.exp(-dt/(p.c<.5?200:120)),.12,.46);
    return {...mix(last,p,quiet+(.97-quiet)*motion),c:p.c};
  });
}

// Only the presentation follows this short arc. It never extrapolates a limb,
// invents another camera sample or feeds a synthetic dance/quiz gesture.
export class PoseMotion {
  push(j,capturedAt,now){
    const dt=capturedAt-this.capturedAt;
    const before=this.target;
    const reset=!before || !(dt>0) || dt>400 || now-this.arrived>400;
    this.start=reset?j:this.at(now);
    this.target=reset?j:smoothPose(before,j,dt);
    this.raw=j;
    this.capturedAt=capturedAt;
    this.arrived=now;
    this.duration=reset?0:clamp(.87*dt,16,125);
    this.fast=reset?[]:wrists.map(i=>crossing(before,j,i));
  }
  at(now){
    if(!this.duration || now>=this.arrived+this.duration)return this.target;
    const t=clamp((now-this.arrived)/this.duration,0,1);
    // Start moving on the first paint. A raised/lowered arm bypasses the ramp.
    return this.target.map((p,i)=>{
      if(i>=5 && i<=10 && this.fast[(i-5)%2])return p;
      return {...mix(this.start[i],p,.17+.83*t),c:p.c};
    });
  }
}

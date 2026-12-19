import {mix,clamp} from "./engine.js";

const torso = [5,6,11,12];
const wrists = [9,10];
const upper = [7,8];
const limbs = [7,8,13,14,15,16];
const visible = (p,min) => p && p.c>=min && p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1;

export function unpack(d,b) {
  // Mirror the coordinates, keeping COCO's anatomical right wrist at index 10.
  const j=d.joints.map(([x,y,c])=>({x:1-(x-b.px)/b.w,y:(y-b.py)/b.h,c}));
  return {j,center:mix(j[11],j[12],.5),size:d.h/b.h,score:d.confidence,colors:d.colors};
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
    height:Math.max(.08,hip.y-shoulder.y),feet:mix(j[15],j[16],.5),
    stride:Math.abs(j[16].x-j[15].x),slope:j[6].y-j[5].y};
}

const direction = (x,threshold) => x>threshold ? 1 : x< -threshold ? -1 : 0;

export function actions(j,b,seated){
  const hip=mix(j[11],j[12],.5),s=mix(j[5],j[6],.5);
  const upL=j[9].y<j[5].y-.025,upR=j[10].y<j[6].y-.025;
  const shoulder=((s.x-hip.x)-(b.shoulder.x-b.hip.x))/b.width;
  const shift=(hip.x-b.hip.x)/b.width;
  const wrist=((j[9].x+j[10].x)/2-s.x)/b.width;
  const tilt=(j[6].y-j[5].y-b.slope)/b.height;
  const moves={
    lean:direction(Math.abs(shoulder)>.13?shoulder:tilt,.095),
    reach:upL===upR?0:upL?-1:1,
    sweep:direction(wrist,.28),
    wing:direction((j[7].y-j[5].y-j[8].y+j[6].y)/b.height,.21)
  };
  if(!seated){
    const feet=mix(j[15],j[16],.5);
    // The hips must move relative to the upper body or the feet, not just drift in frame.
    const sway=(hip.x-feet.x-b.hip.x+b.feet.x)/b.width;
    moves.hip=direction(.58*sway-.42*shoulder,.13);
    const lift=(j[13].y-j[14].y)/b.height;
    const footLift=(j[15].y-j[16].y)/b.height;
    moves.knee=direction(lift,.135)===direction(footLift,.09)?direction(lift,.135):0;
    const spread=(j[16].x-j[15].x-b.stride)/b.width;
    const step=(feet.x-hip.x-b.feet.x+b.hip.x)/b.width;
    moves.step=spread>.19 ? direction(step,.08) : 0;
  }
  const handsVisible=wrists.every(i=>visible(j[i],.5));
  // Unknown wrist positions cannot choose an answer or satisfy the release gate.
  const hand=handsVisible?(upL&&upR?2:upL?0:upR?1:-1):null;
  const lowered=handsVisible && j[9].y>j[5].y+.012 && j[10].y>j[6].y+.012;
  return {hand,lowered,moves,
    move:clamp(.8*(shift*(seated?1.6:.82)+shoulder*(seated?1.7:.65)),-1,1)};
}

export function smoothPose(previous,current,dt){
  if(!previous || dt>400)return current;
  // Time-based smoothing keeps short wrist and ankle movements responsive on slower PCs.
  return current.map((v,i)=>{
    const weight=clamp(1-Math.exp(-dt/(v.c<.5?110:48)),.28,.94);
    return {...mix(previous[i],v,weight),c:v.c};
  });
}

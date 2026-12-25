import {baseline,rightRaised,uncertainRaisedHand,valid,visibleTorso} from "./pose.js";
import {clamp,distance,mix} from "./engine.js";

export const LOCK_MS=3000;
const MIN_FRAME_WINDOW=550;
const MAX_FRAME_WINDOW=1200;
const torso=[5,6,11,12];

function profile(p){
  const b=baseline(p.j);
  return {width:b.width,height:b.height,colors:p.colors};
}

// Average several patches from clothing only. The reference stops adapting at lock-in.
function blend(a,b,t){
  return {width:a.width+(b.width-a.width)*t,height:a.height+(b.height-a.height)*t,
    colors:a.colors && b.colors ? a.colors.map((v,i)=>v+(b.colors[i]-v)*t) : a.colors??b.colors};
}

function clothingDistance(a,b){
  if(!a || !b || !a.length || a.length!==b.length)return null;
  const differences=[];
  for(let i=0;i<a.length;i+=3){
    differences.push((Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]))/3);
  }
  differences.sort((x,y)=>x-y);
  // Ignore one outlying patch when an arm passes in front of the shirt.
  return differences.slice(0,-1).reduce((sum,x)=>sum+x,0)/(differences.length-1);
}

function cost(p,anchor,last,predicted,dt,confirm){
  const candidate=profile(p);
  const ratio=candidate.height/anchor.height,width=candidate.width/anchor.width;
  const diff=clothingDistance(anchor.colors,p.colors);
  if(ratio<.67 || ratio>1.45 || width<.47 || width>1.65 || diff>.19)return Infinity;
  const dx=(p.center.x-predicted.x)/anchor.width;
  const dy=(p.center.y-predicted.y)/anchor.height;
  // A quick side-step often stops in a single frame. A forecast should not reject that stop.
  const rawDrift=Math.hypot((p.center.x-last.center.x)/anchor.width,
    (p.center.y-last.center.y)/anchor.height);
  const drift=Math.min(Math.hypot(dx,dy),rawDrift+.06);
  const radius=confirm ? 2.1 : Math.min(1.22,.47+dt*.0035);
  if(drift>radius || Math.abs(dy)>.79)return Infinity;
  if(diff===null && !confirm && drift>.78)return Infinity;
  const motion=torso.reduce((sum,i)=>sum+distance(p.j[i],last.j[i]),0)/(4*anchor.height);
  return .49*drift+.34*motion+1.2*Math.abs(Math.log(ratio))+.3*Math.abs(Math.log(width))+5*(diff??0);
}

// In the palace a body turn compresses the shoulders and can hide both
// wrists. Only a continuous, single-player track may use simpler geometry.
// Never use this path for enrolment, recovery, hand selection or dance.
export function shirtRegion(p,aspect){
  const {box,j}=p;
  if(!box || !visibleTorso(j) || !(box.h>.12))return null;
  const b=baseline(j);
  return {neck:(b.shoulder.y-box.y)/box.h,waist:(b.hip.y-box.y)/box.h,
    half:clamp(b.width*aspect/(2*box.h),.08,.26)};
}
function courtMatch(p,last,anchor,dt){
  const profileOK=visibleTorso(p.j);
  const diff=clothingDistance(anchor.colors,p.colors);
  if(diff===null || diff>.18)return null;
  const a=last.box,b=p.box;
  if(b && (p.score<.40 || b.x<0 || b.x>1 || b.y<0 || b.y>1))return null;
  if(a && b && (b.h/a.h<.60 || b.h/a.h>1.64 || Math.abs(b.y-a.y)>a.h*.34 ||
      Math.abs(b.x-a.x)>anchor.width*Math.min(1.18,.46+dt*.0035)))return null;
  if(!profileOK && !(a && b))return null;
  const dx=profileOK?p.center.x-last.center.x:b.x-a.x;
  const dy=profileOK?p.center.y-last.center.y:0;
  if(Math.abs(dx)>anchor.width*Math.min(1.15,.46+dt*.0035) || Math.abs(dy)>.54*anchor.height)return null;
  if(profileOK){
    const h=baseline(p.j).height/anchor.height;
    if(h<.68 || h>1.42)return null;
  }
  // Retain a stable, forward-facing rig for the in-between frames. Side-on
  // estimates can swap left/right joints. They never count as a real catch.
  const j=last.j.map(v=>({...v,x:v.x+dx,y:v.y+dy}));
  if(profileOK){
    const sh=mix(p.j[5],p.j[6],.5),prev=mix(j[5],j[6],.5);
    const lean=clamp(sh.x-prev.x,-.48*anchor.width,.48*anchor.width);
    for(let i=0;i<11;i++)j[i].x+=lean;
  }
  return {...p,j,center:mix(j[11],j[12],.5),estimated:true};
}

export class PlayerLock {
  constructor(seated=false){
    this.seated=seated;
    this.locked=false;
    this.lastFrame=null;
    this.frameInterval=null;
    this.resetCandidate();
  }
  resetCandidate(){
    this.last=null;
    this.others=[];
    this.anchor=null;
    this.velocity={x:0,y:0};
    this.lastSeen=null;
    this.lastFull=null;
    this.started=null;
    this.skippedFrame=false;
    this.recovery=null;
    this.lostAt=null;
    this.needConfirmation=false;
  }
  get frameWindow(){
    return this.frameInterval===null
      ? 850
      : clamp(this.frameInterval*1.65,MIN_FRAME_WINDOW,MAX_FRAME_WINDOW);
  }
  observeFrame(now){
    const window=this.frameWindow;
    if(this.lastFrame===null){
      this.lastFrame=now;
      return window;
    }
    const interval=now-this.lastFrame;
    if(interval<=0)return window;
    this.lastFrame=now;
    if(interval<=MAX_FRAME_WINDOW){
      this.frameInterval=this.frameInterval===null
        ? interval
        : this.frameInterval+(interval-this.frameInterval)*.35;
    }
    return window;
  }
  closerToBystander(p){
    // Prevent a stationary neighbour in similar clothing from inheriting a vacant lock.
    const fromPlayer=distance(p.center,this.last.center);
    return this.others.some(other=>{
      const fromOther=distance(p.center,other.center);
      if(fromOther+this.anchor.width*.14>=fromPlayer)return false;
      const diff=clothingDistance(p.colors,other.colors);
      return diff===null || diff<.09;
    });
  }
  remember(p,now,ready){
    const dt=now-this.lastSeen;
    if(this.last && dt>0 && dt<400){
      const delta={x:(p.center.x-this.last.center.x)/dt,y:(p.center.y-this.last.center.y)/dt};
      this.velocity=mix(this.velocity,delta,.55);
    }else this.velocity={x:0,y:0};
    if(!this.locked)this.anchor=this.anchor?blend(this.anchor,profile(p),.12):profile(p);
    this.others=ready.filter(other=>other!==p);
    this.last=p;
    this.lastSeen=now;
  }
  update(people,now,torsoOnly=false,court=false,boxes=false){
    const window=this.observeFrame(now);
    const ready=people.filter(p=>torsoOnly?visibleTorso(p.j):valid(p.j,this.seated));
    if(court && this.locked && !this.needConfirmation && this.lostAt===null &&
        people.length===1 && !this.others.length && now-this.lastSeen<=window){
      const p=people[0];
      const turned=visibleTorso(p.j) && (p.j[6].x-p.j[5].x)<this.anchor.width*.55;
      if(!ready.length || turned){
        const tracked=courtMatch(p,this.last,this.anchor,now-this.lastSeen);
        if(tracked)ready.splice(0,ready.length,tracked);
      }
    }
    // A rejected low-resolution scan is inconclusive. Force a full check on
    // the next frame, without refreshing the timeout or accepting any input.
    if(boxes && (ready.length!==1 || !ready[0].estimated))return {phase:"check"};
    // Bridge a single person's brief limb occlusion only after a full-body match.
    // Never relax identity, enrolment or recovery, or carry a partial pose forward.
    let partial=false;
    if(!court && !torsoOnly && this.locked && this.lastFull!==null && now-this.lastFull<=220 &&
       !this.needConfirmation && this.lostAt===null && !this.others.length &&
       !ready.length && people.length===1 && visibleTorso(people[0].j)){
      const p=people[0];
      const limbs=this.seated?[7,8,9,10]:[7,8,9,10,13,14,15,16];
      const weak=limbs.filter(i=>{
        const {x,y,c}=p.j[i];
        return !(c>=.5 && x>=0 && x<=1 && y>=0 && y<=1);
      });
      if(weak.length<=2 && cost(p,this.anchor,this.last,this.last.center,now-this.lastSeen,false)<.8){
        ready.push(p);
        partial=true;
      }
    }
    if(!this.locked){
      const raised=people.filter(p=>rightRaised(p.j));
      const gap=now-this.lastSeen;
      const continuing=this.last && gap>0 && gap<=window;
      const nearby=continuing && raised.length<=1 ? people.filter(p=>
        torso.every(i=>p.j[i].c>=.5) &&
        distance(p.center,this.last.center)<this.anchor.width*.40 &&
        !this.closerToBystander(p) &&
        cost(p,this.anchor,this.last,this.last.center,gap,false)<=.95) : [];
      const same=nearby.length===1?nearby[0]:null;
      const p=raised[0]??(same && rightRaised(same.j,true)?same:null);
      if(raised.length>1 || !ready.includes(p)){
        // Keep the last confirmed progress for one weak observation of the same participant.
        if(same && !this.skippedFrame && (!p || p===same) && (p || uncertainRaisedHand(same.j))){
          this.skippedFrame=true;
          return {phase:"holding",person:same,progress:(this.lastSeen-this.started)/LOCK_MS};
        }
        this.resetCandidate();
        return {phase:raised.length>1?"multiple":p?"incomplete":"search",progress:0};
      }
      const continuousGap=window+(this.skippedFrame?Math.min(this.frameInterval??0,window):0);
      if(this.last && (gap>continuousGap || gap<=0 || this.closerToBystander(p) ||
          cost(p,this.anchor,this.last,this.last.center,gap,false)>.95)){
        this.resetCandidate();
      }
      if(!this.last)this.started=now;
      this.skippedFrame=false;
      this.remember(p,now,ready);
      const progress=clamp((now-this.started)/LOCK_MS,0,1);
      this.locked=progress===1;
      return {phase:this.locked?"locked":"holding",person:p,progress};
    }

    const dt=now-this.lastSeen;
    if(dt>window && this.lostAt===null)this.lostAt=this.lastSeen;
    if(dt>1500)this.needConfirmation=true;
    const forecast=Math.min(160,Math.max(0,dt));
    const predicted={x:this.last.center.x+this.velocity.x*forecast,y:this.last.center.y+this.velocity.y*forecast};
    const ranked=ready.map(person=>({person,
      score:cost(person,this.anchor,this.last,predicted,dt,this.needConfirmation)}))
      .filter(match=>Number.isFinite(match.score)).sort((a,b)=>a.score-b.score);
    const best=ranked[0],second=ranked[1];
    const ambiguous=second && second.score-best.score<.30;
    if(ambiguous || (best && this.closerToBystander(best.person)))this.needConfirmation=true;
    let person=best?.person;
    if(this.needConfirmation){
      const raised=people.filter(p=>rightRaised(p.j));
      const original=ranked.find(match=>match.person===raised[0]);
      person=raised.length===1 && original && !this.closerToBystander(original.person) ?
        original.person : null;
    }
    if(!person){
      this.lostAt??=now;
      this.recovery=null;
      return {phase:this.needConfirmation?"confirm":"missing"};
    }
    if(this.lostAt!==null){
      const duration=this.needConfirmation?850:now-this.lastSeen<250?0:400;
      if(this.recovery && (now-this.recovery.last>window ||
          distance(this.recovery.center,person.center)>this.anchor.width*.48))this.recovery=null;
      this.recovery??={start:now};
      this.recovery.last=now;
      this.recovery.center=person.center;
      if(now-this.recovery.start<duration)return {phase:"returning",person};
      this.lostAt=null;
      this.needConfirmation=false;
      this.recovery=null;
    }
    this.remember(person,now,ready);
    if(person.estimated)partial=true;
    if(!partial)this.lastFull=torsoOnly?null:now;
    return {phase:"locked",person,partial};
  }
}

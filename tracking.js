import {baseline,rightRaised,valid} from "./pose.js";
import {clamp,distance,mix} from "./engine.js";

export const LOCK_MS=3000;
const MAX_GAP=550;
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

export class PlayerLock {
  constructor(seated=false){
    this.seated=seated;
    this.locked=false;
    this.resetCandidate();
  }
  resetCandidate(){
    this.last=null;
    this.others=[];
    this.anchor=null;
    this.velocity={x:0,y:0};
    this.lastSeen=null;
    this.started=null;
    this.recovery=null;
    this.lostAt=null;
    this.needConfirmation=false;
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
  update(people,now){
    const ready=people.filter(p=>valid(p.j,this.seated));
    if(!this.locked){
      const raised=people.filter(p=>rightRaised(p.j));
      const p=raised[0];
      if(raised.length===1 && this.last && !ready.includes(p) && now-this.lastSeen<220 &&
          [5,6,11,12].every(i=>p.j[i].c>=.5) && distance(p.center,this.last.center)<this.anchor.width*.28){
        // A single weak ankle does not erase a continuously observed raised hand.
        return {phase:"holding",person:p,progress:(this.lastSeen-this.started)/LOCK_MS};
      }
      if(raised.length!==1 || !ready.includes(p)){
        this.resetCandidate();
        return {phase:raised.length>1?"multiple":p?"incomplete":"search",progress:0};
      }
      const gap=now-this.lastSeen;
      if(this.last && (gap>MAX_GAP || gap<=0 || this.closerToBystander(p) ||
          cost(p,this.anchor,this.last,this.last.center,gap,false)>.95)){
        this.resetCandidate();
      }
      if(!this.last)this.started=now;
      this.remember(p,now,ready);
      const progress=clamp((now-this.started)/LOCK_MS,0,1);
      this.locked=progress===1;
      return {phase:this.locked?"locked":"holding",person:p,progress};
    }

    const dt=now-this.lastSeen;
    if(dt>MAX_GAP && this.lostAt===null)this.lostAt=this.lastSeen;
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
      if(this.recovery && (now-this.recovery.last>MAX_GAP ||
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
    return {phase:"locked",person};
  }
}

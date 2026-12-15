export const chapters = ["골리앗과 말씀 대결", "사울의 창 피하기", "언약궤 축제의 춤"];
export const questions = [
  {verse:43, who:"골리앗", line:"네가 나를 □로 여기고", answers:["개","사자"], correct:0},
  {verse:44, who:"골리앗", line:"공중의 □들과 들짐승들에게 주리라", answers:["별","새"], correct:1},
  {verse:45, who:"다윗", line:"나는 □의 여호와의 이름", answers:["만군","만민"], correct:0},
  {verse:46, who:"다윗", line:"너를 내 □에 넘기시리니", answers:["발","손"], correct:1},
  {verse:47, who:"다윗", line:"전쟁은 □께 속한 것인즉", answers:["여호와","사울"], correct:0}
];
export const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
export const point = (x,y) => ({x,y});
export const mix = (a,b,t) => point(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
export const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const chain = [[5,6],[5,7],[7,9],[6,8],[8,10],[5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16]];
export function shapes(j) {
  const neck=mix(j[5],j[6],.5), hip=mix(j[11],j[12],.5);
  return [[j[0],j[0],27],[neck,hip,23],...chain.map(([a,b],i)=>[j[a],j[b],i<1?11:i<5?8:10])];
}
function near(p,a,b) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const t=clamp(((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);
  return distance(p,mix(a,b,t));
}
function cross(a,b,c){return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);}
function touch(a,b,c,d,r) {
  if(cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0) return true;
  return Math.min(near(a,c,d),near(b,c,d),near(c,a,b),near(d,a,b))<=r;
}
export function spearAt(s) {
  const origin=point(640,99), end=point(s.x,169);
  if(s.age<1) return null;
  const t=s.age-1;
  const tip=t<1.6 ? mix(origin,end,t/1.6) : point(s.x,169+(t-1.6)*225);
  const dx=t<1.6?end.x-origin.x:0,dy=t<1.6?end.y-origin.y:1,mag=Math.hypot(dx,dy)||1;
  return {tip, tail:point(tip.x-34*dx/mag,tip.y-34*dy/mag)};
}
export function giftAt(g) {
  const t=clamp(g.age/1.65,0,1),p=mix(point(904,95),point(g.x,347),t);
  p.y-=Math.sin(t*Math.PI)*75;
  if(t===1)p.y+=Math.sin(g.age*3)*7;
  return p;
}
export class Journey {
  constructor(){this.begin();}
  begin(){this.stage=0;this.status="play";this.life=3;this.score=0;this.index=0;this.beats=0;this.events=[];this.enter(0);}
  enter(stage){
    this.stage=stage;this.status="play";this.elapsed=0;this.feedback=null;this.feedbackTime=0;this.questionTime=0;
    this.hold=0;this.hand=-1;this.release=true;this.neutralTime=0;this.spear=null;this.gift=null;
    this.nextSpear=1.2;this.giftIndex=0;this.invul=0;this.lastSide=0;this.lastBeat=-1;this.beats=0;this.reason="";
  }
  end(reason){this.status="fail";this.reason=reason;this.events.push("fail");}
  answer(side){
    const q=questions[this.index],ok=q.correct===side;
    if(ok)this.score++;else this.life--;
    this.feedback={ok,side};this.feedbackTime=1.45;this.hold=0;this.hand=-1;
    this.events.push(ok?"yes":"no");
  }
  tick(dt,input,rig){
    if(this.status!=="play")return;
    this.elapsed+=dt;
    if(this.stage===0)this.quiz(dt,input);
    else if(this.stage===1)this.dodge(dt,rig);
    else this.dance(input);
  }
  quiz(dt,input){
    if(this.feedback){
      this.feedbackTime-=dt;
      if(this.feedbackTime>0)return;
      if(this.life<=0){this.end("세 번째 오답이에요.");return;}
      if(this.index===4){this.status="between";return;}
      this.index++;this.feedback=null;this.questionTime=0;this.release=true;this.neutralTime=0;
    }
    this.questionTime+=dt;
    if(input.hand===-1){
      this.neutralTime+=dt;
      if(this.neutralTime>=.16)this.release=false;
    } else this.neutralTime=0;
    if(!this.release && (input.hand===0 || input.hand===1)){
      if(input.hand!==this.hand)this.hold=0;
      this.hand=input.hand;this.hold+=dt;
      if(this.hold>=.60){this.answer(this.hand);return;}
    } else {this.hold=0;this.hand=-1;}
    if(this.questionTime>=12)this.answer(-1);
  }
  dodge(dt,j){
    const prev=this.spear && spearAt(this.spear);
    this.invul=Math.max(0,this.invul-dt);
    if(!this.spear && this.elapsed>=this.nextSpear){
      let x=clamp((j[11].x+j[12].x)/2,105,1175);
      if(this.gift && Math.abs(x-this.gift.x)<108)x=clamp(this.gift.x+(x>640?-140:140),100,1180);
      this.spear={x,age:0,hit:false};
    }
    if(this.spear){
      const s=this.spear;s.age+=dt;
      const seg=spearAt(s);
      if(seg && s.age>=2.6 && !s.hit && this.invul===0){
        const body=shapes(j);
        if(body.some(([a,b,r])=>touch(seg.tail,seg.tip,a,b,r+3) || (prev && touch(prev.tip,seg.tip,a,b,r+3)))){
          s.hit=true;this.life--;this.invul=1;this.events.push("hit");
          if(this.life===0){this.end("하트가 모두 소진됐어요.");return;}
        }
      }
      if(s.age>=4.56){this.spear=null;this.nextSpear=this.elapsed+.38;}
    }
    if(this.giftIndex<2 && this.elapsed>=[8,20][this.giftIndex]){
      this.giftIndex++;
      const center=(j[11].x+j[12].x)/2,avoid=this.spear?.x??center;
      const options=[clamp(center-123,105,1175),clamp(center+123,105,1175)];
      const x=options.sort((a,b)=>Math.abs(b-avoid)-Math.abs(a-avoid))[0];
      this.gift={x,age:0};
    }
    if(this.gift){
      const g=this.gift;g.age+=dt;const p=giftAt(g);
      if([j[9],j[10]].some(w=>distance(w,p)<35)){
        this.life=Math.min(3,this.life+1);this.gift=null;this.events.push("gift");
      } else if(g.age>=4.75)this.gift=null;
    }
    if(this.elapsed>=30){this.status="between";this.events.push("pass");}
  }
  dance(input){
    const side=input.dance;
    if(side && side!==this.lastSide && this.elapsed-this.lastBeat>=.35){
      this.lastSide=side;this.lastBeat=this.elapsed;this.beats++;this.events.push("beat");
      if(this.beats===8){this.status="win";this.events.push("win");return;}
    }
    if(this.elapsed>=30)this.end("축제의 여덟 박을 다시 이어 보세요.");
  }
}


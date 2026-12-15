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
// Each wave snapshots its speed. Already visible warnings never change their timing.
export const waves=[
  {starts:[1,5.6],warning:1,flight:1.55,speed:230,label:"첫 물결"},
  {starts:[10,13.4,16.8],warning:.85,flight:1.05,speed:315,label:"두 번째 물결"},
  {starts:[20,22.1,24.2,26.3,28.4],warning:.7,flight:.60,speed:485,label:"마지막 물결"}
];
export function phaseAt(seconds){return seconds<10?0:seconds<20?1:2;}
export function spearAt(s) {
  const {warning,flight,speed}=waves[s.phase];
  const origin=point(640,99),end=point(s.x,169);
  const t=s.age-warning;
  if(t<0)return null;
  const falling=t>=flight;
  const tip=falling?point(s.x,169+(t-flight)*speed):mix(origin,end,t/flight);
  const dx=falling?0:end.x-origin.x,dy=falling?1:end.y-origin.y;
  const length=Math.hypot(dx,dy)||1;
  return {tip,tail:point(tip.x-34*dx/length,tip.y-34*dy/length),falling};
}
const waveTimes=waves.flatMap((wave,phase)=>wave.starts.map((time,index)=>({
  time,phase,pair:phase===2 && index%2===1
})));
const between=(a,b)=>Math.abs(a-b);
function targets(center,gift,wave){
  const clear=x=>!gift || between(gift.x,x)>108;
  const main=clear(center)?center:gift.x+(gift.x>640?-135:135);
  const positions=[main];
  if(wave.pair){
    // Leave room on either side of the player and a clear path to Jonathan's gift.
    const sign=main>640?-1:1;
    const second=[main+sign*275,main-sign*275,main+sign*395]
      .find(x=>x>100 && x<1180 && clear(x));
    if(second!==undefined)positions.push(second);
  }
  return positions;
}
export const dances={
  hip:{name:"골반 톡톡",hint:"두 발을 붙이고 골반을 옆으로 톡 밀어요."},
  knee:{name:"무릎 들기",hint:"한쪽 무릎을 살짝 들어 올려요."},
  step:{name:"사이드 스텝",hint:"한 발을 옆으로 내밀고 반대쪽 발은 제자리에 둬요."},
  reach:{name:"디스코 포즈",hint:"한 손을 대각선 위로 뻗고 엉덩이는 반대쪽으로 빼요."},
  lean:{name:"어깨 그루브",hint:"상체를 살짝 기울이며 어깨를 낮춰요."},
  wing:{name:"팔꿈치 들기",hint:"한쪽 팔꿈치를 어깨 높이로 올려요."},
  sweep:{name:"두 손 물결",hint:"두 손을 모아 같은 쪽으로 흔들어요."}
};
const routine=["hip","knee","step","reach"];
const seatedRoutine=["lean","wing","sweep","reach"];
export function danceCue(beats,seated=false){
  const index=clamp(beats,0,7);
  const move=(seated?seatedRoutine:routine)[Math.floor(index/2)];
  const side=index%2?1:-1;
  return {move,side,...dances[move],direction:side<0?"왼쪽":"오른쪽"};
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
    this.hold=0;this.hand=-1;this.release=true;this.neutralTime=0;this.spears=[];this.gift=null;
    this.waveIndex=0;this.giftIndex=0;this.invul=0;this.lastBeat=-1;this.beats=0;this.reason="";
    this.beatHold=0;this.cueStarted=0;this.beatFrame=null;this.pulse=-1;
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
    else this.dance(dt,input);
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
    this.invul=Math.max(0,this.invul-dt);
    const center=clamp((j[11].x+j[12].x)/2,105,1175);
    if(this.giftIndex<2 && this.elapsed>=[8,20][this.giftIndex]){
      this.giftIndex++;
      const options=[clamp(center-123,105,1175),clamp(center+123,105,1175)];
      const space=x=>Math.min(between(x,center),...this.spears.map(s=>between(x,s.x)));
      const x=options.sort((a,b)=>space(b)-space(a))[0];
      this.gift={x,age:0};
    }
    const wave=waveTimes[this.waveIndex];
    if(wave && this.elapsed>=wave.time){
      for(const x of targets(center,this.gift,wave)){
        this.spears.push({x,age:0,phase:wave.phase,hit:false});
      }
      this.waveIndex++;
      this.events.push("warning");
    }
    const body=shapes(j);
    for(const spear of this.spears){
      const prev=spearAt(spear);
      spear.age+=dt;
      const seg=spearAt(spear);
      if(!seg?.falling || spear.hit || this.invul>0)continue;
      const hit=body.some(([a,b,r])=>touch(seg.tail,seg.tip,a,b,r+3) ||
        (prev?.falling && touch(prev.tip,seg.tip,a,b,r+3)));
      if(hit){
        spear.hit=true;
        this.life--;
        this.invul=1;
        this.events.push("hit");
        if(this.life===0){this.end("하트가 모두 소진됐어요.");return;}
      }
    }
    this.spears=this.spears.filter(s=>(spearAt(s)?.tip.y??0)<585);
    if(this.gift){
      const g=this.gift;
      g.age+=dt;
      const p=giftAt(g);
      if([j[9],j[10]].some(w=>distance(w,p)<35)){
        this.life=Math.min(3,this.life+1);
        this.gift=null;
        this.events.push("gift");
      }else if(g.age>=4.75)this.gift=null;
    }
    if(this.elapsed>=30){this.status="between";this.events.push("pass");}
  }
  dance(dt,input){
    const pulse=Math.floor(this.elapsed/.5);
    if(pulse!==this.pulse){
      this.pulse=pulse;
      this.events.push("rhythm");
    }
    const cue=danceCue(this.beats,input.seated);
    const side=input.moves ? input.moves[cue.move] : input.dance;
    if(side!==cue.side || this.elapsed-this.lastBeat<.36){
      this.beatHold=0;
      this.beatFrame=null;
    }else{
      this.beatHold+=dt;
      this.beatFrame??=input.frame;
      const fresh=!input.moves || input.frame!==this.beatFrame;
      if(this.beatHold>=.14 && fresh){
        this.lastBeat=this.elapsed;
        this.cueStarted=this.elapsed;
        this.beats++;
        this.beatHold=0;
        this.beatFrame=null;
        this.events.push("beat");
        if(this.beats===8){this.status="win";this.events.push("win");return;}
      }
    }
    if(this.elapsed>=30)this.end("축제의 여덟 박을 다시 이어 보세요.");
  }
}

export const chapters = ["골리앗과 말씀 대결", "사울의 창 피하기", "언약궤 축제의 춤"];
export const questions = [
  {reference:"사무엘상 17장 43절", who:"골리앗", line:"네가 나를 □로 여기고", answers:["개","사자"], correct:0},
  {reference:"사무엘상 17장 44절", who:"골리앗", line:"공중의 □들과 들짐승들에게 주리라", answers:["별","새"], correct:1},
  {reference:"사무엘상 17장 45절", who:"다윗", line:"나는 □의 여호와의 이름", answers:["만군","만민"], correct:0},
  {reference:"사무엘상 17장 46절", who:"다윗", line:"너를 내 □에 넘기시리니", answers:["발","손"], correct:1},
  {reference:"사무엘상 17장 47절", who:"다윗", line:"전쟁은 □께 속한 것인즉", answers:["여호와","사울"], correct:0}
];
export const lineLimits=[36,60,90,120];
export const quizLimits={reference:22,who:10,line:lineLimits.at(-1),answer:6,blanks:6};
export function validateQuiz(items,limit=quizLimits.line){
  if(!lineLimits.includes(limit))throw Error("문제 최대 길이를 선택하세요.");
  if(!Array.isArray(items) || items.length!==questions.length)throw Error("문제는 5개가 필요합니다.");
  return Array.from(items,(q,i)=>{
    const invalid=msg=>{throw Error((i+1)+"번 · "+msg);};
    const field=(value,key,label)=>{
      const clean=typeof value==="string"?value.normalize("NFC").trim():"";
      if(!clean || clean.length>quizLimits[key] || /[\u0000-\u001f\u007f]/.test(clean))
        invalid(label+" 항목에 1~"+quizLimits[key]+"자를 입력하세요.");
      return clean;
    };
    const reference=field(q?.reference,"reference","출처"),who=field(q.who,"who","말한 사람");
    const line=field(typeof q.line==="string"?q.line.replace(/\r?\n/g," "):q.line,"line","문제");
    if(line.length>limit)invalid("문장이 "+limit+"자를 넘습니다. 최대 길이를 늘리거나 문장을 줄여 주세요.");
    const blanks=line.split("□").length-1;
    if(!blanks || blanks>quizLimits.blanks || !line.replaceAll("□","").trim())
      invalid("문장 안에 같은 답을 넣을 빈칸 □를 1~"+quizLimits.blanks+"개 넣으세요.");
    if(!Array.isArray(q.answers) || q.answers.length!==2 || ![0,1].includes(q.correct))
      invalid("두 보기와 정답 한 쪽을 선택하세요.");
    const answers=Array.from(q.answers,v=>field(v,"answer","보기"));
    if(answers[0]===answers[1] || answers.some(a=>a.includes("□")))invalid("빈칸 없이 다른 보기 두 개를 입력하세요.");
    return {reference,who,line,answers,correct:q.correct};
  });
}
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
  {starts:[20,22.15,25,27.15],warning:.7,flight:.60,speed:485,label:"마지막 물결"}
];
export function phaseAt(seconds){return seconds<10?0:seconds<20?1:2;}
// Paired lanes need more time to choose a safe side. The next warning waits
// until both tails have cleared the play area, even in the last ten seconds.
const paired={warning:1,flight:.75,speed:380};
export function spearTiming(s){return s.pair?paired:waves[s.phase];}
export function spearAt(s) {
  const {warning,flight,speed}=spearTiming(s);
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
// The eight counts follow the reference from the player's mirrored view.
// Both modes use the same readable hand shapes. Keys alternate independently.
export const dances={
  helloL:{name:"왼손 인사",hint:"왼손을 귀 옆에 들고 오른손은 가슴에 대요.",hand:-1},
  helloR:{name:"오른손 인사",hint:"오른손을 귀 옆에 들고 왼손은 가슴에 대요.",hand:1},
  sparkle:{name:"두 손 반짝",hint:"두 손을 양 볼 옆에 펼쳐요. 팔꿈치는 아래로!",hand:0},
  open:{name:"두 팔 활짝",fullFrame:true,hint:"양팔을 어깨 높이로 넓게 벌려요.",hand:0},
  sky:{name:"하늘로 V",fullFrame:true,hint:"양손을 머리 위로 높이 올려 크게 V를 만들어요.",hand:0},
  gather:{name:"가슴에 모아",hint:"두 손을 가슴 앞에 가까이 모아요. 손이 겹치지 않아도 돼요.",hand:0}
};
const routine=["helloL","sparkle","helloR","sparkle","open","sky","gather","sparkle"];
export function danceCue(beats){
  const index=clamp(beats,0,7),move=routine[index];
  return {move,side:index%2?1:-1,count:index+1,...dances[move]};
}

export function giftAt(g) {
  const t=clamp(g.age/1.65,0,1),p=mix(point(904,95),point(g.x,347),t);
  p.y-=Math.sin(t*Math.PI)*75;
  if(t===1)p.y+=Math.sin(g.age*3)*7;
  return p;
}
export class Journey {
  constructor(){this.begin();}
  begin(quiz=questions){
    this.questions=validateQuiz(quiz);
    this.life=3;this.score=0;this.index=0;this.enter(0);
  }
  enter(stage){
    this.practice=stage===0?"lower":null;
    this.events=[];
    this.stage=stage;this.status="play";this.elapsed=0;this.feedback=null;this.feedbackTime=0;this.questionTime=0;
    this.hold=0;this.hand=-1;this.handFrame=null;this.release=true;this.neutralTime=0;this.signalGap=0;this.spears=[];this.gift=null;
    this.waveIndex=0;this.giftIndex=0;this.invul=0;this.lastBeat=-1;this.beats=0;this.reason="";
    this.beatHold=0;this.cueStarted=0;this.beatFrame=null;this.pulse=-1;
  }
  retry(){
    if(this.stage===0){this.begin(this.questions);return;}
    if(this.stage===1)this.life=3;
    this.enter(this.stage);
  }
  clearGesture(){
    this.hold=0;this.hand=-1;this.handFrame=null;this.neutralTime=0;
  }
  resetInput(){
    this.clearGesture();
    this.beatHold=0;this.beatFrame=null;
    this.release=true;this.signalGap=0;
  }
  skipPractice(){
    if(!this.practice || this.status!=="play")return;
    this.practice=null;
    this.resetInput();
  }
  end(reason){this.status="fail";this.reason=reason;this.events.push("fail");}
  answer(side){
    const q=this.questions[this.index],ok=q.correct===side;
    if(ok)this.score++;else this.life--;
    this.feedback={ok,side};this.feedbackTime=1.45;this.hold=0;this.hand=-1;this.handFrame=null;
    this.events.push(ok?"yes":"no");
  }
  tick(dt,input,rig){
    if(this.status!=="play")return;
    if(!this.practice)this.elapsed+=dt;
    if(this.stage===0)this.quiz(dt,input);
    else if(this.stage===1)this.dodge(dt,rig,input.partial);
    else this.dance(dt,input);
  }
  quiz(dt,input){
    if(this.feedback){
      this.feedbackTime-=dt;
      if(this.feedbackTime>0)return;
      if(this.life<=0){this.end("세 번째 오답이에요.");return;}
      if(this.index===this.questions.length-1){this.status="between";return;}
      this.index++;this.feedback=null;this.questionTime=0;this.release=true;this.neutralTime=0;
    }
    if(input.hand===null){
      this.signalGap+=dt;
      if(this.signalGap>=.75)this.clearGesture();
      return;
    }
    this.signalGap=0;
    // Never carry the calibration pose, a practice choice or a held key into a timed answer.
    if(this.release){
      this.neutralTime=input.hand===-1 && input.lowered!==false?this.neutralTime+dt:0;
      if(this.neutralTime>=.16){
        this.release=false;
        if(this.practice==="lower")this.practice="choose";
        else if(this.practice==="release")this.practice=null;
      }
      return;
    }
    if(!this.practice && !input.reading)this.questionTime+=dt;
    if(input.hand===0 || input.hand===1){
      if(input.hand!==this.hand){this.hold=0;this.handFrame=input.frame;}
      this.hand=input.hand;this.hold+=dt;
      if(this.hold>=.60 && (input.frame==null || this.handFrame!==input.frame)){
        if(this.practice){
          this.practice="release";this.resetInput();this.events.push("practice");
        }else this.answer(this.hand);
        return;
      }
    } else {this.hold=0;this.hand=-1;this.handFrame=null;}
    if(this.questionTime>=12)this.answer(-1);
  }
  dodge(dt,j,partial=false){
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
      const lanes=targets(center,this.gift,wave);
      for(const x of lanes){
        this.spears.push({x,age:0,phase:wave.phase,pair:lanes.length===2,hit:false});
      }
      this.waveIndex++;
      this.events.push("warning");
    }
    const body=shapes(j);
    let thrown=false;
    for(const spear of this.spears){
      const prev=spearAt(spear);
      spear.age+=dt;
      const seg=spearAt(spear);
      if(!prev && seg && !thrown){thrown=true;this.events.push("throw");}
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
      if(!partial && [j[9],j[10]].some(w=>distance(w,p)<35)){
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
    const cue=danceCue(this.beats);
    const camera="gesture" in input;
    const matches=camera?input.gesture===cue.move:input.dance===cue.side;
    if(!matches || input.partial || this.elapsed-this.lastBeat<.36){
      this.beatHold=0;
      this.beatFrame=null;
    }else{
      this.beatHold+=dt;
      this.beatFrame??=input.frame;
      const fresh=!camera || (input.frame!=null && input.frame!==this.beatFrame);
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

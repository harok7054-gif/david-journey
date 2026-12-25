import test from "node:test";
import assert from "node:assert/strict";
import {Journey,danceCue,giftAt,spearAt,spearTiming,waves,questions,validateQuiz} from "../engine.js";
import {rig,danceRig} from "../character.js";
import {valid,actions,baseline,rightRaised,unpack,PoseMotion} from "../pose.js";
import {PlayerLock} from "../tracking.js";

function person(x=.35,hand=-1,color=.2){
  const body=[[0,.18],[0,.2],[0,.2],[0,.2],[0,.2],[-.07,.34],[.07,.34],
    [-.1,.48],[.1,.48],[-.11,.61],[.11,.61],[-.04,.6],[.04,.6],
    [-.05,.76],[.05,.76],[-.07,.91],[.07,.91]];
  const j=body.map(([dx,y])=>({x:x+dx,y,c:.95}));
  if(hand===0 || hand===2)j[9].y=.12;
  if(hand===1 || hand===2)j[10].y=.12;
  return {j,center:{x,y:.6},colors:Array(15).fill(color)};
}
function enrolled(){
  const tracker=new PlayerLock();
  for(let t=0;t<=3000;t+=100)tracker.update([person(.35,1),person(.50,-1,.85)],t);
  assert.equal(tracker.locked,true);
  return tracker;
}
function tick(g,seconds,input={hand:-1},j=rig(1,0,null)){
  for(let n=0;n<Math.round(seconds*60);n++)g.tick(1/60,input,j);
}
function practice(g){
  tick(g,.2);tick(g,.65,{hand:0});tick(g,.2);
  assert.equal(g.practice,null);
}

test("Practice never spends time or a heart and needs neutral, one deliberate choice and release",()=>{
  const g=new Journey();
  tick(g,20,{hand:1});assert.equal(g.practice,"lower");
  const {j}=person();j[10].y=j[6].y;
  tick(g,2,actions(j,baseline(j),false));assert.equal(g.practice,"lower");
  tick(g,15);assert.equal(g.practice,"choose");
  tick(g,14,{hand:2});
  for(let i=0;i<30;i++)tick(g,.5,{hand:i%2});
  assert.equal(g.practice,"choose");
  tick(g,16,{hand:0});assert.equal(g.practice,"release");
  assert.deepEqual([g.life,g.index,g.score,g.elapsed,g.questionTime,g.feedback],[3,0,0,0,0,null]);
  tick(g,.2);assert.equal(g.practice,null);
  tick(g,11.8);assert.equal(g.life,3);
  tick(g,.3);assert.equal(g.life,2);
  assert.deepEqual(g.feedback,{ok:false,side:-1});
});

test("Resetting input discards a partial gesture without resetting the quiz clock or reusing a raised hand",()=>{
  const g=new Journey();practice(g);
  tick(g,4);tick(g,.5,{hand:0});
  const time=g.questionTime;
  g.resetInput();tick(g,15,{hand:1});
  assert.equal(g.questionTime,time);assert.equal(g.feedback,null);
  tick(g,.2);tick(g,.61,{hand:0});
  assert.equal(g.score,1);
  tick(g,15,{hand:0});
  assert.deepEqual([g.index,g.questionTime,g.life],[1,0,3]);
});

test("Only compatible five-question sets are accepted and each run owns a snapshot",()=>{
  for(const bad of [null,{},[],questions.slice(1),[...questions,questions[0]],Array(5)])
    assert.throws(()=>validateQuiz(bad));
  for(const patch of [{line:"없음"},{line:"□ □"},{line:"여기"+"□".repeat(7)},{reference:" "},{who:" "},{answers:["하나"]},
    {answers:["같은"," 같은 "]},{correct:2},{correct:"0"},{answers:["가".repeat(7),"나"]},{line:"□"+"가".repeat(120)}]){
    const items=structuredClone(questions);Object.assign(items[1],patch);
    assert.throws(()=>validateQuiz(items),/2번/);
  }
  const quiz=structuredClone(questions);
  quiz[0]={reference:"  연습  ",who:"진행자",line:"새로운 □",answers:["보기","문제"],correct:1};
  const g=new Journey();g.begin(quiz);practice(g);
  quiz[0].correct=0;quiz[0].answers[1]="변경";
  tick(g,.65,{hand:1});
  assert.equal(g.score,1);assert.equal(g.questions[0].reference,"연습");
  assert.equal(g.questions[0].answers[1],"문제");
  g.retry();assert.equal(g.questions[0].correct,1);assert.equal(g.practice,"lower");
  g.begin();assert.deepEqual(g.questions,questions);
});

test("Shared blanks use one answer, one score and at most one penalty under a saved length limit",()=>{
  const set=structuredClone(questions);
  for(const n of [36,60,90,120]){
    set[0].line=("가".repeat(n/6-1)+"□").repeat(6);
    assert.equal(validateQuiz(set,n)[0].line.length,n);
    set[0].line+="나";
    assert.throws(()=>validateQuiz(set,n),/1번/);
  }
  set[0].line="□께서 지켜 주셨고\n□의 이름으로 나아갔다.";
  assert.equal(validateQuiz(set)[0].line,"□께서 지켜 주셨고 □의 이름으로 나아갔다.");
  assert.throws(()=>validateQuiz(set,125));
  set[0].answers=["하나님","다윗"];
  for(const hand of [0,1]){
    const g=new Journey();g.begin(set);practice(g);
    tick(g,.7,{hand});tick(g,2);
    assert.deepEqual([g.index,g.score,g.life],[1,1-hand,3-hand]);
  }
});

test("Stage retries clear hazards and beats without losing completed stages, new participant starts clean",()=>{
  const g=new Journey();g.score=4;g.index=4;g.life=1;g.enter(1);
  tick(g,12);assert.equal(g.status,"fail");
  g.retry();
  assert.deepEqual([g.stage,g.elapsed,g.life,g.score,g.waveIndex,g.spears.length,g.gift,g.events.length],[1,0,3,4,0,0,null,0]);
  g.life=2;g.enter(2);
  tick(g,.25,{dance:-1});tick(g,31);
  assert.equal(g.status,"fail");g.retry();
  assert.deepEqual([g.stage,g.beats,g.life,g.score,g.elapsed,g.beatHold,g.pulse],[2,0,2,4,0,0,-1]);
  g.begin();assert.deepEqual([g.stage,g.score,g.life,g.index,g.beats,g.practice],[0,0,3,0,0,"lower"]);
});

test("Right hand alone selects the off-centre volunteer, never the crowd by default",()=>{
  const t=new PlayerLock();
  for(const hand of [-1,0,2])assert.equal(t.update([person(.4,hand)],0).phase,"search");
  assert.equal(t.update([person(.4,1),person(.7,1)],100).phase,"multiple");
  for(let ms=200;ms<3200;ms+=100)assert.equal(t.update([person(.5),person(.8,1)],ms).phase,"holding");
  const locked=t.update([person(.5),person(.8,1)],3200);
  assert.equal(locked.person.center.x,.8);
  assert.equal(locked.phase,"locked");
  const raw=person(.4,1).j.map(p=>[(1-p.x)*640,80+p.y*480,p.c]);
  assert.equal(rightRaised(unpack({joints:raw,h:400},{px:0,py:80,w:640,h:480}).j),true);
});

test("Interrupted frames, hand changes and a substitute never share the three seconds",()=>{
  const t=new PlayerLock();
  for(let ms=0;ms<2400;ms+=100)t.update([person(.4,1)],ms);
  assert.equal(t.update([person(.4,1)],3120).progress,0);
  assert.equal(t.update([person(.4,0)],3220).progress,0);
  t.update([person(.4,1)],3320);
  assert.equal(t.update([person(.4,1,.84)],3420).progress,0);
  assert.equal(t.update([person(.7,1,.84)],3520).progress,0);
});

test("Track the same person across changes of order, crossings, disappearance and re-entry",()=>{
  const t=enrolled();
  for(let n=1;n<=6;n++){
    const me=person(.35+n*.035,0);
    const crowd=person(.56-n*.035,1,.87);
    const r=t.update(n%2?[crowd,me]:[me,crowd],3000+100*n);
    assert.equal(r.person,me);
  }
  const stranger=person(.56,1,.85);
  for(let m=3700;m<=5400;m+=100)assert.notEqual(t.update([stranger],m).phase,"locked");
  assert.equal(t.update([person(.56)],5500).phase,"confirm");
  for(let m=5600;m<=6500;m+=100)t.update([person(.56,1)],m);
  assert.equal(t.update([person(.56)],6600).phase,"locked");
  assert.equal(t.update([person(.56),person(.565)],6700).phase,"confirm");
});

test("At most two weak secondary joints, seated fallback and sensitivity",()=>{
  const {j}=person();
  const base=baseline(j);
  j[7].c=.4;j[15].c=.36;
  assert(valid(j,false));assert(!valid(j,false,true));
  j[16].c=.42;assert(!valid(j,false));assert(valid(j,true));
  j[10].c=.49;assert(!valid(j,true));
  const a=actions(person(.42).j,base,false);
  assert(Math.abs(a.move-.328)<.001);
});

test("Five questions, no double answers, three hearts and a timed pass",()=>{
  const g=new Journey();
  tick(g,.8,{hand:1});assert.equal(g.feedback,null);
  practice(g);
  for(let n=0;n<5;n++){
    tick(g,.25);tick(g,.72,{hand:n<2?1-questions[n].correct:questions[n].correct});tick(g,1.55);
  }
  assert.equal(g.score,3);assert.equal(g.life,1);assert.equal(g.status,"between");
  g.begin();practice(g);tick(g,44);assert.equal(g.status,"fail");
});

test("Increasing wave count and speed, paired lanes with an available escape, 30s finish",()=>{
  const g=new Journey();
  g.enter(1);
  let last=0,move=0;
  const counts=[0,0,0],starts=[0,0,0];
  for(let n=0;n<1810 && g.status==="play";n++){
    g.tick(1/60,{},rig(1,move,null));
    if(g.waveIndex!==last){
      last=g.waveIndex;
      const current=g.spears.filter(s=>s.age<.02);
      starts[current[0].phase]++;
      counts[current[0].phase]+=current.length;
      for(const s of current)if(g.gift)assert(Math.abs(g.gift.x-s.x)>108);
      move=last%2?-.18:.18;
    }
  }
  assert.deepEqual(starts,[2,3,4]);assert.deepEqual(counts,[2,3,6]);
  assert.equal(g.status,"between");assert.equal(g.giftIndex,2);
  for(let n=1;n<3;n++){
    assert(waves[n].speed>waves[n-1].speed);
    assert(waves[n].flight<waves[n-1].flight);
  }
  for(const [phase,w] of waves.entries()){
    assert.equal(spearAt({phase,x:640,age:w.warning-.01}),null);
    assert(!spearAt({phase,x:640,age:w.warning+w.flight-.01}).falling);
  }
});

test("One hit per projectile, shared invulnerability, gifts cap at three",()=>{
  const g=new Journey();g.enter(1);g.waveIndex=10;
  g.spears=[0,1].map(()=>({x:640,phase:2,age:1.29,hit:false}));
  tick(g,1.1);assert.equal(g.life,2);
  const j=rig(1,0,null);
  for(let n=0;n<2;n++){
    g.gift={x:440,age:2};
    j[10]=giftAt(g.gift);tick(g,.05,{},j);assert.equal(g.life,3);
  }
  g.enter(1);tick(g,22);assert.equal(g.status,"fail");
});

test("Eight mirrored gestures score in order with or without lower-body joints",()=>{
  const base=baseline(person().j);
  for(const seated of [false,true]){
    const g=new Journey();g.enter(2);
    const routine=["helloL","sparkle","helloR","sparkle","open","sky","gather","sparkle"];
    tick(g,1,{gesture:"helloR",seated,frame:0});assert.equal(g.beats,0);
    for(let n=0;n<8;n++){
      const {j}=person(),{side,move}=danceCue(n);
      assert.equal(move,routine[n]);
      assert.equal(!!danceCue(n).fullFrame,n===4 || n===5);
      if(seated)j.length=13;
      const hands={helloL:[-.112,.22,.03,.405],helloR:[-.03,.405,.112,.22],
        open:[-.19,.348,.19,.348],sky:[-.15,.13,.15,.13],
        sparkle:[-.095,.275,.095,.275],gather:[-.02,.405,.02,.405]};
      const [lx,ly,rx,ry]=hands[move];
      j[9]={x:.35+lx,y:ly,c:.95};j[10]={x:.35+rx,y:ry,c:.95};
      if(move==="sky")j[7].y=j[8].y=.27;
      const input=actions(j,base,seated);
      assert.equal(input.gesture,move);
      const signal=j.slice();signal[9]={...j[9],c:.3};
      assert.equal(actions(j,base,seated,signal).gesture,null);
      const demo=danceRig(move,side,1,867,seated);
      for(const v of demo.filter(Boolean))assert(Number.isFinite(v.x+v.y) && v.y>0 && v.y<540);
      for(let frame=0;frame<9;frame++)tick(g,.1,{...input,seated,frame});
      assert.equal(g.beats,n+1);
    }
    assert.equal(g.status,"win");
  }
});

test("Held wrong direction and a stale webcam sample cannot finish the dance",()=>{
  const g=new Journey();g.enter(2);
  tick(g,2,{gesture:"helloL",frame:1});assert.equal(g.beats,0);
  tick(g,2,{dance:1});assert.equal(g.beats,0);
  tick(g,17);assert.equal(g.status,"play");tick(g,9.1);assert.equal(g.status,"fail");
  g.enter(2);
  for(let i=0;i<8;i++)tick(g,.62,{dance:i%2?1:-1});
  assert.equal(g.status,"win");
});

test("A known neighbour in matching clothes cannot take over, even after raising a hand",()=>{
  const t=new PlayerLock();
  const me=person(.42,1),neighbour=person(.49);
  for(let ms=0;ms<=3000;ms+=100)t.update([neighbour,me],ms);
  assert.equal(t.update([neighbour],3100).phase,"confirm");
  for(let ms=3200;ms<5600;ms+=100)assert.notEqual(t.update([person(.49,1)],ms).phase,"locked");
  for(let ms=5600;ms<=6600;ms+=100)t.update([me,neighbour],ms);
  assert.equal(t.update([person(.42),neighbour],6700).phase,"locked");
});

test("A single weak leg frame does not erase a raised hand or complete selection early",()=>{
  const t=new PlayerLock();
  for(let ms=0;ms<=2900;ms+=100)t.update([person(.42,1)],ms);
  const partial=person(.42,1);partial.j[15].c=.2;
  assert.equal(t.update([partial],3000).phase,"holding");
  assert.equal(t.update([person(.42,1)],3100).phase,"locked");
});

test("A front-facing knee lift also raises the visible sandal on the player",()=>{
  const {j}=person();
  const idle=rig(2,0,j,1.5);
  j[13].y-=.12;j[15].y-=.12;
  const lift=rig(2,0,j,1.5);
  assert(lift[15].y<idle[15].y-25);
  assert.equal(lift[16].y,idle[16].y);
});

test("At each new warning the previous wave has cleared both feet, even in the final rush",()=>{
  const g=new Journey();
  g.enter(1);
  for(let step=0;step<1801;step++){
    const before=g.waveIndex;
    g.tick(1/60,{},rig(1,step%2?.6:-.6,null));
    if(g.waveIndex!==before){
      for(const previous of g.spears.filter(s=>s.age>.02)){
        const segment=spearAt(previous);
        assert(segment.falling && segment.tail.y>510,
          "old hazard intersects the new escape path at "+g.elapsed);
      }
    }
    g.life=3;
  }
  assert.equal(g.waveIndex,9);
});

test("A slower steady camera can select the player and keep sending game poses",()=>{
  const t=new PlayerLock();
  for(const ms of [0,620,1320,1960,2590]){
    assert.equal(t.update([person(.42,1)],ms).phase,"holding");
  }
  assert.equal(t.update([person(.42,1)],3220).phase,"locked");
  assert.equal(t.update([person(.42)],3910).phase,"locked");
  assert(t.frameWindow>690);
});

test("One uncertain wrist keeps the selection display still, until a usable pose confirms it",()=>{
  const t=new PlayerLock();
  for(const ms of [0,600,1200,1800,2400])t.update([person(.42,1)],ms);
  const weak=person(.42,1);weak.j[10].c=.44;
  const gap=t.update([weak],3000);
  assert.equal(gap.phase,"holding");
  assert.equal(gap.progress,.8);
  assert.equal(t.update([person(.42,1)],3600).phase,"locked");
});

test("A clearer lowered hand or competing volunteer still resets selection",()=>{
  const t=new PlayerLock();
  for(const ms of [0,600,1200,1800,2400])t.update([person(.42,1)],ms);
  assert.equal(t.update([person(.42)],3000).phase,"search");
  assert.equal(t.update([person(.42,1)],3600).progress,0);
  assert.equal(t.update([person(.42,1),person(.7,1)],4200).phase,"multiple");
});

test("Two consecutive unusable frames cannot complete selection",()=>{
  const t=new PlayerLock();
  for(const ms of [0,600,1200,1800,2400])t.update([person(.42,1)],ms);
  const weak=person(.42,1);weak.j[10].c=.44;
  assert.equal(t.update([weak],3000).phase,"holding");
  assert.equal(t.update([weak],3600).phase,"search");
  assert.equal(t.update([person(.42,1)],4200).progress,0);
});

test("Cropped legs do not interrupt a camera quiz after participant selection",()=>{
  const t=new PlayerLock();
  const volunteer=person(.42,1);
  for(const i of [13,14,15,16]){
    volunteer.j[i].c=.15;volunteer.j[i].y=1.2;
  }
  volunteer.j[7].c=.24;
  for(let ms=0;ms<=3000;ms+=600)t.update([volunteer],ms,true);
  assert(t.locked);
  const response=t.update([volunteer],3600,true);
  assert.equal(response.phase,"locked");
  assert.equal(actions(response.person.j,baseline(volunteer.j),false).hand,1);
});

test("Brief uncertain wrist samples keep practice on the same step",()=>{
  const g=new Journey();
  tick(g,.2);
  assert.equal(g.practice,"choose");
  tick(g,.35,{hand:0});
  tick(g,.23,{hand:null});
  assert.equal(g.practice,"choose");
  assert.equal(g.release,false);
  tick(g,.3,{hand:0});
  assert.equal(g.practice,"release");
  tick(g,.2);
  assert.equal(g.practice,null);
});

test("Skipping practice opens the original first question and does not reuse the raised hand",()=>{
  const g=new Journey();
  g.skipPractice();
  assert.deepEqual([g.practice,g.index,g.score,g.life,g.questionTime],[null,0,0,3,0]);
  tick(g,1,{hand:0});
  assert.equal(g.feedback,null);
  tick(g,.2);
  tick(g,.7,{hand:0});
  assert.equal(g.feedback.ok,true);
});

test("Both arms respond on the first measured crossing, even between slow camera frames",()=>{
  for(const side of [0,1])for(const gap of [16,40,120,320]){
    const down=person().j,raised=person(.35,side).j;
    raised[7+side].y=.24;
    const motion=new PoseMotion();
    motion.push(down,0,0);motion.push(raised,gap,gap);
    const shown=motion.at(gap);
    const arm=rig(0,0,shown,16/9);
    assert(arm[9+side].y<arm[5+side].y);
    assert.equal(shown[9+side].y,raised[9+side].y);
    // Even before a visual blend completes, interpretation uses the accepted sample.
    assert.equal(actions(down,baseline(down),false,motion.raw).hand,side);
    motion.push(down,2*gap,2*gap);
    assert.equal(motion.at(2*gap)[9+side].y,down[9+side].y);
    assert(actions(raised,baseline(down),false,motion.raw).lowered);
  }
});

test("Small motion is continuous between results, bounded, and reset after a gap",()=>{
  const m=new PoseMotion();
  const a=person(),b=person(.365);
  m.push(a.j,0,20);
  m.push(b.j,120,140);
  const xs=[140,156,172,188,204,220,236].map(t=>m.at(t)[11].x);
  assert(xs.every((x,i)=>x>(i?xs[i-1]:a.j[11].x) && x<=b.j[11].x));
  assert.equal(m.at(300),m.target);
  assert.equal(m.at(1000),m.target);
  m.push(a.j,710,750);
  assert.equal(m.at(750),a.j);
  const noise=person(.351);
  m.push(noise.j,750,790);
  assert(m.target[11].x-a.j[11].x<.0005);
});

test("Unseen wrists never authorise a release, choice or reach, even with a frozen display",()=>{
  const m=new PoseMotion(),base=person().j;
  m.push(base,0,20);
  const bad=person(.35,1).j;
  bad[10].c=.15;
  m.push(bad,50,70);
  assert.equal(m.target[10].y,base[10].y);
  const action=actions(m.target,baseline(base),true,m.raw);
  assert.equal(action.hand,null);assert.equal(action.lowered,false);
  assert.equal(action.gesture,null);
});

test("A stale camera frame can light the chosen answer but never commit it",()=>{
  const g=new Journey();practice(g);
  tick(g,.8,{hand:0,frame:1});
  assert.equal(g.hand,0);assert.equal(g.feedback,null);
  tick(g,.05,{hand:0,frame:2});
  assert.equal(g.score,1);
});

test("A short weak limb observation is bridged only for the same sole player",()=>{
  const t=enrolled();
  t.update([person(.35)],3100);
  const weak=person(.35);
  weak.j[15].c=.16;
  const partial=t.update([weak],3180);
  assert.equal(partial.phase,"locked");assert(partial.partial);
  assert.equal(t.update([weak],3340).phase,"missing");
  const another=enrolled();
  another.update([person(.35)],3100);
  weak.colors.fill(.85);
  assert.equal(another.update([weak],3180).phase,"missing");
  weak.colors.fill(.2);weak.j[11].c=.3;
  assert.equal(another.update([weak],3240).phase,"missing");
});

test("Only simultaneous spears have an extra 450 ms of warning and a gentler fall",()=>{
  for(const dt of [1/120,1/60,.05,.073]){
    const g=new Journey();g.enter(1);
    let pairs=0;
    while(g.status==="play"){
      const before=g.waveIndex;
      g.life=3;
      g.tick(dt,{},rig(1,0,null));
      if(before===g.waveIndex)continue;
      const spawned=g.spears.filter(s=>s.age===dt);
      assert(spawned.length>0);
      for(const s of g.spears.filter(s=>s.age>dt))assert(spearAt(s).tail.y>510);
      for(const s of spawned){
        assert.equal(s.pair,spawned.length===2);
        if(!s.pair){assert.equal(spearTiming(s),waves[s.phase]);continue;}
        const timing=spearTiming(s);
        assert.equal(timing.warning,1);assert.equal(timing.flight,.75);
        assert.equal(timing.speed,380);
        assert.equal(spearAt({...s,age:.95}),null);
        assert.equal(spearAt({...s,age:1.74}).falling,false);
        assert.equal(spearAt({...s,age:1.75}).falling,true);
        assert.equal(spearAt({...s,age:2.25}).tip.y,359);
      }
      if(spawned.length===2)pairs++;
    }
    assert.equal(pairs,2);assert.equal(g.waveIndex,9);assert.equal(g.status,"between");
    assert(g.elapsed>=30 && g.elapsed<30+dt);
  }
});

function inCourt(x=.35,h=-1,color=.2){
  return {...person(x,h,color),box:{x,y:.5,h:.8,w:.33},score:.91};
}
function courtLock(){
  const tracker=new PlayerLock(true);
  for(let ms=0;ms<=3000;ms+=100)tracker.update([inCourt(.35,1)],ms);
  return tracker;
}
test("Turning and hiding both arms still steers in the palace, but cannot claim a gift",()=>{
  const tracker=courtLock();
  const turn=inCourt(.387);
  turn.j[5].x=.383;turn.j[6].x=.391;
  for(const i of [7,8,9,10])turn.j[i].c=0;
  const first=tracker.update([turn],3040,false,true);
  assert.equal(first.phase,"locked");assert(first.partial);
  const box={...inCourt(.407),j:[]};
  const next=tracker.update([box],3080,false,true,true);
  assert.equal(next.phase,"locked");assert(next.partial);
  assert(actions(next.person.j,baseline(person().j),true).dodge>.2);
  const g=new Journey();g.enter(1);
  const j=rig(1,0,null);
  g.gift={x:640,age:1};j[9]=giftAt(g.gift);
  g.tick(.01,{partial:next.partial},j);
  assert(g.gift);
  const front=tracker.update([inCourt(.407)],3120,false,true);
  assert.equal(front.partial,false);
  g.tick(.01,{partial:front.partial},j);
  assert.equal(g.gift,null);
});
test("Compact scans cannot enrol, transfer control, extend a timeout or replace a required pose",()=>{
  const tracker=courtLock();
  const box={...inCourt(.35),j:[]};
  const stranger={...inCourt(.37,-1,.9),j:[]};
  assert.equal(new PlayerLock(true).update([box],0,false,true,true).phase,"check");
  for(const people of [[],[box,stranger],[stranger],[{...box,score:.3}],[{...box,colors:null}]]){
    assert.equal(tracker.update(people,3040,false,true,true).phase,"check");
    assert.equal(tracker.lastSeen,3000);
  }
  assert.equal(tracker.update([box],3090,false,true,true).phase,"locked");
  assert.equal(tracker.update([box],3180,true,false).phase,"missing");
  assert.equal(tracker.update([box],3200,false,true,true).phase,"check");
  assert.equal(tracker.update([inCourt()],4900,false,true).phase,"confirm");
});

import test from "node:test";
import assert from "node:assert/strict";
import {Drama,Soundtrack,Intermission,cries} from "../drama.js";
import {Journey} from "../engine.js";
import {rig} from "../character.js";

test("the two challenges have five seconds of timed speech and skip clears the intro",()=>{
  const d=new Drama();
  for(const stage of [0,1]){
    d.reset(stage);
    assert.equal(d.line,"");
    d.step(1);
    assert.deepEqual(d.voice,{id:stage,offset:5*stage+1,length:4});
    assert.equal(d.line,stage?"네가 나보다 강하다고?":"그 막대기로 날 이기겠다고?");
    d.thrown();
    assert.equal(d.throws,0);
    d.step(3.875);
    assert.equal(d.line,stage?"어디 한번 피해 봐라!":"덤벼라, 다윗!");
    d.step(.125);
    assert.equal(d.intro,false);
    assert.equal(d.voice,null);
    assert.equal(d.line,"");
    d.reset(stage);
    d.skip();
    assert.equal(d.time,5);
    assert.equal(d.voice,null);
  }
});

test("one release after each warning, including the two pairs of spears",()=>{
  const g=new Journey(),j=rig(1,0,null),warnings=[],throws=[];
  g.enter(1);g.life=100;
  for(let i=0;i<3000;i++){
    g.tick(.01,{},j);
    for(const e of g.events.splice(0)){
      if(e==="warning")warnings.push(g.elapsed);
      if(e==="throw")throws.push(g.elapsed);
    }
  }
  assert.equal(warnings.length,9);
  assert.equal(throws.length,9);
  [1,1,.85,.85,.85,.7,1,.7,1].forEach((delay,i)=>{
    assert.ok(Math.abs(throws[i]-warnings[i]-delay)<.02);
  });
});

test("five spoken volleys in nine use four distinct lines, with matching audio slices",()=>{
  const d=new Drama(()=>.999),lines=[];
  d.reset(1);d.skip();
  for(let i=0;i<9;i++){
    d.thrown();
    if(i%2){assert.equal(d.shout,null);continue;}
    const {text,idx}=d.shout;
    assert.notEqual(text,lines.at(-1));
    assert.equal(text,cries[idx]);
    lines.push(text);
    d.step(.5);
    assert.deepEqual(d.voice,{id:idx+2,offset:10+idx*2+.5,length:1.5});
    d.step(1.5);
    assert.equal(d.shout,null);
    assert.equal(d.voice,null);
  }
  assert.equal(lines.length,5);
  assert.deepEqual(new Set(lines.slice(0,4)),new Set(cries));
  d.reset(1);
  assert.equal(d.throws,0);
  assert.equal(d.shout,null);
});

test("muting and pausing stop both nodes, resume seeks, reset removes the previous music",()=>{
  const s=new Soundtrack(),d=new Drama();
  s.ctx={state:"running",currentTime:1,
    createBufferSource:()=>({connect(){},disconnect(){},start(...args){this.args=args;},stop(){this.stopped=true;}}),
    createGain:()=>({gain:{setTargetAtTime(){}},connect(){},disconnect(){}})};
  d.reset(1);d.step(.5);
  s.sync(d,true);
  assert.ok(!s.score && !s.speech);
  s.buffers=[{duration:24},{duration:30},{duration:18}];
  s.sync(d,true);
  const bg=s.score.source,v=s.speech.source;
  assert.ok(bg.loop);
  assert.deepEqual(v.args,[0,5.5,4.5]);
  d.step(1.5);s.sync(d,true);
  assert.equal(s.score.source,bg);
  assert.equal(s.speech.source,v);
  s.sync(d,false);
  assert.ok(bg.stopped && v.stopped);
  s.sync(d,true);
  assert.deepEqual(s.speech.source.args,[0,7,3]);
  assert.deepEqual(s.score.source.args,[0,2]);
  d.step(3);s.sync(d,true);
  assert.ok(!s.speech && s.score);
  d.reset();s.sync(d,true);
  assert.ok(!s.speech && !s.score);
});

test("countdown fires once after five visible seconds, never while held",()=>{
  const timer=new Intermission();
  assert.equal(timer.seconds,5);
  assert.equal(timer.step(1.1),false);
  assert.equal(timer.seconds,4);
  timer.paused=true;
  assert.equal(timer.step(12),false);
  timer.paused=false;
  assert.equal(timer.step(3.89),false);
  assert.equal(timer.seconds,1);
  assert.equal(timer.step(.01),true);
  assert.equal(timer.step(1),false);
  timer.reset();
  for(let i=0;i<299;i++)assert.equal(timer.step(1/60),false);
  assert.equal(timer.step(1/60),true);
});

test("the dance film uses its own audio and timed captions, never a spear slice",()=>{
  const d=new Drama();
  d.reset(2);d.step(.6);
  assert.equal(d.line,"야호! 드디어 언약궤가");
  assert.deepEqual(d.voice,{id:"festival",offset:.6,length:4.4});
  d.step(2.2);
  assert.equal(d.line,"성전에 들어오다니!");
  d.thrown();
  assert.equal(d.shout,null);
  d.skip();
  assert.equal(d.line,"");
  assert.equal(d.voice,null);
  assert.equal(d.intro,false);
});

test("festival audio is one-shot, seeks on resume and leaves the dance playlist alone",()=>{
  const d=new Drama(),s=new Soundtrack(),played=[];
  s.ctx={state:"running",currentTime:1,
    createBufferSource:()=>({connect(){},disconnect(){},start(...args){played.push({buffer:this.buffer,loop:this.loop,args});},stop(){this.stopped=true;}}),
    createGain:()=>({gain:{setTargetAtTime(){}},connect(){},disconnect(){}})};
  s.buffers=[24,30,18,5].map(duration=>({duration}));
  d.reset(2);s.sync(d,true);d.step(2.5);
  const first=s.speech.source;
  s.sync(d,true);s.sync(d,false);
  assert.equal(first.stopped,true);
  s.sync(d,true);
  assert.deepEqual(played.map(p=>p.args),[[0,0,5],[0,2.5,2.5]]);
  assert.ok(played.every(p=>p.buffer.duration===5 && !p.loop));
  d.step(2.5);s.sync(d,true);d.step(12);s.sync(d,true);
  assert.ok(!s.speech && !s.score);
  assert.equal(played.length,2);
});

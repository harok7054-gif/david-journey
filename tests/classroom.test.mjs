import test from "node:test";
import assert from "node:assert/strict";
import {Journey,questions} from "../engine.js";
import {QuizReader,narration,koreanVoice} from "../narration.js";
import {CourtPosition,rig} from "../character.js";
import {PlayerLock} from "../tracking.js";
import {playerBox} from "../camera.js";
import {actions,baseline,valid} from "../pose.js";

const upper=(x=.5)=>[[0,.17],[0,.18],[0,.18],[0,.2],[0,.2],[-.07,.34],[.07,.34],
  [-.1,.48],[.1,.48],[-.11,.61],[.11,.15],[-.04,.6],[.04,.6]].map(([dx,y])=>({x:x+dx,y,c:.95}));

test("Recorded narration follows the visible prompt and both choices even after reordering",()=>{
  for(let i=0;i<5;i++){
    const q=questions[i],clip=narration({...q,reference:"복습"});
    assert.equal(clip.offset,i*6);assert.ok(clip.length>4 && clip.length<6);
    assert.ok(narration({...q,answers:[...q.answers].reverse()}).text);
  }
  assert.equal(narration({...questions[0],line:"□와 함께 □로"}).text,"빈칸와 함께 빈칸으로. 왼쪽은 개, 오른쪽은 사자!");
});

test("Narration leaves a full question clock but hands can answer immediately",()=>{
  const g=new Journey();
  g.skipPractice();
  for(let i=0;i<160;i++)g.tick(.1,{hand:-1,reading:true});
  assert.equal(g.questionTime,0);assert.equal(g.life,3);
  for(let i=0;i<8;i++)g.tick(.1,{hand:0,reading:true});
  assert.equal(g.score,1);assert.equal(g.life,3);
});

test("Custom narration avoids remote voices and times out if a local service stalls",()=>{
  const reader=new QuizReader(),q={...questions[0],line:"정답은 □"};
  const voice={lang:"ko-KR",localService:true},remote={lang:"ko-KR",localService:false};
  assert.equal(koreanVoice([remote,{...voice,lang:"ja-JP"}]),undefined);
  let spoken=0,cancelled=0;
  class Line{constructor(text){this.text=text;}}
  const system={getVoices:()=>[remote],speak:u=>{spoken++;assert.equal(u.voice,voice);},cancel:()=>cancelled++};
  reader.tick(q,0,null,null,system,Line);
  assert.equal(reader.tick(q,1600,null,null,system,Line),false);
  assert.equal(spoken,0);
  reader.reset();system.getVoices=()=>[remote,voice];
  reader.tick(q,2000,null,null,system,Line);
  assert.equal(spoken,1);
  assert.equal(reader.tick(q,4800,null,null,system,Line),false);
  assert.equal(cancelled,1);
});

test("13 joints alone can register, steer, dance and remain in the seated camera crop",()=>{
  const j=upper(),base=baseline(j),target={person:{j,center:base.hip},base,seated:true};
  assert.ok(valid(j,true));assert.equal(valid(j,false),false);
  const lock=new PlayerLock(true);
  for(let t=0;t<=3000;t+=60)lock.update([target.person],t);
  assert.ok(lock.locked);
  const box=playerBox(target,16/9,128,160);
  assert.ok(box);
  const moved=upper(.55);
  for(const i of [5,6])moved[i].x+=.025;
  const a=actions(moved,base,true);
  assert.equal(a.moves.lean,1);assert.equal(a.moves.reach,1);
  assert.ok(Math.abs(a.dodge-.7*a.move)<1e-6);
  for(const stage of [0,1,2]){
    const skeleton=rig(stage,0,moved,1.5,true,a);
    assert.ok(skeleton.every(v=>Number.isFinite(v.x) && Number.isFinite(v.y)));
  }
});

test("Court motion has a frame-rate-independent cap and keys stop on release",()=>{
  for(const hz of [30,60,120]){
    const cam=new CourtPosition(),keys=new CourtPosition();
    for(let frame=0;frame<hz/2;frame++){
      cam.step(1/hz,0,1);keys.step(1/hz,1);
    }
    assert.ok(Math.abs(cam.x-.5)<1e-6);
    assert.ok(Math.abs(keys.x-.375)<1e-6);
    assert.equal(keys.x,keys.step(1/hz,0));
    assert.ok(cam.step(1/hz,0,-1)>.45);
    assert.ok(cam.step(1/hz,0,.46)>=.46);
  }
});

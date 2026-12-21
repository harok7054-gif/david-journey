import test from "node:test";
import assert from "node:assert/strict";
import {DodgeMotion,rig} from "../character.js";
import {Journey} from "../engine.js";

const xOf=j=>(j[11].x+j[12].x)*.5;
const span=a=>Math.max(...a)-Math.min(...a);
function body(){
  return [[0,.18],[0,.2],[0,.2],[0,.2],[0,.2],[-.07,.34],[.07,.34],
    [-.1,.48],[.1,.48],[-.11,.61],[.11,.61],[-.04,.6],[.04,.6],
    [-.05,.76],[.05,.76],[-.07,.91],[.07,.91]].map(([x,y])=>({x:.5+x,y,c:.95}));
}

test("Dodging in either direction turns the chest, alternates both sandals and swings the arms",()=>{
  for(const dir of [-1,1]){
    const motion=new DodgeMotion(),frames=[];
    for(let i=0;i<=40;i++){
      const j=rig(1,dir*i/60,null),x=xOf(j);
      motion.apply(j,1/60);
      assert.ok(Math.abs(xOf(j)-x)<1e-6);
      if(i<6)continue;
      assert.equal(j.travel.dir,dir);
      assert.ok((j[0].x-x)*dir>15);
      assert.ok(((j[5].x+j[6].x)/2-x)*dir>10);
      frames.push(j);
    }
    for(const k of [0,1]){
      assert.ok(span(frames.map(j=>j[15+k].y))>25);
      assert.ok(span(frames.map(j=>j[15+k].x-xOf(j)))>68);
      assert.ok(span(frames.map(j=>j[9+k].x-xOf(j)))>75);
    }
    assert.ok(frames.some(j=>j[15].y<465 && j[16].y>485));
    assert.ok(frames.some(j=>j[16].y<465 && j[15].y>485));
  }
});

test("Stride follows distance across refresh rates and releases to a stable front pose",()=>{
  for(const hz of [30,60,120]){
    const motion=new DodgeMotion();
    for(let n=0;n<=hz/2;n++)motion.apply(rig(1,n/hz,null),1/hz);
    assert.ok(Math.abs(motion.phase-((485*.5/174)%1))<1e-6);
    for(let n=1;n<=hz/2;n++)motion.apply(rig(1,.5-n/hz,null),1/hz);
    assert.equal(motion.turn,-1);
    for(let n=0;n<hz/3;n++)motion.apply(rig(1,0,null),1/hz);
    assert.deepEqual(motion.apply(rig(1,0,null),1/hz),rig(1,0,null));
    for(let n=0;n<20;n++)assert.equal(motion.apply(rig(1,(n%2)*.001,null),1/hz,{},true).travel,undefined);
    motion.reset();
    assert.equal(motion.apply(rig(1,-.88,null),1/hz).travel,undefined);
  }
});

test("Both keyboard and camera reaches keep control of the hand while running, including seated play",()=>{
  for(const seated of [true,false])for(const live of [true,false])for(const k of [0,1]){
    const motion=new DodgeMotion(),pose=live?body():null;
    if(live)pose[9+k].y=.12;
    const input={seated,[k?"right":"left"]:true};
    for(let n=0;n<=18;n++){
      const j=rig(1,n/60,pose,1.5,seated,input);
      const wrist=j[9+k],elbow=j[7+k];
      motion.apply(j,1/60,input,live);
      if(n<9)continue;
      assert.equal(j.travel.dir,1);
      assert.equal(j.travel.reaches[k],true);
      assert.equal(j.travel.reaches[1-k],false);
      assert.deepEqual(j[9+k],wrist);assert.deepEqual(j[7+k],elbow);
      assert.ok(j[9+k].y<j[5+k].y);
    }
  }
});

test("The animated palm still receives Jonathan's gift on a moving frame",()=>{
  const g=new Journey(),motion=new DodgeMotion();
  g.enter(1);g.life=2;
  let j;
  for(let n=0;n<30;n++){
    j=motion.apply(rig(1,n/60,null),1/60);
    if(n>6 && Math.abs(j[9].y-347)<22)break;
  }
  assert.ok(Math.abs(j[9].y-347)<22);
  g.gift={age:2.1,x:j[9].x};
  g.tick(1/60,{move:0},j);
  assert.equal(g.life,3);
  assert.equal(g.gift,null);
  assert.ok(g.events.includes("gift"));
});

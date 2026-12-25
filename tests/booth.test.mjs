import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as wait} from "node:timers/promises";
import {DancePlayer,shuffled,checkFile,fileLimit,totalLimit,trackLimit} from "../music.js";
import {Vision,playerBox} from "../camera.js";
import {unpack} from "../pose.js";

const tracks=["first","second","third","disabled"].map((id,i)=>({
  id,name:id+".wav",enabled:i<3,blob:new Blob([id],{type:"audio/wav"})
}));

test("Shuffle draws each enabled entry once and avoids consecutive repeats across rounds",()=>{
  for(const rng of [()=>0,()=>.5,()=>.9999]){
    const round=shuffled(tracks,"first",rng);
    assert.notEqual(round[0].id,"first");
    assert.deepEqual(round.map(t=>t.id).sort(),["first","second","third"]);
    assert.notEqual(shuffled(tracks,round.at(-1).id,rng)[0].id,round.at(-1).id);
  }
  assert.deepEqual(shuffled(tracks.slice(-1)),[]);
  assert.equal(shuffled(tracks.slice(0,1),"first").length,1);
});

test("Audio import enforces format and storage caps, counting replacements only once",()=>{
  const file={name:"test.MP3",size:fileLimit};
  assert.equal(checkFile(file,[]),"audio/mpeg");
  for(const bad of [{...file,size:0},{...file,size:fileLimit+1},{...file,name:"remote.m3u8"}])
    assert.throws(()=>checkFile(bad,[]));
  const full=Array.from({length:trackLimit},(_,id)=>({id,blob:{size:1}}));
  assert.throws(()=>checkFile(file,full));
  assert.equal(checkFile(file,full,0),"audio/mpeg");
  assert.throws(()=>checkFile(file,[{blob:{size:totalLimit}}]));
});

function playerTest(t){
  const old=globalThis.Audio;
  class StubAudio {
    constructor(src){this.src=src;this.currentTime=0;}
    play(){this.paused=false;this.onplaying();return this.promise??Promise.resolve();}
    pause(){this.paused=true;}
    removeAttribute(){this.src="";}
    load(){}
  }
  globalThis.Audio=StubAudio;
  const updates=[];
  const player=new DancePlayer(message=>updates.push(message));
  t.after(()=>{player.stop();globalThis.Audio=old;});
  player.start(tracks);
  return {player,updates};
}

test("Dance audio pauses at the same position, skips at eight seconds, releases on retry and end",t=>{
  const {player}=playerTest(t);
  player.resume();
  const first=player.audio, id=player.last;
  first.currentTime=3;
  player.pause();assert(first.paused);
  player.resume();assert.equal(player.audio,first);assert.equal(first.currentTime,3);
  const stale=first.onended;
  first.currentTime=8;first.ontimeupdate();
  assert(first.paused);assert(!first.src);assert.notEqual(player.last,id);
  const second=player.audio;
  stale();assert.equal(player.audio,second);
  const previous=player.last;
  player.start(tracks);assert(second.paused);assert(!second.src);
  player.resume();assert.notEqual(player.last,previous);
  const current=player.audio;
  player.stop();assert(current.paused);assert(!current.src);assert(!player.playing);
});

test("One enabled song repeats on end, skipped songs do not prevent built-in fallback",t=>{
  const {player,updates}=playerTest(t);
  player.start(tracks.slice(0,1));player.resume();
  const old=player.audio;
  old.currentTime=9;old.ontimeupdate();assert.equal(player.audio,old);
  old.onended();assert.notEqual(player.audio,old);
  player.start(tracks);player.resume();
  for(let i=0;i<3;i++)player.audio.onerror();
  assert.equal(player.audio,null);assert.match(updates.at(-1),/기본 박자/);
  player.start([]);player.resume();assert.equal(updates.at(-1),"기본 박자");
});

test("Browser playback rejection offers a retry and a superseded play promise cannot cancel it",async t=>{
  const {player,updates}=playerTest(t);
  player.resume();player.pause();
  player.audio.promise=Promise.reject(new DOMException("blocked","NotAllowedError"));
  player.resume();await wait(0);
  assert.equal(player.audio,null);assert.match(updates.at(-1),/재생 차단/);
  player.pause();player.resume();assert(player.playing);
  let reject;
  player.pause();player.audio.promise=new Promise((_,fail)=>{reject=fail;});
  player.resume();player.start(tracks);player.resume();
  const current=player.audio;
  reject(Error("stale"));await wait(0);
  assert.equal(player.audio,current);assert(player.playing);
});

test("No-frame watchdog stops stream and worker once, ignoring deadlines from older generations",async()=>{
  let stopped=0,terminated=0;
  const status=[];
  const vision=new Vision({},()=>{},(...args)=>status.push(args));
  vision.watch(vision.generation,10);vision.stop();
  vision.stream={getTracks:()=>[{stop:()=>stopped++}]};
  vision.worker={terminate:()=>terminated++};
  vision.watch(vision.generation,10);
  await wait(40);
  assert.equal(stopped,1);assert.equal(terminated,1);
  assert.equal(status.length,1);assert.equal(status[0][1],true);assert.match(status[0][0],/새 영상/);
  assert.equal(vision.stream,null);
});

test("Camera consumes the freshest frame immediately and cancels duplicate waits",async t=>{
  let callback,closed=0,decoded=2;
  const v={videoWidth:1280,videoHeight:720,readyState:3,currentTime:1,
    getVideoPlaybackQuality:()=>({totalVideoFrames:decoded}),
    requestVideoFrameCallback:fn=>{callback=fn;return 42;},
    cancelVideoFrameCallback:id=>assert.equal(id,42)};
  const vision=new Vision(v,()=>{},()=>{}),messages=[];
  const old=globalThis.createImageBitmap;
  globalThis.createImageBitmap=async()=>({close:()=>closed++});
  t.after(()=>{vision.stop();globalThis.createImageBitmap=old;});
  Object.assign(vision,{bitmap:true,width:416,height:256,worker:{
    postMessage:m=>{messages.push(m);m.bitmap.close();},terminate(){}
  }});
  await vision.capture(0);
  assert.equal(messages.length,1);
  assert.deepEqual(messages[0].box,{w:416,h:234,px:0,py:11});
  await vision.capture(0);
  assert.equal(messages.length,1);
  const stale=callback;
  v.currentTime=2;decoded=6;callback();
  await Promise.resolve();
  assert.equal(messages.length,2);assert.equal(closed,2);
  v.currentTime=3;decoded=7;stale();
  await Promise.resolve();assert.equal(messages.length,2);
  await vision.capture(0);
  assert.equal(messages.length,3);
  await vision.capture(0);vision.stop();callback();
  await Promise.resolve();assert.equal(messages.length,3);
});

function target(x=.5){
  const j=Array.from({length:17},()=>({x,y:.55,c:.9}));
  j[5]={x:x-.045,y:.36,c:.9};j[6]={x:x+.045,y:.36,c:.9};
  j[9]={x:x-.1,y:.24,c:.9};j[10]={x:x+.1,y:.24,c:.9};
  return {person:{j,center:{x,y:.55}},base:{width:.09,height:.19}};
}

test("The crop follows a moving person without changing their global wrist or hip coordinates",()=>{
  for(const x of [.15,.35,.5,.74,.85]){
    const t=target(x),box=playerBox(t,16/9,128,160);
    assert(box && box.px<=0 && box.w>=128);
    const joints=t.person.j.map(p=>[box.px+(1-p.x)*box.w,box.py+p.y*box.h,p.c]);
    const observed=unpack({joints,h:120,confidence:.9},box);
    assert(Math.abs(observed.center.x-x)<1e-6);
    for(const i of [9,10]){
      assert(Math.abs(observed.j[i].x-t.person.j[i].x)<1e-6);
      assert(Math.abs(observed.j[i].y-.24)<1e-6);
    }
  }
  const edge=target();
  edge.person.j[9].x=.225;
  assert.equal(playerBox(edge,16/9,128,160),null);
});

test("Focus is bounded by full-frame reviews, broken tracks, and camera restart",async t=>{
  const vid={videoWidth:1280,videoHeight:720,readyState:3,currentTime:0};
  const results=[];
  const old=globalThis.createImageBitmap;
  globalThis.createImageBitmap=async()=>({close(){}});
  const vision=new Vision(vid,()=>{},()=>{});
  Object.assign(vision,{bitmap:true,width:416,height:256,focusWidth:128,focusHeight:160,
    worker:{postMessage:m=>results.push(m.focused),terminate(){}}});
  t.after(()=>{vision.stop();globalThis.createImageBitmap=old;});
  async function capture(){vid.currentTime++;await vision.capture(0);}
  await capture();
  vision.target=target();
  for(let i=0;i<27;i++)await capture();
  assert.deepEqual(results,[false,...Array(26).fill(true),false]);
  for(const wrist of [9,10])vision.target.person.j[wrist].y=.6;
  for(let i=0;i<23;i++)await capture();
  assert.deepEqual(results.slice(-23),[...Array(22).fill(true),false]);
  vision.lastOverview-=910;await capture();assert.equal(results.at(-1),false);
  await capture();assert.equal(results.at(-1),true);
  vision.target=null;await capture();assert.equal(results.at(-1),false);
  vision.target=target();vision.stop();assert.equal(vision.target,null);
});

test("Canvas fallback reads each model's actual dimensions when focus switches",async t=>{
  const old=globalThis.document;
  const sizes=[];
  globalThis.document={createElement:()=>({getContext:()=>({
    fillRect(){},drawImage(){},getImageData(x,y,w,h){
      sizes.push([w,h]);return {data:new Uint8Array(w*h*4)};
    }
  })})};
  const video={videoWidth:1280,videoHeight:720,readyState:3,currentTime:1};
  const vision=new Vision(video,()=>{},()=>{});
  t.after(()=>{vision.stop();globalThis.document=old;});
  Object.assign(vision,{width:416,height:256,focusWidth:128,focusHeight:160,worker:{postMessage(){},terminate(){}}});
  for(const player of [null,target(),null]){
    vision.target=player;video.currentTime++;await vision.capture(0);
  }
  assert.deepEqual(sizes,[[416,256],[128,160],[416,256]]);
});

test("Focus shifts up to accommodate either raised hand without sacrificing a visible foot",()=>{
  for(const wrist of [9,10]){
    const person=target();
    const initial=playerBox(person,16/9,128,160);
    person.person.j[wrist].y=.105;
    const shifted=playerBox(person,16/9,128,160);
    assert(shifted && shifted.py>initial.py);
    assert(shifted.py+.105*shifted.h>=.08*160);
    person.person.j[15].y=.93;
    assert.equal(playerBox(person,16/9,128,160),null);
  }
});

test("Weak wrists and tiny players always return to the detector with all three scales",()=>{
  for(const wrist of [9,10]){
    const player=target();
    player.person.j[wrist].c=.69;
    assert.equal(playerBox(player,16/9,128,160),null);
  }
  const small=target();
  for(const shoulder of [5,6])small.person.j[shoulder].y=.51;
  assert.equal(playerBox(small,16/9,128,160),null);
});

test("Court scans keep the room visible, switch back for wrists and never use an estimated crop",async t=>{
  const vid={videoWidth:1280,videoHeight:720,readyState:3,currentTime:0};
  const results=[],old=globalThis.createImageBitmap;
  globalThis.createImageBitmap=async()=>({close(){}});
  const vision=new Vision(vid,()=>{},()=>{});
  Object.assign(vision,{bitmap:true,width:416,height:256,focusWidth:128,focusHeight:160,
    courtWidth:256,courtHeight:160,seated:true,
    worker:{postMessage:m=>results.push(m),terminate(){}}});
  t.after(()=>{vision.stop();globalThis.createImageBitmap=old;});
  async function capture(){vid.currentTime++;await vision.capture(0);return results.at(-1);}
  await capture();
  vision.target={...target(),seated:true,court:{region:{neck:-.2,waist:.2,half:.1},hands:false}};
  for(let i=0;i<3;i++){
    const m=await capture();
    assert(m.boxes && !m.focused);
    assert.deepEqual(m.box,{w:256,h:144,px:0,py:8});
  }
  const review=await capture();
  assert(!review.boxes && !review.focused);
  vision.poseTime-=281;
  assert.equal((await capture()).boxes,false);
  vision.target.court.hands=true;
  vision.target.person.estimated=true;
  const gift=await capture();
  assert(!gift.boxes && !gift.focused);
  vision.target.person.estimated=false;
  const wrist=await capture();
  assert(wrist.focused && !wrist.boxes);
  vision.target=null;
  const lost=await capture();
  assert(!lost.focused && !lost.boxes);
});

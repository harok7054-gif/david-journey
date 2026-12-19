import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as wait} from "node:timers/promises";
import {DancePlayer,shuffled,checkFile,fileLimit,totalLimit,trackLimit} from "../music.js";
import {Vision} from "../camera.js";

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

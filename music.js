// Audio never leaves this browser. Keep the original file separate from the saved copy.
const MiB=1024*1024;
export const trackLimit=12, fileLimit=25*MiB, totalLimit=100*MiB;
const types={mp3:"audio/mpeg",wav:"audio/wav",ogg:"audio/ogg",m4a:"audio/mp4",aac:"audio/aac",flac:"audio/flac",webm:"audio/webm"};
export function checkFile(file,tracks,replace){
  const rest=replace===undefined?tracks:tracks.filter(t=>t.id!==replace);
  const ext=file.name.split(".").pop().toLowerCase();
  if(!Object.hasOwn(types,ext) || !file.size)throw Error("MP3 또는 WAV 등 재생 가능한 오디오 파일을 고르세요.");
  if(rest.length>=trackLimit || file.size>fileLimit ||
       rest.reduce((sum,t)=>sum+t.blob.size,file.size)>totalLimit)
    throw Error("최대 12곡, 곡당 25 MiB, 전체 100 MiB까지 가능합니다.");
  return types[ext];
}

function releaseAudio(audio){
  audio.pause();
  URL.revokeObjectURL(audio.src);
  audio.removeAttribute("src");
  audio.load();
}

export function probe(blob){
  return new Promise((resolve,reject)=>{
    const audio=new Audio();
    const finish=ok=>{
      clearTimeout(timer);
      audio.oncanplay=audio.onerror=null;
      releaseAudio(audio);
      if(ok)resolve();
      else reject(Error("재생할 수 없는 곡입니다. 다른 파일을 선택하세요."));
    };
    const timer=setTimeout(()=>finish(false),8000);
    audio.oncanplay=()=>finish(Number.isFinite(audio.duration) && audio.duration>0);
    audio.onerror=()=>finish(false);
    audio.src=URL.createObjectURL(blob);
    audio.load();
  });
}

// Resolve writes only after the transaction commits. A quota error must leave the old track intact.
function transaction(db,mode,operation){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("tracks",mode);
    const request=operation(tx.objectStore("tracks"));
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error);
  });
}

export class TrackStore {
  constructor(){this.tracks=[];this.db=null;}
  async open(){
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open("david-journey-audio",1);
      let cancelled=false;
      const cancel=()=>{cancelled=true;clearTimeout(timer);reject(Error("음악 저장소를 열 수 없습니다."));};
      const timer=setTimeout(cancel,4000);
      request.onblocked=request.onerror=cancel;
      request.onupgradeneeded=()=>request.result.createObjectStore("tracks",{keyPath:"id"});
      request.onsuccess=()=>{
        clearTimeout(timer);
        if(cancelled)request.result.close();
        else resolve(request.result);
      };
    });
    const list=await transaction(db,"readonly",store=>store.getAll());
    this.tracks=list.filter(t=>t?.blob instanceof Blob && typeof t.name==="string" && typeof t.id==="string");
    this.db=db;
    db.onversionchange=()=>{db.close();this.db=null;};
  }
  async import(file,replace){
    const type=checkFile(file,this.tracks,replace);
    const blob=new Blob([await file.arrayBuffer()],{type});
    await probe(blob);
    const old=this.tracks.find(t=>t.id===replace);
    const track={id:old?.id??crypto.randomUUID(),name:file.name,enabled:old?.enabled??true,blob};
    await this.change(track.id,track);
  }
  async change(id,track){
    if(this.db){
      try{await transaction(this.db,"readwrite",s=>track?s.put(track):s.delete(id));}
      catch{throw Error("저장 실패 · 브라우저의 남은 공간과 사이트 권한을 확인하세요. 기존 목록을 유지합니다.");}
    }
    const index=this.tracks.findIndex(t=>t.id===id);
    if(!track)this.tracks=this.tracks.filter(t=>t.id!==id);
    else if(index<0)this.tracks.push(track);
    else this.tracks[index]=track;
  }
}

// Shuffle a full round and avoid repeating the previous audible song at the boundary.
export function shuffled(tracks,last,random=Math.random){
  const list=tracks.filter(t=>t.enabled);
  for(let i=list.length-1;i>0;i--){
    const n=Math.floor(random()*(i+1));
    [list[i],list[n]]=[list[n],list[i]];
  }
  if(list.length>1 && list[0].id===last)[list[0],list[1]]=[list[1],list[0]];
  return list;
}

export class DancePlayer {
  constructor(onChange){
    this.onChange=onChange;
    this.last=null;
    this.stop();
  }
  start(tracks){
    this.stop();
    this.tracks=tracks.filter(t=>t.enabled);
  }
  stop(){
    this.running=false;
    this.release();
    this.tracks=[];
    this.queue=[];
    this.failed=new Set();
  }
  release(){
    clearTimeout(this.timeout);
    this.playId=(this.playId||0)+1;
    if(this.audio){
      this.audio.onerror=this.audio.onended=this.audio.ontimeupdate=this.audio.onplaying=null;
      releaseAudio(this.audio);
      this.audio=null;
    }
    this.track=null;
    this.playing=false;
  }
  pause(){
    if(!this.running)return;
    this.running=false;
    this.playId++;
    clearTimeout(this.timeout);
    this.audio?.pause();
    this.playing=false;
  }
  resume(){
    if(this.running)return;
    this.running=true;
    if(this.audio)this.play();
    else this.next();
  }
  next(){
    this.release();
    if(!this.running)return;
    if(!this.queue.length)this.queue=shuffled(this.tracks.filter(t=>!this.failed.has(t.id)),this.last);
    if(this.queue.length>1 && this.queue[0].id===this.last)this.queue.push(this.queue.shift());
    const track=this.queue.shift();
    if(!track){
      this.onChange(this.tracks.length?"음원 재생 불가 · 기본 박자":"기본 박자");
      return;
    }
    this.track=track;
    this.audio=new Audio(URL.createObjectURL(track.blob));
    this.audio.volume=.65;
    this.play();
  }
  play(){
    const audio=this.audio, id=++this.playId;
    const current=()=>this.running && id===this.playId;
    const skip=()=>{
      if(!current())return;
      this.failed.add(this.track.id);
      this.next();
    };
    const watch=()=>{
      clearTimeout(this.timeout);
      this.timeout=setTimeout(skip,3500);
    };
    const advance=()=>{if(current())this.next();};
    audio.onerror=skip;
    audio.onended=advance;
    audio.onplaying=()=>{
      if(!current())return;
      this.playing=true;
      this.last=this.track.id;
      this.onChange("랜덤 댄스");
    };
    let position=audio.currentTime;
    audio.ontimeupdate=()=>{
      if(!current() || audio.currentTime===position)return;
      position=audio.currentTime;
      watch();
      if(position>=8 && this.tracks.length-this.failed.size>1)advance();
    };
    watch();
    audio.play().catch(error=>{
      if(!current())return;
      if(error.name!=="NotAllowedError"){skip();return;}
      this.release();
      this.onChange("재생 차단 · 소리를 껐다 켜세요");
    });
  }
}

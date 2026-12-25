import {Journey,chapters,clamp,danceCue,phaseAt,waves} from "./engine.js";
import {Settings} from "./settings.js";
import {DancePlayer} from "./music.js";
import {Character,rig,dancePose,DodgeMotion,CourtPosition} from "./character.js";
import {Drama,Soundtrack,Intermission,scenes} from "./drama.js";
import {drawIntro} from "./cinema.js";
import {Scene} from "./scene.js";
import {QuizReader} from "./narration.js";
import {Finale} from "./finale.js";
import {actions,baseline,rightRaised,PoseMotion,valid} from "./pose.js";
import {Vision} from "./camera.js";
import {PlayerLock,shirtRegion} from "./tracking.js";

const $=id=>document.getElementById(id);
const drama=new Drama(),score=new Soundtrack(),countdown=new Intermission();
const reader=new QuizReader(),finale=new Finale($("fireworks"));
let filmFrame=-1;
const strideMotion=new DodgeMotion(),court=new CourtPosition();
const filmContext=$("filmCanvas").getContext("2d");
const keys=new Set(),game=new Journey(),neutral={hand:-1,move:0,dance:0};
let mode="key",screen="home",dialog="",scene,prev=performance.now(),rendered="",tracker=null,live=null,base=null;
let lastGood=0,stats=null,sample=0,missing=false,sound=true,audio=null,toastUntil=0,winDelay=0;
const vision=new Vision($("video"),onPeople,visionStatus);
const settings=new Settings(home);
let sessionTracks=[],trackInfo="",cameraError="",region=null;
const music=new DancePlayer(info=>{trackInfo=info;});
const loadImage=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error("그림 파일을 열 수 없습니다. "+src));i.src=src;});
function tone(f,d=.12,delay=0){
  if(!sound || !audio || audio.state==="closed")return;
  const t=audio.currentTime+delay,o=audio.createOscillator(),v=audio.createGain();
  o.type="sine";o.frequency.value=f;v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(.085,t+.013);
  v.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(v);v.connect(audio.destination);o.start(t);o.stop(t+d);
}
function unlock(){
  if(!sound)return;
  try{
    audio??=new AudioContext();
    audio.resume().catch(()=>{});
    score.load(audio);
  }catch{audio=null;}
  try{globalThis.speechSynthesis?.getVoices();}catch{/* The bundled recordings work independently. */}
}
function toggleAudio(){
  sound=!sound;
  if(sound){unlock();tone(524);}
  else{reader.reset();score.pause();audio?.suspend().catch(()=>{});}
  syncMusic();
  $("reader").hidden=true;
  $("audio").textContent=sound?"소리 켜짐":"소리 꺼짐";$("audio").setAttribute("aria-label",sound?"소리 끄기":"소리 켜기");
}
function note(txt,time=1.5){$("toast").textContent=txt;toastUntil=performance.now()+time*1000;}
function syncMusic(){
  if(screen!=="play" || game.stage!==2 || drama.intro){music.pause();return;}
  if(game.status!=="play"){if(music.running || music.audio)music.stop();return;}
  if(sound && !dialog && !missing && !document.hidden)music.resume();
  else music.pause();
}
function closePanel(){
  $("overlay").classList.remove("win");$("fireworks").hidden=true;
  dialog="";$("transition").hidden=true;$("overlay").hidden=true;$("cameraUI").hidden=true;keys.clear();
  $("pause").hidden=screen!=="play";
  $("home").inert=false;$("playarea").inert=false;
  prev=performance.now();
}
function panel(kind,tag,title,body,buttons,camera=false){
  $("overlay").classList.toggle("win",kind==="win");
  $("fireworks").hidden=kind!=="win";
  if(kind==="win")finale.start();
  dialog=kind;$("transition").hidden=kind!=="between";keys.clear();$("overlay").hidden=false;$("cameraUI").hidden=!camera;
  $("pause").hidden=true;
  $("home").inert=true;$("playarea").inert=true;
  music.pause();score.pause();reader.pause();
  $("eyebrow").textContent=tag;$("panelTitle").textContent=title;$("panelText").textContent=body;
  const row=$("panelbtns");row.replaceChildren();
  buttons.forEach(([name,click,style="secondary"])=>{const b=document.createElement("button");b.textContent=name;b.className=style;b.addEventListener("click",click);row.append(b);});
  row.firstElementChild?.focus({preventScroll:true});
}
function home(){
  resetDrama();
  music.stop();sessionTracks=[];trackInfo="";cameraError="";
  $("admin").hidden=false;$("headinfo").title="";$("seated").checked=true;
  $("guide").getContext("2d").clearRect(0,0,$("guide").width,$("guide").height);
  $("calStats").textContent="";stats=null;
  vision.stop();screen="home";mode="key";winDelay=0;game.begin();base=null;live=null;tracker=null;court.x=0;missing=false;
  closePanel();$("home").hidden=false;$("playarea").hidden=true;$("pause").hidden=true;$("headinfo").textContent="크리스마스 부스 · v3.7";
  $("footerLeft").textContent="영적 황제, 다윗";$("footerRight").textContent="세계로교회 크리스마스";$("toast").textContent="";
}
function newSession(){
  resetDrama();
  unlock();
  game.begin(settings.quiz);
  sessionTracks=settings.store.tracks.slice();
  winDelay=0;court.x=0;cameraError="";
}
function beginKey(retain=false){
  if(!retain)newSession();
  vision.stop();mode="key";live=null;base=null;tracker=null;missing=false;game.seated=false;
  $("headinfo").title="";game.resetInput();
  play();note("키보드 모드 · 화면 아래 안내를 따라 하세요.",2);
}
function play(){
  strideMotion.reset();
  game.seated=mode==="cam" && tracker.seated;
  $("admin").hidden=true;$("toast").textContent="";toastUntil=0;
  screen="play";closePanel();$("home").hidden=true;$("playarea").hidden=false;$("pause").hidden=false;
  $("headinfo").textContent=mode==="cam"?"웹캠 · YOLO · 참가자 고정":"키보드 체험";rendered="";prev=performance.now();
  $("footerLeft").textContent=mode==="cam"?($("seated").checked?"웹캠 · 앉은 자세":"웹캠 · 전신 동작"):"키보드 체험";
  $("footerRight").textContent="F 전체 화면　·　P 일시정지";updateHud();
}
function pause(){
  if(screen!=="play" || game.status!=="play" || dialog)return;
  game.resetInput();
  panel("pause","진행자 메뉴","잠시 멈췄어요","문제와 남은 하트는 그대로 이어집니다.",[
    ["이어서 하기",closePanel,"primary"],
    ...(mode==="cam"?cameraOptions():[]),
    ["다음 참가자",home,"textbtn"]]);
}
function cameraOptions(){
  return [
    ...(vision.stream?[["참가자 다시 선택",()=>setupCamera(true,true),"primary"]]:[]),
    ["카메라 다시 연결",()=>setupCamera(true,false),vision.stream?"secondary":"primary"],
    ["키보드로 이어가기",()=>beginKey(true)]
  ];
}
function recovery(){
  game.resetInput();
  const offline=!vision.stream;
  panel(offline?"offline":"lost","진행자 메뉴　/　시간 정지",offline?"카메라가 멈췄어요":"참가자를 다시 확인해 주세요",
    (offline?cameraError:"다른 분은 화면 밖으로, 같은 참가자만 원래 자리로 돌아와 주세요.")+
    "\n진행 기록을 유지합니다. 다시 선택하면 오른손을 3초 들어 주세요.",
    [...cameraOptions(),["다음 참가자",home,"textbtn"]]);
}
function visionStatus(msg,error=false){
  const friendly={NotAllowedError:"브라우저 주소 옆의 카메라 권한을 허용한 뒤 다시 연결하세요.",NotFoundError:"웹캠을 연결한 뒤 다시 연결하세요.",NotReadableError:"다른 앱의 카메라 사용을 닫은 뒤 다시 연결하세요."};
  const status=$("visionStatus"),message=friendly[msg]||msg;
  if(status.textContent!==message)status.textContent=message;
  if(error){
    cameraError=$("visionStatus").textContent;
    if(screen==="play" && game.status==="play")recovery();
    if(screen==="cal"){
      $("calfill").style.width="0%";$("holdTime").textContent="멈춤";
      $("guide").getContext("2d").clearRect(0,0,$("guide").width,$("guide").height);
    }
  }
}
function resetTracking(){
  vision.target=null;region=null;
  vision.seated=$("seated").checked;
  tracker=new PlayerLock(vision.seated);
  base=null;live=null;lastGood=0;missing=false;
  sample=0;
  stats={frames:0,poses:0,detected:0,strict:0,accepted:0,recent:[]};
  $("calfill").style.width="0%";
  $("calStats").textContent="";
  $("guide").getContext("2d").clearRect(0,0,$("guide").width,$("guide").height);
  $("holdTime").textContent="3초";
  $("visionStatus").textContent="참가자 한 분만 오른손을 들어 주세요.";
}
async function setupCamera(retain=false,reuse=false){
  mode="cam";
  if(!retain)newSession();
  cameraError="";$("admin").hidden=true;
  screen="cal";resetTracking();
  $("home").hidden=false;$("playarea").hidden=true;$("pause").hidden=true;
  panel("cal","참가자 선택　/　YOLO","오른손을 3초간 들어 주세요",
    "의자에 앉아 어깨와 골반, 양손을 보여 주세요. 서서 전신으로 하려면 ‘앉아서 진행’을 끄세요.",[
    ["카메라 다시 연결",()=>setupCamera(retain,false),"secondary"],
    [retain?"키보드로 이어가기":"키보드로 체험",()=>beginKey(retain),"textbtn"],
    [retain?"다음 참가자":"처음 화면",home,"textbtn"]],true);
  if(reuse && vision.stream)return;
  visionStatus("카메라를 준비하고 있습니다.");
  try{await vision.start();}
  catch(e){if(screen==="cal" && mode==="cam")visionStatus(e.name==="Error"?e.message:e.name,true);}
}
function reportFrame(people,person,ms,latency){
  stats.frames++;
  if(people.length)stats.detected++;
  // Estimated joints are for drawing only. Never report them as measured.
  if(!vision.boxes){
    stats.poses++;
    if(person && !person.estimated && valid(person.j,tracker.seated,true))stats.strict++;
    if(person && !person.estimated && valid(person.j,tracker.seated))stats.accepted++;
  }
  // Include room reviews. Only timings are retained and reset on re-selection.
  const recent=stats.recent;
  if(screen==="play" && !dialog && Number.isFinite(ms)){
    recent.push(ms);
    if(recent.length>120)recent.shift();
  }
  const pct=(n,total=stats.poses)=>Math.round(n/Math.max(1,total)*100)+"%";
  const now=performance.now();
  if(stats.updated && now-stats.updated<250)return;
  stats.updated=now;
  const report=stats.frames+"프레임　검출 "+pct(stats.detected,stats.frames)+"　자세 "+pct(stats.accepted);
  const region=vision.boxes?"사람 위치 "+vision.courtWidth+"×"+vision.courtHeight:vision.focused?"참가자 "+vision.focusWidth+"×"+vision.focusHeight:"전체 "+vision.width+"×"+vision.height;
  const timing=region+"　추론 "+Math.round(ms)+" ms · 캡처부터 결과 "+Math.round(latency)+" ms";
  if(screen==="cal")$("calStats").textContent=report+"　"+timing;
  let history="";
  if(recent.length){
    const n=recent.length,mean=recent.reduce((sum,v)=>sum+v,0)/n;
    const p95=recent.slice().sort((a,b)=>a-b)[Math.ceil(.95*n)-1];
    history="\n플레이 중 최근 "+n+"장 · 전체 화면 확인 포함\n평균 "+mean.toFixed(1)+
      " ms · 95%가 "+(Math.ceil(10*p95)/10).toFixed(1)+" ms 이내 · 30 ms 이내 "+recent.filter(v=>v<=30).length+"/"+n;
  }
  $("headinfo").title=report+"　엄격 기준 "+pct(stats.strict)+"　"+timing+history;
}
function onPeople(people,ms,latency,capturedAt){
  if(screen==="cal" && vision.focused)return;
  if(!tracker || mode!=="cam" || screen==="home" || document.hidden || dialog==="lost" || missing==="confirm")return;
  const now=performance.now();
  if(screen==="play" && now-lastGood>1500){missing="confirm";return;}
  const court=game.stage===1 && screen==="play" && game.status==="play";
  if(vision.boxes && (!court || dialog))return;
  const frame=tracker.update(people,capturedAt,game.stage!==1,court,vision.boxes);
  if(frame.phase==="check"){reportFrame(people,null,ms,latency);return;}
  if(screen==="play" && tracker.needConfirmation){missing="confirm";return;}
  const {person,phase,progress}=frame;
  const candidate=person??people.find(p=>rightRaised(p.j))??people[0];
  reportFrame(people,candidate,ms,latency);
  if(screen==="cal"){
    paintGuide(people,person);
    $("calfill").style.width=progress*100+"%";
    $("holdTime").textContent=Math.ceil(3*(1-progress))+"초";
    const hint=tracker.seated?"어깨부터 골반, 두 손까지 보여 주세요.":"손과 발이 보이게 서서 오른손만 들어 주세요.";
    const instructions={
      search:hint, multiple:"여러 분이 손을 들었어요. 참가자 한 분만 들어 주세요.",
      incomplete:tracker.seated?hint:"발까지 화면에 넣거나 ‘앉아서 진행’을 켜고 상체로 조작하세요.",holding:"표시된 분의 오른손을 그대로 유지하세요.",locked:"참가자를 확인했어요."
    };
    visionStatus(instructions[phase]);
    if(phase!=="locked")return;
    base=baseline(person.j);live=new PoseMotion();
    live.push(person.j,capturedAt,now);lastGood=now;
    game.resetInput();
    play();note(game.stage===0?"참가자 고정 완료 · 두 손을 먼저 내려 주세요.":"참가자 고정 완료 · 이어서 진행합니다.",2);
    return;
  }
  if(phase!=="locked"){
    missing=phase;
    return;
  }
  live.push(person.j,capturedAt,now);
  live.partial=frame.partial;
  sample++;lastGood=now;
  if(missing){
    missing=false;
    if(game.stage!==0)game.resetInput();
    note("다시 인식했어요. 계속해 주세요.");
  }
  if(court){
    if(!frame.partial)region=shirtRegion(person,vision.aspect);
    // On a missed pose or a nearby player keep full-frame identity checks.
    if(dialog || people.length!==1 || !region)return;
    return {person,base,seated:tracker.seated,court:{region,hands:!!game.gift}};
  }
  // The wide arm span and quick V can leave the small crop between frames.
  if(game.stage===2 && danceCue(game.beats).fullFrame)return;
  // The camera may narrow its view only after the game confirms one identity.
  if(!dialog && people.length===1 && !frame.partial &&
      person.j[9].c>=.5 && person.j[10].c>=.5)return {person,base,seated:tracker.seated};
}
function paintGuide(people,selected){
  const v=$("video"),cv=$("guide");
  if(!v.videoWidth)return;
  if(cv.width!==v.videoWidth || cv.height!==v.videoHeight){
    cv.width=v.videoWidth;cv.height=v.videoHeight;
  }
  const c=cv.getContext("2d");
  c.clearRect(0,0,cv.width,cv.height);
  const links=[[5,6],[5,7],[7,9],[6,8],[8,10],[5,11],[6,12],[11,12]];
  if(!tracker.seated)links.push([11,13],[13,15],[12,14],[14,16]);
  c.lineCap="round";
  for(const p of [...people].sort((a,b)=>Number(a===selected)-Number(b===selected))){
    const j=p.j;
    c.lineWidth=Math.max(3,cv.width/(p===selected?135:270));
    c.strokeStyle=p===selected?"#79ffd4":"rgba(255,255,255,.45)";
    for(const [a,b] of links){
      if(j[a].c<.35 || j[b].c<.35)continue;
      c.beginPath();c.moveTo(j[a].x*cv.width,j[a].y*cv.height);
      c.lineTo(j[b].x*cv.width,j[b].y*cv.height);c.stroke();
    }
    if(p===selected){
      c.strokeStyle="#ffda75";
      c.beginPath();c.arc(j[10].x*cv.width,j[10].y*cv.height,cv.width*.026,0,Math.PI*2);c.stroke();
    }
  }
}
function trackingPause(){
  if(screen!=="play" || mode!=="cam" || dialog || game.status!=="play")return false;
  const gap=performance.now()-lastGood;
  if(!vision.stream || gap>1500 || missing==="confirm"){
    recovery();return true;
  }
  if(gap>tracker.frameWindow && !missing)missing="missing";
  if(!missing)return false;
  if(game.stage!==0){game.resetInput();strideMotion.reset();}
  else if(gap>tracker.frameWindow)game.clearGesture();
  const msg=missing==="returning"?"참가자를 확인하고 있어요.":"인식 대기 · 원래 위치로 돌아와 주세요.";
  $("toast").textContent=msg+"　P 진행자 메뉴";
  return true;
}
let displayedQuestion,displayedSolution;
function displayPrompt(q,feedback){
  // The hold gauge updates many times per second. Only reflow a long
  // question when it or its solution changes.
  if(q===displayedQuestion && feedback===displayedSolution)return;
  displayedQuestion=q;displayedSolution=feedback;
  const prompt=$("prompt"),parts=q.line.split("□");
  const content=document.createDocumentFragment();
  content.append("“"+parts[0]);
  for(const part of parts.slice(1)){
    const gap=document.createElement("mark");
    gap.textContent=feedback?q.answers[q.correct]:"□";
    content.append(gap,part);
  }
  content.append("”");
  prompt.replaceChildren(content);
  const size=prompt.textContent.length;
  prompt.className=size>117?"passage longest":size>86?"passage long":size>45?"passage":size>27?"wide":size>15?"medium":"";
  $("reference").textContent=q.reference+"　·　"+q.who+"　|　"+(feedback?"정답 풀이":parts.length>2?"빈칸 "+(parts.length-1)+"곳에 같은 답":"말씀 퀴즈");
}
function updateHud(){
  const st=game.stage,q=game.questions[game.index],fb=game.feedback;
  const sig=[st,game.index,game.life,game.score,!!fb,fb?.side,game.beats,Math.floor(game.elapsed),Math.floor(game.questionTime),game.hand,Math.round(game.hold*20),mode,game.release,game.seated,game.practice,sound,trackInfo,reader.state].join("/");
  if(sig===rendered)return;rendered=sig;
  $("chaptercount").textContent="다윗의 여정　/　"+String(st+1).padStart(2,"0")+" · 03";$("stagetitle").textContent=chapters[st];
  $("hp").innerHTML="♥".repeat(game.life)+'<span class="empty">'+"♡".repeat(3-game.life)+"</span>";$("hp").setAttribute("aria-label","하트 "+game.life+"개");
  $("clock").textContent=game.practice?"연습":st===0?(game.index+1)+" / 5":st===1?Math.max(0,Math.ceil(30-game.elapsed))+"초":game.beats+" / 8박";
  $("playarea").classList.toggle("quiz",st===0);
  const reading=$("reader");
  reading.hidden=st!==0 || game.practice!==null || !sound || !!fb || !reader.question;
  if(!reading.hidden){
    reading.classList.toggle("speaking",reader.active);
    reading.disabled=reader.active || reader.state==="silent";
    reading.querySelector("span").textContent=reader.state==="silent"?"화면으로 읽기":reader.active?"다윗이 읽어요":"다시 듣기";
  }
  $("answers").hidden=st!==0;$("beatbar").hidden=st!==2;
  const skip=$("skipPractice");
  if(skip)skip.hidden=!game.practice;
  if(st===0){
    const cam=mode==="cam",lower=cam?"양손을 어깨 아래로 내려 주세요.":"양쪽 방향키에서 손을 떼세요.";
    const select=cam?"한쪽 손만 어깨 위로 0.6초 드세요.":"← 또는 → 방향키를 0.6초 누르세요.";
    if(game.practice){
      displayedQuestion=null;
      $("reference").textContent="선택 연습　·　시간과 하트가 줄지 않아요";
      $("prompt").textContent=cam?"한쪽 손을 들어요!":"방향키를 눌러요!";
      $("prompt").className="";
      $("hint").textContent=game.practice==="release"?"연습 성공! "+lower:
        game.release?lower:select+" 노란색이 가득 차면 성공!";
    }else{
      displayPrompt(q,fb);
      $("hint").textContent=fb?(fb.ok?"정답이에요.":(fb.side===-1?"시간 초과":"오답")+" · 하트 −1　정답은 "+q.answers[q.correct]+"입니다."):
        game.release?lower+"　시간 정지":reader.active?select+"　낭독 중 · "+Math.ceil(12-game.questionTime)+"초 남음":select+"　"+Math.max(0,Math.ceil(12-game.questionTime))+"초";
    }
    for(let n=0;n<2;n++){
      const box=$("choice"+n);
      const value=game.practice?(n?"오른쪽":"왼쪽"):q.answers[n];
      box.querySelector("small").textContent=cam?(n?"오른손 들기":"왼손 들기"):(n?"오른손 →":"← 왼손");
      box.querySelector("b").textContent=value;
      box.querySelector("b").classList.toggle("long",value.length>4);
      box.disabled=!!game.practice || !!fb;
      box.className="choice"+(fb && n===q.correct?" right":fb && n===fb.side?" wrong":game.hand===n?" held":"");
      box.style.setProperty("--fill",(game.hand===n?clamp(game.hold/.6,0,1)*100:0)+"%");
    }
  }else if(st===1){
    const phase=phaseAt(game.elapsed);
    $("reference").textContent="사울의 궁정　·　"+waves[phase].label+"　·　30초 동안 버티기";
    $("prompt").textContent=["줄무늬가 보이면 옆으로 피하세요.","속도가 빨라져요. 빈 곳으로 이동하세요.","두 줄이 보이면 빈 곳을 찾아 피하세요."][phase];
    $("hint").textContent=mode==="cam"?(game.seated?"상체를 왼쪽이나 오른쪽으로 기울이세요. 요나단의 하트는 손으로 받으세요.":"발을 옮기거나 몸을 기울이세요. 요나단의 하트는 손으로 받으세요."):"← → 이동　·　A 또는 D로 해당 손 들기　·　하트 주머니를 손에 닿게 하세요.";
  }else{
    $("reference").textContent="다윗성　·　사무엘하 6장　|　"+(game.elapsed>=20?"추가 시간 ":"남은 시간 ")+Math.max(0,Math.ceil((game.elapsed>=20?30:20)-game.elapsed))+"초　·　"+(sound?trackInfo:"소리 꺼짐");
    const cue=danceCue(game.beats);
    $("prompt").textContent=game.beats===8?"여덟 박 완성!":cue.count+"박　"+cue.name+(mode==="key"?(cue.side===-1?"　←":"　→"):"");
    $("hint").textContent=mode==="cam"?cue.hint:"시범 다윗을 따라 "+(cue.side<0?"왼쪽 ←":"오른쪽 →")+" 방향키를 누르세요.";
    const meter=$("beatbar");if(!meter.children.length)for(let i=0;i<8;i++)meter.append(document.createElement("i"));
    [...meter.children].forEach((e,i)=>e.classList.toggle("on",i<game.beats));
  }
}
function resetDrama(){
  reader.reset();$("reader").hidden=true;
  score.pause();drama.reset();
  $("film").hidden=true;$("dock").inert=false;
  $("filmText").textContent="";$("shout").hidden=true;
}
function paintFilm(){
  // The film is authored at 30 fps. Keep input, audio and game ticks independent.
  const frame=Math.floor(drama.time*30);
  if(frame===filmFrame)return;
  filmFrame=frame;
  drawIntro(filmContext,scene.back,drama.stage,drama.time);
  const text=drama.line?scenes[drama.stage].name+"  "+drama.line:"";
  if($("filmText").textContent!==text)$("filmText").textContent=text;
}
function openFilm(){
  resetDrama();drama.reset(game.stage);filmFrame=-1;
  keys.clear();game.resetInput();
  $("toast").textContent="";$("film").hidden=false;$("dock").inert=true;
  paintFilm();
}
function finishFilm(){
  if(screen!=="play" || dialog || $("film").hidden)return;
  if(drama.intro){drama.skip();score.pause();}
  keys.clear();game.resetInput();
  // Replace the previous stage behind the film before revealing the canvas.
  const pose=mode==="cam"?live?.at(performance.now()):null;
  scene.draw(game,rig(game.stage,0,pose,vision.aspect||1,game.seated,neutral,game.score),performance.now()/1000);
  $("film").hidden=true;$("dock").inert=false;$("filmText").textContent="";
  prev=performance.now();
  rendered="";updateHud();syncMusic();
}
function showShout(){
  const bubble=$("shout"),shout=drama.shout;
  bubble.hidden=!shout || game.status!=="play";
  if(!bubble.hidden && bubble.lastElementChild.textContent!==shout.text){
    bubble.lastElementChild.textContent=shout.text;
  }
}
function startStage(retry=false){
  if(retry)game.retry();
  else game.enter(game.stage+1);
  if(game.stage===2){
    trackInfo="기본 박자";
    music.start(sessionTracks);
  }
  court.x=0;winDelay=0;play();
  if(game.stage>0)openFilm();else resetDrama();
  if(!trackingPause()){syncMusic();tone(522);}
}
function drawCountdown(){
  const label=countdown.paused?"자동 진행 멈춤":countdown.seconds+"초 뒤 자동 시작";
  if($("remaining").textContent!==label)$("remaining").textContent=label;
  $("timebar").style.transform="scaleX("+countdown.left/5+")";
}
function toggleCountdown(){
  if(dialog!=="between")return;
  countdown.paused=!countdown.paused;
  $("holdCountdown").textContent=countdown.paused?"자동 진행 재개":"잠시 멈춤";
  prev=performance.now();
  drawCountdown();
}
function stepStatus(now){
  if(dialog || game.status==="play")return;
  if(game.status==="between"){
    const next=game.stage+1;
    const instruction=next===1?"말씀 "+game.score+"문제 정답 · 하트 "+game.life+"개\n30초간 줄무늬를 피하고 하트를 손으로 받으세요.\n"+(mode==="key"?"← → 이동　·　A 왼손　·　D 오른손":game.seated?"상체를 좌우로 기울여 보세요.":"양옆에 움직일 공간을 확인하세요."):
      "30초 통과! 첫 동작은 왼손 인사! 시범 다윗과 8박을 채워요.\n"+(mode==="key"?"← → 방향키를 번갈아 누르세요.":"다리를 움직일 필요 없이 금색 원에 맞춰 손을 들어요.")+"\n음악은 화면 위 소리 버튼으로 켜고 끌 수 있어요.";
    countdown.reset();
    panel("between","다음 장면　/　0"+(next+1),chapters[next],instruction,
      [["바로 시작",()=>startStage(),"primary"],["잠시 멈춤",toggleCountdown],["다음 참가자",home,"textbtn"]]);
    $("panelbtns").children[1].id="holdCountdown";
    drawCountdown();
  }else if(game.status==="win"){
    if(!winDelay){vision.stop();winDelay=now+1400;return;}if(now<winDelay)return;
    panel("win","다윗의 여정　·　세 장면 완주","축하해요!","다윗과 함께 모든 도전을 해냈어요!\n말씀 "+game.score+" / 5  ·  사울의 궁정 30초  ·  축제 8박\n이제 수금 공방에서 나만의 선율을 연주해 보세요.",[["다음 참가자",home,"primary"]]);
  }else{
    const retry=["하트 3개로 연습부터 시작합니다.","퀴즈 점수는 그대로, 하트 3개로 30초에 다시 도전합니다.","퀴즈와 궁정 기록을 유지하고 첫 동작부터 시작합니다."];
    panel("fail","다윗의 여정　/　0"+(game.stage+1),"다시 도전할까요?",game.reason+"\n"+retry[game.stage],
      [["이 장면 다시",()=>startStage(true),"primary"],["다음 참가자",home]]);
  }
}
function keysInput(dt){
  const l=keys.has("ArrowLeft"),r=keys.has("ArrowRight"),dir=Number(r)-Number(l);
  const move=game.stage===1?court.step(dt,dir):0;
  return {hand:l&&r?2:l?0:r?1:-1,move,dance:dir,left:game.stage===0?l:keys.has("KeyA"),right:game.stage===0?r:keys.has("KeyD"),sway:game.stage===2?dir:0};
}
function step(now){
  const delta=Math.max(0,(now-prev)/1000),dt=Math.min(.075,delta);prev=now;
  if(screen==="play" && scene){
    // Freeze the last rendered pose behind overlays. An intermission advances
    // only while visible and leaves failure, recovery and finale screens alone.
    if(dialog || document.hidden){
      if(dialog==="win" && !document.hidden)finale.advance(delta);
      if(dialog==="between" && !document.hidden && !countdown.paused){
        if(countdown.step(delta))startStage();
        else drawCountdown();
      }
      requestAnimationFrame(step);
      return;
    }
    if(trackingPause()){
      score.pause();music.pause();reader.pause();
      requestAnimationFrame(step);
      return;
    }
    if(drama.intro){
      drama.step(delta);
      if(drama.intro)paintFilm();
      else finishFilm();
      score.sync(drama,sound);
      if(now>toastUntil && $("toast").textContent)$("toast").textContent="";
      requestAnimationFrame(step);
      return;
    }
    const pose=live?.at(now);
    const input=mode==="key"?keysInput(dt):pose&&base
      ? actions(game.stage===1?pose:live.target,base,game.seated,live.raw):neutral;
    if(mode==="cam"){
      input.seated=game.seated;
      if(game.stage===1)input.move=court.step(dt,0,input.dodge??court.x);
      input.frame=sample;
      if(live?.partial){input.gesture=null;input.partial=true;}
    }
    let j;
    if(game.stage===2 && mode==="key" && (game.beatHold || game.beats)){
      j=game.beatHold ? dancePose(game.beats,game.beatHold,372,false)
        : dancePose(game.beats-1,.14+game.elapsed-game.lastBeat,372,false);
    }else j=rig(game.stage,input.move,pose,vision.aspect||1,game.seated,input,game.score);
    if(game.stage===1)strideMotion.apply(j,dt,input,!!pose);
    const practicing=game.practice;
    const question=game.stage===0 && !practicing && !game.feedback && game.status==="play" && sound
      ?game.questions[game.index]:null;
    if(question || reader.question)input.reading=reader.tick(question,now,audio,score.buffers[4]);
    if(input.reading)j.reading=reader.mouth(now);
    drama.step(dt);
    game.tick(dt,input,j);
    if(game.feedback && reader.question)reader.reset();
    if(practicing && !game.practice)openFilm();
    if(game.stage===2)syncMusic();
    scene.draw(game,j,now/1000);
    for(const event of game.events.splice(0)){
      if(event==="throw")drama.thrown();
      if(event==="warning")tone(196,.095);
      if(event==="practice")tone(660,.18);
      if(event==="rhythm" && !music.playing){
        const root=[196,247,262,220][Math.floor(game.pulse/4)%4];
        tone(game.pulse%2===0?root:root*1.5,.12);
        if(game.pulse%4===0)tone(root*2,.16,.23);
      }
      if(event==="beat")tone([262,330,392,523,392,440,494,523][game.beats-1]||440,.23);
      if(event==="yes"){tone(523);tone(659,.16,.09);}if(event==="no"||event==="hit")tone(155,.22);
      if(event==="hit")note("하트 −1",.9);if(event==="gift"){note("요나단의 선물 · 하트 회복");tone(660,.18);}
      if(event==="win"){tone(659,.28,.12);tone(784,.4,.32);}
    }
    if(now>toastUntil && $("toast").textContent)$("toast").textContent="";
    showShout();
    score.sync(drama,sound && game.status==="play",reader.active);
    if(!dialog){updateHud();stepStatus(now);}
  }
  requestAnimationFrame(step);
}
async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await $("board").requestFullscreen();}catch{note("브라우저에서 F11을 눌러 전체 화면으로 전환하세요.");}}
$("full").onclick=fullscreen;$("audio").onclick=toggleAudio;$("pause").onclick=pause;
$("skipFilm").onclick=finishFilm;
$("reader").onclick=()=>{
  if(screen==="play" && !dialog && !drama.intro && !reader.active && reader.question && !game.feedback){
    unlock();reader.reset();$("reader").hidden=true;
  }
};
$("skipPractice")?.addEventListener("click",()=>{
  if(screen!=="play" || dialog || !game.practice)return;
  game.skipPractice();openFilm();updateHud();
});
for(const side of [0,1]){
  $("choice"+side).onclick=()=>{
    if(screen==="play" && !dialog && !drama.intro && game.stage===0 && game.status==="play" && !game.practice && !game.feedback){
      reader.reset();game.answer(side);updateHud();
    }
  };
}
$("seated").onchange=()=>{if(screen==="cal" && !cameraError)resetTracking();};
$("admin").onclick=()=>{
  if(screen!=="home" || dialog)return;
  screen="settings";$("admin").hidden=true;$("home").hidden=true;
  $("headinfo").textContent="관리자 설정";
  $("footerLeft").textContent="이 PC · 현재 브라우저 전용";
  $("footerRight").textContent=location.protocol==="file:"?"단일 파일 · 저장 여부를 확인하세요":"같은 주소와 프로필로 다시 여세요";
  settings.open();
};
document.addEventListener("keydown",e=>{
  if(screen==="settings" || e.ctrlKey || e.altKey || e.metaKey)return;
  if(e.code==="KeyF"&&!e.repeat){e.preventDefault();fullscreen();return;}
  if((e.code==="KeyP"||e.code==="Escape")&&!e.repeat){
    if(dialog==="between")toggleCountdown();
    else if(dialog==="pause")closePanel();
    else pause();
    return;
  }
  if(screen==="play" && drama.intro && !dialog){
    if(e.code==="Space" && document.activeElement?.tagName!=="BUTTON"){
      e.preventDefault();if(!e.repeat)finishFilm();
    }
    return;
  }
  if(["ArrowLeft","ArrowRight","KeyA","KeyD"].includes(e.code) && screen==="play" && !dialog){e.preventDefault();if(!e.repeat)keys.add(e.code);}
});
document.addEventListener("keyup",e=>keys.delete(e.code));window.addEventListener("blur",()=>keys.clear());
document.addEventListener("visibilitychange",()=>{keys.clear();if(document.hidden){settings.stopPreview();if(screen==="cal" && !cameraError)resetTracking();if(dialog==="between" && !countdown.paused)toggleCountdown();else pause();}});
window.addEventListener("pagehide",()=>{reader.reset();vision.stop();score.pause();music.stop();settings.stopPreview();});
document.addEventListener("fullscreenchange",()=>{$("full").textContent=document.fullscreenElement?"⛶ 창으로":"⛶ 전체 화면";});
async function init(){
  const [bg,form]=await Promise.all([loadImage("./assets/chapters.png"),loadImage("./assets/david.png"),settings.load()]);
  scene=new Scene($("world"),bg,new Character(form));home();
  $("camera").disabled=$("keyboard").disabled=false;
  $("camera").onclick=()=>setupCamera();$("keyboard").onclick=()=>beginKey();requestAnimationFrame(step);
}
init().catch(e=>panel("error","실행 오류","게임 자료를 열 수 없어요",e.message,[["다시 열기",()=>location.reload(),"primary"]]));


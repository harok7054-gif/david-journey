import {Journey,chapters,questions,clamp,danceCue,phaseAt,waves} from "./engine.js";
import {Character,rig,danceRig} from "./character.js";
import {Scene} from "./scene.js";
import {actions,baseline,rightRaised,smoothPose,valid} from "./pose.js";
import {Vision} from "./camera.js";
import {PlayerLock} from "./tracking.js";

const $=id=>document.getElementById(id);
const keys=new Set(),game=new Journey(),neutral={hand:-1,move:0,dance:0};
let mode="key",screen="home",dialog="",scene,prev=performance.now(),automatic=0,rendered="",keyMove=0,tracker=null,live=null,base=null;
let lastGood=0,stats=null,sample=0,missing=false,sound=false,audio=null,toastUntil=0,winDelay=0;
const vision=new Vision($("video"),onPeople,visionStatus);
const loadImage=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error("그림 파일을 열 수 없습니다. "+src));i.src=src;});
function tone(f,d=.12,delay=0){
  if(!sound || !audio)return;
  const t=audio.currentTime+delay,o=audio.createOscillator(),v=audio.createGain();
  o.type="sine";o.frequency.value=f;v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(.085,t+.013);
  v.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(v);v.connect(audio.destination);o.start(t);o.stop(t+d);
}
function toggleAudio(){
  sound=!sound;
  if(sound){audio??=new AudioContext();audio.resume().catch(()=>{});tone(524);}
  $("audio").textContent=sound?"소리 켜짐":"소리 꺼짐";$("audio").setAttribute("aria-label",sound?"소리 끄기":"소리 켜기");
}
function note(txt,time=1.5){$("toast").textContent=txt;toastUntil=performance.now()+time*1000;}
function closePanel(){dialog="";automatic=0;$("overlay").hidden=true;$("cameraUI").hidden=true;keys.clear();}
function panel(kind,tag,title,body,buttons,camera=false){
  dialog=kind;automatic=0;keys.clear();$("overlay").hidden=false;$("cameraUI").hidden=!camera;
  $("eyebrow").textContent=tag;$("panelTitle").textContent=title;$("panelText").textContent=body;
  const row=$("panelbtns");row.replaceChildren();
  buttons.forEach(([name,click,style="secondary"])=>{const b=document.createElement("button");b.textContent=name;b.className=style;b.addEventListener("click",click);row.append(b);});
}
function home(){
  vision.stop();screen="home";mode="key";winDelay=0;game.begin();base=null;live=null;tracker=null;keyMove=0;missing=false;
  closePanel();$("home").hidden=false;$("playarea").hidden=true;$("pause").hidden=true;$("headinfo").textContent="크리스마스 부스 · v2";
  $("footerLeft").textContent="영적 황제, 다윗";$("footerRight").textContent="세계로교회 크리스마스";$("toast").textContent="";
}
function beginKey(retain=false){
  vision.stop();mode="key";live=null;tracker=null;missing=false;keyMove=0;game.seated=false;
  if(!retain)game.begin();
  play();note("키보드 모드 · 두 방향키를 번갈아 사용하세요.",2.5);
}
function play(){
  game.seated=mode==="cam" && tracker.seated;
  screen="play";closePanel();$("home").hidden=true;$("playarea").hidden=false;$("pause").hidden=false;
  $("headinfo").textContent=mode==="cam"?"웹캠 · YOLO · 참가자 고정":"키보드 체험";rendered="";prev=performance.now();
  $("footerLeft").textContent=mode==="cam"?($("seated").checked?"웹캠 · 앉은 자세":"웹캠 · 전신 동작"):"키보드 체험";
  $("footerRight").textContent="F 전체 화면　·　P 일시정지";updateHud();
}
function pause(){
  if(screen!=="play" || game.status!=="play" || dialog)return;
  panel("pause","진행자 메뉴","잠시 멈췄어요","문제와 남은 하트는 그대로 이어집니다.",[
    ["이어서 하기",()=>{closePanel();prev=performance.now();},"primary"],
    ...(mode==="cam"?[["참가자 다시 선택",()=>setupCamera(true,true)],["키보드로 이어가기",()=>beginKey(true)]]:[]),
    ["처음 화면",home,"textbtn"]]);
}
function visionStatus(msg,error=false){
  const friendly={NotAllowedError:"브라우저 주소 옆의 카메라 권한을 허용한 뒤 다시 연결하세요.",NotFoundError:"웹캠을 연결한 뒤 다시 연결하세요.",NotReadableError:"다른 앱의 카메라 사용을 닫은 뒤 다시 연결하세요."};
  $("visionStatus").textContent=friendly[msg]||msg;
  if(error && screen==="play" && dialog!=="cal"){
    panel("offline","웹캠 연결","카메라가 멈췄어요",$("visionStatus").textContent,[
      ["카메라 다시 연결",()=>setupCamera(true,false),"primary"],["키보드로 이어가기",()=>beginKey(true)],["처음 화면",home,"textbtn"]]);
  }
}
function resetTracking(){
  tracker=new PlayerLock($("seated").checked);
  base=null;live=null;lastGood=0;missing=false;
  sample=0;
  stats={frames:0,detected:0,strict:0,accepted:0};
  $("calfill").style.width="0%";
  $("calStats").textContent="";
  $("guide").getContext("2d").clearRect(0,0,$("guide").width,$("guide").height);
  $("holdTime").textContent="3초";
  $("visionStatus").textContent="참가자 한 분만 오른손을 들어 주세요.";
}
async function setupCamera(retain=false,reuse=false){
  mode="cam";
  if(!retain)game.begin();
  screen="cal";resetTracking();
  $("home").hidden=false;$("playarea").hidden=true;$("pause").hidden=true;
  panel("cal","참가자 선택　/　YOLO","오른손을 3초간 들어 주세요",
    "참가자 한 분만 오른손을 어깨 위로 들고 왼손은 내려 주세요.",[
    ["카메라 다시 연결",()=>setupCamera(retain,false),"secondary"],
    [retain?"키보드로 이어가기":"키보드로 체험",()=>beginKey(retain),"textbtn"],
    ["처음 화면",home,"textbtn"]],true);
  if(reuse && vision.stream)return;
  visionStatus("카메라를 준비하고 있습니다.");
  try{await vision.start();}
  catch(e){if(screen==="cal" && mode==="cam")visionStatus(e.name==="Error"?e.message:e.name,true);}
}
function reportFrame(people,person,ms,latency){
  stats.frames++;
  if(people.length)stats.detected++;
  if(person && valid(person.j,tracker.seated,true))stats.strict++;
  if(person && valid(person.j,tracker.seated))stats.accepted++;
  const pct=n=>Math.round(n/stats.frames*100)+"%";
  const report=stats.frames+"프레임　검출 "+pct(stats.detected)+"　자세 v1 "+pct(stats.strict)+" / v2 "+pct(stats.accepted);
  $("calStats").textContent=report;
  $("headinfo").title=report+"　추론 "+Math.round(ms)+" ms · 전체 "+Math.round(latency)+" ms";
}
function onPeople(people,ms,latency,capturedAt){
  if(!tracker || mode!=="cam" || screen==="home" || document.hidden)return;
  const now=performance.now();
  const frame=tracker.update(people,capturedAt);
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
      incomplete:hint,holding:"표시된 분의 오른손을 그대로 유지하세요.",locked:"참가자를 확인했어요."
    };
    visionStatus(instructions[phase]);
    if(phase!=="locked")return;
    base=baseline(person.j);live=person.j;lastGood=now;
    game.release=true;game.neutralTime=0;game.hold=0;game.hand=-1;
    game.beatHold=0;game.beatFrame=null;
    play();note("참가자 고정 완료 · 두 손을 먼저 내려 주세요.",2);
    return;
  }
  if(phase!=="locked"){
    missing=phase;
    return;
  }
  live=smoothPose(live,person.j,now-lastGood);
  sample++;lastGood=now;
  if(missing){
    missing=false;
    if(game.stage===0){game.release=true;game.neutralTime=0;}
    note("같은 참가자를 확인했어요. 계속해 주세요.");
  }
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
  if(performance.now()-lastGood>500 && !missing)missing="missing";
  if(!missing)return false;
  game.hold=0;game.hand=-1;game.beatHold=0;game.beatFrame=null;
  const msg=missing==="confirm"?"잠시 멈춤 · 원래 자리에서 오른손만 들어 주세요.":
    missing==="returning"?"참가자를 확인하고 있어요.":"인식 대기 · 원래 위치로 돌아와 주세요.";
  $("toast").textContent=msg+"　P 진행자 메뉴";
  return true;
}
function updateHud(){
  const st=game.stage,q=questions[game.index],fb=game.feedback;
  const sig=[st,game.index,game.life,game.score,!!fb,fb?.side,game.beats,Math.floor(game.elapsed),Math.ceil(game.questionTime),game.hand,Math.round(game.hold*20),mode,game.release,game.seated].join("/");
  if(sig===rendered)return;rendered=sig;
  $("chaptercount").textContent="다윗의 여정　/　"+String(st+1).padStart(2,"0")+" · 03";$("stagetitle").textContent=chapters[st];
  $("hp").innerHTML="♥".repeat(game.life)+'<span class="empty">'+"♡".repeat(3-game.life)+"</span>";$("hp").setAttribute("aria-label","하트 "+game.life+"개");
  $("clock").textContent=st===0?(game.index+1)+" / 5":st===1?Math.max(0,Math.ceil(30-game.elapsed))+"초":game.beats+" / 8박";
  $("answers").hidden=st!==0;$("beatbar").hidden=st!==2;
  if(st===0){
    $("reference").textContent="사무엘상 17장 "+q.verse+"절　·　"+q.who+"　|　"+(fb?"정답 풀이":"말씀 퀴즈");
    $("prompt").textContent="“"+(fb?q.line.replace("□",q.answers[q.correct]):q.line)+"”";
    $("hint").textContent=fb?(fb.ok?"정답이에요.":fb.side===-1?"응답 시간이 지났어요. 정답을 확인하세요.":"정답을 확인하세요."):(mode==="cam"?"빈칸에 맞는 쪽의 손을 0.6초 드세요.":"← 또는 → 방향키를 0.6초 누르세요.")+"　"+Math.max(0,Math.ceil(12-game.questionTime))+"초";
    if(!fb && mode==="cam" && game.release)$("hint").textContent="먼저 양손을 어깨 아래로 내려 주세요.";
    for(let n=0;n<2;n++){
      const box=$("choice"+n);box.querySelector("b").textContent=q.answers[n];
      box.className="choice"+(fb && n===q.correct?" right":fb && n===fb.side?" wrong":game.hand===n?" held":"");
      box.style.setProperty("--fill",(game.hand===n?clamp(game.hold/.6,0,1)*100:0)+"%");
    }
  }else if(st===1){
    const phase=phaseAt(game.elapsed);
    $("reference").textContent="사울의 궁정　·　"+waves[phase].label+"　·　30초 동안 버티기";
    $("prompt").textContent=["줄무늬가 보이면 옆으로 피하세요.","속도가 빨라져요. 빈 곳으로 이동하세요.","마지막 10초! 두 줄무늬를 함께 피하세요."][phase];
    $("hint").textContent=mode==="cam"?"발을 옮기거나 몸을 기울이세요. 요나단의 하트는 손으로 받으세요.":"← → 이동　·　A 또는 D로 해당 손 들기　·　하트 주머니를 손에 닿게 하세요.";
  }else{
    $("reference").textContent="다윗성　·　사무엘하 6장　|　"+(game.elapsed>=20?"추가 시간 ":"남은 시간 ")+Math.max(0,Math.ceil((game.elapsed>=20?30:20)-game.elapsed))+"초";
    const cue=danceCue(game.beats,game.seated);
    $("prompt").textContent=game.beats===8?"여덟 박 완성!":cue.direction+" "+cue.name+"　"+(cue.side===-1?"←":"→");
    $("hint").textContent=mode==="cam"?cue.hint:"시범 다윗을 따라 "+(cue.side<0?"왼쪽 ←":"오른쪽 →")+" 방향키를 누르세요.";
    const meter=$("beatbar");if(!meter.children.length)for(let i=0;i<8;i++)meter.append(document.createElement("i"));
    [...meter.children].forEach((e,i)=>e.classList.toggle("on",i<game.beats));
  }
}
function nextStage(){game.enter(game.stage+1);play();tone(522);}
function stepStatus(now){
  if(dialog || game.status==="play")return;
  if(game.status==="between"){
    const next=game.stage+1;
    panel("between","다음 장면　/　0"+(next+1),chapters[next],next===1?"말씀 "+game.score+"문제를 맞혔어요. 10초마다 더 빨라져요. 줄무늬를 피하고 하트는 손으로 받으세요.":"30초를 버텼어요. 오른편의 시범 다윗을 따라 네 가지 동작을 양쪽으로 해 보세요.",[["바로 시작",nextStage,"primary"]]);
    automatic=now+3000;
  }else if(game.status==="win"){
    if(!winDelay){winDelay=now+1400;return;}if(now<winDelay)return;
    panel("win","세 장면 완주","다윗의 여정을 마쳤어요","말씀 "+game.score+" / 5  ·  사울의 궁정 30초  ·  축제 8박\n이제 수금 공방에서 나만의 네 음을 연주해 보세요.",[["다음 참가자",home,"primary"]]);
  }else panel("fail","다윗의 여정　/　0"+(game.stage+1),"다시 도전할까요?",game.reason+"\n처음부터 하트 세 개로 다시 시작할 수 있어요.",[["다시 도전",()=>mode==="cam"?setupCamera(false,true):beginKey(),"primary"],["처음 화면",home,"textbtn"]]);
}
function keysInput(dt){
  const l=keys.has("ArrowLeft"),r=keys.has("ArrowRight"),dir=Number(r)-Number(l);
  if(game.stage===1)keyMove=clamp(keyMove+dir*dt*1.05,-1,1);else keyMove=0;
  return {hand:l&&r?2:l?0:r?1:-1,move:keyMove,dance:dir,left:game.stage===0?l:keys.has("KeyA"),right:game.stage===0?r:keys.has("KeyD"),sway:game.stage===2?dir:0};
}
function step(now){
  const dt=Math.min(.075,Math.max(0,(now-prev)/1000));prev=now;
  if(screen==="play" && scene){
    if(automatic && now>=automatic)nextStage();
    const lost=trackingPause();
    const input=mode==="key"?keysInput(dialog?0:dt):live&&base?actions(live,base,$("seated").checked):neutral;
    if(mode==="cam"){
      input.seated=game.seated;
      input.frame=sample;
    }
    const j=game.stage===2 && mode==="key" && input.dance
      ? danceRig(danceCue(game.beats).move,input.dance,1,372)
      : rig(game.stage,input.move,mode==="cam"?live:null,vision.aspect||1,game.seated,input,game.score);
    if(!dialog && !lost && !document.hidden)game.tick(dt,input,j);
    scene.draw(game,j,now/1000);
    for(const event of game.events.splice(0)){
      if(event==="warning")tone(196,.095);
      if(event==="rhythm"){
        const root=[196,247,262,220][Math.floor(game.pulse/4)%4];
        tone(game.pulse%2===0?root:root*1.5,.12);
        if(game.pulse%4===0)tone(root*2,.16,.23);
      }
      if(event==="beat")tone([262,330,392,523,392,440,494,523][game.beats-1]||440,.23);
      if(event==="yes"){tone(523);tone(659,.16,.09);}if(event==="no"||event==="hit")tone(155,.22);
      if(event==="hit")note("하트 −1",.9);if(event==="gift"){note("요나단의 선물 · 하트 회복");tone(660,.18);}
      if(event==="win"){tone(659,.28,.12);tone(784,.4,.32);}
    }
    if(!lost && now>toastUntil)$("toast").textContent="";
    if(!dialog){updateHud();stepStatus(now);}
  }
  requestAnimationFrame(step);
}
async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await $("board").requestFullscreen();}catch{note("브라우저에서 F11을 눌러 전체 화면으로 전환하세요.");}}
$("full").onclick=fullscreen;$("audio").onclick=toggleAudio;$("pause").onclick=pause;
$("seated").onchange=resetTracking;
document.addEventListener("keydown",e=>{
  if(e.code==="KeyF"&&!e.repeat){e.preventDefault();fullscreen();return;}
  if((e.code==="KeyP"||e.code==="Escape")&&!e.repeat){
    if(dialog==="pause"){closePanel();prev=performance.now();}else pause();return;
  }
  if(["ArrowLeft","ArrowRight","KeyA","KeyD"].includes(e.code) && screen==="play" && !dialog){e.preventDefault();keys.add(e.code);}
});
document.addEventListener("keyup",e=>keys.delete(e.code));window.addEventListener("blur",()=>keys.clear());
document.addEventListener("visibilitychange",()=>{keys.clear();if(document.hidden){if(screen==="cal")resetTracking();pause();}});
window.addEventListener("pagehide",()=>vision.stop());document.addEventListener("fullscreenchange",()=>{$("full").textContent=document.fullscreenElement?"⛶ 창으로":"⛶ 전체 화면";});
async function init(){
  const [bg,form]=await Promise.all([loadImage("./assets/chapters.png"),loadImage("./assets/david.png")]);
  scene=new Scene($("world"),bg,new Character(form));home();
  $("camera").onclick=()=>{winDelay=0;setupCamera();};$("keyboard").onclick=()=>{winDelay=0;beginKey();};requestAnimationFrame(step);
}
init().catch(e=>panel("error","실행 오류","게임 자료를 열 수 없어요",e.message,[["다시 열기",()=>location.reload(),"primary"]]));


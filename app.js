import {Journey,chapters,questions,clamp,point,mix} from "./engine.js";
import {Character,rig} from "./character.js";
import {Scene} from "./scene.js";
import {Vision,actions,baseline,choose,valid} from "./pose.js";

const $=id=>document.getElementById(id);
const keys=new Set(),game=new Journey(),neutral={hand:-1,move:0,dance:0};
let mode="key",screen="home",dialog="",scene,prev=performance.now(),automatic=0,rendered="",keyMove=0,lock=null,live=null,base=null;
let lastGood=0,stableSince=0,lastDelivery=0,recoverSince=0,missing=false,camError=false,sound=false,audio=null,toastUntil=0,winDelay=0;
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
  vision.stop();screen="home";mode="key";game.begin();base=null;live=null;lock=null;keyMove=0;missing=false;
  closePanel();$("home").hidden=false;$("playarea").hidden=true;$("pause").hidden=true;$("headinfo").textContent="크리스마스 부스";
  $("footerLeft").textContent="영적 황제, 다윗";$("footerRight").textContent="세계로교회 크리스마스";$("toast").textContent="";
}
function beginKey(retain=false){
  vision.stop();mode="key";live=null;lock=null;missing=false;keyMove=0;
  if(!retain)game.begin();
  play();note("키보드 모드 · 두 방향키를 번갈아 사용하세요.",2.5);
}
function play(){
  screen="play";closePanel();$("home").hidden=true;$("playarea").hidden=false;$("pause").hidden=false;
  $("headinfo").textContent=mode==="cam"?"웹캠 · YOLO":"키보드 체험";rendered="";prev=performance.now();
  $("footerLeft").textContent=mode==="cam"?($("seated").checked?"웹캠 · 앉은 자세":"웹캠 · 전신 동작"):"키보드 체험";
  $("footerRight").textContent="F 전체 화면　·　P 일시정지";updateHud();
}
function pause(){
  if(screen!=="play" || game.status!=="play" || dialog)return;
  panel("pause","진행자 메뉴","잠시 멈췄어요","문제와 남은 하트는 그대로 이어집니다.",[
    ["이어서 하기",()=>{closePanel();prev=performance.now();},"primary"],
    ...(mode==="cam"?[["다시 보정",()=>setupCamera(true,true)],["키보드로 이어가기",()=>beginKey(true)]]:[]),
    ["처음 화면",home,"textbtn"]]);
}
function visionStatus(msg,error=false){
  const friendly={NotAllowedError:"브라우저 주소 옆의 카메라 권한을 허용한 뒤 다시 연결하세요.",NotFoundError:"웹캠을 연결한 뒤 다시 연결하세요.",NotReadableError:"다른 앱의 카메라 사용을 닫은 뒤 다시 연결하세요."};
  $("visionStatus").textContent=friendly[msg]||msg;camError=error;
  if(error && screen==="play" && dialog!=="cal"){
    panel("offline","웹캠 연결","카메라가 멈췄어요",$("visionStatus").textContent,[
      ["카메라 다시 연결",()=>setupCamera(true,false),"primary"],["키보드로 이어가기",()=>beginKey(true)],["처음 화면",home,"textbtn"]]);
  }
}
async function setupCamera(retain=false,reuse=false){
  mode="cam";if(!retain)game.begin();screen="cal";base=null;lock=null;live=null;stableSince=0;lastGood=0;lastDelivery=0;recoverSince=0;missing=false;camError=false;
  $("home").hidden=false;$("playarea").hidden=true;$("pause").hidden=true;$("calfill").style.width="0";
  panel("cal","웹캠 보정","다윗과 마주 서세요","중앙에 한 사람만 서서 양손을 내리세요. 온몸이 1초간 잡히면 시작합니다.",[
    ["카메라 다시 연결",()=>setupCamera(retain,false),"secondary"],[retain?"키보드로 이어가기":"키보드로 체험",()=>beginKey(retain),"textbtn"],["처음 화면",home,"textbtn"]],true);
  visionStatus("카메라를 준비하고 있습니다.");
  if(reuse && vision.stream){visionStatus("중앙에서 양손을 내리고 잠시 기다리세요.");return;}
  try{await vision.start();}catch(e){if(screen==="cal" && mode==="cam")visionStatus(e.name==="Error"?e.message:e.name,true);}
}
function onPeople(people,ms){
  const now=performance.now(),p=choose(people,lock),seated=$("seated").checked;
  // A long gap between frames must not count as a second of stable calibration.
  const interrupted=lastDelivery && now-lastDelivery>650;lastDelivery=now;
  if(interrupted){stableSince=0;recoverSince=0;}
  if(screen==="cal")paintGuide(p?.j);
  if(!p || !valid(p.j,seated)){
    stableSince=0;recoverSince=0;
    if(screen==="cal"){$("calfill").style.width="0";visionStatus(seated?"어깨부터 골반, 두 손까지 화면 안에 두세요.":"양쪽 손목과 발목까지 화면 안에 두세요.");if(now-lastGood>550)lock=null;}
    return;
  }
  const smooth=live && !interrupted && now-lastGood<550;
  live=p.j.map((v,i)=>smooth?{...mix(live[i],v,.70),c:v.c}:v);lock=p;lastGood=now;
  if(screen==="cal"){
    if(live[9].y<live[5].y || live[10].y<live[6].y){stableSince=0;$("calfill").style.width="0";visionStatus("보정을 위해 두 손을 어깨 아래로 내려 주세요.");return;}
    stableSince||=now;
    const progress=clamp((now-stableSince)/1000,0,1);$("calfill").style.width=(progress*100)+"%";visionStatus("관절 확인 중 · "+Math.round(progress*100)+"%");
    if(progress===1){base=baseline(live);missing=false;play();note("웹캠 연결 완료 · 왼손을 들면 왼쪽이 선택됩니다.",2.5);}
  }else if(missing && screen==="play"){
    recoverSince||=now;if(now-recoverSince>=1000){missing=false;recoverSince=0;note("동작 인식이 돌아왔어요.");}
  }
  $("headinfo").title="YOLO 추론 "+Math.round(ms)+" ms";
}
function paintGuide(j){
  const v=$("video"),cv=$("guide");if(!v.videoWidth)return;
  cv.width=v.videoWidth;cv.height=v.videoHeight;
  const c=cv.getContext("2d");c.clearRect(0,0,cv.width,cv.height);if(!j)return;
  c.lineWidth=Math.max(3,cv.width/190);c.strokeStyle="#93f6ce";
  for(const [a,b] of [[5,6],[5,7],[7,9],[6,8],[8,10],[5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16]]){
    if(j[a].c<.5||j[b].c<.5)continue;c.beginPath();c.moveTo(j[a].x*cv.width,j[a].y*cv.height);c.lineTo(j[b].x*cv.width,j[b].y*cv.height);c.stroke();
  }
}
function trackingPause(){
  if(screen!=="play" || mode!=="cam" || dialog || game.status!=="play")return false;
  if(performance.now()-lastGood>500){if(!missing){game.hold=0;game.hand=-1;}missing=true;recoverSince=0;}
  if(missing){
    $("toast").textContent="동작 인식 대기 · 표시에 서서 1초간 자세를 잡아 주세요.  P 진행자 메뉴";return true;
  }
  return false;
}
function updateHud(){
  const st=game.stage,q=questions[game.index],fb=game.feedback;
  const sig=[st,game.index,game.life,game.score,!!fb,fb?.side,game.beats,Math.floor(game.elapsed),Math.ceil(game.questionTime),game.hand,Math.round(game.hold*20),mode].join("/");
  if(sig===rendered)return;rendered=sig;
  $("chaptercount").textContent="다윗의 여정　/　"+String(st+1).padStart(2,"0")+" · 03";$("stagetitle").textContent=chapters[st];
  $("hp").innerHTML="♥".repeat(game.life)+'<span class="empty">'+"♡".repeat(3-game.life)+"</span>";$("hp").setAttribute("aria-label","하트 "+game.life+"개");
  $("clock").textContent=st===0?(game.index+1)+" / 5":st===1?Math.max(0,Math.ceil(30-game.elapsed))+"초":game.beats+" / 8박";
  $("answers").hidden=st!==0;$("beatbar").hidden=st!==2;
  if(st===0){
    $("reference").textContent="사무엘상 17장 "+q.verse+"절　·　"+q.who+"　|　"+(fb?"정답 풀이":"말씀 퀴즈");
    $("prompt").textContent="“"+(fb?q.line.replace("□",q.answers[q.correct]):q.line)+"”";
    $("hint").textContent=fb?(fb.ok?"정답이에요.":fb.side===-1?"응답 시간이 지났어요. 정답을 확인하세요.":"정답을 확인하세요."):(mode==="cam"?"빈칸에 맞는 쪽의 손을 0.6초 드세요.":"← 또는 → 방향키를 0.6초 누르세요.")+"　"+Math.max(0,Math.ceil(12-game.questionTime))+"초";
    for(let n=0;n<2;n++){
      const box=$("choice"+n);box.querySelector("b").textContent=q.answers[n];
      box.className="choice"+(fb && n===q.correct?" right":fb && n===fb.side?" wrong":game.hand===n?" held":"");
      box.style.setProperty("--fill",(game.hand===n?clamp(game.hold/.6,0,1)*100:0)+"%");
    }
  }else if(st===1){
    $("reference").textContent="사울의 궁정　·　30초 동안 버티기";
    $("prompt").textContent="줄무늬가 보이면 옆으로 피하세요.";
    $("hint").textContent=mode==="cam"?"발을 옮기거나 몸을 기울이세요. 요나단의 하트는 손으로 받으세요.":"← → 이동　·　A 또는 D로 해당 손 들기　·　하트 주머니를 손에 닿게 하세요.";
  }else{
    $("reference").textContent="다윗성　·　사무엘하 6장　|　"+(game.elapsed>=20?"추가 시간 ":"남은 시간 ")+Math.max(0,Math.ceil((game.elapsed>=20?30:20)-game.elapsed))+"초";
    $("prompt").textContent=game.beats>=6?"푸른 겉옷이 어깨에서 풀려요.":"양쪽으로 번갈아 춤추세요.";
    $("hint").textContent=mode==="cam"?"두 손이나 어깨를 왼쪽·오른쪽으로 번갈아 움직여 여덟 박을 채우세요.":"← → 방향키를 번갈아 눌러 여덟 박을 채우세요.";
    const meter=$("beatbar");if(!meter.children.length)for(let i=0;i<8;i++)meter.append(document.createElement("i"));
    [...meter.children].forEach((e,i)=>e.classList.toggle("on",i<game.beats));
  }
}
function nextStage(){game.enter(game.stage+1);play();tone(522);}
function stepStatus(now){
  if(dialog || game.status==="play")return;
  if(game.status==="between"){
    const next=game.stage+1;
    panel("between","다음 장면　/　0"+(next+1),chapters[next],next===1?"말씀 "+game.score+"문제를 맞혔어요. 줄무늬가 보이면 옆으로 움직이고, 하트 주머니는 손으로 받으세요.":"30초를 버텼어요. 왼쪽과 오른쪽으로 번갈아 춤춰 여덟 박을 채우세요.",[["바로 시작",nextStage,"primary"]]);
    automatic=now+3000;
  }else if(game.status==="win"){
    if(!winDelay){winDelay=now+1400;return;}if(now<winDelay)return;
    panel("win","세 장면 완주","다윗의 여정을 마쳤어요","말씀 "+game.score+" / 5  ·  사울의 궁정 30초  ·  축제 8박\n이제 수금 공방에서 나만의 네 음을 연주해 보세요.",[["다음 참가자",home,"primary"]]);
  }else panel("fail","다윗의 여정　/　0"+(game.stage+1),"다시 도전할까요?",game.reason+"\n처음부터 하트 세 개로 다시 시작할 수 있어요.",[["다시 도전",()=>mode==="cam"?setupCamera(false,true):beginKey(),"primary"],["처음 화면",home,"textbtn"]]);
}
function keysInput(dt){
  const l=keys.has("ArrowLeft"),r=keys.has("ArrowRight"),dir=Number(r)-Number(l);
  if(game.stage===1)keyMove=clamp(keyMove+dir*dt*1.3,-1,1);else keyMove=0;
  return {hand:l&&r?2:l?0:r?1:-1,move:keyMove,dance:dir,left:game.stage===0?l:keys.has("KeyA"),right:game.stage===0?r:keys.has("KeyD"),sway:game.stage===2?dir:0};
}
function step(now){
  const dt=Math.min(.075,Math.max(0,(now-prev)/1000));prev=now;
  if(screen==="play" && scene){
    if(automatic && now>=automatic)nextStage();
    const lost=trackingPause();
    const input=mode==="key"?keysInput(dialog?0:dt):live&&base?actions(live,base,$("seated").checked):neutral;
    const j=rig(game.stage,input.move,mode==="cam"?live:null,vision.aspect||1,$("seated").checked,input,game.score);
    if(!dialog && !lost && !document.hidden)game.tick(dt,input,j);
    scene.draw(game,j,now/1000);
    for(const event of game.events.splice(0)){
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
$("seated").onchange=()=>{stableSince=0;lock=null;live=null;$("calfill").style.width="0";$("panelText").textContent=$("seated").checked?"어깨부터 골반과 양손이 보이게 앉으세요. 좌우로 기울여 다윗을 움직입니다.":"중앙에서 온몸이 보이게 서서 두 손을 내려 주세요.";};
document.addEventListener("keydown",e=>{
  if(e.code==="KeyF"&&!e.repeat){e.preventDefault();fullscreen();return;}
  if((e.code==="KeyP"||e.code==="Escape")&&!e.repeat){
    if(dialog==="pause"){closePanel();prev=performance.now();}else pause();return;
  }
  if(["ArrowLeft","ArrowRight","KeyA","KeyD"].includes(e.code) && screen==="play" && !dialog){e.preventDefault();keys.add(e.code);}
});
document.addEventListener("keyup",e=>keys.delete(e.code));window.addEventListener("blur",()=>keys.clear());
document.addEventListener("visibilitychange",()=>{keys.clear();if(document.hidden)pause();});
window.addEventListener("pagehide",()=>vision.stop());document.addEventListener("fullscreenchange",()=>{$("full").textContent=document.fullscreenElement?"⛶ 창으로":"⛶ 전체 화면";});
async function init(){
  const [bg,form]=await Promise.all([loadImage("./assets/chapters.png"),loadImage("./assets/david.png")]);
  scene=new Scene($("world"),bg,new Character(form));home();
  $("camera").onclick=()=>{winDelay=0;setupCamera();};$("keyboard").onclick=()=>{winDelay=0;beginKey();};requestAnimationFrame(step);
}
init().catch(e=>panel("error","실행 오류","게임 자료를 열 수 없어요",e.message,[["다시 열기",()=>location.reload(),"primary"]]));


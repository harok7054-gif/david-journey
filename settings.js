import {questions,quizLimits,lineLimits,validateQuiz} from "./engine.js";
import {TrackStore} from "./music.js";

const $=id=>document.getElementById(id);
const quizKey="david-journey-quiz-v1";
const columns=[
  ["reference","출처"],["who","말한 사람"],["line","문제 문장"],
  ["left","왼쪽 보기"],["right","오른쪽 보기"],["correct","정답"]
];
function button(text,click){
  const el=document.createElement("button");
  el.type="button";el.className="secondary";el.textContent=text;el.onclick=click;
  return el;
}
function fillQuiz(quiz,limit){
  $("lineLimit").value=String(limit);
  $("quizFields").replaceChildren(...quiz.map((q,i)=>{
    const row=document.createElement("fieldset");
    const index=document.createElement("legend");
    index.textContent="0"+(i+1);
    row.append(index);
    const fields={...q,left:q.answers[0],right:q.answers[1]};
    for(const [name,label] of columns){
      const wrap=document.createElement("label");
      wrap.textContent=label;
      const input=document.createElement(name==="correct"?"select":name==="line"?"textarea":"input");
      if(name==="correct")input.append(new Option("왼쪽","0"),new Option("오른쪽","1"));
      else{
        input.maxLength=quizLimits[name]??quizLimits.answer;
        input.required=true;
      }
      input.name=name;input.value=fields[name];
      input.setAttribute("aria-label",(i+1)+"번 "+label);
      wrap.append(input);
      if(name==="line"){
        const count=document.createElement("span");
        count.className="lineCount";
        const refresh=()=>{
          const size=Number($("lineLimit").value);
          const total=input.value.split("□").length-1;
          count.textContent=input.value.length+"/"+size+"자 · "+(total>1?"공동 빈칸 ":"빈칸 ")+total+"개";
          count.classList.toggle("invalid",input.value.length>size || total>quizLimits.blanks);
          // Lowering the limit must never truncate the text already typed.
          input.maxLength=Math.max(input.value.length,size);
        };
        const insert=button("□ 넣기",()=>{
          const {selectionStart:start,selectionEnd:end,value}=input;
          const next=value.slice(0,start)+"□"+value.slice(end);
          if(next.split("□").length-1>quizLimits.blanks || next.length>Number($("lineLimit").value)){
            $("quizStatus").textContent=(i+1)+"번 · 빈칸은 6개, 문장은 "+$("lineLimit").value+"자까지입니다. 단어를 선택하면 빈칸으로 바꿀 수 있습니다.";
            return;
          }
          input.setRangeText("□",start,end,"end");
          input.focus();
          input.dispatchEvent(new Event("input",{bubbles:true}));
        });
        input.oninput=refresh;
        insert.setAttribute("aria-label",(i+1)+"번 공동 빈칸 넣기");
        insert.title="커서에 빈칸을 넣거나 선택한 단어를 빈칸으로 바꿉니다.";
        wrap.append(count,insert);
        refresh();
      }
      row.append(wrap);
    }
    return row;
  }));
}
function readQuiz(limit){
  return validateQuiz([...$("quizFields").children].map(row=>{
    const read=name=>row.elements.namedItem(name).value;
    return {reference:read("reference"),who:read("who"),line:read("line"),
      answers:[read("left"),read("right")],correct:parseInt(read("correct"),10)};
  }),limit);
}

async function manual(){
  const root=$("manualPage");
  if(root.childElementCount)return;
  try{
    let text=$("offline-manual")?.textContent;
    if(!text){
      const res=await fetch("./docs/operator.md");
      if(!res.ok)throw Error();
      text=await res.text();
    }
    // Render our small, offline Markdown subset as text, never as executable HTML.
    for(const line of text.split(/\r?\n/).filter(Boolean)){
      const tag=line.startsWith("# ")?"h2":line.startsWith("## ")?"h3":"p";
      const el=document.createElement(tag);
      el.textContent=line.replace(/^##? /,"").replace(/^- /,"• ").replace(/\*\*|`/g,"");
      root.append(el);
    }
  }catch{root.textContent="압축을 푼 폴더의 docs/operator.md를 열어 주세요.";}
}

export class Settings {
  constructor(onClose){
    this.store=new TrackStore();
    this.quiz=questions;
    this.limit=quizLimits.line;
    $("lineLimit").replaceChildren(...lineLimits.map(n=>new Option(n+"자",n)));
    $("lineLimit").onchange=()=>{
      for(const line of $("quizFields").querySelectorAll("textarea"))line.oninput();
    };
    this.dirty=false;
    this.busy=false;
    this.quizNotice="변경한 문제는 저장 후 다음 게임부터 적용합니다.";
    try{
      const saved=localStorage.getItem(quizKey);
      if(saved)this.quiz=validateQuiz(JSON.parse(saved));
      const size=Number(localStorage.getItem(quizKey+"-limit"));
      if(lineLimits.includes(size) && this.quiz.every(q=>q.line.length<=size))this.limit=size;
    }catch{this.quizNotice="저장한 문제를 읽을 수 없어 기본 문제로 시작합니다. 내용을 확인하고 다시 저장하세요.";}
    $("quizForm").oninput=()=>{
      this.dirty=true;
      $("quizStatus").textContent="편집 중 · 5문제 저장을 눌러 주세요.";
    };
    $("quizForm").onsubmit=e=>{
      e.preventDefault();
      const limit=Number($("lineLimit").value);
      try{this.save(readQuiz(limit),limit);}
      catch(error){$("quizStatus").textContent=error.message;}
    };
    $("defaults").onclick=()=>{
      if(confirm("편집한 5문제를 기본 문제로 바꾸고 저장할까요? 음악은 유지됩니다.")){
        this.save(validateQuiz(questions));
      }
    };
    $("backHome").onclick=()=>{
      if(this.busy || (this.dirty && !confirm("저장하지 않은 문제 변경을 버리고 나갈까요?")))return;
      this.stopPreview();
      $("settings").hidden=true;
      onClose();
    };
    for(const el of document.querySelectorAll("[data-page]"))el.onclick=()=>this.show(el.dataset.page);
    $("addMusic").onclick=()=>this.pick();
    $("files").onchange=()=>{
      const files=Array.from($("files").files);
      if(!files.length)return;
      this.edit(async()=>{
        const messages=[];
        let count=0;
        for(const file of files){
          try{await this.store.import(file,this.replace);count++;}
          catch(error){messages.push(file.name+" · "+error.message);}
        }
        return count+"곡 반영. "+messages.join(" / ");
      });
    };
  }
  async load(){
    try{await this.store.open();}
    catch{ /* When site storage is blocked, keep playable copies for this tab only. */ }
  }
  open(){
    $("settings").hidden=false;
    this.dirty=false;
    fillQuiz(this.quiz,this.limit);
    $("quizStatus").textContent=this.quizNotice;
    this.renderTracks();
    this.show("quizPage");
    $("backHome").focus();
  }
  show(page){
    this.stopPreview();
    for(const el of document.querySelectorAll("[data-page]")){
      const active=el.dataset.page===page;
      el.setAttribute("aria-pressed",String(active));
      $(el.dataset.page).hidden=!active;
    }
    if(page==="manualPage")manual();
    if(page==="musicPage" && !this.busy)this.musicNotice("미리듣기는 게임 소리 설정과 별개입니다.");
  }
  save(quiz,limit=quizLimits.line){
    try{
      localStorage.setItem(quizKey,JSON.stringify(quiz));
      localStorage.setItem(quizKey+"-limit",String(limit));
      this.quizNotice="5문제 저장 완료 · 다음 게임부터 적용합니다.";
    }catch{
      this.quizNotice="저장 불가 · 이 탭에서만 적용됩니다. 새로 고치면 변경이 사라집니다.";
    }
    this.quiz=quiz;this.dirty=false;
    this.limit=limit;
    fillQuiz(quiz,limit);
    $("quizStatus").textContent=this.quizNotice;
  }
  pick(id){
    this.replace=id;
    const files=$("files");
    files.value="";files.multiple=!id;files.click();
  }
  musicNotice(text){
    $("musicStatus").textContent=(this.store.db?"":"저장 불가 · 이 탭에서만 사용합니다. ")+text;
  }
  async edit(change){
    if(this.busy)return;
    this.stopPreview();
    this.busy=$("trackControls").inert=$("backHome").disabled=true;
    this.musicNotice("처리 중입니다. 이 창을 열어 두세요.");
    try{this.musicNotice(await change());}
    catch(error){this.musicNotice(error.message);}
    finally{
      this.renderTracks();
      this.busy=$("trackControls").inert=$("backHome").disabled=false;
    }
  }
  renderTracks(){
    const list=$("tracks"),tracks=this.store.tracks;
    list.replaceChildren();
    const count=tracks.filter(t=>t.enabled).length;
    const size=tracks.reduce((sum,t)=>sum+t.blob.size,0)/1048576;
    $("trackCount").textContent="활성 "+count+" / "+tracks.length+"곡　·　"+size.toFixed(1)+" MiB";
    if(!tracks.length)list.textContent="아직 등록한 음악이 없습니다. 소리를 켜면 기본 박자가 나옵니다.";
    for(const t of tracks){
      const row=document.createElement("div");
      const label=document.createElement("label");
      const check=document.createElement("input");check.type="checkbox";check.checked=t.enabled;
      check.setAttribute("aria-label",t.name+" 사용");
      check.onchange=()=>this.edit(async()=>{
        await this.store.change(t.id,{...t,enabled:check.checked});
        return "사용 설정을 반영했습니다.";
      });
      label.append(check," 사용");
      const name=document.createElement("b");name.textContent=t.name;name.title=t.name;
      row.append(label,name,button("미리듣기",()=>this.preview(t)),button("교체",()=>this.pick(t.id)),
        button("삭제",()=>{
          if(confirm(t.name+" 곡을 이 브라우저의 목록에서 삭제할까요? 원본 파일은 유지됩니다.")){
            this.edit(async()=>{await this.store.change(t.id,null);return "목록에서 삭제했습니다.";});
          }
        }));
      list.append(row);
    }
  }
  stopPreview(){
    const audio=$("previewSong");
    if(!audio.hasAttribute("src"))return;
    audio.pause();audio.hidden=true;
    URL.revokeObjectURL(audio.src);audio.removeAttribute("src");audio.load();
  }
  preview(track){
    this.stopPreview();
    const audio=$("previewSong");
    audio.hidden=false;audio.volume=.65;
    const url=URL.createObjectURL(track.blob);
    audio.src=url;
    this.musicNotice("미리듣기 · "+track.name);
    audio.play().catch(()=>{
      if(audio.src===url)this.musicNotice("재생할 수 없습니다. 재생 버튼을 누르거나 곡을 교체하세요.");
    });
  }
}

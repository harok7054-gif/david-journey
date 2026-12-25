"""Offline booth regression. Run after starting serve.ps1, using a fresh Playwright context."""
import io
import math
import re
import os
import shutil
import tempfile
import wave
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8766/"
PORTABLE = (ROOT / "portable/david-journey-v3.html").as_uri()
SHOTS = os.getenv("DAVID_TEST_SCREENSHOTS")
FAST_CLOCK = """
// Only step the game's render callback. Keep actual browser audio, storage and input events.
const nativeRAF = window.requestAnimationFrame.bind(window);
let draw, now = 0;
const realNow = performance.now.bind(performance);
performance.now = () => Math.max(realNow(),now);
// Decoding runs on real time. Wait for it before advancing 14s in one JS turn.
const decode = AudioContext.prototype.decodeAudioData;
window.decoded = [];
AudioContext.prototype.decodeAudioData = async function(...args){
  const buffer=await decode.apply(this,args);
  decoded.push(Math.round(buffer.duration));
  return buffer;
};
const playSource = AudioBufferSourceNode.prototype.start;
window.played = [];
AudioBufferSourceNode.prototype.start = function(...args){
  played.push({duration:Math.round(this.buffer.duration),offset:args[1],loop:this.loop});
  return playSource.apply(this,args);
};
window.requestAnimationFrame = f => f.name === "step" ? (draw=f, 1) : nativeRAF(f);
window.advance = seconds => {
  now = Math.max(performance.now(),now);
  for(let i=0; i<Math.round(seconds*20); i++)draw(now+=50);
};
const NativeAudio = Audio;
window.Audio = function(...args) {
  const a = new NativeAudio(...args);
  if(args.length) {
    window.song = a;
    if(window.blockPlay)a.play=()=>Promise.reject(new DOMException("blocked","NotAllowedError"));
  }
  return a;
};
"""

# Substitute only the worker predictions. Real fake-camera capture, lock, actions and timers run.
POSE_WORKER = """
window.pose = 'right';
window.Worker = class {
  terminate(){this.stopped=true;}
  postMessage(m) {
    const send = data => setTimeout(()=>{if(!this.stopped)this.onmessage({data});},12);
    if(m.type==='load')return send({type:'ready',bitmap:true,width:416,height:256,focusWidth:128,focusHeight:160,courtWidth:256,courtHeight:160});
    if(m.focused)window.focusCount=(window.focusCount||0)+1;
    else window.fullCount=(window.fullCount||0)+1;
    m.bitmap?.close();
    if(window.pose==='stall')return;
    const body=[[0,.18],[0,.2],[0,.2],[0,.2],[0,.2],[-.07,.34],[.07,.34],
      [-.1,.48],[.1,.48],[-.11,.61],[.11,.61],[-.04,.6],[.04,.6],
      [-.05,.76],[.05,.76],[-.07,.91],[.07,.91]];
    if(window.pose==='left')body[9][1]=.15;
    if(['right','stranger'].includes(window.pose))body[10][1]=.15;
    const {px,py,w,h}=m.box;
    if(m.seated)body.length=13;
    const hands={helloL:[-.112,.22,.03,.405],helloR:[-.03,.405,.112,.22],
        open:[-.19,.348,.19,.348],sky:[-.15,.13,.15,.13],
        sparkle:[-.095,.275,.095,.275],gather:[-.02,.405,.02,.405]};
    if(hands[window.pose]){
      const [lx,ly,rx,ry]=hands[window.pose];
      body[9]=[lx,ly];body[10]=[rx,ry];
      if(window.pose==='sky')body[7][1]=body[8][1]=.27;
    }
    if(window.twist){body[5][0]=-.01;body[6][0]=.01;}
    if(m.boxes){body.length=0;window.boxFrames=(window.boxFrames||0)+1;}
    else window.jointCount=body.length;
    const cx=.5+(window.walk||0);
    const joints=body.map(([x,y],k)=>[px+(cx-x)*w,py+y*h,window.twist&&k>=7&&k<=10?0:.95]);
    const person={joints,x:px+cx*w,y:py+.52*h,w:.34*w,h:h*.8,confidence:.99,colors:Array(15).fill(window.pose==='stranger'?.9:.2)};
    send({type:'frame',people:[person],ms:10,frameId:m.frameId});
  }
};
"""


def tone_file(name, seconds):
    data = io.BytesIO()
    with wave.open(data, "wb") as audio:
        audio.setparams((1, 1, 8000, 0, "NONE", ""))
        audio.writeframes(bytes(int(128 + 12*math.sin(i*.2)) for i in range(seconds*8000)))
    return dict(name=name, mimeType="audio/wav", buffer=data.getvalue())


def shot(p, name):
    if SHOTS and p.url == URL:
        p.screenshot(path=Path(SHOTS) / (name+".jpg"), quality=91)


def open_page(browser, url, script=""):
    p = browser.new_page(viewport={"width": 1366, "height": 768})
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("request", lambda r: errors.append(r.url) if not r.url.startswith(
        (URL, "file:", "blob:", "data:")) else None)
    if script:
        p.add_init_script(script)
    p.goto(url)
    expect(p.locator("#admin")).to_be_visible(timeout=15000)
    return p, errors


def choose_file(p, button, files):
    with p.expect_file_chooser() as chooser:
        button.click()
    chooser.value.set_files(files)
    expect(p.locator("#backHome")).to_be_enabled(timeout=12000)


def settings(p):
    p.on("dialog", lambda d: d.accept())
    p.click("#admin")
    shot(p,"admin")
    p.click("[data-page=manualPage]")
    expect(p.locator("#manualPage")).to_contain_text("개장 전 리허설")
    p.click("[data-page=quizPage]")
    first = p.locator("fieldset").first
    field=first.locator("[name=line]")
    limit=p.locator("#lineLimit")
    expect(limit).to_have_value("120")
    field.fill("가"*42+"□")
    limit.select_option("36")
    p.click("#quizForm .primary")
    expect(p.locator("#quizStatus")).to_contain_text("36자")
    expect(field).to_have_value("가"*42+"□")
    limit.select_option("90")
    field.fill("새 문제")
    p.click("#quizForm .primary")
    expect(p.locator("#quizStatus")).to_contain_text("빈칸")
    first.locator("button").click()
    expect(field).to_have_value("새 문제□")
    field.fill("새 문제□ 같은 답 또")
    field.evaluate("e=>e.setSelectionRange(e.value.length-1,e.value.length)")
    first.locator("button").click()
    expect(first.locator(".lineCount")).to_contain_text("공동 빈칸 2개")
    first.locator("[name=reference]").fill("테스트 123")
    first.locator("[name=who]").fill("운영자")
    first.locator("[name=left]").fill("왼쪽보기")
    first.locator("[name=right]").fill("오른쪽보기")
    first.locator("select").select_option("1")
    p.click("#quizForm .primary")
    expect(p.locator("#quizStatus")).to_contain_text("저장 완료")
    p.click("[data-page=musicPage]")
    invalid = dict(name="bad.wav",mimeType="audio/wav",buffer=b"corrupt")
    choose_file(p,p.locator("#addMusic"),[tone_file("one.wav",11),tone_file("two.wav",12),
                                           tone_file("temp.wav",13),invalid])
    expect(p.locator("#musicStatus")).to_contain_text("재생할 수 없는")
    rows = p.locator("#tracks > div")
    expect(rows).to_have_count(3)
    one = rows.filter(has_text="one.wav")
    one.locator("input").uncheck()
    expect(p.locator("#trackCount")).to_contain_text("활성 2 / 3")
    choose_file(p,one.get_by_text("교체"),tone_file("after.wav",14))
    after = rows.filter(has_text="after.wav")
    expect(after.locator("input")).not_to_be_checked()
    choose_file(p,after.get_by_text("교체"),invalid)
    expect(after).to_have_count(1)
    after.locator("input").check()
    rows.filter(has_text="temp.wav").get_by_text("삭제").click()
    expect(rows).to_have_count(2)
    after.get_by_text("미리듣기").click()
    p.wait_for_function("!document.querySelector('#previewSong').paused")
    p.click("#backHome")
    assert p.locator("#previewSong").evaluate("a=>a.paused && !a.hasAttribute('src')")
    p.reload()
    p.click("#admin")
    expect(field).to_have_value("새 문제□ 같은 답 □")
    expect(limit).to_have_value("90")
    p.click("[data-page=musicPage]")
    expect(p.locator("#trackCount")).to_contain_text("활성 2 / 2")
    p.click("#backHome")


def keyboard_game(p):
    def advance(seconds):
        p.evaluate("seconds => advance(seconds)",seconds)

    def hold(key,seconds):
        p.keyboard.down(key)
        advance(seconds)
        p.keyboard.up(key)

    def action(name):
        p.locator("#panelbtns").get_by_text(name).click()

    shot(p,"home")
    expect(p.locator("#voiceNotice")).to_be_visible()
    p.click("#keyboard")
    expect(p.locator("#voiceNotice")).to_be_hidden()
    advance(.3)
    expect(p.locator("#audio")).to_have_text("소리 켜짐")
    p.wait_for_function("[5,18,24,30].every(seconds => decoded.includes(seconds))", timeout=10000)
    hold("ArrowRight",14)
    expect(p.locator("#clock")).to_have_text("연습")
    expect(p.locator("#hp")).to_have_attribute("aria-label","하트 3개")
    advance(.3)
    expect(p.locator("#film")).to_be_visible()
    advance(1.25)
    expect(p.locator("#filmText")).to_contain_text("골리앗")
    assert p.evaluate("played.some(x=>x.duration===24 && x.loop) && played.some(x=>x.duration===18 && !x.loop)"),p.evaluate("played")
    p.keyboard.press("p")
    advance(6)
    expect(p.locator("#filmText")).to_contain_text("골리앗")
    p.keyboard.press("p")
    advance(3.2)
    expect(p.locator("#film")).to_be_visible()
    advance(.85)
    expect(p.locator("#film")).to_be_hidden()
    expect(p.locator("#hint")).to_contain_text("12초")
    expect(p.locator("#reference")).to_contain_text("테스트 123")
    expect(p.locator("#choice1 b")).to_have_text("오른쪽보기")
    expect(p.locator("#prompt mark")).to_have_text(["□","□"])
    for i,key in enumerate(["Right","Right","Left","Right","Left"]):
        hold("Arrow"+key,.7)
        expect(p.locator("#hint")).to_have_text("정답이에요.")
        if i==0:expect(p.locator("#prompt mark")).to_have_text(["오른쪽보기"]*2)
        advance(1.8)
    expect(p.locator("#panelTitle")).to_have_text("사울의 창 피하기")
    expect(p.locator("#remaining")).to_have_text("5초 뒤 자동 시작")
    advance(1.1)
    action("잠시 멈춤")
    advance(7)
    expect(p.locator("#remaining")).to_have_text("자동 진행 멈춤")
    p.keyboard.press("p")
    advance(3.1)
    expect(p.locator("#remaining")).to_have_text("1초 뒤 자동 시작")
    advance(1.65)
    expect(p.locator("#filmText")).to_contain_text("사울")
    expect(p.locator("#clock")).to_have_text("30초")
    assert p.evaluate("played.some(x=>x.duration===30 && x.loop) && played.some(x=>x.duration===18 && x.offset>=5)")
    advance(3.9)
    expect(p.locator("#film")).to_be_hidden()
    advance(1.6)
    expect(p.locator("#shout")).to_be_hidden()
    advance(.55)
    expect(p.locator("#shout")).to_be_visible()
    expect(p.locator("#shout small")).to_have_text("사울")
    words=["내 창을 받아라","네이놈 다윗","감히 또 피해?","죽어라 다윗!"]
    line=p.locator("#shout").evaluate("e=>e.lastElementChild.textContent")
    assert p.evaluate("played.filter(x=>x.duration===18).at(-1).offset")==10+2*words.index(line)
    p.click("#audio")
    advance(.2)
    expect(p.locator("#shout")).to_be_visible()
    p.click("#audio")
    advance(22)
    action("이 장면 다시")
    expect(p.locator("#film")).to_be_visible()
    p.click("#skipFilm")
    expect(p.locator("#shout")).to_be_hidden()
    expect(p.locator("#clock")).to_have_text("30초")
    expect(p.locator("#hp")).to_have_attribute("aria-label","하트 3개")
    time = 0
    for i,start in enumerate([1,5.6,10,13.4,16.8,20,22.15,25,27.15]):
        advance(start+.15-time)
        hold("ArrowRight" if i%2==0 else "ArrowLeft",.3)
        time=start+.45
    advance(30.2-time)
    expect(p.locator("#panelTitle")).to_have_text("언약궤 축제의 춤")
    expect(p.locator("#remaining")).to_have_text("5초 뒤 자동 시작")
    advance(4.5)
    expect(p.locator("#remaining")).to_have_text("1초 뒤 자동 시작")
    advance(1.3)
    expect(p.locator("#filmText")).to_contain_text("야호! 드디어 언약궤가")
    assert p.evaluate("played.at(-1).duration===5 && !played.at(-1).loop && !window.song")
    p.keyboard.press("p")
    advance(7)
    expect(p.locator("#filmText")).to_contain_text("야호!")
    p.keyboard.press("p")
    advance(2.25)
    expect(p.locator("#filmText")).to_contain_text("성전에 들어오다니!")
    expect(p.locator("#clock")).to_have_text("0 / 8박")
    assert p.evaluate("!window.song && played.at(-1).offset>=.6")
    advance(2.15)
    expect(p.locator("#film")).to_be_hidden()
    p.wait_for_function("song && !song.paused && song.currentTime > 0")
    p.evaluate("window.first=song; first.currentTime=8.25")
    p.wait_for_function("song!==first && !song.paused && song.currentTime>0")
    p.evaluate("window.second=song; window.seconds=song.duration")
    p.keyboard.press("p")
    assert p.evaluate("song.paused")
    p.keyboard.press("p")
    advance(.1)
    p.wait_for_function("song===second && !song.paused")
    p.click("#audio")
    assert p.evaluate("song.paused")
    p.click("#audio")
    p.wait_for_function("song===second && !song.paused")
    advance(31)
    assert p.evaluate("song.paused && !song.hasAttribute('src')")
    action("이 장면 다시")
    advance(.6)
    assert p.evaluate("song.paused")
    p.click("#skipFilm")
    p.wait_for_function("!song.paused && song.currentTime>0 && song.duration!==seconds")
    advance(31)
    p.evaluate("window.blockPlay=true")
    action("이 장면 다시")
    p.click("#skipFilm")
    advance(.5)
    expect(p.locator("#reference")).to_contain_text("재생 차단")
    p.click("#audio")
    for i,move in enumerate(["왼손 인사","두 손 반짝","오른손 인사","두 손 반짝","두 팔 활짝","하늘로 V","가슴에 모아","두 손 반짝"]):
        expect(p.locator("#prompt")).to_contain_text(move)
        hold("ArrowLeft" if i%2==0 else "ArrowRight",.65)
    advance(2)
    expect(p.locator("#panelText")).to_contain_text("말씀 5 / 5")
    expect(p.locator("#panelText")).to_contain_text("선율")
    expect(p.locator("#panelTitle")).to_have_text("축하해요!")
    expect(p.locator("#fireworks")).to_be_visible()
    first_frame=p.evaluate("document.querySelector('#fireworks').toDataURL().slice(-5000)")
    advance(.45)
    assert first_frame!=p.evaluate("document.querySelector('#fireworks').toDataURL().slice(-5000)")
    shot(p,"finish")
    action("다음 참가자")
    expect(p.locator("#fireworks")).to_be_hidden()
    p.click("#admin")
    p.click("#defaults")
    expect(p.locator("#lineLimit")).to_have_value("120")
    expect(p.locator("fieldset").first.locator("[name=line]")).to_have_value("네가 나를 □로 여기고")
    p.click("#backHome")
    p.click("#keyboard")
    expect(p.locator("#clock")).to_have_text("연습")
    expect(p.locator("#hp")).to_have_attribute("aria-label","하트 3개")

def recovery(p):
    def pose(name):
        p.evaluate("name=>window.pose=name",name)
    p.click("#camera")
    expect(p.locator("#seated")).to_be_checked()
    expect(p.locator("#playarea")).to_be_visible(timeout=10000)
    expect(p.locator("#footerLeft")).to_contain_text("앉은 자세")
    assert p.evaluate("jointCount") == 13
    pose("down")
    expect(p.locator("#hint")).to_contain_text("노란색")
    p.wait_for_function("window.focusCount >= 1",timeout=2500)
    p.wait_for_function("document.querySelector('#headinfo').title.includes('참가자 128×160')",timeout=2500)
    tip = p.locator("#headinfo").get_attribute("title")
    assert "평균 10.0 ms" in tip and "30 ms 이내" in tip, tip
    pose("left")
    expect(p.locator("#choice0")).to_have_class("choice held", timeout=500)
    expect(p.locator("#hint")).to_contain_text("연습 성공")
    pose("down")
    expect(p.locator("#clock")).to_have_text("1 / 5")
    expect(p.locator("#film")).to_be_visible()
    p.click("#skipFilm")
    expect(p.locator("#choice0 small")).to_have_text("왼손 들기")
    expect(p.locator("#choice1 small")).to_have_text("오른손 들기")
    p.wait_for_timeout(300)
    shot(p,"quiz")
    # One real incorrect answer to make accidental reset on recovery observable.
    pose("right")
    expect(p.locator("#hp")).to_have_attribute("aria-label","하트 2개")
    pose("down")
    expect(p.locator("#clock")).to_have_text("2 / 5")
    pose("stranger")
    expect(p.locator("#panelTitle")).to_contain_text("참가자를 다시 확인")
    pose("right")
    p.wait_for_timeout(1100)
    expect(p.locator("#overlay")).to_be_visible()
    p.get_by_text("참가자 다시 선택").click()
    expect(p.locator("#playarea")).to_be_visible(timeout=9000)
    expect(p.locator("#clock")).to_have_text("2 / 5")
    pose("stall")
    expect(p.locator("#panelTitle")).to_contain_text("참가자를 다시 확인")
    expect(p.locator("#panelTitle")).to_contain_text("카메라가 멈췄어요",timeout=8000)
    pose("right")
    p.get_by_text("카메라 다시 연결").click()
    expect(p.locator("#playarea")).to_be_visible(timeout=9000)
    p.evaluate("document.querySelector('video').srcObject.getVideoTracks()[0].dispatchEvent(new Event('ended'))")
    expect(p.locator("#panelText")).to_contain_text("연결이 끊겼습니다")
    p.get_by_text("키보드로 이어가기").click()
    expect(p.locator("#clock")).to_have_text("2 / 5")
    expect(p.locator("#hp")).to_have_attribute("aria-label","하트 2개")
    p.keyboard.press("p")
    p.get_by_text("다음 참가자").click()
    assert p.locator("video").evaluate("v=>v.srcObject===null")
    p.evaluate("""() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied','NotAllowedError'));
    }""")
    p.click("#camera")
    expect(p.locator("#visionStatus")).to_contain_text("권한")
    p.locator("#panelbtns").get_by_text("키보드로 체험").click()
    expect(p.locator("#clock")).to_have_text("연습")
    p.locator("#skipPractice").click()
    p.locator("#skipFilm").click()
    expect(p.locator("#clock")).to_have_text("1 / 5")
    p.locator("#choice0").click()
    expect(p.locator("#hint")).to_contain_text("정답이에요")


def check_model(p):
    # No stub worker here. Chromium supplies a generic fake video pattern, not a person.
    p.click("#camera")
    p.wait_for_function("parseInt(document.querySelector('#calStats').textContent)>=3",timeout=35000)
    size=p.locator("#calStats").inner_text()
    assert "전체" in size and "×" in size and "640×640" not in size, size
    p.locator("#panelbtns").get_by_text("처음 화면").click()
    assert p.locator("video").evaluate("v=>v.srcObject===null")


def workflow(p):
    settings(p)
    keyboard_game(p)


def export_portable(browser):
    with tempfile.TemporaryDirectory() as tmp:
        p,errors=open_page(browser,PORTABLE)
        settings(p)
        p.click("#admin")
        with p.expect_download() as download:
            p.click("#savePortable")
        combined=Path(tmp) / "offline.html"
        download.value.save_as(combined)
        p.close()
        assert not errors,errors
        contents=combined.read_text(encoding="utf8")
        assert "새 문제" not in contents and "after.wav" not in contents
        assert 'src="./david-journey-model.js"' not in contents
        for check,script in [(check_model,""),(workflow,FAST_CLOCK)]:
            p,errors=open_page(browser,combined.as_uri(),script)
            check(p)
            assert not errors,errors
            p.close()
            print("PASS exported standalone",check.__name__,flush=True)
        keyboard=Path(tmp) / "keyboard.html"
        shutil.copyfile(ROOT / "portable/david-journey-v3.html",keyboard)
        p,errors=open_page(browser,keyboard.as_uri(),FAST_CLOCK)
        p.click("#camera")
        expect(p.locator("#visionStatus")).to_contain_text("모델 파일")
        p.locator("#panelbtns").get_by_text("처음 화면").click()
        workflow(p)
        assert not errors,errors
        p.close()
        print("PASS portable without model",flush=True)


def unavailable_audio(p):
    # Use the real animation clock and maximum-length fields on a small screen.
    p.set_viewport_size({"width":960,"height":540})
    p.click("#admin")
    row=p.locator("fieldset").first
    row.locator("[name=line]").fill(("가"*19+"□")*6)
    row.locator("[name=who]").fill("다"*10)
    row.locator("[name=reference]").fill("라"*22)
    row.locator("[name=left]").fill("왼쪽선택보기")
    row.locator("[name=right]").fill("오른선택보기")
    p.click("#quizForm .primary")
    expect(p.locator("#quizStatus")).to_contain_text("저장 완료")
    p.click("#backHome")
    p.click("#keyboard")
    p.click("#skipPractice")
    start=p.evaluate("performance.now()")
    expect(p.locator("#filmText")).to_contain_text("골리앗")
    expect(p.locator("#film")).to_be_hidden(timeout=8500)
    elapsed=p.evaluate("performance.now()")-start
    assert 4600 < elapsed < 9000,elapsed
    expect(p.locator("#hint")).to_contain_text("12초")
    expect(p.locator("#prompt mark")).to_have_text(["□"]*6)
    for selector in ["#prompt","#reference","#choice0","#choice1"]:
        assert p.locator(selector).evaluate("e=>e.scrollWidth<=e.clientWidth+1"),selector
    p.click("#choice0")
    expect(p.locator("#prompt mark")).to_have_text(["왼쪽선택보기"]*6)
    expect(p.locator("#hint")).to_have_text("정답이에요.")
    assert p.evaluate("""() => {
      const rect=selector=>document.querySelector(selector).getBoundingClientRect();
      return rect('.copy').top>=rect('#playarea').top && rect('.copy').bottom<rect('#dock').top;
    }""")


def narration(p):
    # Real audio decoding, source scheduling, pause/resume and controls.
    p.click("#keyboard")
    p.wait_for_function("decoded.filter(t=>t===30).length===2",timeout=12000)
    p.click("#skipPractice")
    p.click("#skipFilm")
    p.evaluate("advance(2.8)")
    expect(p.locator("#reader")).to_have_text("다윗이 읽어요")
    expect(p.locator("#hint")).to_contain_text("12초")
    assert p.evaluate("played.filter(s=>s.duration===30 && !s.loop).length===1")
    p.keyboard.press("p")
    p.evaluate("advance(3.5)")
    p.keyboard.press("p")
    p.evaluate("advance(.35)")
    expect(p.locator("#hint")).to_contain_text("12초")
    assert p.evaluate("played.filter(s=>s.duration===30 && !s.loop).length===2")
    p.evaluate("advance(6)")
    expect(p.locator("#reader")).to_have_text("다시 듣기")
    p.click("#reader")
    p.evaluate("advance(.3)")
    expect(p.locator("#reader")).to_have_text("다윗이 읽어요")
    p.click("#audio")
    p.evaluate("advance(1.2)")
    expect(p.locator("#reader")).to_be_hidden()
    p.click("#audio")
    p.evaluate("advance(.3)")
    for i,side in enumerate([0,1,0,1,0]):
        assert p.evaluate("played.filter(s=>s.duration===30 && !s.loop).at(-1).offset")==i*6
        p.click("#choice"+str(side))
        expect(p.locator("#reader")).to_be_hidden()
        p.evaluate("advance(1.85)")
    expect(p.locator("#transition")).to_be_visible()
    p.get_by_text("다음 참가자",exact=True).click()
    # Only a local Korean voice may receive the custom wording.
    p.evaluate("""() => {
      window.said=[];
      Object.defineProperty(window,"speechSynthesis",{value:{
        getVoices:()=>[{lang:'ko-KR',localService:false},{lang:'ko-KR',localService:true}],
        speak:u=>{said.push(u.text);window.localOnly=u.voice.localService;u.onstart();},
        cancel:()=>{window.cancelled=true}
      }});
      window.SpeechSynthesisUtterance=class {constructor(s){this.text=s}};
    }""")
    p.click("#admin")
    p.locator("fieldset").first.locator("[name=line]").fill("함께하는 □ 다시 □")
    p.click("#quizForm .primary")
    p.click("#backHome")
    p.click("#keyboard")
    p.click("#skipPractice")
    p.click("#skipFilm")
    p.evaluate("advance(4.3)")
    assert p.evaluate("said.length===1 && localOnly && said[0]==='함께하는 빈칸 다시 빈칸. 왼쪽은 개, 오른쪽은 사자!'")
    expect(p.locator("#hint")).to_contain_text("12초")
    p.click("#choice0")
    assert p.evaluate("cancelled")


def transition_controls(p):
    # A manual start must cancel the old countdown. An operator who switches
    # tabs or participants must not come back to a game already in progress.
    p.evaluate("""() => {
      window.worldFrames=0;
      const draw=CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage=function(...args) {
        if(this.canvas.id==="world")worldFrames++;
        return draw.apply(this,args);
      };
    }""")
    def quiz():
        p.click("#keyboard")
        p.click("#skipPractice")
        p.click("#skipFilm")
        for side in [0,1,0,1,0]:
            p.click("#choice"+str(side))
            p.evaluate("advance(1.65)")
        expect(p.locator("#transition")).to_be_visible()
    quiz()
    before=p.evaluate("worldFrames")
    p.evaluate("""() => {
      advance(1);
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
      advance(8);
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      advance(7);
    }""")
    assert p.evaluate("worldFrames")==before
    expect(p.locator("#remaining")).to_have_text("자동 진행 멈춤")
    p.get_by_text("바로 시작",exact=True).click()
    expect(p.locator("#film")).to_be_visible()
    p.click("#skipFilm")
    p.evaluate("advance(5.5)")
    expect(p.locator("#transition")).to_be_hidden()
    expect(p.locator("#clock")).to_have_text("25초")
    p.keyboard.press("p")
    p.get_by_text("다음 참가자",exact=True).click()
    quiz()
    p.get_by_text("다음 참가자",exact=True).click()
    p.evaluate("advance(10)")
    expect(p.locator("#home")).to_be_visible()
    expect(p.locator("#film")).to_be_hidden()


def turn_and_dance(p):
    """Real-time webcam controls, with no recorded images or personal data."""
    def gesture(name):
        p.evaluate("name=>window.pose=name",name)
    p.click("#camera")
    expect(p.locator("#seated")).to_be_checked()
    expect(p.locator("#playarea")).to_be_visible(timeout=14000)
    assert p.evaluate("jointCount===13")
    gesture("down")
    p.wait_for_timeout(450)
    gesture("left")
    expect(p.locator("#hint")).to_contain_text("연습 성공")
    gesture("down")
    p.click("#skipFilm")
    clock=p.locator("#clock")
    for i,side in enumerate(["left","right","left","right","left"]):
        expect(clock).to_have_text(str(i+1)+" / 5")
        p.wait_for_timeout(380)
        gesture(side)
        expect(p.locator("#hint")).to_have_text("정답이에요.")
        gesture("down")
    p.get_by_text("바로 시작",exact=True).click()
    p.click("#skipFilm")
    expect(clock).to_have_text("29초")
    p.wait_for_timeout(450)
    # Narrow shoulders and hide both wrists and elbows for the first spears.
    p.evaluate("""()=>{
        window.twist=true;
        let n=0;
        const id=setInterval(()=>{window.walk=(++n)*.004;if(n===24)clearInterval(id)},30)
    }""")
    for i,seconds in enumerate([24,20,16,13,10,7,5,2]):
        expect(clock).to_have_text(str(seconds)+"초",timeout=12000)
        if i==0:
            assert p.evaluate("window.boxFrames>3")
            p.evaluate("window.twist=false")
        p.evaluate("""target=>new Promise(resolve=>{
            const from=window.walk||0;let n=0;
            const id=setInterval(()=>{
                n++;window.walk=from+(target-from)*n/7;
                if(n===7){clearInterval(id);resolve()}
            },36)
        })""",0 if i%2==0 else .075)
    expect(p.locator("#transition")).to_be_visible(timeout=8000)
    p.get_by_text("바로 시작",exact=True).click()
    p.click("#skipFilm")
    for i,action in enumerate(["helloL","sparkle","helloR","sparkle","open","sky","gather","sparkle"]):
        expect(clock).to_have_text(str(i)+" / 8박")
        p.wait_for_timeout(600)
        if i in [4,5]:
            expect(p.locator("#headinfo")).to_have_attribute("title",re.compile("전체"))
        gesture(action)
        expect(clock).to_have_text(str(i+1)+" / 8박")
        gesture("down")
    expect(p.locator("#panelTitle")).to_have_text("축하해요!")
    assert p.locator("video").evaluate("v=>v.srcObject===null")


def no_storage(p):
    p.click("#admin")
    p.click("#quizForm .primary")
    expect(p.locator("#quizStatus")).to_contain_text("이 탭에서만")
    p.click("[data-page=musicPage]")
    choose_file(p,p.locator("#addMusic"),tone_file("test.wav",2))
    expect(p.locator("#musicStatus")).to_contain_text("이 탭에서만")
    expect(p.locator("#trackCount")).to_contain_text("활성 1 / 1")


if __name__=="__main__":
    with sync_playwright() as w:
        browser = w.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"),
            args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
        print("Chromium", browser.version,flush=True)
        for url in [URL,PORTABLE]:
            for check,script in [
                (workflow,FAST_CLOCK),
                (check_model,""),
                (narration,FAST_CLOCK),
                (recovery,POSE_WORKER),
                (turn_and_dance,POSE_WORKER+"\nMath.random=()=>.09;"),
                (transition_controls,FAST_CLOCK),
                (unavailable_audio,"window.AudioContext = undefined;"),
                (no_storage,"for(const key of ['localStorage','indexedDB'])Object.defineProperty(window,key,{get(){throw Error('blocked')}});"),
            ]:
                page, errors = open_page(browser,url,script)
                try:
                    check(page)
                    assert not errors,errors
                    print("PASS", "PowerShell" if url==URL else "portable", check.__name__,flush=True)
                except Exception:
                    print(page.locator("body").inner_text()[:1200],errors,flush=True)
                    shot(page,"error")
                    raise
                finally:
                    page.close()
        export_portable(browser)
        browser.close()

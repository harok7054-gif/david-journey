"""Replay two local TensorFlow.js pose test clips through the real browser worker.

Run against a local game server. No clips or measurements are sent to a service.
See docs/v3.md for the fixtures and the hand-state labels.
"""
import argparse
import base64
import math
import os
import statistics
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright


def sources(folder):
    result = {}
    with tempfile.TemporaryDirectory() as tmp:
        for name in ("pose_1", "pose_squats"):
            subprocess.run([
                "ffmpeg", "-loglevel", "error", "-i", str(folder / (name + ".mp4")),
                "-vf", "fps=4,scale=720:720:force_original_aspect_ratio=decrease,"
                       "pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=gray",
                "-frames:v", "16", "-threads", "1", str(Path(tmp) / (name + "-%d.png")),
            ], check=True)
            files = [Path(tmp) / f"{name}-{i}.png" for i in range(1, 17)]
            result[name] = ["data:image/png;base64," + base64.b64encode(p.read_bytes()).decode()
                            for p in files]
    return result


LOAD = """async sources=>{
  window.pictures={};
  for(const [name,urls] of Object.entries(sources)){
    pictures[name]=await Promise.all(urls.map(async src=>{
      const im=new Image();im.src=src;await im.decode();return im;
    }));
  }
}"""

REPLAY = """async factor=>{
  const {Vision}=await import('./camera.js');
  const {baseline,visibleTorso,unpack,actions,valid}=await import('./pose.js');
  const worker=new Worker('./pose-worker.js');
  const wait=()=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Worker timed out')),30000);
    worker.onerror=e=>{clearTimeout(timeout);reject(Error(e.message));};
    worker.onmessage=({data})=>{
      clearTimeout(timeout);
      if(data.type==='error')reject(Error(data.message));
      else resolve(data);
    };
  });
  const frame=document.createElement('canvas');
  Object.assign(frame,{width:1280,height:720,videoWidth:1280,videoHeight:720,readyState:4,currentTime:1});
  const ctx=frame.getContext('2d');
  const draw=im=>ctx.drawImage(im,640*(1-factor),360*(1-factor),1280*factor,720*factor);
  try{
    const ready=wait();
    worker.postMessage({type:'load',aspect:16/9});
    const model=await ready;
    if(model.type!=='ready'||!model.bitmap)throw Error('Expected ImageBitmap worker');
    const vision=new Vision(frame,()=>{},()=>{});
    Object.assign(vision,{worker,width:model.width,height:model.height,bitmap:true,
      focusSize:model.focusSize, // supports the v3.1 baseline
      focusWidth:model.focusWidth,focusHeight:model.focusHeight});
    const results=[];
    for(const [name,images] of Object.entries({...pictures,left:pictures.pose_1,right:pictures.pose_1})){
      let base=null;
      vision.target=null;
      for(let i=0;i<64;i++){
        const index=i%16;
        ctx.fillStyle='gray';ctx.fillRect(0,0,1280,720);draw(images[index]);
        // For one-arm stress tests hold the other half of the picture still.
        if(name==='left'||name==='right'){
          ctx.save();ctx.beginPath();ctx.rect(name==='left'?0:640,0,640,720);ctx.clip();
          draw(pictures.pose_1[0]);ctx.restore();
        }
        frame.currentTime++;
        const pending=wait();
        await vision.capture(0);
        const data=await pending;
        const total=performance.now()-vision.captureTime;
        if(data.type!=='frame'||data.frameId!==vision.sequence)throw Error('Missing prediction');
        const person=data.people.length===1?unpack(data.people[0],vision.box):null;
        const ok=person&&visibleTorso(person.j);
        if(ok)base??=baseline(person.j);
        vision.target=ok&&person.j[9].c>=.5&&person.j[10].c>=.5?{person,base}:null;
        const expected=index>=5&&index<=10?{pose_1:2,left:0,right:1,pose_squats:-1}[name]:-1;
        results.push({name,factor,i,expected,hand:ok?actions(person.j,base,false).hand:null,
          ms:data.ms,total,focus:vision.focused,valid:!!ok&&valid(person.j,false)});
      }
    }
    return results;
  }finally{worker.terminate();}
}"""


def timing(label, rows, key="ms"):
    values = sorted(row[key] for row in rows)
    if not values:
        print(label, "n=0")
        return
    n = len(values)
    print(f"{label} n={n} median={statistics.median(values):.2f} mean={statistics.mean(values):.2f} "
          f"p95={values[math.ceil(n*.95)-1]:.2f} max={max(values):.2f} "
          f"within_30ms={sum(v <= 30 for v in values)}/{n}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("clips", type=Path)
    parser.add_argument("--port", type=int, default=8766)
    args = parser.parse_args()
    clips = sources(args.clips)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_EXECUTABLE"))
        page = browser.new_page()
        page.goto(f"http://127.0.0.1:{args.port}/")
        page.locator("#keyboard:enabled").wait_for()
        print(browser.version, page.locator("#headinfo").inner_text(),
              "isolated", page.evaluate("crossOriginIsolated"))
        page.evaluate(LOAD, clips)
        rows = [r for scale in (1, .76) for r in page.evaluate(REPLAY, scale)]
        browser.close()

    playing = [r for r in rows if r["i"] > 0]
    onset = [r for r in playing if r["expected"] >= 0 and r["i"] % 16 == 5]
    timing("Including first frames", rows)
    timing("After first frame", playing)
    timing("Capture to result", playing, "total")
    timing("Player", [r for r in playing if r["focus"]])
    timing("Room", [r for r in playing if not r["focus"]])
    timing("Hand onset", onset)
    for label, group in [("Onset", onset), ("One arm", [r for r in rows if r["expected"] in (0, 1)]),
                         ("Both arms", [r for r in rows if r["expected"] == 2]),
                         ("No arms raised", [r for r in rows if r["expected"] == -1])]:
        print(label, sum(r["hand"] == r["expected"] for r in group), "/", len(group))
    print("Valid whole body", sum(r["valid"] for r in rows), "/", len(rows))
    for r in rows:
        if r["hand"] != r["expected"]:
            print("Mismatch", r["name"], r["factor"], r["i"]+1, r["expected"], r["hand"])


if __name__ == "__main__":
    main()

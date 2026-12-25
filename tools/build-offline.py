import base64
import gzip
import io
import json
import re
from pathlib import Path
import sys
from PIL import Image

source, destination = map(Path, sys.argv[1:3])
split_model = "--split-model" in sys.argv[3:]
def raw(name): return (source / name).read_text(encoding="utf-8-sig")
def replace_once(text, find, replacement):
    if text.count(find) != 1: raise ValueError(f"Expected one occurrence of {find}")
    return text.replace(find, replacement)
def b64(data): return base64.b64encode(data).decode("ascii")
def data_element(name, data, kind):
    return f'<script type="{kind}" id="{name}">'+data.replace("</script", "<\\/script")+"</script>"
def webp(name):
    with Image.open(source/"assets"/name) as im:
        buf = io.BytesIO()
        im.save(buf, "WEBP", lossless=name=="david.png", quality=94, method=6)
        return "data:image/webp;base64," + b64(buf.getvalue())
def bundle(name, code):
    deps = re.findall(r'^import \{([^}]+)\} from "\./([^."]+)\.js";',code,flags=re.M)
    code = re.sub(r'^import \{[^}]+\} from "\./[^."]+\.js";\s*', '', code, flags=re.M)
    exported = re.findall(r'^export (?:function|const|class) (\w+)',code,flags=re.M)
    code = re.sub(r'^export ', '', code, flags=re.M)
    imports = "\n".join(f"const {{{names}}}=parts.{src};" for names,src in deps)
    return f"parts.{name}=(()=>{{\n{imports}\n{code}\nreturn {{{','.join(exported)}}};\n}})();"

css = replace_once(raw("style.css"), "assets/cover.png", webp("cover.png"))
page = replace_once(raw("index.html"),'<link rel="stylesheet" href="./style.css">',f"<style>{css}</style>")
page = replace_once(page, '<title>다윗의 여정 · 세계로교회 대학부</title>', '<title>다윗의 여정 v3.7 · 바로 실행 데모</title>')
page = replace_once(page, 'id="headinfo">크리스마스 부스', 'id="headinfo">오프라인 데모')
worker = raw("pose-worker.js")
worker = replace_once(worker,'importScripts("pose-size.js");',raw("pose-size.js"))
worker = replace_once(worker,'importScripts("vendor/ort.wasm.min.js");',raw("vendor/ort.wasm.min.js").split("//# sourceMappingURL=")[0])
worker=replace_once(worker,'ort.env.wasm.numThreads=self.crossOriginIsolated ? Math.min(4,self.navigator.hardwareConcurrency||1) : 1;', 'ort.env.wasm.numThreads=1;')
worker=replace_once(worker,'ort.env.wasm.wasmPaths=new URL("./vendor/",self.location.href).href;', '')
worker=replace_once(worker,'''const response=await fetch("vendor/yolov8n-pose.onnx");
      if(!response.ok)throw Error("YOLO 모델을 열 수 없습니다.");
      await openModel(new Uint8Array(await response.arrayBuffer()),data.aspect);''','''const moduleUrl=URL.createObjectURL(new Blob([data.module],{type:"text/javascript"}));
      const wasmUrl=URL.createObjectURL(new Blob([data.wasm],{type:"application/wasm"}));
      try{
        ort.env.wasm.wasmPaths={mjs:moduleUrl,wasm:wasmUrl};
        await openModel(new Uint8Array(data.model),data.aspect);
      }finally{URL.revokeObjectURL(moduleUrl);URL.revokeObjectURL(wasmUrl);}''')
pose = replace_once(raw("camera.js"),'this.worker=new Worker("./pose-worker.js");const w=this.worker;', '''const script=new Blob([document.getElementById("offline-worker").textContent],{type:"text/javascript"});
      const workerUrl=URL.createObjectURL(script);
      try{this.worker=new Worker(workerUrl);}finally{URL.revokeObjectURL(workerUrl);}
      const w=this.worker;''')
pose=replace_once(pose, 'w.postMessage({type:"load",aspect});','''const [wasm,model]=await Promise.all([unpackAsset("offline-wasm"),unpackAsset("offline-model")]);
      if(gen!==this.generation)return;
      w.postMessage({type:"load",aspect,wasm,model,module:document.getElementById("offline-module").textContent},[wasm,model]);''')
pose=replace_once(pose, "로컬 게임 시작 파일로 브라우저를 열어 주세요.", "Edge 또는 Chrome에서 이 파일을 열고 카메라를 허용하세요. 키보드로도 체험할 수 있어요.")
pose=replace_once(pose, "const gen=this.generation;", '''const gen=this.generation;
    if(!document.getElementById("offline-model").textContent)
      throw Error("웹캠을 쓰려면 전체 ZIP의 portable 폴더에서 모델 파일과 함께 열거나 게임 시작.cmd를 실행하세요.");''')
pose+='''
async function unpackAsset(id){
  const base64=document.getElementById(id).textContent.trim();
  const bytes=typeof Uint8Array.fromBase64==="function" ? Uint8Array.fromBase64(base64) : Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}'''
app=raw("app.js")
app=replace_once(app, '$("headinfo").textContent="크리스마스 부스 · v3.7"', '$("headinfo").textContent="오프라인 데모 · v3.7"')
app=replace_once(app, '"./assets/chapters.png"',json.dumps(webp("chapters.png")))
app=replace_once(app, '"./assets/david.png"',json.dumps(webp("david.png")))
drama=raw("drama.js")
for track in ("battle","palace","voices","festival","questions"):
    path="assets/"+track+".ogg"
    drama=replace_once(drama,'"./'+path+'"',json.dumps("data:audio/ogg;base64,"+b64((source/path).read_bytes())))
parts='\n'.join(bundle(n, drama if n=="drama" else pose if n=="camera" else app if n=="app" else raw(n+".js")) for n in ("engine","narration","finale","drama","cinema","character","scene","pose","tracking","camera","music","settings","app"))
out=[data_element("offline-manual",raw("docs/operator.md"),"text/plain")]
for name,file in [("offline-wasm","ort-wasm-simd-threaded.wasm"),("offline-model","yolov8n-pose.onnx")]:
    payload=b64(gzip.compress((source/"vendor"/file).read_bytes(),compresslevel=9,mtime=0))
    if split_model and name=="offline-model":
        # Keep the original weights byte-for-byte, even on hosts with a per-file transfer cap.
        sidecar=destination.with_name("david-journey-model.js")
        sidecar.write_text('document.getElementById("offline-model").textContent="'+payload+'";\n',encoding="utf-8")
        out.append(data_element(name,"","application/octet-stream"))
        out.append('<script id="model-script" src="./david-journey-model.js"></script>')
    else:
        out.append(data_element(name,payload,"application/octet-stream"))
module=re.sub(r'^[ \t]+$','',raw("vendor/ort-wasm-simd-threaded.mjs"),flags=re.M)
out.append(data_element("offline-module",module,"text/plain"))
out.append(data_element("offline-worker",worker,"text/plain"))
notices="YOLOv8n-pose • https://huggingface.co/Xenova/yolov8n-pose • Ultralytics AGPL-3.0\nONNX Runtime Web 1.20.1 • https://github.com/microsoft/onnxruntime\n"
notices+="\n\n".join(raw("vendor/"+f) for f in ["ORT-LICENSE.txt","YOLO-LICENSE.txt","ORT-NOTICES.txt"])
out.append(data_element("third-party-notices",notices,"text/plain"))
exporter='''
// Freeze the distribution before any settings, files or camera frames can be loaded.
const modelScript=document.getElementById("model-script");
if(modelScript){
  modelScript.remove();
  if(document.getElementById("offline-model").textContent){
    const cleanCopy=new Blob(["<!doctype html>\\n",document.documentElement.outerHTML],{type:"text/html;charset=utf-8"});
    const save=document.createElement("button");
    save.className="secondary";
    save.id="savePortable";
    save.textContent="한 파일로 저장";
    save.onclick=()=>{
      const a=document.createElement("a");
      a.download="david-journey-offline.html";
      a.href=URL.createObjectURL(cleanCopy);
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    };
    document.getElementById("backHome").before(save);
  }else{
    document.getElementById("camera").textContent="웹캠 · 모델 파일 필요";
  }
}
''' if split_model else ''
out.append('<script>(()=>{"use strict";const parts={};\n'+exporter+parts+'\n})();</script>')
page=replace_once(page,'<script type="module" src="./app.js"></script>','\n'.join(out))
destination.write_text(page,encoding="utf-8")
print("Portable HTML",destination.stat().st_size,"B")


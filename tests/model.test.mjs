import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import ort from "../vendor/ort.wasm.min.js";

const source=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8");
const sizing=source("pose-size.js"),worker=source("pose-worker.js");
const original=new Uint8Array(readFileSync(new URL("../vendor/yolov8n-pose.onnx",import.meta.url)));
const globals={TextEncoder,TextDecoder,Uint8Array,Float32Array,Uint8ClampedArray,DataView,URL,performance};

test("Rectangular YOLO preserves the export at 640 and never modifies the source",()=>{
  const api=runInNewContext(sizing+"\n;({inputSize,resizePoseModel})",globals);
  const snapshot=original.slice();
  assert.deepEqual(api.resizePoseModel(original,640,640),snapshot);
  assert.deepEqual(Array.from(api.inputSize(16/9,1)),[416,256]);
  assert.deepEqual(Array.from(api.inputSize(16/9,4)),[416,256]);
  assert.deepEqual(Array.from(api.inputSize(9/16,4)),[256,416]);
  assert.deepEqual(Array.from(api.inputSize(4/3,1)),[352,256]);
  assert.deepEqual(Array.from(api.inputSize(1,4)),[256,256]);
  assert.throws(()=>api.resizePoseModel(original,416,230));
  assert.throws(()=>api.resizePoseModel(original.subarray(0,80),416,256));
  assert.deepEqual(original,snapshot);
});

test("Bundled WASM runs actual warm and cold predictions in both fast shapes and the fallback",async()=>{
  for(const [aspect,width,height,fallback] of [[16/9,416,256,false],[9/16,256,416,false],[16/9,640,640,true]]){
    const messages=[];
    const ctx={...globals,ort,importScripts(){},navigator:{hardwareConcurrency:1},
      location:{href:new URL("../pose-worker.js",import.meta.url).href},
      fetch:async path=>{
        assert.equal(path,"vendor/yolov8n-pose.onnx");
        return {ok:true,arrayBuffer:async()=>original.buffer.slice(0)};
      },postMessage:data=>messages.push(data)};
    ctx.self=ctx;
    runInNewContext(sizing+"\n"+worker,ctx);
    if(fallback)ctx.resizePoseModel=()=>{throw Error("incompatible export");};
    await ctx.onmessage({data:{type:"load",aspect}});
    const ready=messages.shift();
    assert.equal(ready.type,"ready",ready.message);
    try{
      assert.deepEqual([ready.width,ready.height],[width,height]);
      assert.deepEqual([ready.focusWidth,ready.focusHeight],fallback?[0,0]:[128,160]);
      assert.deepEqual([ready.courtWidth,ready.courtHeight],fallback?[0,0]:aspect>1?[256,160]:[160,256]);
      for(const frameId of [1,2,3,4,5]){
        const focused=!fallback && (frameId===2 || frameId===3);
        const boxes=!fallback && frameId===4;
        const area=boxes?ready.courtWidth*ready.courtHeight:focused?ready.focusWidth*ready.focusHeight:width*height;
        const pixels=new Uint8ClampedArray(area*4).fill(114).buffer;
        await ctx.onmessage({data:{type:"predict",pixels,frameId,focused,boxes}});
        const out=messages.shift();
        assert.equal(out.type,"frame",out.message);
        assert.equal(out.frameId,frameId);
        assert(Array.isArray(out.people));assert(out.ms>0);
      }
    }finally{await runInNewContext("Promise.all([overview.session.release(),focus?.session.release(),court?.session.release()])",ctx);}
  }
});

test("The focused graph preserves every retained box, score and joint, including both wrists",async()=>{
  const api=runInNewContext(sizing+"\n;({resizePoseModel})",globals);
  const sourceCopy=original.slice();
  const data=Float32Array.from({length:3*128*160},(_,i)=>(i*23%251)/250);
  const input=new ort.Tensor("float32",data,[1,3,160,128]);
  async function infer(focused){
    const graph=api.resizePoseModel(original,128,160,focused);
    const session=await ort.InferenceSession.create(graph,{executionProviders:["wasm"]});
    try{
      const prediction=await session.run({[session.inputNames[0]]:input});
      const out=prediction[session.outputNames[0]];
      try{
        assert.deepEqual(Array.from(out.dims),[1,56,focused?100:420]);
        return out.data.slice();
      }finally{out.dispose();}
    }finally{await session.release();}
  }
  const full=await infer(false),focused=await infer(true);
  for(let row=0;row<56;row++){
    for(let k=0;k<100;k++){
      const diff=Math.abs(focused[row*100+k]-full[row*420+320+k]);
      assert(diff<.0001,"Mismatch at channel "+row+", anchor "+k+": "+diff);
    }
  }
  assert.deepEqual(original,sourceCopy);
});

test("A changed small-object branch disables the optimisation instead of misaligning joints",()=>{
  const api=runInNewContext(sizing+"\n;({resizePoseModel})",globals);
  const changed=Buffer.from(original);
  const i=changed.lastIndexOf("/model.22/Reshape_3_output_0");
  assert(i>=0);
  changed[i+1]=0x58;
  assert.throws(()=>api.resizePoseModel(changed,128,160,true),/Unknown focus head/);
});

test("The court model removes the keypoint branch but preserves all 840 detections",async()=>{
  const api=runInNewContext(sizing+"\n;({resizePoseModel})",globals);
  const copy=original.slice();
  const data=Float32Array.from({length:3*256*160},(_,i)=>(i*23%251)/250);
  const input=new ort.Tensor("float32",data,[1,3,160,256]);
  async function infer(boxes){
    const graph=api.resizePoseModel(original,256,160,false,boxes);
    if(boxes)assert(graph.length<original.length-1000000);
    const session=await ort.InferenceSession.create(graph,{executionProviders:["wasm"]});
    try{
      const prediction=await session.run({[session.inputNames[0]]:input});
      const out=prediction[session.outputNames[0]];
      try{
        assert.deepEqual(Array.from(out.dims),[1,boxes?5:56,840]);
        return out.data.slice(0,5*840);
      }finally{out.dispose();}
    }finally{await session.release();}
  }
  const full=await infer(false),compact=await infer(true);
  for(let k=0;k<full.length;k++)assert(Math.abs(full[k]-compact[k])<.0001,"Mismatch at "+k);
  assert.deepEqual(original,copy);
});

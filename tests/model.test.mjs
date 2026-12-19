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
      assert.equal(ready.focusSize,fallback?0:192);
      for(const frameId of [1,2,3,4]){
        const focused=!fallback && (frameId===2 || frameId===3);
        const pixels=new Uint8ClampedArray((focused?192*192:width*height)*4).fill(114).buffer;
        await ctx.onmessage({data:{type:"predict",pixels,frameId,focused}});
        const out=messages.shift();
        assert.equal(out.type,"frame",out.message);
        assert.equal(out.frameId,frameId);
        assert(Array.isArray(out.people));assert(out.ms>0);
      }
    }finally{await runInNewContext("Promise.all([overview.session.release(),focus?.session.release()])",ctx);}
  }
});

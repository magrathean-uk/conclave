// Give each motion check its own engine, with the same forest choice as before.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {readEngine} from '../tools/inputs.mjs';

export async function loadScene(plants){
  const {instance:{exports:scene}}=await WebAssembly.instantiate(readEngine());
  scene.__wasm_call_ctors();
  scene.init(plants);
  const ram=scene.memory.buffer;
  const data=gunzipSync(readFileSync('assets/cast/performance.bin.gz'));
  assert(data.length<=scene.rigCapacity());
  new Uint8Array(ram,scene.rigBuffer(),data.length).set(data);
  assert(scene.bindRig(data.length));
  return {scene,ram,data};
}

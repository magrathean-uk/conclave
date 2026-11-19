// @ts-expect-error The installed Three.js runtime package has no local declarations.
import type { AnimationClip, Group } from 'three';
// @ts-expect-error The installed Three.js runtime package has no local declarations.
import { LoaderUtils } from 'three';
// @ts-expect-error The installed Three.js addon is a JavaScript runtime module.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
// @ts-expect-error The installed Three.js addon has no local declarations.
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { updateLoad } from './load-progress';
import { downloadWebModel } from './web-assets';

export interface LoadedGLTF {
  scene: Group;
  scenes: Group[];
  animations: AnimationClip[];
}

export async function loadGLB(url: string, signal?: AbortSignal): Promise<LoadedGLTF> {
  try {
    const buffer = await downloadWebModel(url, { signal });
    updateLoad(url, { phase: 'decode' });
    // Let the browser paint the decode stage before the parser starts CPU work.
    await new Promise(resolve => setTimeout(resolve, 0));
    if (signal?.aborted) throw signal.reason;
    const parsed = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, LoaderUtils.extractUrlBase(url));
    updateLoad(url, { phase: 'complete' });
    return parsed as LoadedGLTF;
  } catch (error) { updateLoad(url, { phase: 'error' }); throw error; }
}

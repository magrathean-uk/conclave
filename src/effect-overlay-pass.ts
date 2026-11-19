// @ts-expect-error Runtime addon has no local declarations.
import { Pass } from 'three/addons/postprocessing/Pass.js';

export const EFFECT_OVERLAY_LAYER=1;

/** Effects use unlit materials; their lights continue lighting the main scene. */
export function assignEffectOverlayLayer(root:any):void{
  root.traverse((object:any)=>{if(!object.isLight)object.layers.set(EFFECT_OVERLAY_LAYER);});
}

/** Draw particles and spells over gas, testing against its copied opaque depth. */
export class EffectOverlayPass extends Pass {
  needsSwap=false;
  renderToScreen=false;

  constructor(private readonly scene:any,private readonly camera:any){super();}

  render(renderer:any,_writeBuffer:any,readBuffer:any):void{
    const mask=this.camera.layers.mask,background=this.scene.background,autoClear=renderer.autoClear;
    try{
      this.camera.layers.set(EFFECT_OVERLAY_LAYER);
      this.scene.background=null;
      renderer.autoClear=false;
      renderer.setRenderTarget(this.renderToScreen?null:readBuffer);
      renderer.render(this.scene,this.camera);
    }finally{
      this.camera.layers.mask=mask;
      this.scene.background=background;
      renderer.autoClear=autoClear;
    }
  }
}

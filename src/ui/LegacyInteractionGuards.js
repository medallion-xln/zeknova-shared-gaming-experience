/** DOM-level UI ownership only. No legacy prototype or economy/health writer patch. */
export function installLegacyInteractionGuards(){
 const keys=new Set(['KeyW','KeyA','KeyS','KeyD','KeyJ','KeyL','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyQ','KeyV','KeyE','KeyZ','KeyC','KeyX','KeyG','Digit1','Digit2','Digit3']);let modal=false;
 // Hidden HUD dialogs are the common case. Reading their geometry would force
 // the browser to lay out unrelated HUD changes before input can continue.
 const visible = () => Array.from(document.querySelectorAll('.modal-layer, .zk-finale, #zeknova-startup-cover')).some(layer => {
   if (layer.hidden || layer.closest('.hidden')) return false;
   return layer.getBoundingClientRect().height > 0 && getComputedStyle(layer).visibility !== 'hidden';
 });
 const clearMovement=()=>globalThis.ZekNovaGame?.player?.clearControls();
 window.addEventListener("focusin",event=>{if(event.target?.matches?.("input,textarea,select,[contenteditable=true]"))clearMovement();},true);
 const check=()=>{const next=visible();if(next===modal)return;modal=next;document.documentElement.toggleAttribute("data-game-input-modal",next);if(next){clearMovement();for(const code of keys)window.dispatchEvent(new KeyboardEvent('keyup',{code,key:code.startsWith('Key')?code.slice(3).toLowerCase():code==='Space'?' ':code,bubbles:true}));}};
 window.addEventListener('keydown',e=>{check();if(modal&&(keys.has(e.code)||((e.code==='KeyP'||e.code==='Escape')&&document.querySelector('#diplomacy-modal:not(.hidden)')))){if(!e.target.closest?.('button,input,select,textarea'))e.preventDefault();e.stopImmediatePropagation();}},true);
 const start=()=>{const style=document.createElement('style');style.dataset.zgeUiGuards='v1';style.textContent='.game-shell{overflow:clip!important}.build-dock{max-height:38vh;overflow:auto;overscroll-behavior:contain}';document.head.append(style);new MutationObserver(check).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','style','class']});check();};if(document.body)start();else document.addEventListener('DOMContentLoaded',start,{once:true});
}

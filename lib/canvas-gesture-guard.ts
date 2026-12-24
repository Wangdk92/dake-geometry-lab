/** Keep native gestures scoped to the drawing surface; the inspector still scrolls. */
export function protectCanvasGestures(root:HTMLElement){
  const onCanvas=(event:Event)=>event.target instanceof Element && Boolean(event.target.closest('canvas'));
  const touchStart=(event:TouchEvent)=>{
    if(!onCanvas(event)||!event.cancelable)return;
    const width=root.ownerDocument.defaultView?.innerWidth??Infinity;
    if(event.touches.length>1||Array.from(event.touches).some(t=>t.clientX<28||t.clientX>width-28))event.preventDefault();
  };
  const touchMove=(event:Event)=>{if(onCanvas(event)&&event.cancelable)event.preventDefault();};
  const options={passive:false};
  root.addEventListener('touchstart',touchStart,options);
  root.addEventListener('touchmove',touchMove,options);
  root.addEventListener('gesturestart',touchMove,options);
  root.addEventListener('gesturechange',touchMove,options);
  return()=>{root.removeEventListener('touchstart',touchStart);root.removeEventListener('touchmove',touchMove);root.removeEventListener('gesturestart',touchMove);root.removeEventListener('gesturechange',touchMove);};
}

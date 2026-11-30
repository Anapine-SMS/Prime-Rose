"use client";
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { quickHtmlCompletions, insertQuickCompletion, type QuickCompletion } from "@/lib/ict-quick-completions";
const AdvancedEditor = lazy(() => import("./MonacoHtmlEditor"));
class EditorBoundary extends Component<{children:ReactNode;fallback:ReactNode;onFailure:()=>void},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError() { return {failed:true}; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed?this.props.fallback:this.props.children; }
}
export default function HtmlEditor({value,onChange,readOnly=false}:{value:string;onChange?:(value:string)=>void;readOnly?:boolean}) {
  const input=useRef<HTMLTextAreaElement>(null);
  const [cursor,setCursor]=useState(0);
  const [advanced,setAdvanced]=useState(false);
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState("");
  const [checking,setChecking]=useState(false);
  const download=useRef<AbortController|null>(null);
  useEffect(()=>()=>download.current?.abort(),[]);
  const suggestions=readOnly?[]:quickHtmlCompletions(value,cursor).slice(0,8);
  useEffect(()=>{
    if(!advanced||ready)return;
    const timer=setTimeout(()=>{setAdvanced(false);setNotice("The advanced editor took too long. Continue typing here; your code is unchanged.");},8000);
    return ()=>clearTimeout(timer);
  },[advanced,ready]);
  function accept(item:QuickCompletion) {
    const next=insertQuickCompletion(value,item);onChange?.(next.value);setCursor(next.cursor);
    requestAnimationFrame(()=>{input.current?.focus();input.current?.setSelectionRange(next.cursor,next.cursor);});
  }
  async function toggleAdvanced() {
    if(advanced){setAdvanced(false);setReady(false);return;}
    setChecking(true);setNotice("");
    const controller=new AbortController();download.current=controller;
    const timeout=setTimeout(()=>controller.abort(),6000);
    try {
      await Promise.all(["loader.js","editor/editor.main.js","editor/editor.main.css"].map(async file=>{
        const response=await fetch(`/editor/vs/${file}`,{signal:controller.signal,cache:"force-cache"});
        if(!response.ok)throw new Error("Editor download unavailable");
        await response.arrayBuffer();
      }));
      setReady(false);setAdvanced(true);
    } catch {controller.abort();setNotice("The advanced editor is unavailable on this device. Continue typing here; your code is unchanged.");}
    finally {clearTimeout(timeout);setChecking(false);}
  }
  const basic=<div style={{display:"flex",flexDirection:"column",height:"100%",minHeight:240,background:"#17232f",color:"#e2edf5"}}>
    {!readOnly&&suggestions.length>0&&<div aria-label="HTML suggestions" style={{display:"flex",flexWrap:"wrap",gap:6,padding:8,flexShrink:0}}>{suggestions.map(item=><button type="button" key={item.label} onMouseDown={e=>e.preventDefault()} onClick={()=>accept(item)} style={{padding:"7px 10px",border:"1px solid #607589",borderRadius:5,background:"#263e50",color:"white",fontSize:14}}>{item.label}</button>)}</div>}
    <textarea ref={input} aria-label="HTML code" value={value} readOnly={readOnly} spellCheck={false} autoCapitalize="off" autoCorrect="off" onSelect={e=>setCursor(e.currentTarget.selectionStart)} onChange={e=>{setCursor(e.currentTarget.selectionStart);onChange?.(e.currentTarget.value);}} onKeyDown={e=>{
      if(e.key==="Tab"&&!readOnly){e.preventDefault();if(suggestions[0]){accept(suggestions[0]);return;}const start=e.currentTarget.selectionStart,end=e.currentTarget.selectionEnd;accept({label:"Indent",start,end,text:"  $0"});}
    }} style={{flex:"1 1 0",width:"100%",minHeight:180,resize:"none",border:0,borderRadius:0,outline:"none",padding:16,background:"#17232f",color:"#e2edf5",fontFamily:"Consolas, 'Courier New', monospace",fontSize:16,lineHeight:1.6,tabSize:2,whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}/>
  </div>;
  return <div style={{height:"100%",display:"flex",flexDirection:"column",minWidth:0}}>
    <div style={{padding:"6px 10px",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",background:"#223545",color:"#e2edf5",fontSize:12}}><span style={{flex:1}}>{advanced?"Advanced HTML editor":"HTML editor · type <p or ! for suggestions"}</span><button type="button" disabled={checking} onClick={()=>void toggleAdvanced()} style={{background:"#304a5e",color:"white",border:"1px solid #607589",borderRadius:5,padding:6}}>{checking?"Checking download…":advanced?"Use simple editor":"Load advanced editor (optional)"}</button></div>
    {notice&&<p role="status" style={{margin:0,padding:8,fontSize:12,background:"#fff6d8",color:"#443300"}}>{notice}</p>}
    <div style={{flex:1,minHeight:0}}>{advanced?<EditorBoundary fallback={basic} onFailure={()=>{setAdvanced(false);setNotice("The advanced editor is unavailable on this device. Continue typing here; your code is unchanged.");}}><Suspense fallback={basic}><AdvancedEditor value={value} onChange={onChange} readOnly={readOnly} onReady={()=>setReady(true)}/></Suspense></EditorBoundary>:basic}</div>
  </div>;
}

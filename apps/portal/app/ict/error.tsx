"use client";
export default function IctError({reset}:{reset:()=>void}) {
 return <main style={{maxWidth:600,margin:"60px auto",padding:24,fontFamily:"Arial, sans-serif"}}><h1>The exam page could not open.</h1><p>Your answers last saved to the exam server are still recorded. Try reopening the page to resume the same attempt. Do not clear your browser data.</p><button onClick={reset} style={{padding:14,marginRight:12}}>Try again</button><button onClick={()=>window.location.reload()} style={{padding:14}}>Reload exam page</button></main>;
}

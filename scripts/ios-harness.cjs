// iPhone-like run: iOS user agent, a fake webkitSpeechRecognition that acts like Safari's.
const {chromium,devices}=require('playwright');
const SS=require('os').tmpdir()+'/';
function sse(text){
  const ev=(t,d)=>`event: ${t}\ndata: ${JSON.stringify(d)}\n\n`;
  const usage={input_tokens:100,output_tokens:20,cache_read_input_tokens:0,cache_creation_input_tokens:0};
  let s=ev('message_start',{type:'message_start',message:{id:'m1',type:'message',role:'assistant',model:'claude-haiku-5-5',content:[],stop_reason:null,stop_sequence:null,usage}});
  s+=ev('content_block_start',{type:'content_block_start',index:0,content_block:{type:'text',text:''}});
  for(const w of text.match(/[\s\S]{1,12}/g)) s+=ev('content_block_delta',{type:'content_block_delta',index:0,delta:{type:'text_delta',text:w}});
  s+=ev('content_block_stop',{type:'content_block_stop',index:0});
  s+=ev('message_delta',{type:'message_delta',delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:20}});
  s+=ev('message_stop',{type:'message_stop'});
  return s;
}
const fakeRec = () => {
  window.__recLog=[];
  // Safari's rule (WebCore DOMAudioSession / MediaSessionManagerCocoa): a type set on
  // navigator.audioSession overrides the category even while the mic records, so
  // "playback" means the mic records silence.
  const sess={_t:'auto',get type(){return this._t},set type(v){this._t=v; window.__recLog.push('session='+v)}};
  Object.defineProperty(navigator,'audioSession',{value:sess,configurable:true});
  window.__utter = window.__utter || [];
  class FakeRec {
    constructor(){ this.lang='';this.continuous=false;this.interimResults=false;this.maxAlternatives=1;this._t=[]; }
    start(){
      if (this._on) throw new Error('InvalidStateError: already started');
      this._on=true; const me=this;
      // a person waits for the reply: a restart right after they spoke hears silence
      const soon = window.__lastSpoke && performance.now()-window.__lastSpoke < 4000;
      let said = soon ? null : window.__utter.shift();
      if (said && navigator.audioSession.type==='playback') { window.__recLog.push('MUTED (session is playback): lost "'+said+'"'); said=null; }
      window.__recLog.push('start '+(said??'(nothing)')+' maxAlt='+this.maxAlternatives);
      const T=(ms,f)=>me._t.push(setTimeout(f,ms));
      if(!said){ T(5000,()=>{me.onerror?.({error:'no-speech'}); me._end();}); return; }
      const words=said.split(' ');
      T(700,()=>me.onspeechstart?.());
      const mk=(n,fin)=>{ // Safari re-sends the whole list each time
        const text=words.slice(0,n).join(' ');
        const alts=[{transcript:text,confidence:fin?0.9:0}];
        if(me.maxAlternatives>1) alts.push({transcript:text.toUpperCase(),confidence:0});
        const r=Object.assign(alts,{isFinal:fin}); return {resultIndex:0,results:[r]};
      };
      const live=(f)=>()=>{ if(navigator.audioSession.type==='playback'){window.__recLog.push('MUTED mid-turn'); return;} f(); };
      words.forEach((_,i)=>T(800+i*220,live(()=>me.onresult?.(mk(i+1,false)))));
      const done=800+words.length*220;
      T(done+600,live(()=>{me.onresult?.(mk(words.length,true)); window.__lastSpoke=performance.now();}));
      // Safari ends by itself about a second after you stop
      T(done+1500,()=>me._end());
    }
    _end(){ if(!this._on) return; this._on=false; this._t.forEach(clearTimeout); this._t=[]; window.__recLog.push('end'); setTimeout(()=>this.onend?.(),30); }
    stop(){ window.__recLog.push('stop'); setTimeout(()=>this._end(),120); }
    abort(){ window.__recLog.push('abort'); this.onerror?.({error:'aborted'}); this._end(); }
  }
  window.webkitSpeechRecognition=FakeRec; try{delete window.SpeechRecognition}catch{} window.SpeechRecognition=undefined;
};
module.exports=async function run(route, utterances, script, {replies}={}){
  const b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
  const ctx=await b.newContext({...devices['iPhone 13'],deviceScaleFactor:1,permissions:['microphone']});
  const p=await ctx.newPage(); const log=[];
  p.on('response',r=>{if(r.status()>=400) log.push('HTTP '+r.status()+' '+r.url().slice(0,120))});
  p.on('pageerror',e=>log.push('PAGEERROR '+e.message));
  p.on('console',m=>{const t=m.text(); if(m.type()==='error') log.push('console.'+m.type()+' '+t.slice(0,200))});
  let calls=0; const bodies=[];
  await ctx.route('https://api.anthropic.com/**', async r=>{
    calls++; const body=r.request().postDataJSON()||{}; bodies.push(body);
    const rep=(replies||["Bonjour ! Je m'appelle Echo. Comment tu t'appelles ?","Enchanté ! Et qu'est-ce que tu aimes faire le week-end ?","Super. Tu fais ça avec qui ?","D'accord !"]);
    const text=typeof rep==='function'?rep(body,calls):rep[Math.min(calls-1,rep.length-1)];
    await r.fulfill({status:200,headers:{'content-type':'text/event-stream','access-control-allow-origin':'*'},body:sse(text)});
  });
  await p.addInitScript(fakeRec);
  await p.addInitScript((u)=>{ localStorage.setItem('tutor.apiKey','sk-ant-test-0000'); window.__utter=u; window.__plays=[];
    const o=HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play=function(){window.__plays.push(((this.src||'').startsWith('blob')?'blob':(this.src||'').slice(-30))+' @'+Math.round(performance.now()));return o.call(this)}; }, utterances);
  await p.goto('http://localhost:3300'+route);
  await p.waitForTimeout(1500);
  const out={log,calls:()=>calls,bodies};
  try{ await script(p,out); }catch(e){ log.push('SCRIPT FAIL '+e.message.split('\n').slice(0,8).join(' ~ ')); }
  out.rec=await p.evaluate(()=>window.__recLog).catch(()=>[]);
  out.plays=await p.evaluate(()=>window.__plays).catch(()=>[]);
  await p.evaluate(()=>window.scrollTo(0,1e6)); await p.waitForTimeout(600); await p.screenshot({path:SS+'ios'+route.replace(/\W/g,'_')+'.png'});
  await b.close(); return out;
};

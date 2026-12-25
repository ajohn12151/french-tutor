// Runs every speaking/listening screen with a fake Safari recognizer (iPhone user agent).
// Needs `npm run build && npx next start -p 3300` running. Usage: node scripts/ios-speech-test.cjs [placement,pairs,core,...]
const run=require('./ios-harness.cjs');
const say=(p,t)=>p.evaluate(t=>{window.__utter.push(t); window.__lastSpoke=0;},t);
const report=(name,o,extra='')=>{
  const errs=o.log.filter(l=>/PAGEERROR|SCRIPT FAIL|HTTP [45]|console.error/.test(l));
  console.log(`\n== ${name}: plays=${o.plays.length} rec=[${o.rec.join(' | ')}] ${extra}`);
  if(errs.length) console.log('   '+errs.join('\n   '));
};
(async()=>{
  const only=process.argv[2];
  const T={
  placement: async()=>{ let o2=''; let o=await run('/session/placement',["Bonjour je m'appelle Alan j'habite à New York","Je suis étudiant en informatique"],async(p)=>{
      await p.click('button.primary:has-text("Start")'); await p.waitForFunction(()=>document.querySelectorAll('.turn.learner').length>=2,null,{timeout:120000}); await p.waitForTimeout(3000);
      o2=await p.$$eval('.turn',e=>e.map(x=>x.className.split(' ')[1]+': '+x.textContent).join(' / ')); });
    report('placement',o,'\n   '+o2); },
  pairs: async()=>{ let res=''; const o=await run('/session/pairs',[],async(p)=>{
      await p.click('text=Play the word'); await p.waitForFunction(()=>!/Playing/.test(document.querySelector('.go.listen').textContent),null,{timeout:60000});
      await p.locator('.choices button').first().click();
      const words=await p.$$eval('.choices button',b=>b.map(x=>x.childNodes[0].textContent));
      const right=await p.$eval('.choices button.right',b=>b.childNodes[0].textContent);
      for (const w of [right, words.find(x=>x!==right), right==='vin'?'vingt':right]) {
        await say(p,w); await p.click('button.listen:has-text("Say it")'); await p.waitForFunction(()=>/Say it/.test([...document.querySelectorAll('button.listen')].map(b=>b.textContent).join()),null,{timeout:30000});
        res+=`\n   said "${w}" (answer ${right}) -> ${await p.$eval('.sheet p',e=>e.textContent)}`;
      }});
    report('pairs',o,res); },
  core: async()=>{ let res=''; const o=await run('/session/core',[],async(p)=>{
      await p.click('button:has-text("Word")'); await p.waitForTimeout(2500);
      const w=await p.$eval('.wordcard .said',e=>e.textContent.trim());
      const t0=Date.now(); await say(p,w); await p.click('button.primary.listen');
      await p.waitForSelector('.sheet',{timeout:30000});
      res=`word "${w}" judged in ${Date.now()-t0}ms -> ${await p.$eval('.sheet h3',e=>e.textContent)}`;
      await p.click('text=Continue'); await p.waitForTimeout(500);
      const w2=await p.$eval('.wordcard .said',e=>e.textContent.trim());
      await say(p,'banane'); await p.click('button.primary.listen'); await p.waitForSelector('.sheet',{timeout:30000});
      res+=`\n   wrong word for "${w2}" -> ${await p.$eval('.sheet h3',e=>e.textContent)}`;
      // then Review in the same browser: the core words are now cards
      await p.goto('http://localhost:3300/session/review'); await p.waitForTimeout(2500);
      await say(p,w); await p.click('text=Tap, then answer out loud');
      await p.waitForFunction(()=>!/Listening/.test(document.body.innerText),null,{timeout:30000}); await p.waitForTimeout(1500);
      res+=`\n   review: ${(await p.innerText('main, body')).replace(/\s+/g,' ').slice(0,200)}`;
    });
    report('core + review',o,res); },
  shadow: async()=>{ const o=await run('/session/drill/shadow',[],async(p)=>{
      await p.locator('button.go.listen').first().click(); await p.waitForTimeout(6000); });
    report('shadow',o); },
  decode: async()=>{ const o=await run('/session/drill/decode',[],async(p)=>{
      await p.locator('button.go.listen').first().click(); await p.waitForTimeout(6000);
      await p.click('text=Show me'); await p.waitForTimeout(500); await p.locator('button:has-text("Slowly")').click(); await p.waitForTimeout(5000);});
    report('decode',o); },
  soundcheck: async()=>{ let res=''; const o=await run('/settings',["Bonjour comment ça va"],async(p)=>{
      for (const l of await p.$$eval('button',b=>b.map(x=>x.textContent.trim()).filter(t=>/^(1|2|3|4)\.|Echo's voice|Test|Play|mic/i.test(t)))) res+=' ['+l+']';
      const btns=p.locator('.card button');
      for (const t of ['Beep','voice','Echo']) { const b=p.locator(`button:has-text("${t}")`).first(); if(await b.count()){ await b.click(); await p.waitForTimeout(4000);} }
      const mic=p.locator('button:has-text("mic"), button:has-text("Mic")').first(); if(await mic.count()){ await mic.click(); await p.waitForTimeout(6000);}
      res+='\n   '+(await p.innerText('body')).replace(/\s+/g,' ').match(/Heard[^.]*\.|heard[^.]*\./g);
    });
    report('sound check',o,res); },
  };
  for (const [k,f] of Object.entries(T)) if(!only||only.split(',').includes(k)) await f();
})();

// Times remote-control moves (src/nav/navigation.js) on synthetic pages in
// headless Chrome with the CPU slowed down 4x: the Home (20 rows of 30
// posters) and a long catalog grid (600 posters). No app, core or network.
//
//   node scripts/bench-navigation.js [navDir=src/nav] [cpuSlowdown=4]
//
// CHROME=<path to chrome.exe or chromium> picks the browser.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execSync } = require('child_process');

const navDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'src', 'nav'));
const rate = Number(process.argv[3] || 4);
const chromePath = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-nav-'));
const strip = (s) => s.replace(/^import .*$/mg, '').replace(/^export default .*$/mg, '').replace(/^export \{[^}]*\};?$/mg, '').replace(/^export /mg, '');
const code = strip(fs.readFileSync(path.join(navDir, 'geometry.js'), 'utf8')) + '\n' + strip(fs.readFileSync(path.join(navDir, 'navigation.js'), 'utf8'));
const html = `<!DOCTYPE html><html><head><style>
body{margin:0;font-size:16px;width:1920px;height:1080px;overflow:hidden}
.side{position:fixed;left:0;top:0;width:80px}.side div{height:60px}
.page{margin-left:100px;overflow:hidden;height:1080px}
.row{height:330px}.row h2{margin:0;height:30px}.vp{overflow:hidden}.track{display:flex;white-space:nowrap}
.p{flex:none;width:200px;height:300px;margin-right:16px;position:relative}.p div{width:100%;height:100%}
.grid{display:flex;flex-wrap:wrap;width:1760px}.grid .p{margin-bottom:16px}
</style></head><body><pre id="out"></pre><script>
${code}
let fake = 0; Date.now = () => (fake += 1000);
const N_ROWS = 20, PER_ROW = 30, GRID = 600;
function poster(i, k){ return '<div class="p" data-nav-item data-nav-key="'+k+'" data-index="'+i+'"><div>t</div></div>'; }
function home(){
  let h = '<nav class="side" data-nav="sidebar">' + [0,1,2,3,4,5].map(i=>'<div data-nav-item data-nav-key="s'+i+'"></div>').join('') + '</nav><div class="page"><div data-nav-scroll="y">';
  for (let r=0;r<N_ROWS;r++){ h += '<section class="row" data-nav-anchor data-nav="row'+r+'"'+(r===0?' data-nav-autofocus':'')+'><h2>r</h2><div class="vp"><div class="track" data-nav-scroll="x">'; for(let i=0;i<PER_ROW;i++) h+=poster(i,'r'+r+'i'+i); h+='</div></div></section>'; }
  return h + '</div></div>';
}
function grid(){ let h='<div class="page"><div data-nav-scroll="y"><div class="grid" data-nav="grid" data-nav-autofocus>'; for(let i=0;i<GRID;i++) h+=poster(i,'g'+i); return h+'</div></div></div>'; }
const app = document.createElement('div'); document.body.appendChild(app);
const med = a => { a=a.slice().sort((x,y)=>x-y); return a[a.length>>1]; };
function bench(name, html, seq, rounds){
  app.innerHTML = html; const nav = createNavigation(); nav.check();
  const times=[];
  for(let r=0;r<rounds;r++) for(const d of seq){ const t=performance.now(); nav.move(d); document.body.offsetHeight; times.push(performance.now()-t); }
  document.getElementById('out').textContent += name+': median '+med(times).toFixed(4)+' ms, total '+times.reduce((a,b)=>a+b,0).toFixed(1)+' ms, moves '+times.length+'\\n';
}
const down = Array(N_ROWS-1).fill('down'), up = Array(N_ROWS-1).fill('up');
for (let w=0; w<2; w++){
bench('home rows down/up (cross-area)', home(), down.concat(up), 20);
bench('home row right/left (in-area)', home(), Array(25).fill('right').concat(Array(25).fill('left')), 20);
bench('grid right x 599 / left (in-area)', grid(), Array(150).fill('right').concat(Array(150).fill('left')), 3);
bench('grid down/up', grid(), Array(70).fill('down').concat(Array(70).fill('up')), 5);
}
</script></body></html>`;
const page = path.join(work, "page.html");
fs.writeFileSync(page, html);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = path.join(work, 'profile');
const chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
const kill = () => {
    try {
        if (process.platform === 'win32') execSync('taskkill /T /F /PID ' + chrome.pid, { stdio: 'ignore' });
        else chrome.kill('SIGKILL');
    } catch (error) {
        // Already closed by Browser.close.
    }
};

(async () => {
    let port;
    for (let i = 0; i < 100 && !port; i++) {
        try { port = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (error) { await sleep(100); }
    }
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const ws = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve) => ws.addEventListener('open', resolve));
    let id = 0;
    const pending = new Map();
    ws.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.id && pending.has(message.id)) {
            pending.get(message.id)(message);
            pending.delete(message.id);
        }
    });
    const send = (method, params = {}) => new Promise((resolve) => {
        const next = ++id;
        pending.set(next, resolve);
        ws.send(JSON.stringify({ id: next, method, params }));
    });
    await send('Emulation.setCPUThrottlingRate', { rate });
    await send('Page.navigate', { url: 'file:///' + page.replace(/\\/g, '/') });
    for (let i = 0; i < 600; i++) {
        const reply = await send('Runtime.evaluate', { expression: 'document.readyState === "complete" && document.getElementById("out") ? document.getElementById("out").textContent : ""', returnByValue: true });
        const text = reply.result && reply.result.result ? reply.result.result.value : '';
        // Two passes of four scenarios; the second (warm) is the one to compare.
        if (text && text.split('\n').filter(Boolean).length >= 8) {
            console.log(text.split('\n').filter(Boolean).slice(4).join('\n'));
            break;
        }
        await sleep(500);
    }
    await Promise.race([send('Browser.close'), sleep(2000)]);
    ws.close();
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
}).finally(async () => {
    kill();
    await sleep(500);
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
});

// Splits the big functions of a WebAssembly 1.0 module: node split-wasm.js in out [limit] [pages]
// pages: memory taken at the start and handed out by memory.grow, which then
// only grows for real past it.
// LG webOS 4 (Chrome 53) crashes compiling functions with too many memory
// accesses and calls. Runs of statements move to new functions: the locals they
// use go as parameters, the ones they change come back in globals, and a branch
// that leaves the run comes back as a number.
const fs = require('fs');
const [,, input, output, limitArg, pagesArg] = process.argv;
const PAGES = Number(pagesArg || 0);
const LIMIT = Number(limitArg || 330);
const b = fs.readFileSync(input);
let p = 8;
const leb = () => { let r = 0, s = 0, x; do { x = b[p++]; r += (x & 127) * 2 ** s; s += 7; } while (x & 128); return r; };
const skipLeb = () => { while (b[p++] & 128); };
const enc = (v) => { const o = []; do { let c = v % 128; v = Math.floor(v / 128); if (v) c |= 128; o.push(c); } while (v); return o; };
const sections = []; const types = []; const importTypes = []; const funcTypes = []; let importedGlobals = 0; let globalCount = 0; const codes = []; let memory = null;
while (p < b.length) {
    const id = b[p++], size = leb(), start = p, end = p + size;
    sections.push({ id, start, end });
    if (id === 1) { const n = leb(); for (let i = 0; i < n; i++) { p++; const a = leb(); const params = [...b.subarray(p, p + a)]; p += a; const r = leb(); const results = [...b.subarray(p, p + r)]; p += r; types.push({ params, results }); } }
    if (id === 2) { const n = leb(); for (let i = 0; i < n; i++) { let l = leb(); p += l; l = leb(); p += l; const k = b[p++]; if (k !== 0) throw new Error('only function imports'); importTypes.push(leb()); } }
    if (id === 3) { const n = leb(); for (let i = 0; i < n; i++) funcTypes.push(leb()); }
    if (id === 5) { if (leb() !== 1) throw new Error('memory'); memory = { flags: b[p++], min: leb() }; if (memory.flags) memory.max = leb(); }
    if (id === 6) { globalCount = leb(); }
    if (id === 10) { const n = leb(); for (let i = 0; i < n; i++) { const z = leb(); codes.push([p, p + z]); p += z; } }
    p = end;
}
const typeOf = (f) => types[f < importTypes.length ? importTypes[f] : funcTypes[f - importTypes.length]];
const newTypes = [];
const typeIndex = (params, results) => {
    const key = params.join() + '>' + results.join();
    for (let i = 0; i < types.length; i++) if (types[i].params.join() + '>' + types[i].results.join() === key) return i;
    types.push({ params, results }); newTypes.push({ params, results }); return types.length - 1;
};
// --- parse one body to a tree
const parseList = () => {
    const list = [];
    for (;;) {
        const at = p, op = b[p++];
        if (op === 0x0b || op === 0x05) return { list, end: op };
        const n = { op };
        if (op === 2 || op === 3) { n.t = b[p++]; n.body = parseList().list; }
        else if (op === 4) { n.t = b[p++]; const r = parseList(); n.body = r.list; if (r.end === 5) n.other = parseList().list; }
        else if (op === 12 || op === 13) n.d = leb();
        else if (op === 14) { const c = leb(); n.ds = []; for (let k = 0; k <= c; k++) n.ds.push(leb()); }
        else if (op >= 0x20 && op <= 0x24) n.x = leb();
        else if (op === 16) n.x = leb();
        else {
            if (op === 17) { n.x = leb(); leb(); } else if (op >= 0x28 && op <= 0x3e) { skipLeb(); skipLeb(); } else if (op === 0x3f || op === 0x40 || op === 0x41 || op === 0x42) skipLeb();
            else if (op === 0x43) p += 4; else if (op === 0x44) p += 8; else if (op > 0xbf) throw new Error('op ' + op.toString(16));
            n.raw = b.subarray(at, p);
        }
        list.push(n);
    }
};
const emit = (list, out) => {
    for (const n of list) {
        if (n.raw) { for (const x of n.raw) out.push(x); continue; }
        out.push(n.op);
        if (n.body) { out.push(n.t); emit(n.body, out); if (n.other) { out.push(5); emit(n.other, out); } out.push(11); }
        else if (n.ds) { out.push(...enc(n.ds.length - 1)); for (const d of n.ds) out.push(...enc(d)); }
        else out.push(...enc(n.d !== undefined ? n.d : n.x));
    }
    return out;
};
const cost = (n) => {
    if (n.body) { let c = 1; for (const m of n.body) c += cost(m); if (n.other) for (const m of n.other) c += cost(m); return c; }
    const o = n.op;
    if (o === 0x29 || o === 0x37) return 2; // i64: two words on ARM
    if (o >= 0x28 && o <= 0x3e) return o >= 0x30 && o <= 0x35 || o >= 0x3c ? 2 : 1;
    if (o === 16 || o === 17) return 1;
    return 0;
};
const costOf = (list) => list.reduce((s, n) => s + cost(n), 0);
const DEAD = new Set([0, 12, 14, 15]);
const delta = (n) => {
    const o = n.op;
    if (o === 2 || o === 3) return n.t === 0x40 ? 0 : 1;
    if (o === 4) return n.t === 0x40 ? -1 : 0;
    if (o === 1) return 0;
    if (o === 13 || o === 0x1a || o === 0x21 || o === 0x24) return -1;
    if (o === 16) { const t = typeOf(n.x); return t.results.length - t.params.length; }
    if (o === 17) { const t = types[n.x]; return t.results.length - t.params.length - 1; }
    if (o === 0x1b) return -2;
    if (o === 0x20 || o === 0x23 || o === 0x3f || (o >= 0x41 && o <= 0x44)) return 1;
    if (o === 0x22 || (o >= 0x28 && o <= 0x35) || o === 0x40) return 0;
    if (o >= 0x36 && o <= 0x3e) return -2;
    if (o === 0x45 || o === 0x50 || (o >= 0x67 && o <= 0x69) || (o >= 0x79 && o <= 0x7b) || (o >= 0x8b && o <= 0x91) || (o >= 0x99 && o <= 0x9f) || o >= 0xa7) return 0;
    return -1;
};
const walk = (list, f, depth = 0, loop = false) => { for (const n of list) { f(n, depth, loop); if (n.body) { walk(n.body, f, depth + 1, loop || n.op === 3); if (n.other) walk(n.other, f, depth + 1, loop); } } };
// registers that bring changed locals back
const regs = { 0x7f: [], 0x7e: [], 0x7d: [], 0x7c: [] }; const newGlobals = [];
const reg = (type, k) => { while (regs[type].length <= k) { regs[type].push(globalCount + newGlobals.length); newGlobals.push(type); } return regs[type][k]; };
const helpers = [];
const addFunction = (params, results, locals, list) => {
    funcTypes.push(typeIndex(params, results)); helpers.push({ locals, list, params });
    return importTypes.length + funcTypes.length - 1;
};
const i32const = (v) => ({ op: 0x41, raw: [0x41, ...(v < 64 ? [v] : [(v & 127) | 128, v >> 7])] });
const splitFunction = (list, localTypes, results, paramCount) => {
    let made = 0;
    for (let round = 0; costOf(list) > LIMIT; round++) {
        const gets = new Map(); walk(list, (n) => { if (n.op >= 0x20 && n.op <= 0x22) gets.set(n.x, (gets.get(n.x) || 0) + 1); });
        let best = null;
        const visit = (body, labels, inLoop) => { // labels: void? of each enclosing label, innermost last
            const cuts = [0]; let h = 0; let dead = false; const costs = body.map(cost);
            for (let i = 0; i < body.length; i++) {
                if (DEAD.has(body[i].op)) { cuts.push(i + 1); dead = true; break; } // a branch may leave values: checked below
                h += delta(body[i]);
                if (h === 0) cuts.push(i + 1);
            }
            for (let a = 0; a < cuts.length - 1; a++) {
                let c = 0, z = a;
                while (z < cuts.length - 1) { let s = 0; for (let i = cuts[z]; i < cuts[z + 1]; i++) s += costs[i]; if (c + s > LIMIT - 30) break; c += s; z++; }
                if (z === a || c < 25 || (best && c <= best.gain)) continue;
                const from = cuts[a], to = cuts[z], run = body.slice(from, to);
                if (from === 0 && to === body.length && body === list) continue;
                const exits = []; let bad = false; const inside = new Map(); const set = new Set();
                walk(run, (n, d) => {
                    if (n.op === 15) bad = true;
                    for (const t of n.ds || (n.d !== undefined ? [n.d] : [])) if (t >= d) { const e = t - d; if (!labels[labels.length - 1 - e]) bad = true; if (!exits.includes(e)) exits.push(e); }
                    if (n.op >= 0x20 && n.op <= 0x22) { inside.set(n.x, (inside.get(n.x) || 0) + 1); if (n.op !== 0x20) set.add(n.x); }
                });
                if (bad) continue;
                const shared = [...inside.keys()].filter((x) => inLoop || x < paramCount || gets.get(x) > inside.get(x));
                const back = shared.filter((x) => set.has(x) && (inLoop || gets.get(x) > inside.get(x)));
                const gain = c - 2 * back.length - shared.length * 0.25 - exits.length;
                if (gain < 20 || (best && gain <= best.gain)) continue;
                best = { gain, body, from, to, run, exits, used: [...inside.keys()], shared, back, dies: dead && to === cuts[cuts.length - 1] };
            }
            body.forEach((n) => { if (n.body) { visit(n.body, [...labels, n.op === 3 || n.t === 0x40], inLoop || n.op === 3); if (n.other) visit(n.other, [...labels, n.t === 0x40], inLoop); } });
        };
        visit(list, [results.length === 0], false);
        if (!best) return { made, left: costOf(list) };
        const { body, from, to, run, exits, used, shared, back, dies } = best;
        const order = [...shared, ...used.filter((x) => !shared.includes(x))]; const at = new Map(order.map((x, i) => [x, i]));
        const code = order.length; // the exit taken
        const leave = (e, up) => [i32const(exits.indexOf(e) + 1), { op: 0x21, x: code }, { op: 12, d: up }];
        const move = (l, d) => { const out = []; for (const n of l) { // d: labels of the run around n; the exit block is label d
            if (n.op >= 0x20 && n.op <= 0x22) out.push({ op: n.op, x: at.get(n.x) });
            else if (n.body) out.push({ op: n.op, t: n.t, body: move(n.body, d + 1), ...(n.other ? { other: move(n.other, d + 1) } : {}) });
            else if (n.d !== undefined && n.d >= d) { if (n.op === 12) out.push(...leave(n.d - d, d)); else out.push({ op: 4, t: 0x40, body: leave(n.d - d, d + 1) }); }
            else if (n.ds && n.ds.some((t) => t >= d)) {
                // one block per exit around the br_table; its index waits in a local
                const outs = [...new Set(n.ds.filter((t) => t >= d))]; const k = outs.length;
                out.push({ op: 0x21, x: code + 1 });
                let inner = [{ op: 0x20, x: code + 1 }, { op: 14, ds: n.ds.map((t) => (t >= d ? outs.indexOf(t) : t + k)) }];
                outs.forEach((t, i) => { inner = [{ op: 2, t: 0x40, body: inner }, ...leave(t - d, d + k - 1 - i)]; });
                out.push(...inner);
            } else out.push(n);
        } return out; };
        const count = {}; const slots = back.map((x) => { const t = localTypes[x]; count[t] = (count[t] || 0) + 1; return reg(t, count[t] - 1); });
        const helper = [{ op: 2, t: 0x40, body: move(run, 0) }];
        back.forEach((x, i) => helper.push({ op: 0x20, x: at.get(x) }, { op: 0x24, x: slots[i] }));
        if (exits.length) helper.push({ op: 0x20, x: code });
        const f = addFunction(shared.map((x) => localTypes[x]), exits.length ? [0x7f] : [], [...order.slice(shared.length).map((x) => localTypes[x]), 0x7f, 0x7f], helper);
        const call = [...shared.map((x) => ({ op: 0x20, x })), { op: 16, x: f }];
        back.forEach((x, i) => call.push({ op: 0x23, x: slots[i] }, { op: 0x21, x }));
        let site;
        if (exits.length === 0) site = call;
        else if (exits.length === 1) site = [...call, { op: 13, d: exits[0] }];
        else site = [{ op: 2, t: 0x40, body: [...call, { op: 14, ds: [0, ...exits.map((e) => e + 1)] }] }];
        if (dies) site.push({ op: 0, raw: [0] });
        body.splice(from, to - from, ...site); made++;
    }
    return { made, left: costOf(list) };
};
const vec = (items) => { const out = enc(items.length); for (const i of items) for (const x of i) out.push(x); return out; };
const encodeBody = (locals, list) => { const groups = []; for (const t of locals) { const g = groups[groups.length - 1]; if (g && g[1] === t) g[0]++; else groups.push([1, t]); } const out = [...vec(groups.map(([n, t]) => [...enc(n), t]))]; emit(list, out); out.push(11); return Buffer.from([...enc(out.length), ...out]); };
const bodies = []; let touched = 0;
// memory.size and memory.grow over the pages taken at the start
let sizeGlobal = -1, growFunction = -1;
if (PAGES > memory.min) {
    sizeGlobal = globalCount + newGlobals.length; newGlobals.push(0x7f);
    const get = (x) => ({ op: 0x20, x }), size = { op: 0x23, x: sizeGlobal }, op = (...raw) => ({ op: raw[0], raw });
    const add = (value) => [size, value, op(0x6a), { op: 0x24, x: sizeGlobal }];
    // (delta) -> pages before, or -1; past the reserve the real memory grows by what is missing
    growFunction = addFunction([0x7f], [0x7f], [0x7f, 0x7f], [size, { op: 0x21, x: 1 }, size, get(0), op(0x6a), op(0x3f, 0), op(0x6b), { op: 0x22, x: 2 }, op(0x41, 0), op(0x4a),
        { op: 4, t: 0x40, body: [get(2), op(0x40, 0), op(0x41, 0x7f), op(0x46), { op: 4, t: 0x40, body: [op(0x41, 0x7f), op(15)] }] }, ...add(get(0)), get(1)]);
}
const reserve = (list) => { let n = 0; for (const m of list) { if (m.op === 0x3f) { m.op = 0x23; m.x = sizeGlobal; delete m.raw; n++; } else if (m.op === 0x40) { m.op = 16; m.x = growFunction; delete m.raw; n++; } if (m.body) n += reserve(m.body); if (m.other) n += reserve(m.other); } return n; };
let reserved = 0;
codes.forEach(([start, end], i) => {
    const whole = () => { const z = enc(end - start); return Buffer.concat([Buffer.from(z), b.subarray(start, end)]); };
    if (end - start < LIMIT * 2 && growFunction < 0) { bodies.push(whole()); return; }
    p = start; const declared = []; const g = leb(); for (let k = 0; k < g; k++) { const n = leb(), t = b[p++]; for (let j = 0; j < n; j++) declared.push(t); }
    const { list } = parseList(); if (p !== end) throw new Error('parse ' + i);
    const changed = growFunction < 0 ? 0 : reserve(list); reserved += changed;
    const before = costOf(list); if (before <= LIMIT) { bodies.push(changed ? encodeBody(declared, list) : whole()); return; }
    const type = types[funcTypes[i]]; const r = splitFunction(list, [...type.params, ...declared], type.results, type.params.length); touched++;
    console.log(`#${i}: ${before} -> ${r.left}, ${r.made} new${r.left > LIMIT ? '  STILL BIG' : ''}`);
    bodies.push(encodeBody(declared, list));
});
for (const h of helpers) bodies.push(encodeBody(h.locals, h.list));
const part = [b.subarray(0, 8)];
const push = (id, buf) => part.push(Buffer.from([id, ...enc(buf.length)]), buf);
for (const s of sections) {
    const raw = b.subarray(s.start, s.end); p = s.start;
    if (s.id === 1) { leb(); push(1, Buffer.concat([Buffer.from(enc(types.length)), b.subarray(p, s.end), Buffer.from(newTypes.flatMap((t) => [0x60, ...enc(t.params.length), ...t.params, ...enc(t.results.length), ...t.results]))])); }
    else if (s.id === 3) push(3, Buffer.from(vec(funcTypes.map(enc))));
    else if (s.id === 5 && growFunction >= 0) push(5, Buffer.from([1, memory.flags, ...enc(PAGES), ...(memory.flags ? enc(memory.max) : [])]));
    else if (s.id === 6) { leb(); push(6, Buffer.concat([Buffer.from(enc(globalCount + newGlobals.length)), b.subarray(p, s.end), Buffer.from(newGlobals.flatMap((t, k) => [t, 1, ...(globalCount + k === sizeGlobal ? i32const(memory.min).raw : ({ 0x7f: [0x41, 0], 0x7e: [0x42, 0], 0x7d: [0x43, 0, 0, 0, 0], 0x7c: [0x44, 0, 0, 0, 0, 0, 0, 0, 0] })[t]), 11]))])); }
    else if (s.id === 10) push(10, Buffer.concat([Buffer.from(enc(bodies.length)), ...bodies]));
    else push(s.id, raw);
}
const result = Buffer.concat(part); new WebAssembly.Module(result); fs.writeFileSync(output, result);
console.log(`${touched} functions split into ${helpers.length} more, ${newGlobals.length} globals, ${b.length} -> ${result.length} bytes, memory ${memory.min}${growFunction < 0 ? '' : ` -> ${PAGES} pages (${reserved} uses)`}, valid`);

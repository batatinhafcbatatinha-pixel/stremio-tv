/* eslint-disable no-console */
// The core in parts:  node part-wasm.js core.wasm profile.json
// webOS 4 compiles the whole core before the first screen (~24 s, 60 MB), and
// the app calls a quarter of it. The functions called up to the home stay in
// core.wasm; the others go to core-<k>.wasm beside it, each compiled when one
// of its functions is first called (src/lazyWasm.js). None is left out, so an
// old profile only makes it slower.
// Parts share the memory and the function table: a call to another part is a
// call through the table, after ensure(slot, part) had the part loaded.
// profile.json: { functions, hot: [index], soon: [index] } of the core made by
// split-wasm.js (local/webos4/prof.js records it on the TV).
const fs = require('fs');
const path = require('path');

const PART_BYTES = 56 * 1024;
const SOON_BYTES = 60 * 1024;
const LIMIT = 330; // split-wasm.js

const readLeb = (b, at) => { let r = 0, s = 0, x; do { x = b[at.p++]; r += (x & 127) * 2 ** s; s += 7; } while (x & 128); return r; };
const enc = (v) => { const o = []; do { let c = v % 128; v = Math.floor(v / 128); if (v) c |= 128; o.push(c); } while (v); return o; };
const i32 = (v) => { const o = [0x41]; for (;;) { const c = v & 127; v >>= 7; if ((v === 0 && !(c & 64)) || (v === -1 && (c & 64))) { o.push(c); return o; } o.push(c | 128); } };
const vec = (items) => Buffer.concat([Buffer.from(enc(items.length)), ...items.map((item) => Buffer.from(item))]);
const section = (id, content) => Buffer.concat([Buffer.from([id, ...enc(content.length)]), content]);
const text = (s) => [...enc(s.length), ...Buffer.from(s)];
const HEADER = Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

const parse = (b) => {
    const at = { p: 8 };
    const leb = () => readLeb(b, at);
    const core = { b, types: [], imports: [], funcTypes: [], bodies: [], raw: {}, exports: [], table: null, elements: [] };
    while (at.p < b.length) {
        const id = b[at.p++], size = leb(), start = at.p, end = start + size;
        core.raw[id] = b.subarray(start, end);
        const n = id > 0 && id !== 8 ? leb() : 0;
        if (id === 1) for (let i = 0; i < n; i++) { at.p++; const a = leb(); const params = [...b.subarray(at.p, at.p + a)]; at.p += a; const r = leb(); core.types.push({ params, results: [...b.subarray(at.p, at.p + r)] }); at.p += r; }
        if (id === 2) for (let i = 0; i < n; i++) { const from = at.p; let l = leb(); at.p += l; l = leb(); at.p += l; if (b[at.p++] !== 0) throw new Error('only function imports'); core.imports.push({ type: leb(), raw: b.subarray(from, at.p) }); }
        if (id === 3) for (let i = 0; i < n; i++) core.funcTypes.push(leb());
        if (id === 4) { at.p++; const max = b[at.p++]; core.table = { min: leb(), max: max ? leb() : null }; }
        if (id === 7) for (let i = 0; i < n; i++) { const l = leb(); const name = b.subarray(at.p, at.p + l).toString(); at.p += l; core.exports.push({ name, kind: b[at.p++], x: leb() }); }
        if (id === 8) throw new Error('start function');
        if (id === 9) for (let i = 0; i < n; i++) { if (leb() !== 0 || b[at.p++] !== 0x41) throw new Error('element segment'); const offset = leb(); at.p++; const c = leb(); for (let k = 0; k < c; k++) core.elements.push({ slot: offset + k, f: leb() }); }
        if (id === 10) for (let i = 0; i < n; i++) { const l = leb(); core.bodies.push([at.p, at.p + l]); at.p += l; }
        at.p = end;
    }
    return core;
};

// The calls and globals of a body, and its cost (split-wasm.js: more than
// LIMIT memory accesses and calls crash the compiler).
const scan = (b, [start, end]) => {
    const at = { p: start };
    const leb = () => readLeb(b, at);
    const uses = []; let cost = 0;
    for (let g = leb(); g > 0; g--) { leb(); at.p++; }
    while (at.p < end) {
        const from = at.p, op = b[at.p++];
        if (op === 0x10) { const x = leb(); uses.push({ op, x, from, to: at.p }); cost++; }
        else if (op === 0x23 || op === 0x24) { const x = leb(); uses.push({ op, x, from, to: at.p }); }
        else if (op === 0x11) { uses.push({ op, x: leb(), from, to: at.p }); leb(); cost++; }
        else if (op >= 2 && op <= 4) at.p++;
        else if (op === 0x0c || op === 0x0d || (op >= 0x20 && op <= 0x22) || op === 0x3f || op === 0x40 || op === 0x41 || op === 0x42) leb();
        else if (op === 0x0e) { for (let c = leb(); c >= 0; c--) leb(); }
        else if (op >= 0x28 && op <= 0x3e) { leb(); leb(); cost += op === 0x29 || op === 0x37 || (op >= 0x30 && op <= 0x35) || op >= 0x3c ? 2 : 1; }
        else if (op === 0x43) at.p += 4;
        else if (op === 0x44) at.p += 8;
        else if (op > 0xbf) throw new Error(`op ${op.toString(16)}`);
    }
    return { uses, cost };
};

const part = (bytes, profile) => {
    const core = parse(bytes);
    const { b, types, imports, funcTypes, bodies } = core;
    const N = bodies.length, I = imports.length;
    if (profile.functions !== N) throw new Error(`the profile is of a core with ${profile.functions} functions, not ${N}`);
    const scans = bodies.map((body) => scan(b, body));
    const sizeOf = (i) => bodies[i][1] - bodies[i][0];
    const typeOf = (f) => (f < I ? imports[f].type : funcTypes[f - I]);

    // --- which part each function goes to: -1 is the main one
    const SP = 0; // the only global the parts share; the others are split-wasm.js's
    const SIZE = 1; // its memory size
    const place = new Array(N).fill(null);
    // The functions split-wasm.js made hand locals back in globals: they stay
    // with the function they came from, which is their only caller.
    const parent = new Array(N).fill(null);
    const original = N - profile.helpers;
    scans.forEach(({ uses }, i) => uses.forEach(({ op, x }) => { if (op === 0x10 && x - I >= original) parent[x - I] = parent[x - I] === null || parent[x - I] === i ? i : -1; }));
    const root = (i) => { while (i >= original && parent[i] !== null && parent[i] !== -1) i = parent[i]; return i; };
    const families = new Map();
    for (let i = 0; i < N; i++) { const r = root(i); if (!families.has(r)) families.set(r, []); families.get(r).push(i); }
    const main = (i) => families.get(root(i)).forEach((k) => { place[k] = -1; });
    profile.hot.forEach(main);
    core.exports.forEach((e) => { if (e.kind === 0) main(e.x - I); });
    for (let i = 0; i < N; i++) if ((i >= original && root(i) >= original) || scans[i].uses.some(({ op, x }) => op >= 0x23 && x === SIZE)) main(i);
    let parts = 0;
    const fill = (roots, most) => {
        let bytesIn = 0, open = false;
        roots.forEach((r) => {
            const members = families.get(r); if (place[members[0]] !== null) return;
            const size = members.reduce((sum, i) => sum + sizeOf(i), 0);
            if (!open || bytesIn + size > most) { parts++; bytesIn = 0; open = true; }
            members.forEach((i) => { place[i] = parts - 1; }); bytesIn += size;
        });
    };
    const roots = [...families.keys()].sort((x, y) => x - y);
    const soonRoots = new Set(profile.soon.map(root));
    fill(roots.filter((r) => soonRoots.has(r)), SOON_BYTES);
    const soon = parts;
    const rest = roots.filter((r) => place[r] === null);
    const left = rest.reduce((sum, r) => sum + families.get(r).reduce((s, i) => s + sizeOf(i), 0), 0);
    fill(rest, Math.max(PART_BYTES, Math.ceil(left / (62 - soon)) + 2048));
    if (parts > 64) throw new Error(`${parts} parts`); // one bit each in ensure

    // --- the table: the slots the core has, then one for each function called across parts
    let slots = core.table.min;
    const slotsOf = new Map();
    core.elements.forEach(({ slot, f }) => { if (!slotsOf.has(f)) slotsOf.set(f, []); slotsOf.get(f).push(slot); });
    const slotOf = (f) => { if (!slotsOf.has(f)) slotsOf.set(f, [slots++]); return slotsOf.get(f)[0]; };
    const placeOf = (f) => (f < I ? -1 : place[f - I]);
    scans.forEach(({ uses }, i) => uses.forEach(({ op, x }) => { if (op === 0x10 && placeOf(x) !== place[i]) slotOf(x); }));
    const ENSURE = slots++, GET_SP = slots++, SET_SP = slots++, NOBODY = slots++;

    // --- types: the same list in every part
    const typeIndex = (params, results) => {
        const key = `${params}>${results}`;
        const found = types.findIndex((t) => `${t.params}>${t.results}` === key);
        return found !== -1 ? found : types.push({ params, results }) - 1;
    };
    const T_LOAD = typeIndex([0x7f], []), T_ENSURE = typeIndex([0x7f, 0x7f], [0x7f]), T_GET = typeIndex([], [0x7f]);
    const typeSection = section(1, vec(types.map((t) => [0x60, ...enc(t.params.length), ...t.params, ...enc(t.results.length), ...t.results])));
    const body = (code) => { const all = Buffer.concat([Buffer.from([0]), Buffer.from(code), Buffer.from([0x0b])]); return Buffer.concat([Buffer.from(enc(all.length)), all]); };

    const build = (k) => {
        const own = []; for (let i = 0; i < N; i++) if (place[i] === k) own.push(i);
        const isMain = k === -1;
        const first = isMain ? I + 1 : 0; // the main part imports load() after the core's own
        const index = new Map(own.map((i, at) => [i + I, first + at]));
        if (isMain) for (let f = 0; f < I; f++) index.set(f, f);
        const extra = []; // { type, body }
        const called = new Set(); // types called through the table
        const indirect = (type) => { called.add(type); return [0x11, ...enc(type), 0]; };
        const add = (type, code) => { extra.push({ type, code: body(code) }); return first + own.length + extra.length - 1; };
        // -> i32 slot, after its part is there
        const ensureCall = (f) => [...i32(slotOf(f)), ...i32(placeOf(f)), ...(isMain ? [0x10, ...enc(ensure)] : [...i32(ENSURE), ...indirect(T_ENSURE)])];
        const args = (type) => types[type].params.flatMap((_, n) => [0x20, ...enc(n)]);
        const stubs = new Map();
        const stub = (f) => { if (!stubs.has(f)) stubs.set(f, add(typeOf(f), [...args(typeOf(f)), ...ensureCall(f), ...indirect(typeOf(f))])); return stubs.get(f); };
        // The compiler crashes on calls through the table where the function is
        // already big: outside the main part each one is in a function of its own.
        const away = new Map();
        const outside = (f) => { if (!away.has(f)) away.set(f, add(typeOf(f), [...args(typeOf(f)), ...i32(slotOf(f)), ...indirect(typeOf(f))])); return away.get(f); };
        let ensure = null, getSp = null, setSp = null;
        if (isMain) {
            const mask = MASK;
            // loaded parts are bits of a global; load() compiles the part and fills its slots
            ensure = add(T_ENSURE, [0x23, ...enc(mask), 0x20, 1, 0xad, 0x88, 0xa7, 0x41, 1, 0x71, 0x45, 0x04, 0x40, 0x20, 1, 0x10, ...enc(I), 0x23, ...enc(mask), 0x42, 1, 0x20, 1, 0xad, 0x86, 0x84, 0x24, ...enc(mask), 0x0b, 0x20, 0]);
            getSp = add(T_GET, [0x23, SP]);
            setSp = add(T_LOAD, [0x20, 0, 0x24, SP]);
        }
        if (!isMain && own.some((i) => scans[i].uses.some(({ op, x }) => op >= 0x23 && x === SP))) {
            getSp = add(T_GET, [...i32(GET_SP), ...indirect(T_GET)]);
            setSp = add(T_LOAD, [0x20, 0, ...i32(SET_SP), ...indirect(T_LOAD)]);
        }
        const code = own.map((i) => {
            const { uses, cost } = scans[i];
            const across = uses.filter(({ op, x }) => op === 0x10 && placeOf(x) !== k && placeOf(x) !== -1).length;
            const small = !isMain || cost + across > LIMIT; // the check would make it too big: through stubs
            const out = []; let from = bodies[i][0];
            uses.forEach(({ op, x, from: start, to }) => {
                let now = null;
                if (op === 0x10) {
                    if (index.has(x)) now = [0x10, ...enc(index.get(x))];
                    else if (placeOf(x) === -1) now = [0x10, ...enc(outside(x))];
                    else if (small) now = [0x10, ...enc(stub(x))];
                    else now = [...ensureCall(x), ...indirect(typeOf(x))];
                } else if (op === 0x11) called.add(x);
                else if (!isMain) {
                    if (x === SP) now = [0x10, ...enc(op === 0x23 ? getSp : setSp)];
                    else now = [op, ...enc(x - 2)]; // its own copy of split-wasm.js's
                }
                if (now === null) return;
                out.push(b.subarray(from, start), Buffer.from(now)); from = to;
            });
            out.push(b.subarray(from, bodies[i][1]));
            const all = Buffer.concat(out);
            return Buffer.concat([Buffer.from(enc(all.length)), all]);
        });
        // the slots this part fills, by runs
        const filled = [];
        slotsOf.forEach((list, f) => {
            if (placeOf(f) === k) list.forEach((slot) => filled.push([slot, f < I ? add(typeOf(f), [...args(typeOf(f)), 0x10, ...enc(f)]) : index.get(f)]));
            // a slot of the core's own, called by code that knows of no parts
            else if (isMain) list.filter((slot) => slot < core.table.min).forEach((slot) => filled.push([slot, stub(f)]));
        });
        if (isMain) filled.push([ENSURE, ensure], [GET_SP, getSp], [SET_SP, setSp]);
        filled.sort((x, y) => x[0] - y[0]);
        // Chrome 53 takes a call through a shared table for one of the wrong type
        // unless the calling part puts a function of that type in it too.
        const typeAt = (f) => (f < first ? null : f < first + own.length ? funcTypes[own[f - first]] : extra[f - first - own.length].type);
        const there = new Set(filled.map(([, f]) => typeAt(f)));
        const only = [...called].filter((type) => !there.has(type)).map((type) => [0, ...i32(NOBODY), 0x0b, ...vec([enc(add(type, [0x00]))])]);
        const runs = []; filled.forEach(([slot, f]) => { const last = runs[runs.length - 1]; if (last && last.slot + last.list.length === slot) last.list.push(f); else runs.push({ slot, list: [f] }); });
        const elements = section(9, vec([...only, ...runs.map((run) => [0, ...i32(run.slot), 0x0b, ...vec(run.list.map(enc))])]));
        const functions = section(3, vec([...own.map((i) => enc(funcTypes[i])), ...extra.map((f) => enc(f.type))]));
        const codes = section(10, vec([...code, ...extra.map((f) => f.code)]));
        const limits = [0x70, 1, ...enc(slots), ...enc(slots)];
        const globals = readGlobals(core.raw[6]);
        if (!isMain) {
            return Buffer.concat([HEADER, typeSection, section(2, vec([[...text('core'), ...text('memory'), 2, ...core.raw[5].subarray(1)], [...text('core'), ...text('table'), 1, ...limits]])),
                functions, section(6, vec(globals.slice(2))), elements, codes]);
        }
        return Buffer.concat([HEADER, typeSection, section(2, vec([...imports.map((x) => x.raw), [...text('parts'), ...text('load'), 0, ...enc(T_LOAD)]])), functions,
            section(4, vec([limits])), section(5, core.raw[5]), section(6, vec([...globals, [0x7e, 1, 0x42, 0, 0x0b]])),
            section(7, vec([...core.exports.map((e) => [...text(e.name), e.kind, ...enc(e.kind === 0 ? index.get(e.x) : e.x)]), [...text('table'), 1, 0], [...text('ensure'), 0, ...enc(ensure)]])), elements, codes, section(11, core.raw[11])]);
    };
    const readGlobals = (raw) => {
        const at = { p: 0 }; const list = [];
        for (let n = readLeb(raw, at); n > 0; n--) { const from = at.p; at.p += 2; const op = raw[at.p++]; if (op === 0x41 || op === 0x42) while (raw[at.p++] & 128); else at.p += op === 0x43 ? 4 : 8; at.p++; list.push(raw.subarray(from, at.p)); }
        return list;
    };
    const MASK = readGlobals(core.raw[6]).length;
    // the parts first: they add no slot the main one does not know
    const files = []; for (let k = 0; k < parts; k++) files.push(build(k));
    return { main: build(-1), files, soon };
};

const write = (file, profileFile) => {
    const { main, files, soon } = part(fs.readFileSync(file), JSON.parse(fs.readFileSync(profileFile, 'utf8')));
    [main, ...files].forEach((bytes) => new WebAssembly.Module(bytes));
    fs.writeFileSync(file, main);
    files.forEach((bytes, k) => fs.writeFileSync(path.join(path.dirname(file), `core-${k}.wasm`), bytes));
    fs.writeFileSync(path.join(path.dirname(file), 'core-parts.json'), JSON.stringify({ parts: files.length, soon }));
    console.log(`core in parts: ${main.length} bytes at the start, ${soon} parts (${files.slice(0, soon).reduce((s, x) => s + x.length, 0)}) soon after, ${files.length - soon} (${files.slice(soon).reduce((s, x) => s + x.length, 0)}) if called, largest ${Math.max(...files.map((x) => x.length))}`);
};

module.exports = { part };
if (require.main === module) write(process.argv[2], process.argv[3]);

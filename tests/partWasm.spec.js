const { part } = require('../scripts/part-wasm');

const leb = (v) => { const o = []; do { let c = v & 127; v >>>= 7; if (v) c |= 128; o.push(c); } while (v); return o; };
const text = (s) => [...leb(s.length), ...Buffer.from(s)];
const vec = (items) => [...leb(items.length), ...items.flat()];
const section = (id, content) => [id, ...leb(content.length), ...content];
const body = (code) => [...leb(code.length + 2), 0, ...code, 0x0b];
const I32 = 0x7f;

// run(x) = far(x) + table[1](x); far(x) uses the stack pointer and calls back
// near(x); a far one is also called by the core through the table.
const core = () => Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
    ...section(1, vec([[0x60, 1, I32, 1, I32]])),
    ...section(2, vec([[...text('env'), ...text('seen'), 0, 0]])),
    ...section(3, vec([[0], [0], [0], [0]])),
    ...section(4, [1, 0x70, 1, 2, 2]),
    ...section(5, [1, 1, 1, 2]),
    ...section(6, vec([[I32, 1, 0x41, 40, 0x0b], [I32, 1, 0x41, 1, 0x0b]])),
    ...section(7, vec([[...text('memory'), 2, 0], [...text('run'), 0, 1]])),
    ...section(9, vec([[0, 0x41, 1, 0x0b, 1, 4]])),
    ...section(10, vec([
        body([0x20, 0, 0x10, 2, 0x20, 0, 0x41, 1, 0x11, 0, 0, 0x6a]), // run
        body([0x23, 0, 0x41, 1, 0x6b, 0x24, 0, 0x20, 0, 0x10, 3, 0x23, 0, 0x6a]), // far
        body([0x20, 0, 0x41, 2, 0x6c]), // near
        body([0x20, 0, 0x10, 0]), // far, in the table: the import
    ])),
    ...section(11, vec([[0, 0x41, 0, 0x0b, 1, 7]]))]);

const run = (main, files) => {
    const loaded = [];
    const instance = new WebAssembly.Instance(new WebAssembly.Module(main), {
        env: { seen: (x) => x * 100 },
        parts: { load: (k) => {
            loaded.push(k);
            new WebAssembly.Instance(new WebAssembly.Module(files[k]), { core: { memory: instance.exports.memory, table: instance.exports.table } });
        } },
    });
    return { instance, loaded };
};

describe('the core in parts', () => {
    it('gives the same as the whole, and loads a part once, when it is called', () => {
        const whole = new WebAssembly.Instance(new WebAssembly.Module(core()), { env: { seen: (x) => x * 100 } });
        const { main, files, soon } = part(core(), { functions: 4, helpers: 0, hot: [0, 2], soon: [1] });
        expect([files.length, soon]).toEqual([2, 1]);
        const { instance, loaded } = run(main, files);
        expect(loaded).toEqual([]);
        const expected = [whole.exports.run(3), whole.exports.run(3)];
        expect([instance.exports.run(3), instance.exports.run(3)]).toEqual(expected);
        expect(expected).toEqual([3 * 2 + 39 + 300, 3 * 2 + 38 + 300]);
        expect(loaded).toEqual([0, 1]);
    });

    it('refuses the profile of another core', () => {
        expect(() => part(core(), { functions: 5, helpers: 0, hot: [], soon: [] })).toThrow('5 functions');
    });
});

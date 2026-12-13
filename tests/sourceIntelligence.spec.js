// Copyright (C) 2017-2026 Smart code 203358507

const { analyzeStream, analyzeAll, sortAnalyzed, chipsFor, runtimeMs } = require('../src/common/sourceIntelligence');

const torrentio = (title, name = 'Torrentio\n4k') => ({ name, title, infoHash: 'a'.repeat(40) });

const streams = [
    torrentio('The.Show.S01E01.2160p.WEB-DL.DDP5.1.Atmos.DV.HDR.H.265-GRP\n👤 52 💾 6.71 GB ⚙️ ThePirateBay\nMulti Audio / 🇬🇧 / 🇧🇷'),
    torrentio('The.Show.S01E01.1080p.BluRay.x264.DTS-HD.MA.5.1-GRP\n👤 310 💾 9.2 GB ⚙️ 1337x', 'Torrentio\n1080p'),
    torrentio('The.Show.S01E01.720p.HDTV.x264.AAC2.0-GRP\n👤 1200 💾 700 MB', 'Torrentio\n720p'),
    torrentio('The.Show.S01E01.1080p.WEB.H264-GRP\n👤 0 💾 1.4 GB', 'Torrentio\n1080p'),
    { name: '[RD+] Comet\n2160p', description: 'The.Show.S01E01.2160p.REMUX.HDR10.HEVC.TrueHD.7.1.Atmos\n💾 48.1 GB', url: 'https://x/y.mkv' },
    torrentio('The.Show.2024.HDCAM.x264\n👤 900 💾 1.1 GB', 'Torrentio\n480p'),
];

const caps = { avc: true, hevc: false, av1: false, vp9: true, hdr: false, dv: false, ac3: true, eac3: true, dts: false, truehd: false };

describe('source intelligence', () => {
    it('reads release names and addon markers', () => {
        const facts = analyzeStream(streams[0]);
        expect(facts).toMatchObject({ resolution: 2160, codec: 'hevc', source: 'web-dl', audio: 'atmos', audioBase: 'eac3', channels: '5.1', seeders: 52, torrent: true });
        expect(facts.hdr).toEqual(['DV', 'HDR']);
        expect(facts.size).toBe(Math.round(6.71 * 1024 ** 3));
        expect(facts.languages).toEqual(expect.arrayContaining(['pt-BR', 'en', 'multi']));
        const remux = analyzeStream(streams[4]);
        expect(remux).toMatchObject({ resolution: 2160, codec: 'hevc', source: 'remux', audio: 'atmos', audioBase: 'truehd', channels: '7.1', cached: true, torrent: false });
        expect(analyzeStream(streams[2])).toMatchObject({ audio: 'aac', channels: '2.0', source: 'hdtv', size: 700 * 1024 ** 2 });
        expect(analyzeStream(streams[1])).toMatchObject({ audio: 'dts-hd', channels: '5.1', codec: 'avc', source: 'bluray' });
        expect(analyzeStream(streams[5]).source).toBe('cam');
    });

    it('ranks by each criterion', () => {
        const analyzed = analyzeAll(streams, caps, ['pt-BR']);
        const order = (sort) => sortAnalyzed(analyzed, sort).map((item) => item.index);
        expect(order('addon')).toEqual([0, 1, 2, 3, 4, 5]);
        expect(order('quality')[0]).toBe(4);
        expect(order('audio')[0]).toBe(4);
        expect(order('compatibility')[0]).toBe(2);
        expect(order('compatibility').slice(-1)[0]).toBe(4);
        expect(order('recommended').slice(-1)[0]).toBe(5);
        expect(order('size')[0]).toBe(2);
        const seeders = sortAnalyzed(analyzed, 'seeders').map((item) => item.facts.seeders);
        const counted = seeders.filter((n) => typeof n === 'number');
        expect(counted).toEqual([...counted].sort((a, b) => b - a));
        expect(seeders.slice(0, counted.length)).toEqual(counted);
        expect(order('recommended')[0]).not.toBe(5);
    });

    it('flags what this device cannot play directly', () => {
        const analyzed = analyzeAll(streams, caps);
        expect(analyzed[0].issues).toEqual(expect.arrayContaining(['codec:hevc', 'hdr:tonemap']));
        expect(analyzed[1].issues).toEqual(['audio:dts']);
        expect(analyzed[2].issues).toEqual([]);
        const chips = chipsFor(analyzed[0]).map((chip) => chip.label);
        expect(chips).toEqual(expect.arrayContaining(['4K', 'Dolby Vision', 'HEVC', 'WEB-DL', 'Atmos 5.1', '6.7 GB', '👤 52', 'PT-BR', 'SOURCE_ISSUE_TRANSCODE']));
    });

    it('ranks the best combination for the connection', () => {
        const movie = (title, seeders, size) => torrentio(`Movie.2003.${title}\n👤 ${seeders} 💾 ${size}`, `Torrentio\n${title.split('.')[0]}`);
        const all = [
            movie('2160p.REMUX.HEVC.TrueHD.7.1', 4, '58 GB'), // best picture, but 4 seeders cannot feed 80 Mbps
            movie('1080p.BluRay.x264.DTS-HD.MA.5.1', 300, '14 GB'), // high bitrate, many seeders
            movie('1080p.BluRay.x264.AAC5.1', 80, '1.8 GB'), // small encode of the same picture
            movie('720p.BluRay.x264', 900, '900 MB'),
            movie('1080p.WEB.H264', 0, '2 GB'), // nobody seeding
        ];
        const everything = { ...caps, hevc: true, dts: true, truehd: true, hdr: true };
        const runtime = runtimeMs('1h 32min');
        expect(runtime).toBe(92 * 60000);
        expect(runtimeMs('92 min')).toBe(92 * 60000);
        expect(runtimeMs(undefined)).toBeNull();
        const order = (internetMbps) => sortAnalyzed(analyzeAll(all, everything, [], { runtimeMs: runtime, internetMbps }), 'best').map((item) => item.index);
        // Fast line: the highest bitrate 1080p that the swarm can feed.
        expect(order(300)[0]).toBe(1);
        // 10 Mbps cannot keep up with ~20 Mbps: the small 1080p encode wins.
        expect(order(10)[0]).toBe(2);
        // A dead torrent is never on top, nor the starved remux.
        expect(order(300).slice(-2)).toEqual(expect.arrayContaining([4]));
        expect(order(10).indexOf(0)).toBeGreaterThan(1);
    });
});

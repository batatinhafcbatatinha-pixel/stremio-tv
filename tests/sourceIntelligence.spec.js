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
    it('hides 4K on a Full HD LG', () => {
        const { isFullHdLg, sourcesFor } = require('../src/common/sourceIntelligence/capabilities');
        expect(isFullHdLg('{"modelName":"43LK5750PSA"}')).toBe(true);
        expect(['55UK6530PSF', 'OLED55C8PSA', '55SK8500PSA'].map((modelName) => isFullHdLg(JSON.stringify({ modelName })))).toEqual([false, false, false]);
        expect(isFullHdLg(undefined)).toBe(false);
        const list = [
            torrentio('Film.2019.UHD.BluRay.2160p.HEVC\n👤 900 💾 15 GB'),
            torrentio('Film 2019 1080p UHD BluRay DD+5.1 x264\n👤 80 💾 8 GB', 'Torrentio\n1080p'),
        ];
        expect(sourcesFor(list, { ...caps, uhd: false })).toEqual([list[1]]);
        expect(sourcesFor(list, { ...caps, uhd: true })).toEqual(list);
        expect(sourcesFor(list, caps)).toEqual(list);
    });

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

    // Measured on real swarms (Torrentio, 60 Mbps line, 50 s downloads):
    // what the sort put first must have played.
    it('puts first what played on real swarms, not what stopped', () => {
        const row = (release, quality, seeders, size) => torrentio(`${release}\n👤 ${seeders} 💾 ${size}`, `Torrentio\n${quality}`);
        const everything = { ...caps, hevc: true, av1: true, dts: true, truehd: true, hdr: true, dv: true };
        const best = (rows, runtime) => sortAnalyzed(analyzeAll(rows, everything, ['pt-BR', 'dual'], { runtimeMs: runtime * 60000, internetMbps: 60 }), 'best').map((item) => item.index);
        // Bad Santa: the 4K upscale with 19 seeders stopped (11.6 of 14.4 Mbps);
        // the 1080p with 69 played (21 of 6 Mbps); the 808 seeders were a pack's
        // (262 videos): nothing came; the Russian release ranked above everything.
        const badSanta = [
            row('Bad Santa Unrated (2003) 2160p HDR Ai Upscale 5.1', '4k HDR', 19, '9.3 GB'),
            row('Bad Santa 2003 UNRATED Upscaled BluRay 2160p HDR10 HEVC', '4k HDR', 27, '17.4 GB'),
            row('Bad Santa 2003 Unrated REPACK 1080p BluRay DDP 5 1 x265-edge', '1080p', 69, '3.9 GB'),
            row('262 Highly Rated Christmas Videos - Part 1 of 4 (A - E)\nBad Santa 1080p', '1080p', 808, '1.5 GB'),
            row('Плохой Санта / Bad Santa [2003 BDRip 1080p] [Unrated] AVO', '1080p', 68, '9.2 GB'),
        ];
        const santa = best(badSanta, 92);
        expect(santa[0]).toBe(2);
        expect(santa.indexOf(3)).toBeGreaterThan(santa.indexOf(2));
        expect(santa.indexOf(0)).toBeGreaterThan(santa.indexOf(2));
        // Anora: the 4K WEB-DL with 12 seeders sent nothing; two 4Ks with 28 and
        // 91 seeders played.
        const anora = best([
            row('Anora 2024 UHD BluRay 1080p DDP 5 1 HDR10 x265-SM737', '4k HDR', 12, '7.9 GB'),
            row('Anora (2024) 2160p H265 BluRay Rip 10 bit DV HDR10+ ita eng', '4k DV', 28, '3.1 GB'),
            row('Anora 2024 2160p WEBRip', '4k', 91, '6.2 GB'),
        ], 139);
        expect(anora[2]).toBe(0);
    });
});

describe('server profile', () => {
    const { serverProfile } = require('../src/common/sourceIntelligence');
    const { speedMbps, recordDownloadSpeed } = require('../src/common/sourceIntelligence/networkSpeed');

    it('tells the TV, a PC and a phone apart', () => {
        expect(serverProfile('http://127.0.0.1:11470/', { serverVersion: 'tv-0.1.0', appPath: '/media/developer/temp' })).toEqual({ kind: 'tv', transcodes: false });
        expect(serverProfile('http://127.0.0.1:11470/', null).kind).toBe('tv');
        expect(serverProfile('http://192.168.15.3:11470/', { serverVersion: '4.23.0', appPath: 'C:\\Users\\a\\AppData\\Roaming\\stremio\\stremio-server' })).toEqual({ kind: 'pc', transcodes: true });
        expect(serverProfile('http://192.168.15.9:11470/', { serverVersion: '4.23.0', appPath: '/data/user/0/io.github.batatinha.stremio/files' })).toEqual({ kind: 'mobile', transcodes: false });
    });

    it('learns each server speed on its own', () => {
        window.localStorage.clear();
        expect(speedMbps('tv')).toBe(15);
        recordDownloadSpeed(1000000, 'tv'); // 8 Mbps
        expect(speedMbps('tv')).toBe(8);
        expect(speedMbps('pc')).toBe(30);
    });

    it('puts what needs converting last when the server cannot convert', () => {
        const caps = { avc: true, hevc: true, av1: false, vp9: true, hdr: true, dv: false, ac3: true, eac3: true, dts: false, truehd: false };
        const rows = [
            torrentio('Movie.2010.1080p.BluRay.x264.DTS-HD.MA.5.1-GRP\n👤 900 💾 9 GB', 'Torrentio\n1080p'),
            torrentio('Movie.2010.1080p.BluRay.x264.AAC5.1-YTS\n👤 80 💾 1.8 GB', 'Torrentio\n1080p'),
        ];
        const order = (server) => sortAnalyzed(analyzeAll(rows, caps, [], { runtimeMs: 100 * 60000, internetMbps: 100, server }), 'best');
        const tv = order({ kind: 'tv', transcodes: false });
        expect(tv.map((item) => item.index)).toEqual([1, 0]);
        expect(chipsFor(tv[1]).some((chip) => chip.label === 'SOURCE_ISSUE_UNPLAYABLE')).toBe(true);
        expect(order({ kind: 'pc', transcodes: true })[0].unplayable).toBe(false);
    });
});

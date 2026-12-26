// Copyright (C) 2017-2026 Smart code 203358507

// What this device plays directly. Anything else goes through the streaming
// server's transcoding (works, but costs CPU and quality) or fails.

const { analyzeStream } = require('./analyze');

let cached = null;

const canPlay = (video, type) => {
    try {
        if (typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(type)) return true;
        return video !== null && video.canPlayType(type) !== '';
    } catch {
        return false;
    }
};

// LG's Full HD models (43LK5750, 32LM6300...) refuse a 4K file at once. The
// system reports a 1920x1080 screen on 4K panels too, so the name tells.
const isFullHdLg = (deviceInfo) => {
    try {
        return /^\d{2}L[A-Z]\d/.test(JSON.parse(deviceInfo).modelName);
    } catch {
        return false;
    }
};

const detectCapabilities = () => {
    if (cached !== null) return cached;
    const tizen = typeof globalThis.webapis !== 'undefined' && globalThis.webapis.avplay;
    const video = typeof document !== 'undefined' ? document.createElement('video') : null;
    let hdr = false;
    try {
        hdr = tizen ? !!(globalThis.webapis.avinfo && globalThis.webapis.avinfo.isHdrTvSupport()) : !!(globalThis.matchMedia && globalThis.matchMedia('(dynamic-range: high)').matches);
    } catch {
        hdr = false;
    }
    cached = tizen ?
        // Samsung TVs decode these in hardware through AVPlay (2018+ models).
        { avc: true, hevc: true, av1: false, vp9: true, hdr, dv: false, ac3: true, eac3: true, dts: false, truehd: false, platform: 'tizen' }
        :
        {
            avc: canPlay(video, 'video/mp4; codecs="avc1.640028"'),
            hevc: canPlay(video, 'video/mp4; codecs="hvc1.2.4.L150.B0"') || canPlay(video, 'video/mp4; codecs="hev1.1.6.L93.B0"'),
            av1: canPlay(video, 'video/mp4; codecs="av01.0.08M.10"'),
            vp9: canPlay(video, 'video/webm; codecs="vp9"'),
            hdr,
            dv: canPlay(video, 'video/mp4; codecs="dvh1.05.06"'),
            ac3: canPlay(video, 'audio/mp4; codecs="ac-3"'),
            eac3: canPlay(video, 'audio/mp4; codecs="ec-3"'),
            dts: false,
            truehd: false,
            uhd: !isFullHdLg(globalThis.PalmSystem && globalThis.PalmSystem.deviceInfo),
            platform: 'web',
        };
    return cached;
};

// Problems playing `facts` on a device with `caps`: [] means direct play.
const compatibilityIssues = (facts, caps) => {
    const issues = [];
    if (facts.codec && facts.codec !== 'legacy' && caps[facts.codec] === false) issues.push(`codec:${facts.codec}`);
    if (facts.codec === 'legacy') issues.push('codec:legacy');
    if (facts.hdr.includes('DV') && !caps.dv && !facts.hdr.some((format) => format !== 'DV')) issues.push('hdr:dv-only');
    if (facts.hdr.length > 0 && !caps.hdr) issues.push('hdr:tonemap');
    const audio = facts.audioBase;
    if (audio === 'truehd' && !caps.truehd) issues.push('audio:truehd');
    else if ((audio === 'dts' || audio === 'dts-hd') && !caps.dts) issues.push('audio:dts');
    else if ((audio === 'eac3' && !caps.eac3) || (audio === 'ac3' && !caps.ac3)) issues.push(`audio:${audio}`);
    return issues;
};

// The sources this TV can show: a Full HD one refuses every 4K file.
const sourcesFor = (streams, caps) => (caps.uhd === false ? streams.filter((stream) => !(analyzeStream(stream).resolution >= 2160)) : streams);

module.exports = { sourcesFor, isFullHdLg, detectCapabilities, compatibilityIssues };

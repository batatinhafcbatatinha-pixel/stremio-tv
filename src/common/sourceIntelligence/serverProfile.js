// Copyright (C) 2017-2026 Smart code 203358507

// Which streaming server downloads and serves the video, and what it can do.
// The TV's own server (the app's, serverVersion "tv-…") and a phone's play
// files as they are; only a PC's Stremio server converts what the TV cannot
// decode (ffmpeg). Each one also downloads at its own speed: the TV's on its
// Wi-Fi and its small processor, the PC's on its own connection.

const KINDS = ['tv', 'pc', 'mobile'];

const isLocalHost = (url) => /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(typeof url === 'string' ? url : '');

// url: the selected server's address; values: its /settings values (the
// streaming_server model's settings content), when it answered.
const serverProfile = (url, values) => {
    const version = values && typeof values.serverVersion === 'string' ? values.serverVersion : '';
    const appPath = values && typeof values.appPath === 'string' ? values.appPath : '';
    let kind = 'pc';
    if (version.indexOf('tv-') === 0 || (isLocalHost(url) && version === '')) kind = 'tv';
    // Android keeps app data under /data (stremio-mobile's server.js).
    else if (appPath.indexOf('/data/') === 0) kind = 'mobile';
    return { kind, transcodes: kind === 'pc' };
};

// The profile of the streaming_server model's state.
const profileOfModel = (server) => {
    const url = server && server.selected ? server.selected.transportUrl : null;
    const values = server && server.settings && server.settings.type === 'Ready' ? server.settings.content : null;
    return serverProfile(url, values);
};

// What a server that cannot convert leaves without picture or sound.
const needsConversion = (issue) => issue.indexOf('codec:') === 0 || issue.indexOf('audio:') === 0 || issue === 'hdr:dv-only';

module.exports = { KINDS, serverProfile, profileOfModel, needsConversion, isLocalHost };

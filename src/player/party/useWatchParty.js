// Copyright (C) 2017-2026 Smart code 203358507

import React from 'react';
import { companionServiceUrl } from '../../common/companion';
import { followState, isLocalChange, expectedTime } from './watchParty';

const HEARTBEAT_MS = 5000;
const ECHO_MS = 1500;
const EMOTE_SHOW_MS = 3500;

const socketUrl = (companionUrl, room) => `${companionUrl.replace(/^http/, 'ws')}/party/${encodeURIComponent(room)}`;

// Keeps this player in step with a watch party room.
// Returns { room, members, people, selfId, emotes, sendEmote, status }
// (status: 'off' | 'connecting' | 'on' | 'error'). `people` is [{ id, name, avatar }]
// in join order and `emotes` the reactions of the last few seconds, for the
// theater view. `avatar` is this person's look code (PartyTheater/avatarModel.js).
const useWatchParty = ({ room, name, avatar = null, media, server = null, streamingServerUrl, paused, time, setPaused, setTime }) => {
    // The room's service from an invite; else the companion next to the
    // streaming server (none next to the TV's own server).
    const companionUrl = React.useMemo(() => server ?? companionServiceUrl(streamingServerUrl), [server, streamingServerUrl]);
    const [members, setMembers] = React.useState([]);
    const [people, setPeople] = React.useState([]);
    const [selfId, setSelfId] = React.useState(null);
    const [emotes, setEmotes] = React.useState([]);
    const [status, setStatus] = React.useState('off');
    const socketRef = React.useRef(null);
    const localRef = React.useRef({ paused, time });
    const lastSeenRef = React.useRef(null);
    const applyingUntilRef = React.useRef(0);
    const leaderRef = React.useRef(false);
    const controlsRef = React.useRef({ setPaused, setTime });
    const avatarRef = React.useRef(avatar);
    avatarRef.current = avatar;
    localRef.current = { paused, time };
    controlsRef.current = { setPaused, setTime };

    const send = React.useCallback((message) => {
        const socket = socketRef.current;
        if (socket !== null && socket.readyState === 1) socket.send(JSON.stringify(message));
    }, []);

    const sendState = React.useCallback(() => {
        const { paused, time } = localRef.current;
        if (typeof paused !== 'boolean' || !Number.isFinite(time)) return;
        leaderRef.current = true;
        send({ type: 'state', paused, time: Math.round(time) });
    }, [send]);

    const follow = React.useCallback((remote) => {
        if (!remote) return;
        leaderRef.current = false;
        const actions = followState(localRef.current, remote);
        if (Object.keys(actions).length === 0) return;
        applyingUntilRef.current = Date.now() + ECHO_MS;
        if (actions.time !== undefined) controlsRef.current.setTime(actions.time);
        if (actions.paused !== undefined) controlsRef.current.setPaused(actions.paused);
        lastSeenRef.current = { paused: remote.paused, time: expectedTime(remote, Date.now()), at: Date.now() };
    }, []);

    React.useEffect(() => {
        setMembers([]);
        setPeople([]);
        setSelfId(null);
        setEmotes([]);
        if (room === null || companionUrl === null) {
            setStatus('off');
            return undefined;
        }
        setStatus('connecting');
        let closed = false;
        let socket;
        try {
            socket = new WebSocket(socketUrl(companionUrl, room));
        } catch {
            setStatus('error');
            return undefined;
        }
        socketRef.current = socket;
        socket.onopen = () => {
            socket.send(JSON.stringify({ type: 'join', name, media, avatar: avatarRef.current }));
        };
        socket.onmessage = (event) => {
            let message;
            try {
                message = JSON.parse(event.data);
            } catch {
                return;
            }
            if (message.type === 'welcome') {
                setStatus('on');
                setSelfId(typeof message.id === 'number' ? message.id : null);
                if (message.state) follow(message.state);
                else sendState();
            } else if (message.type === 'members') {
                setMembers(Array.isArray(message.members) ? message.members : []);
                // Older companion services send only names.
                setPeople(Array.isArray(message.people) ? message.people : (Array.isArray(message.members) ? message.members.map((name, index) => ({ id: -1 - index, name })) : []));
            } else if (message.type === 'state') {
                follow(message);
            } else if (message.type === 'emote' && typeof message.emote === 'string') {
                const at = Date.now();
                setEmotes((list) => [...list.filter((emote) => at - emote.at < EMOTE_SHOW_MS && emote.id !== message.id), { id: message.id, name: message.name, emote: message.emote, at }]);
            }
        };
        socket.onerror = () => {
            if (!closed) setStatus('error');
        };
        socket.onclose = () => {
            if (!closed) setStatus('error');
        };
        return () => {
            closed = true;
            socketRef.current = null;
            leaderRef.current = false;
            socket.close();
        };
    }, [room, companionUrl, media]);

    // Local play / pause / seek goes to the room (not the echo of a remote one).
    React.useEffect(() => {
        if (status !== 'on' || typeof paused !== 'boolean' || !Number.isFinite(time)) return;
        const now = Date.now();
        const previous = lastSeenRef.current;
        lastSeenRef.current = { paused, time, at: now };
        if (now < applyingUntilRef.current) return;
        if (previous !== null && isLocalChange(previous, { paused, time }, now - previous.at)) sendState();
    }, [status, paused, time, sendState]);

    // The last one to act keeps the room's clock fresh.
    React.useEffect(() => {
        if (status !== 'on') return undefined;
        const timer = setInterval(() => {
            if (leaderRef.current && localRef.current.paused === false) sendState();
        }, HEARTBEAT_MS);
        return () => clearInterval(timer);
    }, [status, sendState]);

    // Reactions fade out on their own.
    React.useEffect(() => {
        if (emotes.length === 0) return undefined;
        const timer = setTimeout(() => {
            const now = Date.now();
            setEmotes((list) => list.filter((emote) => now - emote.at < EMOTE_SHOW_MS));
        }, EMOTE_SHOW_MS);
        return () => clearTimeout(timer);
    }, [emotes]);

    // A new look chosen during the party goes to everyone.
    React.useEffect(() => {
        if (status === 'on' && typeof avatar === 'string') send({ type: 'avatar', avatar });
    }, [status, avatar, send]);

    const sendEmote = React.useCallback((emote) => send({ type: 'emote', emote }), [send]);

    return { room, members, people, selfId, emotes, sendEmote, status, companionUrl };
};

export default useWatchParty;

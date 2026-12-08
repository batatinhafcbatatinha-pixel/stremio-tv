// Port of the web fork's xray/dubbing.ts (types removed).
const WIKI_API = 'https://dublagem.fandom.com/api.php';
const CACHE_PREFIX = 'xray.dub.';
const CACHE_DAYS = 7;
// Splits on `separator` outside [[links]] and {{templates}}.
const splitTop = (text, separator) => {
    const parts = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < text.length; index++) {
        const pair = text.slice(index, index + 2);
        if (pair === '[[' || pair === '{{') {
            depth++;
            index++;
        }
        else if ((pair === ']]' || pair === '}}') && depth > 0) {
            depth--;
            index++;
        }
        else if (depth === 0 && text.startsWith(separator, index)) {
            parts.push(text.slice(start, index));
            start = index + separator.length;
            index += separator.length - 1;
        }
    }
    parts.push(text.slice(start));
    return parts;
};
// A cell "attributes | text" or just "text".
const splitCell = (cell) => {
    const parts = splitTop(cell, '|');
    if (parts.length > 1 && /=/.test(parts[0]) && !/\[\[|\{\{/.test(parts[0])) {
        const rowspan = Number(/rowspan\s*=\s*"?(\d+)/i.exec(parts[0])?.[1] ?? 1);
        return { rowspan: rowspan > 0 ? rowspan : 1, text: parts.slice(1).join('|') };
    }
    return { rowspan: 1, text: cell };
};
// Wiki markup to plain text.
export const plainText = (markup) => markup
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<br\s*\/?>/gi, ' / ')
    .replace(/\[\[(?:Arquivo|File|Imagem|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\{\{\s*w\s*\|([^}|]*)(?:\|[^}]*)?\}\}/gi, '$1')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/'''?/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s/]+|[\s/]+$/g, '')
    .trim();
const EMPTY = /^(?:-|—|–|\?|n\/a|desconhecido)?$/i;
// The first table with a "Dublador(es)" column, merged cells (rowspan) filled in.
export const parseDubbingTable = (wikitext) => {
    const tables = wikitext.split(/^\{\|/m).slice(1).map((table) => table.split(/^\|\}/m)[0]);
    for (const table of tables) {
        let header = [];
        const rows = [];
        let current = null;
        const pending = [];
        const flush = () => {
            if (current === null)
                return;
            const row = [];
            let column = 0;
            const fillPending = () => {
                while (pending[column] && pending[column].remaining > 0) {
                    row.push(pending[column].text);
                    pending[column].remaining--;
                    column++;
                }
            };
            for (const cell of current) {
                fillPending();
                row.push(cell.text);
                pending[column] = cell.rowspan > 1 ? { text: cell.text, remaining: cell.rowspan - 1 } : undefined;
                column++;
            }
            fillPending();
            if (current.length > 0)
                rows.push(row);
            current = null;
        };
        for (const rawLine of table.split('\n')) {
            const line = rawLine.trim();
            if (line.startsWith('|-')) {
                flush();
                current = [];
            }
            else if (line.startsWith('!')) {
                header = header.concat(splitTop(line.slice(1), '!!').map((cell) => plainText(splitCell(cell).text)));
            }
            else if (line.startsWith('|') && !line.startsWith('|+')) {
                if (current === null)
                    current = [];
                current.push(...splitTop(line.slice(1), '||').map(splitCell));
            }
            else if (current !== null && current.length > 0 && line.length > 0) {
                // A cell's text that goes on in the next line.
                const last = current[current.length - 1];
                last.text += ` ${line}`;
            }
        }
        flush();
        const find = (pattern) => header.findIndex((cell) => pattern.test(cell));
        const characterColumn = find(/personage/i);
        const dubberColumn = find(/dublad/i);
        const originalColumn = find(/origina/i);
        if (characterColumn === -1 || dubberColumn === -1)
            continue;
        const roles = rows.map((row) => ({
            character: plainText(row[characterColumn] ?? ''),
            original: originalColumn === -1 || EMPTY.test(plainText(row[originalColumn] ?? '')) ? null : plainText(row[originalColumn] ?? ''),
            dubber: plainText(row[dubberColumn] ?? ''),
        })).filter((role) => !EMPTY.test(role.character) && !EMPTY.test(role.dubber));
        const seen = new Set();
        const unique = roles.filter((role) => {
            const key = `${role.character}|${role.dubber}`;
            if (seen.has(key))
                return false;
            seen.add(key);
            return true;
        });
        if (unique.length > 0)
            return unique;
    }
    return [];
};
// Names compared without accents, case or punctuation.
export const sameName = (a, b) => {
    const norm = (name) => name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return a !== null && b !== null && norm(a).length > 0 && norm(a) === norm(b);
};
// The cast with each one's Brazilian voice and the character's name in the
// dub; characters the cast lacks come from the dub table (original voice as
// the actor). Matched by the original voice's name.
export const withDubbing = (cast, roles) => {
    const used = new Set();
    const dubbed = cast.map((member) => {
        const role = roles.find((candidate) => !used.has(candidate) && sameName(candidate.original, member.actor));
        if (role === undefined)
            return member;
        used.add(role);
        return { ...member, character: role.character, dubber: role.dubber };
    });
    const extra = roles.filter((role) => !used.has(role)).map((role) => ({
        actor: role.original ?? role.dubber,
        character: role.character,
        photo: null,
        guest: false,
        dubber: role.original !== null ? role.dubber : null,
    }));
    return dubbed.concat(extra);
};
// Wikidata's query service often answers 502/503 for a moment: one more try.
// Each request gives up after 10 s so a slow source does not hold the rest.
const getJson = async (url, init, retries = 1) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(url, { ...init, signal: controller.signal });
        if (response.status >= 500 && retries > 0) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            return getJson(url, init, retries - 1);
        }
        if (!response.ok)
            throw new Error(`HTTP ${response.status}`);
        return response.json();
    }
    finally {
        clearTimeout(timer);
    }
};
// The title's name in Portuguese, from Wikidata.
const portugueseName = async (imdbId) => {
    const query = `SELECT ?label WHERE {
        ?item wdt:P345 "${imdbId.replace(/[^a-z0-9]/gi, '')}" .
        ?item rdfs:label ?label . FILTER(LANG(?label) = "pt-br" || LANG(?label) = "pt")
    }`;
    try {
        const data = await getJson(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
            headers: { accept: 'application/sparql-results+json' },
        });
        const labels = (data?.results?.bindings ?? []).map((row) => row.label);
        const brazilian = labels.find((label) => label?.['xml:lang'] === 'pt-br');
        return (brazilian ?? labels[0])?.value ?? null;
    }
    catch {
        return null;
    }
};
const pageRoles = async (page) => {
    const url = `${WIKI_API}?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&redirects=1&format=json&origin=*`;
    try {
        const data = await getJson(url);
        return parseDubbingTable(data?.parse?.wikitext?.['*'] ?? '');
    }
    catch {
        return [];
    }
};
const searchTitles = async (name) => {
    try {
        const data = await getJson(`${WIKI_API}?action=query&list=search&srsearch=${encodeURIComponent(name)}&srlimit=5&format=json&origin=*`);
        return (data?.query?.search ?? []).map((result) => result.title);
    }
    catch {
        return [];
    }
};
const findRoles = async (imdbId, name, type) => {
    const portuguese = await portugueseName(imdbId);
    const names = Array.from(new Set([portuguese, name].filter((value) => typeof value === 'string' && value.length > 0)));
    const kind = type === 'series' ? 'série' : 'filme';
    const direct = names.flatMap((value) => [value, `${value} (${kind})`]);
    for (const page of direct) {
        const roles = await pageRoles(page);
        if (roles.length > 0)
            return roles;
    }
    // Search, keeping only pages named like the title: a wrong page would
    // show someone else's voices.
    for (const value of names) {
        const titles = (await searchTitles(value)).filter((title) => sameName(title.replace(/\s*\([^)]*\)$/, ''), value));
        for (const title of titles) {
            const roles = await pageRoles(title);
            if (roles.length > 0)
                return roles;
        }
    }
    return [];
};
const memory = new Map();
const inFlight = new Map();
export const loadDubbing = (imdbId, name, type) => {
    if (!/^tt\d+$/.test(imdbId))
        return Promise.resolve([]);
    const remembered = memory.get(imdbId);
    if (remembered)
        return Promise.resolve(remembered);
    try {
        const cached = JSON.parse(localStorage.getItem(CACHE_PREFIX + imdbId) || 'null');
        if (cached && Array.isArray(cached.roles) && Date.now() - cached.at < CACHE_DAYS * 86400000) {
            memory.set(imdbId, cached.roles);
            return Promise.resolve(cached.roles);
        }
    }
    catch {
        // ignore
    }
    const running = inFlight.get(imdbId);
    if (running)
        return running;
    const request = findRoles(imdbId, name, type)
        .then((roles) => {
        memory.set(imdbId, roles);
        try {
            localStorage.setItem(CACHE_PREFIX + imdbId, JSON.stringify({ at: Date.now(), roles }));
        }
        catch {
            // full storage: fetched again next time
        }
        return roles;
    })
        .finally(() => inFlight.delete(imdbId));
    inFlight.set(imdbId, request);
    return request;
};

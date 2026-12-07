// The app's texts. Portuguese when the TV (or the account) is in Portuguese.
const STRINGS = {
    'pt': {
        CONTINUE_WATCHING: 'Continuar assistindo',
        PLAY: 'Assistir',
        RESUME: 'Continuar',
        EPISODES: 'Episódios',
        SOURCES: 'Fontes',
        ADD_TO_LIBRARY: 'Adicionar à biblioteca',
        REMOVE_FROM_LIBRARY: 'Remover da biblioteca',
        ALL: 'Todos',
        SEASON: 'Temporada',
        SPECIALS: 'Especiais',
        EPISODE_SHORT: 'EP',
        MARK_WATCHED: 'Marcar como visto',
        MARK_UNWATCHED: 'Marcar como não visto',
        NO_SOURCES: 'Nenhuma fonte encontrada',
        LOADING_SOURCES: 'Buscando fontes…',
        BACK: 'Voltar',
        SUBTITLES: 'Legendas',
        AUDIO: 'Áudio',
        SPEED: 'Velocidade',
        OFF: 'Desligado',
        NEXT_EPISODE: 'Próximo episódio',
        EXIT_QUESTION: 'Sair do Stremio?',
        EXIT: 'Sair',
        CANCEL: 'Cancelar',
        NOT_LOGGED_IN: 'Entre na sua conta Stremio para ver sua biblioteca.',
        UPCOMING: 'Em breve',
        HOME: 'Início',
        PLAYER_ERROR: 'Não foi possível reproduzir',
    },
    'en': {
        CONTINUE_WATCHING: 'Continue watching',
        PLAY: 'Play',
        RESUME: 'Resume',
        EPISODES: 'Episodes',
        SOURCES: 'Sources',
        ADD_TO_LIBRARY: 'Add to library',
        REMOVE_FROM_LIBRARY: 'Remove from library',
        ALL: 'All',
        SEASON: 'Season',
        SPECIALS: 'Specials',
        EPISODE_SHORT: 'EP',
        MARK_WATCHED: 'Mark as watched',
        MARK_UNWATCHED: 'Mark as unwatched',
        NO_SOURCES: 'No sources found',
        LOADING_SOURCES: 'Looking for sources…',
        BACK: 'Back',
        SUBTITLES: 'Subtitles',
        AUDIO: 'Audio',
        SPEED: 'Speed',
        OFF: 'Off',
        NEXT_EPISODE: 'Next episode',
        EXIT_QUESTION: 'Exit Stremio?',
        EXIT: 'Exit',
        CANCEL: 'Cancel',
        NOT_LOGGED_IN: 'Sign in to your Stremio account to see your library.',
        UPCOMING: 'Upcoming',
        HOME: 'Home',
        PLAYER_ERROR: 'Could not play',
    },
};

const deviceLanguage = () => {
    const language = (typeof navigator !== 'undefined' && (navigator.language || '')) || '';
    return language.toLowerCase().startsWith('pt') ? 'pt' : 'en';
};

let language = deviceLanguage();

export const setLanguage = (code) => {
    if (typeof code === 'string' && code.length > 0) language = code.toLowerCase().startsWith('pt') || code.toLowerCase().startsWith('por') ? 'pt' : 'en';
};

export const isPortuguese = () => language === 'pt';

export const t = (key, values) => {
    const text = STRINGS[language][key] ?? STRINGS.en[key] ?? key;
    return values ? text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? '')) : text;
};

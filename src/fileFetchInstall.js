// TV apps run from file://: local files load through XHR (see fileFetch).
require('./fileFetch').installFileFetch(window);

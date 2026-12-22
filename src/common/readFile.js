// A file of the package as bytes: the TV apps run from file://, which XHR
// reads and fetch does not. For workers too.
module.exports = (url) => new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('GET', url);
    request.responseType = 'arraybuffer';
    request.onload = () => (request.response && request.response.byteLength > 0 ? resolve(request.response) : reject(new Error(`no file ${url}`)));
    request.onerror = () => reject(new Error(`no file ${url}`));
    request.send();
});

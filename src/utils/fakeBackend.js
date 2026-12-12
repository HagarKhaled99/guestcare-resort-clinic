// =============================================================
//  For tests only: switches the "backend on" mode and answers the API calls
//  from a small table, so a store's database mode can be tested without a server.
//
//    const api = fakeBackend({ 'GET /api/patients': [...], 'POST /api/patients': (body) => ({ id: 9, ...body }) });
//    ... call the store ...
//    expect(api.calls).toContainEqual({ method: 'POST', path: '/api/patients', body: {...} });
//    api.stop();
// =============================================================
/** FormData -> object; a name used more than once (several files) becomes an array. */
function formToObject(form) {
  const out = {};
  for (const [key, value] of form.entries()) {
    if (key in out) out[key] = [].concat(out[key], value);
    else out[key] = value;
  }
  return out;
}

export default function fakeBackend(routes) {
  const calls = [];
  const before = process.env.REACT_APP_API_URL;
  const realFetch = global.fetch;
  process.env.REACT_APP_API_URL = 'http://backend.test';

  global.fetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    const path = url.replace('http://backend.test', '');
    const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const body = isForm ? formToObject(options.body) : options.body ? JSON.parse(options.body) : undefined;
    calls.push({ method, path, body });
    const key = `${method} ${path.split('?')[0]}`;
    if (!(key in routes)) {
      return { ok: false, status: 404, text: async () => JSON.stringify({ message: `No fake answer for ${key}` }) };
    }
    const answer = typeof routes[key] === 'function' ? routes[key](body, path) : routes[key];
    if (answer && answer.status && answer.status >= 400) {
      return { ok: false, status: answer.status, text: async () => JSON.stringify({ message: answer.message }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(answer ?? null) };
  };

  return {
    calls,
    stop() {
      global.fetch = realFetch;
      if (before === undefined) delete process.env.REACT_APP_API_URL;
      else process.env.REACT_APP_API_URL = before;
    },
  };
}

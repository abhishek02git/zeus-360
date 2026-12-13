// BASE_PATH: the URL prefix the portal is served under ('' at the root, '/zeus-360' under a sub-path).
const raw = (process.env.BASE_PATH || '').trim();
export const BASE_PATH = raw && raw !== '/' ? '/' + raw.replace(/^\/+|\/+$/g, '') : '';

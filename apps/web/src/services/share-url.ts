export const SHARE_PREFIX = '#trip=';
export function clearShareUrl() {
  if (typeof window !== 'undefined' && window.location.hash.startsWith(SHARE_PREFIX)) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }
}

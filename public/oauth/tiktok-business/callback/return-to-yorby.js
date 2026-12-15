(() => {
  const { search, hash, pathname } = window.location;
  if (!search && !hash) return;

  const params = new URLSearchParams(search);
  window.history.replaceState(null, '', pathname);

  const states = params.getAll('state');
  const [state] = states;
  const stateFormat = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}){2}$/i;
  if (states.length !== 1 || !stateFormat.test(state)) return;

  const codes = [...params.getAll('auth_code'), ...params.getAll('code')];
  const [code] = codes;
  const declined = codes.length === 0 && params.has('error');
  const validCode = codes.length === 1 && code.length > 0 && code.length <= 2048 && !/[\u0000-\u001f\u007f]/.test(code);
  if (!declined && !validCode) return;

  const callback = new URL('http://127.0.0.1:4317/oauth/tiktok-business/callback/');
  callback.searchParams.set('state', state);
  if (declined) callback.searchParams.set('error', 'access_denied');
  else callback.searchParams.set('auth_code', code);

  document.getElementById('status').textContent = 'Returning to Yorby on this computer.';
  const link = document.getElementById('return-link');
  link.href = callback.href;
  link.hidden = false;
  window.location.replace(callback.href);
})();

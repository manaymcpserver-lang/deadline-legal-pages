(() => {
  const { search, hash, pathname } = window.location;
  const destinations = {
    '/oauth/tiktok-business/callback/': { target: 'http://127.0.0.1:4317/oauth/tiktok-business/callback/', field: 'auth_code' },
    '/oauth/instagram/callback/': { target: 'http://127.0.0.1:4317/oauth/instagram/callback/', field: 'code' },
  };
  const destination = destinations[pathname];
  if (!destination) return;
  if (!search && !hash) return;

  const params = new URLSearchParams(search);
  window.history.replaceState(null, '', pathname);

  const states = params.getAll('state');
  const [state] = states;
  const stateFormat = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}){2}$/i;
  if (states.length !== 1 || !stateFormat.test(state)) return;

  const codes = destination.field === 'auth_code' ? [...params.getAll('auth_code'), ...params.getAll('code')] : params.getAll('code');
  const [code] = codes;
  const declined = codes.length === 0 && params.has('error');
  const validCode = codes.length === 1 && code.length > 0 && code.length <= 2048 && !/[\u0000-\u001f\u007f]/.test(code);
  if (!declined && !validCode) return;

  const callback = new URL(destination.target);
  callback.searchParams.set('state', state);
  if (declined) callback.searchParams.set('error', 'access_denied');
  else callback.searchParams.set(destination.field, code);

  document.getElementById('status').textContent = 'Returning to Yorby on this computer.';
  const link = document.getElementById('return-link');
  link.href = callback.href;
  link.hidden = false;
  window.location.replace(callback.href);
})();

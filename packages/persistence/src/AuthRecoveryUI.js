/** Surface durable-save state even while the network is unavailable. */
export function installAuthRecoveryUI({window:win, transport, nativeFetch, teamCode, userId}) {
  const doc = win.document;
  if (!doc?.body) return {refresh(){}, dispose(){}};
  const panel = doc.createElement('div');
  panel.id = 'zge-save-recovery';
  panel.setAttribute('role','status');
  panel.style.cssText = 'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:100000;max-width:min(90vw,410px);padding:12px 16px;background:#071c26;color:#edfafa;border:1px solid #e4b773;border-radius:8px;font:14px/1.4 system-ui';
  const message = doc.createElement('p'), button = doc.createElement('button');
  const actions = doc.createElement('div');
  const dismiss = doc.createElement('button');
  message.style.margin = '0 0 8px';
  actions.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap';
  button.type = 'button';
  button.style.cssText = 'background:#68edda;color:#052129;padding:6px 12px;border:0;border-radius:4px;cursor:pointer';
  dismiss.type = 'button';
  dismiss.textContent = 'Dismiss';
  dismiss.setAttribute('aria-label', 'Dismiss notification');
  dismiss.style.cssText = 'background:transparent;color:#9fc5ce;padding:6px 10px;border:1px solid #355863;border-radius:4px;cursor:pointer';
  actions.append(button, dismiss);
  panel.append(message, actions);
  doc.body.append(panel);
  let dismissedForState = null;
  dismiss.onclick = () => {
    dismissedForState = transport.state;
    panel.hidden = true;
  };
  function refresh() {
    const options = {
      'auth-expired':['Save paused. Sign in as the same officer in another tab, then retry here.', 'Check sign-in and retry save'],
      conflict:[transport.lastError?.message === 'campaign-changed'
        ? 'Your team restarted the campaign. This session can no longer save.'
        : 'A newer save exists in another session. Saving here has stopped to protect it.', 'Load current campaign'],
      rejected:['The server could not save this checkpoint. Keep this tab open. ' + (transport.lastError?.message ?? ''), 'Try saving again'],
      retrying:['Connection interrupted. Retrying your save automatically.', 'Retry now'],
      degraded:['Still waiting for the server. Keep this tab open until your save is confirmed.', 'Retry now'],
    };
    const state = options[transport.state];
    if (!state) {
      dismissedForState = null;
      panel.hidden = true;
      return;
    }
    if (dismissedForState !== transport.state) {
      dismissedForState = null;
    }
    panel.hidden = dismissedForState === transport.state;
    if (transport.state === 'auth-expired') {
      dismiss.remove();
    } else if (dismiss.parentNode !== actions) {
      actions.append(dismiss);
    }
    message.textContent = state[0] + (transport.storageFailed ? ' Device storage unavailable. Keep this tab open.' : '');
    button.textContent = state[1];
  }
  button.onclick = async () => {
    if (transport.state === 'conflict') return win.location.reload();
    if (transport.state === 'rejected') return win.ZekNovaGame?.save();
    if (transport.state !== 'auth-expired') return transport.reconnect();
    button.disabled = true;
    try {
      const r = await nativeFetch('./api/session.php',{credentials:'same-origin',cache:'no-store'});
      const data = await r.json();
      if (!r.ok || String(data.user?.id)!==String(userId) || data.user?.teamCode!==teamCode) {
        throw Error('The original player and team must be signed in before retrying.');
      }
      transport.resume();
      refresh();
    } catch(e) { message.textContent=e.message; }
    finally { button.disabled=false; }
  };
  refresh();
  return { refresh, dispose(){panel.remove();} };
}

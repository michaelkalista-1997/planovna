// The only callback navigation uses the server's consent response.
export async function showConnections(view) {
  const element = (tag, text) => { const node = document.createElement(tag); node.textContent = text; return node; };
  view.replaceChildren(element('h1', 'Připojení MCP'));
  view.append(element('p', 'V AI klientovi přidejte vzdálený MCP server s autorizací OAuth a zadejte tuto adresu:'));
  const endpoint = element('code', location.origin + '/api/mcp');
  view.append(endpoint, element('p', 'Klient automaticky otevře prohlížeč pro přihlášení školním účtem a potvrzení přístupu. Přístupový token platí nejvýše 1 hodinu, poté klient zahájí nové připojení.')); 
  const status = element('p', 'Načítání…'); status.setAttribute('role', 'status'); view.append(status);
  const requestId = new URL(location.href).searchParams.get('mcp_request');
  async function api(op, body) {
    const response = await fetch('/api/oauth?op=' + op, body === undefined ? {cache: 'no-store', credentials: 'same-origin'} :
      {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    const result = await response.json();
    if (!response.ok) throw Error(response.status === 401 ? 'Přihlaste se školním účtem.' : 'Požadavek se nepodařilo vyřídit. Obnovte stránku a zkuste to znovu.');
    return result;
  }
  const scopeNames = {'plans:read': 'Číst plány dostupné vašemu účtu', 'plans:draft': 'Vytvářet a upravovat návrhy plánů'};
  function details(parent, data) {
    parent.append(element('h2', data.client_name), element('p', 'Adresa klienta pro návrat: ' + data.redirect_uri));
    const list = element('ul', '');
    for (const scope of data.scopes) list.append(element('li', scopeNames[scope] || scope));
    parent.append(list, element('p', 'Klient nemůže schvalovat plány. Přístupový token platí nejvýše hodinu; další přístup vyžaduje nové připojení.'));
  }
  try {
    const data = await api('connections' + (requestId ? '&mcp_request=' + encodeURIComponent(requestId) : ''));
    status.textContent = '';
    if (data.pending) {
      const panel = element('section', ''); panel.className = 'panel';
      panel.append(element('p', 'Klient žádá o přístup k vašemu účtu. Název klienta zadal jeho provozovatel; zkontrolujte adresu a oprávnění.'));
      details(panel, data.pending);
      const allow = element('button', 'Povolit přístup'), deny = element('button', 'Odmítnout');
      allow.type = deny.type = 'button'; panel.append(allow, deny); view.append(panel);
      for (const [button, decision] of [[allow, 'allow'], [deny, 'deny']]) button.onclick = async () => {
        allow.disabled = deny.disabled = true;
        try {
          const result = await api('consent', {request_id: requestId, decision});
          if (typeof result.redirect_url !== 'string') throw Error('Chybí adresa pro návrat.');
          location.assign(result.redirect_url);
        } catch (error) { status.textContent = error.message; allow.disabled = deny.disabled = false; }
      };
    }
    view.append(element('h2', 'Povolená připojení'));
    if (!data.connections.length) view.append(element('p', 'Nemáte žádná aktivní připojení.'));
    for (const connection of data.connections) {
      const panel = element('section', ''); panel.className = 'panel'; details(panel, connection);
      const button = element('button', 'Odvolat přístup'); button.type = 'button'; panel.append(button); view.append(panel);
      button.onclick = async () => {
        button.disabled = true;
        try { await api('revoke', {grant_id: connection.id}); panel.remove(); status.textContent = 'Přístup byl odvolán.'; }
        catch (error) { status.textContent = error.message; button.disabled = false; }
      };
    }
  } catch (error) { status.textContent = error.message; }
}

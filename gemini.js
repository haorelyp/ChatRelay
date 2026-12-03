(() => {
  const id = 'gemini-quick-insert-root';
  const sites = { 'https://gemini.google.com': 'Gemini', 'https://chatgpt.com': 'ChatGPT', 'https://www.doubao.com': '豆包', 'https://doubao.com': '豆包' };
  const site = sites[location.origin];
  if (site === '豆包' && !/^\/chat(?:\/|$)/.test(location.pathname)) return;
  if (!site || document.getElementById(id)) return;

  const host = document.createElement('div');
  host.id = id;
  const shadow = host.attachShadow({ mode: 'open' });
  const mount = () => {
    if (!host.isConnected && !document.getElementById(id)) document.documentElement.append(host);
  };

  // Mount outside the site's application tree so conversation changes preserve the panel.
  mount();
  new MutationObserver(mount).observe(document.documentElement, { childList: true });

  const insertPhrase = createPromptInserter(host, site);
  createQuickInsertView(shadow, async (type, fields) => {
    const response = await chrome.runtime.sendMessage({ channel: 'quickInsert', type, ...fields });
    if (!response?.state) throw Error(response?.error ?? '无法连接扩展，请刷新当前页面。');
    return response.state;
  }, insertPhrase, site);
  bindMessageStash(shadow, site, insertPhrase);
})();
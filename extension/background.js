// Opens one TagWeft window, tied to the tab whose icon was clicked. Hits are only read while that window is open.
async function open(tabId) {
  const { win } = await chrome.storage.session.get('win');
  await chrome.storage.session.set({ tab: tabId });
  if (win) {
    try { await chrome.windows.update(win, { focused: true }); return; } catch { /* it was closed */ }
  }
  const w = await chrome.windows.create({ url: 'panel.html', type: 'popup', width: 1180, height: 780 });
  await chrome.storage.session.set({ win: w.id });
}
self.openFor = open;
chrome.action.onClicked.addListener(t => open(t.id));
// Closing the window always switches debug mode off.
chrome.windows.onRemoved.addListener(async id => {
  const { win } = await chrome.storage.session.get('win');
  if (id !== win) return;
  await chrome.storage.session.remove(['win', 'tab']);
  const rules = await chrome.declarativeNetRequest.getSessionRules();
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: rules.map(r => r.id) });
});

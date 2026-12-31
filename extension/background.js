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
// The arrow in chrome://extensions closes the window too. Noted here, so it can be opened again afterwards.
const note = () => chrome.storage.session.get(['win', 'tab']).then(({ win, tab }) => chrome.storage.local.set({ wasOpen: win ? tab : null }));
chrome.storage.session.onChanged.addListener(note);
chrome.runtime.onStartup.addListener(() => chrome.storage.local.remove(['wasOpen', 'reopen']));
chrome.runtime.onInstalled.addListener(async () => {
  const { wasOpen, reopen } = await chrome.storage.local.get(['wasOpen', 'reopen']), id = reopen?.tab ?? wasOpen;
  if (id == null) return;
  try { await chrome.tabs.get(id); } catch { return chrome.storage.local.remove(['wasOpen', 'reopen']); }
  await open(id);
});
chrome.action.onClicked.addListener(t => open(t.id));
// Closing the window always switches debug mode off.
chrome.windows.onRemoved.addListener(async id => {
  const { win } = await chrome.storage.session.get('win');
  if (id !== win) return;
  await chrome.storage.session.remove(['win', 'tab']);
  const rules = await chrome.declarativeNetRequest.getSessionRules();
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: rules.map(r => r.id) });
});

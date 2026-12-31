# Hitlens

**Version 1.0.0** (31 December 2026). Created by Meghan ([@deoremeghan](https://github.com/deoremeghan)).

A Chrome extension that shows the Google Analytics 4 hits a website sends. It opens in its own window, with one column per hit so you can compare them, and points out what looks wrong.

![Network page](pictures/working-network.png)

## Put it in Chrome

1. Download this repository (**Code → Download ZIP**) and unzip it somewhere permanent.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Open a website, click the Hitlens icon, then **Reload the page**.

To update: replace the folder, then press the reload arrow on `chrome://extensions`.

## What it does

- **Summary:** the Google Analytics, Tag Manager and Ads IDs on the page, consent, and events so far.
- **Network:** every hit side by side, with search, event filter and Excel download. Click a hit to see all of it.
- **Checks:** missing order numbers, values or products, hits sent twice, email addresses being sent, blocked hits, names and values that are too long.
- **Keep hits:** keeps the list when the page changes.
- **Debug mode:** marks this tab's hits for DebugView. Off at the start. Closing the window switches it off. Marked hits can be left out of reports if the property filters developer traffic.

## Privacy

It asks for access to all websites because it works on any site. It reads hits only from the tab it was opened on, only while its window is open, and sends nothing anywhere.

## Limits

- Hits sent before the window opened, or sent from a server, can't be seen.
- It keeps the last 500 hits.
- Old Google Analytics (UA- IDs) is not supported.

## Tests

`test/e2e.mjs` runs the extension in Chromium against a practice shop and a stand-in for Google. It needs Playwright.

```
cd test && mkdir -p tls
openssl req -x509 -newkey rsa:2048 -nodes -keyout tls/k.pem -out tls/c.pem -days 30 -subj /CN=test
node e2e.mjs
```

Not affiliated with Google or Adobe.

# TagWeft: Google Analytics debugger

**Version 1.1.0** (31 December 2026). Created by Meghan ([@deoremeghan](https://github.com/deoremeghan)).

## What it is

A free Chrome extension for checking Google Analytics 4 on a website. Each time a page tells Google Analytics that something happened (a page was seen, a product went into the bag, an order was placed), it sends a small message called a hit. This tool shows you those hits as they leave your browser, in plain names, and points out what looks wrong.

It opens in its own window beside the website, with one column per hit, so you can compare them side by side. The name comes from weaving: the weft is the thread that runs across the loom.

## Who it is for

- **Analysts** checking that events carry the right details
- **Testers** checking tags before a website or campaign goes live
- **Shop owners** checking that orders and sales are reported correctly

![Network page](pictures/working-network.png)

## Put it in Chrome

1. Download this repository (**Code → Download ZIP**) and unzip it somewhere permanent.
2. Open `chrome://extensions` and switch on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Open a website, click the TagWeft icon, then **Reload the page**.

To update: replace the folder, then press the reload arrow on `chrome://extensions`.

## What it does

- **Summary:** the Google Analytics, Tag Manager and Ads IDs on the page, consent, and events so far.
- **Network:** every hit side by side, with search, event filter and Excel download. Click a hit to see all of it.
- **Checks:** missing order numbers, values or products, hits sent twice, email addresses being sent, blocked hits, names and values that are too long.
- **Lock to tab:** on, it stays on one tab while you look at others. Off, it follows the tab you are looking at.
- **Keep hits:** keeps the list when the page or tab changes.
- **Debug mode:** marks this tab's hits for DebugView. Off at the start. Closing the window or moving to another tab switches it off. Marked hits can be left out of reports if the property filters developer traffic.

## Privacy

It asks for access to all websites because it works on any site. It reads hits only from the tab named at the top of its window (with the lock off, the tab you are looking at), only while its window is open, and sends nothing anywhere.

## Limits

- Hits sent before the window opened, or sent from a server, can't be seen.
- It keeps the last 500 hits.
- Old Google Analytics (UA- IDs) is not supported.

## Status

This is an early version. It passes its tests on a practice shop, with a stand-in for Google. It has not been widely tried on real websites yet. If something looks wrong, please open an issue with the website's address and what you expected to see, and leave out personal data.

## Tests

`test/e2e.mjs` runs the extension in Chromium against a practice shop and a stand-in for Google. It needs Playwright.

```
cd test && mkdir -p tls
openssl req -x509 -newkey rsa:2048 -nodes -keyout tls/k.pem -out tls/c.pem -days 30 -subj /CN=test
node e2e.mjs
```

## Licence

[MIT](LICENSE). You can use, change and share it freely, as long as you keep the copyright and licence text. It comes without any warranty.

Not affiliated with, or endorsed by, Google. Google Analytics is a trademark of Google LLC.

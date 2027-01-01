# TagWeft: analytics tag debugger

**Version 1.9.1** (1 January 2027). Created by Meghan Deore ([LinkedIn](https://www.linkedin.com/in/deoremeghan), [GitHub](https://github.com/deoremeghan)).

## What it is

A free Chrome extension for checking the analytics on a website: Google Analytics 4, Adobe Analytics, Amplitude and others. Each time a page tells its analytics tool that something happened (a page was seen, a product went into the bag, an order was placed), it sends a small message called a hit. This tool shows you those hits as they leave your browser, in plain names, and points out what looks wrong.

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

To update: replace the folder, or run `git pull` in it. An open TagWeft window notices the new version, offers it, and opens again by itself. If the window is closed, press the reload arrow on `chrome://extensions`.

## What it does

- **Summary:** the Google and Adobe properties on the page with the hits each one got, Tag Manager, Google Ads and Adobe Tags, consent, and events so far.
- **Network:** every hit side by side, with search and an event filter. Switch between the tools, or pick one property or report suite. Click a hit's name to see all of it.
- **Copy:** one click copies any name or value. The button on a hit copies the whole hit, or the request exactly as sent.
- **Download:** Excel, CSV (one row per hit) or a picture of the window. The picture can also be copied.
- **Adobe:** AppMeasurement (`/b/ss/`) and Web SDK hits, with eVars, props, events, products and context data under their own names. Copies such as `D=c3` show the real value, with the copy beside it. Hits to several report suites are counted for each.
- **Other tools:** Amplitude, Segment and Mixpanel. Ad pixels have a place of their own: Meta, TikTok, Google Ads, Microsoft Ads, Pinterest and LinkedIn. Under **Summary → Add a tool** you can add any other tool by part of its address.
- **Experiments:** the A/B tests and personalisation this visitor is in, with the version shown. It reads Optimizely, VWO, AB Tasty, Kameleoon, Convert, GrowthBook, Dynamic Yield and PostHog from the page, LaunchDarkly, Statsig, Split, Optimizely Feature, Amplitude and Mixpanel experiments from what they send, and any test named in a hit or the data layer. Monetate is read from the page's data, the data layer, and the Adobe and Google hits that carry its tests. Adobe Target is read when the site shares its tests. When a site keeps its tests somewhere else, **Find a test** searches for one you name in the hits, the data layer, the page, cookies and storage, and remembers the place. Other testing products are named when found. A version that changes during the visit is pointed out.
- **Adobe variable names:** Adobe sends numbers (eVar1, prop3, list2). Load your SDR (two columns: variable, name) to see what each means across the table, side panel and exports, or TagWeft guesses from the values when a variable matches a standard field.
- **Save a visit:** keep the hits, data layer and tests as a file, and open it later or on another computer with TagWeft. Email addresses are hidden unless you choose otherwise.
- **How to read this:** a guide inside the window explains every colour, mark, switch and key.
- **Checks:** missing order numbers, values or products, hits and page views sent twice, page views sent late (3 seconds or more after the page opened), email addresses being sent, blocked hits, names and values that are too long.
- **Data layer:** what the page handed over before each hit, from `dataLayer`, `adobeDataLayer`, `digitalData` and `utag_data`. It is only read, never changed.
- **Report:** the problem, page, hit, last data layer entry and a picture, ready for a ticket. Email addresses are hidden in the text.
- **Tag plan:** load an Excel or CSV file of the events and details a website should send. It shows what is right, wrong, not seen yet, or not in the plan, and the result can be downloaded. It can also make a first plan from the hits it has seen.
- **Lock to tab:** on, it stays on one tab while you look at others. Off, it follows the tab you are looking at.
- **Keep hits:** keeps the list when the page or tab changes.
- **Debug mode:** marks this tab's Google hits for DebugView. Off at the start. Closing the window or moving to another tab switches it off. Marked hits can be left out of reports if the property filters developer traffic.

## The tag plan file

One row for each event and detail. **Tag plan → Download example** gives a ready file with a page of help.

![Tag plan page](pictures/tag-plan.png)

| Column | What to write |
|---|---|
| Tool | `Google` or `Adobe`. Empty: either |
| Page | Only on these pages, such as `/product`. Empty: every page |
| Event | `add_to_cart`, `Page view`, `Link: Add to bag`. `*` stands for anything |
| Detail | `value`, `item_id`, `eVar5`, `prop3`, `events`. Leave Event empty for another detail of the event above |
| Expected | Empty: any value. `number`. `>0`. `INR`: exactly this. `home \| list`: one of these. `/shop/*`: starts with this |
| Must | `yes` or empty: must be there. `no`: may be left out, but is checked when it is there |
| Note | For yourself, shown beside a problem |
| Property | Optional: check only one property or report suite |

## Privacy

The full text is in [PRIVACY.md](PRIVACY.md). TagWeft is an independent tool, not made, supported or approved by Google, Adobe, Amplitude or any other company whose tools it reads.

It asks for access to all websites because it works on any site. It reads hits and the data layer only from the tab named at the top of its window (with the lock off, the tab you are looking at), only while its window is open, and sends nothing anywhere. A loaded tag plan and the tools you add are kept in your browser until you remove it.

## Limits

- Hits sent before the window opened, or sent from a server, can't be seen.
- The data layer is read once a second and at every hit, so its order is close, not exact. Something added and removed in between can be missed.
- When one Adobe copy points at another, TagWeft follows both. Check in your reports that Adobe does too.
- Some Web SDK hits, mostly those sent while leaving a page, are listed but their contents can't be read. Chrome does not show them to extensions.
- When an Adobe hit is sent as a web form, its context data is shown without the grouping it had.
- It keeps the last 500 hits.
- Old Google Analytics (UA- IDs) is not supported.

## Status

This is an early version. It passes its tests on a practice shop, with stand-ins for the tools. It has read real Google and Adobe hits; the other tools have only been tried with practice hits. It has not been widely tried on real websites yet. If something looks wrong, please open an issue with the website's address and what you expected to see, and leave out personal data.

## Tests

`test/e2e.mjs` runs the extension in Chromium against a practice shop and stand-ins for Google and Adobe. It needs Playwright.

```
cd test && mkdir -p tls
openssl req -x509 -newkey rsa:2048 -nodes -keyout tls/k.pem -out tls/c.pem -days 30 -subj /CN=test
node plan.mjs
node adobe.mjs
node vendors.mjs
node e2e.mjs
```

## Licence

[MIT](LICENSE). You can use, change and share it freely, as long as you keep the copyright and licence text. It comes without any warranty.

Not affiliated with, or endorsed by, any of the companies named here. Google Analytics is a trademark of Google LLC. Adobe and Adobe Analytics are trademarks of Adobe.

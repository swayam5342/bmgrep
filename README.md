<div align="center">

<img src="icons/128.png" width="88" height="88" alt="bmgrep">

# bmgrep

**Find bookmarks by what they were about.**

`bmgrep` is a **Chromium extension** written in plain **JavaScript** (Manifest V3, no build step). It reads your browser's bookmarks, **keeps up with every add, edit, move and delete**, and **reads each bookmarked page in the background**, so `hex editor` finds ImHex even though you saved it as "WerWolv/ImHex". Search from a **popup**, the **address bar**, or a full **manager page**. Try the search on the [**bmgrep website**](https://github.swayam.li/bmgrep/).

[![Manifest](https://img.shields.io/badge/Manifest-V3-7ee787?style=flat-square&logo=googlechrome&logoColor=white&labelColor=14361d)](manifest.json)
[![Browsers](https://img.shields.io/badge/browsers-Chrome%20%C2%B7%20Edge%20%C2%B7%20Brave-7ee787?style=flat-square&logo=googlechrome&logoColor=white&labelColor=14361d)](#prerequisites)
[![Install](https://img.shields.io/badge/install-load%20unpacked-7ee787?style=flat-square&logo=github&logoColor=white&labelColor=14361d)](#installing-the-extension)
[![License](https://img.shields.io/badge/license-MIT-7ee787?style=flat-square&labelColor=14361d)](LICENSE)

[**Website**](https://github.swayam.li/bmgrep/) &nbsp;&middot;&nbsp; [Install](#installing-the-extension) &nbsp;&middot;&nbsp; [Search Syntax](#search-syntax) &nbsp;&middot;&nbsp; [Keyboard Shortcuts](#keyboard-shortcuts) &nbsp;&middot;&nbsp; [Privacy](#privacy-and-network-use)

</div>

<br>

## Table of Contents

| | |
| :--- | :--- |
| **Overview** | [How It Works](#how-it-works) &middot; [Features](#features) |
| **Setup** | [Prerequisites](#prerequisites) &middot; [Installing the Extension](#installing-the-extension) |
| **Use** | [Where to Search](#where-to-search) &middot; [Search Syntax](#search-syntax) &middot; [Keyboard Shortcuts](#keyboard-shortcuts) &middot; [Manager Page](#manager-page) |
| **Reference** | [Privacy and Network Use](#privacy-and-network-use) &middot; [Architecture](#architecture) &middot; [Verification & Testing](#verification--testing) &middot; [License](#license) |

<br>

## How It Works

| | Step | What happens |
| :---: | :--- | :--- |
| 1 | **Index** | On install it reads every bookmark (title, URL, folder) into `chrome.storage.local`. The index builds right away. |
| 2 | **Sync** | It listens for bookmark adds, edits, moves and deletes, so the index never goes stale. |
| 3 | **Read pages** | In the background it fetches each bookmarked page (4 at a time, 12 s timeout, up to 1.5 MB each) and keeps its text. About 500 bookmarks take a few minutes. |
| 4 | **Refresh** | Pages are re-read every 45 days. |
| 5 | **Search** | Ranks bookmarks by title, URL, folder and page text, tolerating typos. |

<br>

## Features

| Feature | What it means |
| :--- | :--- |
| **Search by content** | Matches words from the page itself, not only the title you saved. |
| **Typo tolerant** | `malwre samples` still finds malware samples. |
| **Filters** | `in:`, `site:` and `is:dead` mix with normal words. |
| **Three entry points** | Popup (`Alt+B`), address bar (`bm` + `Space`), and a full manager tab. |
| **Dead link detection** | Flags pages that return 404/410 or are unreachable on two separate tries. |
| **Duplicates view** | Groups bookmarks that point to the same page. |
| **Bulk edits** | Move, delete or re-read many bookmarks at once. |
| **Undo** | Every delete can be undone from the toast right after. |
| **Themes** | Auto (follows your OS), dark and light, shared by the popup and the manager. |

<br>

## Prerequisites

| Requirement | When |
| :--- | :--- |
| **Chrome, Edge, Brave or another Chromium browser** | Always. |
| **Version 123 or newer** | Needed for the light/dark themes (CSS `light-dark()`). |

<br>

## Installing the Extension

**1. Get the code**

```bash
git clone https://github.com/swayam5342/bmgrep.git
```

Keep the folder somewhere it can stay; the browser loads the extension from it.

**2. Load it**

| | Step |
| :---: | :--- |
| 1 | Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`). |
| 2 | Turn on **Developer mode** (top right). |
| 3 | Click **Load unpacked** and pick the `bmgrep` folder. |
| 4 | Pin it from the puzzle-piece menu if you want the icon visible. |

> [!TIP]
> After a `git pull`, press the reload button on the extension's card in `chrome://extensions` to pick up the changes.

<br>

## Where to Search

| Where | How |
| :--- | :--- |
| **Popup** | `Alt+B` (change it at `chrome://extensions/shortcuts`). |
| **Address bar** | Type `bm`, press `Space`, then your words. |
| **Manager** | "manage ↗" in the popup, or the extension's Options page. |

<br>

## Search Syntax

| Filter | Matches |
| :--- | :--- |
| `in:cyber` (or `folder:cyber`) | Bookmarks whose folder path contains "cyber". |
| `site:github.com` | Bookmarks whose domain contains "github.com". |
| `is:dead` | Broken links. |

Examples: `speech to text`, `malwre samples` (typos are fine), `in:buy keyboard`, `site:github.com object storage`, `that thing for selfhosted auth`.

<br>

## Keyboard Shortcuts

| Key | Action in the popup |
| :--- | :--- |
| `Enter` | Open in a new tab. |
| `Shift+Enter` | Open in this tab. |
| `Ctrl+Enter` | Open in a background tab. |
| `Alt+Enter` | Open in a new window. |
| `Alt+C` | Copy the URL. |
| `Del` twice | Delete (with undo). |
| `Esc` | Clear the search. |
| `↑` `↓` or `Ctrl+P` `Ctrl+N` | Move the selection. |

The ◐ button in the popup footer or the manager toolbar cycles the theme: auto, dark, light.

<br>

## Manager Page

| Part | What it does |
| :--- | :--- |
| **Views** | All, recently added, duplicates, possibly dead, not readable, not in a folder. |
| **Folders** | Every bookmark folder, with counts. |
| **Edit in place** | Change a bookmark's title, URL or folder. |
| **Bulk bar** | Tick rows to move, delete or re-read them together. |
| **read pages** | Switch off to stop fetching page content. Search then uses titles, URLs and folders only. |
| **re-read all** | Fetch every page again from scratch. |

<br>

## Privacy and Network Use

> [!IMPORTANT]
> Everything stays on your computer in `chrome.storage.local`. Nothing is sent anywhere else.

| Behaviour | Detail |
| :--- | :--- |
| **How pages are read** | A plain `GET` to each bookmarked URL **without your cookies**, so it never sees logged-in content and never acts as you. |
| **Skipped on purpose** | Google searches (the search words are used instead), Gmail, WhatsApp Web, dashboards, logout links, and localhost or private-network addresses. |
| **Offline** | If it looks like you're offline, it stops and retries later instead of marking everything dead. |
| **"Dead"** | The server returned 404/410, or couldn't be reached on two separate tries. |
| **"Not readable"** | Sites that block bots (403/429). These stay searchable by title and URL. |

> [!NOTE]
> The extension asks for access to all sites (`<all_urls>`) only so it can fetch your bookmarked pages. Full details are in the [privacy policy](https://github.swayam.li/bmgrep/privacy.html).

<br>

## Architecture

| File | Responsibility |
| :--- | :--- |
| `background.js` | Service worker: indexer, bookmark sync, page fetching, address-bar search. |
| `search.js` | Ranking engine, snippets and highlighting. |
| `popup.html`, `popup.js` | Quick-search popup. |
| `manage.html`, `manage.js` | Full manager page. |
| `common.js` | Helpers shared by the popup and the manager. |
| `theme.css`, `theme.js` | Shared styles and the theme switch. |
| `manifest.json` | Permissions, popup, `bm` keyword and `Alt+B` shortcut. |

<br>

## Verification & Testing

There is no automated test suite. To check a change by hand:

| | Check |
| :---: | :--- |
| 1 | Reload the extension in `chrome://extensions` and open its **service worker** console for errors. |
| 2 | Press `Alt+B`, search for a word that appears only in a page's text, and confirm it is found. |
| 3 | Type `bm` `Space` in the address bar and confirm suggestions appear. |
| 4 | Open the manager and click through the views, then cycle the theme. |

<br>

## License

MIT, see [LICENSE](LICENSE).

# bmgrep — find any bookmark by what it was about

You don't add anything to it. It reads your browser's bookmarks, keeps up with every
add, edit, move and delete, and reads each bookmarked page in the background. So
`hex editor` finds ImHex even though you saved it as "WerWolv/ImHex".

Works in Chrome, Edge, Brave and other Chromium browsers.

## Install (2 minutes)
1. Unzip this folder somewhere it can stay (don't delete it later).
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the `bmgrep` folder.
5. Pin it from the puzzle-piece menu if you want the icon visible.

The index builds right away. Reading page content takes a few minutes for ~500
bookmarks and keeps going in the background.

## Use
| Where | How |
|---|---|
| Popup | **Alt+B** (change it at `chrome://extensions/shortcuts`) |
| Address bar | type `bm`, press **Space**, then your words |
| Full manager | "manage ↗" in the popup, or the extension's Options |

**Popup keys:** `Enter` open in a new tab · `Shift+Enter` open in this tab · `Ctrl+Enter` open in a background tab ·
`Alt+Enter` open in a new window · `Alt+C` copy the URL · `Del` twice to delete (with undo) · `Esc` clear the search

**Theme:** the ◐ button in the popup footer or manager toolbar cycles auto (follows your OS) · dark · light.

**Filters (mix them with words):** `in:cyber` folder · `site:github.com` domain · `is:dead` broken links

Examples: `speech to text`, `malwre samples` (typos are fine), `in:buy keyboard`,
`site:github.com object storage`, `that thing for selfhosted auth`.

## Manager page
- Sidebar views: all, recently added, **duplicates**, **possibly dead**, not readable, not in a folder; plus every folder.
- Edit title, URL or folder in place. Tick several rows to move, delete or re-read them together.
- Every delete can be undone from the toast right after.
- Switch "read pages" off to stop fetching page content. Search then uses titles, URLs and folders only.

## Privacy and what it does on the network
- Everything stays on your computer (`chrome.storage.local`). Nothing is sent anywhere else.
- To read pages, it makes a plain GET request to each bookmarked URL **without your cookies**,
  so it never sees logged-in content and never acts as you. Pages are re-read every 45 days.
- Skipped on purpose: Google searches (the search words are used instead), Gmail, WhatsApp Web,
  dashboards, logout links, and localhost/private-network addresses.
- If it looks like you're offline, it stops and retries later instead of marking everything dead.
- "Dead" means the server returned 404/410, or couldn't be reached on two separate tries.
  Sites that block bots (403/429) are shown as *not readable*, not dead.

## Files
`background.js` indexer, sync and address-bar search · `search.js` ranking engine ·
`popup.*` quick search · `manage.*` manager · `common.js`, `theme.css`, `theme.js` shared code, styles and theme switch.

## License
MIT, see [LICENSE](LICENSE).

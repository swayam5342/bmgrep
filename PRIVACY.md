# bmgrep Privacy Policy

_Last updated: 20 December 2026. Also published at https://github.swayam.li/bmgrep/privacy.html (keep both copies in sync)._

bmgrep is a browser extension that lets you search your own bookmarks by their title, URL, folder and the text of each bookmarked page. This policy explains what data it handles and where that data goes.

## Summary

bmgrep does not collect, transmit, sell or share any of your data. Everything it stores stays on your computer, inside your browser. There is no server, account, analytics or tracking.

## Data the extension handles

| Data | Why | Where it is kept |
| :--- | :--- | :--- |
| Your bookmarks (title, URL, folder, date added) | To build the search index. | `chrome.storage.local` on your computer. |
| Text read from your bookmarked pages (title, description, headings, body text) | So you can search by what a page is about. | `chrome.storage.local` on your computer. |
| Page status (when it was read, HTTP status, errors) | To flag dead or unreadable links and to decide when to re-read a page. | `chrome.storage.local` on your computer. |
| Your last search query | To restore it the next time you open the popup. | `chrome.storage.session`, which is cleared when the browser closes. |
| Your settings ("read pages" on or off, theme) | To remember your preferences. | `chrome.storage.local` and the extension's own `localStorage` on your computer. |

None of this data is sent to the developer or to any third party.

## Network requests

To read page text, bmgrep sends a plain `GET` request directly from your browser to each URL you have bookmarked. These requests:

- are sent **without your cookies or login sessions**, so the extension never sees logged-in content and never acts on your behalf;
- go only to the websites you bookmarked, which receive the same information as any normal visit without cookies (such as your IP address);
- skip Google searches, Gmail, WhatsApp Web, dashboards, logout links, and localhost or private-network addresses.

You can turn this off at any time with the "read pages" switch on the extension's manager page. Search then uses only titles, URLs and folders.

Favicons are loaded from the browser's own favicon cache, not from the internet.

## Permissions

| Permission | Used for |
| :--- | :--- |
| `bookmarks` | Reading your bookmarks to search them, and editing, moving or deleting them when you ask. |
| `storage`, `unlimitedStorage` | Keeping the search index on your computer. |
| `alarms` | Scheduling background page reading and the 45-day refresh. |
| `favicon` | Showing site icons next to results. |
| Access to all sites | Fetching the pages you bookmarked, as described above. |

## Removing your data

Uninstalling the extension deletes everything it stored. Your bookmarks themselves belong to your browser and are not affected.

## Changes

If this policy changes, the new version will be published at this address with a new "Last updated" date.

## Contact

Questions or concerns: open an issue at https://github.com/swayam5342/bmgrep/issues

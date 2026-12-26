---
"rtk-query-devtools": minor
---

Search by what an entry holds, not only by its key, and open details inline
under their row.

The Queries and Mutations search has a Key / Data / All scope toggle, matching
TanStack Query devtools. Data searches a query's data and error, or a
mutation's arguments, data and error, by key or value. It is a literal,
case-insensitive substring in fuzzy mode (acronym matching over whole payloads
matched nearly everything) and a per-value test in regex mode. The index is
cached per object, and RTK Query's Immer-produced state keeps an object's
identity until it changes, so typing never re-walks unchanged data.

The detail now has its own search box, which filters the explorer to the
matching paths, opens them, and highlights each match. Esc clears it. It
starts from the list's search when that one is searching data.

Details open beneath the selected row in Queries, Mutations and Timeline,
instead of in a side panel; clicking the row again closes them. This removes
the resizable side panel and its divider, and the close button that panel had.
The full cache key moves into the query detail's meta rows, and the actions sit
in its top-right corner.

Smaller changes:

- The Online, Focused and Reset buttons, and the Timeline's Pause and Clear,
  are icon-only, with the label kept as their tooltip and accessible name.
- Invalidate buttons use the amber of the other state-changing controls.
- The API and sort dropdowns use the panel's own chevron instead of the
  platform's arrow, and the Asc/Desc arrow moves after its label to match.
- The list search no longer stretches across wide panels, and has an
  accessible name.
- The timestamp column no longer wraps in 12-hour locales.
- The polling indicator sits after the cache key, and the subscriber count is
  a fixed-width column, so neither pushes a row's columns out of line.

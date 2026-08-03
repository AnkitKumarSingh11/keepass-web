# Contribution Guide

## Working Rules

- Keep the app local-first. Database content must not leave the browser.
- Prefer changes that preserve offline support and existing browser file-handling behavior.
- Avoid introducing new console warnings; Next dev overlays can make the UI look broken.
- Keep UI updates aligned with the current dark, glassmorphic design.

## Recommended Workflow

1. Make a focused change.
2. Run `npm run lint` on the touched files or the full project if the change is broad.
3. Test browser behavior in Chrome, especially file picker, save, unlock, and dropdown flows.
4. Confirm any new database or export path stays local.

## Code Areas To Know

- `src/app/page.tsx` controls the main screen switch and theme setup.
- `src/context/KeePassContext.tsx` owns database state, offline cache, and save/open logic.
- `src/components/UploadScreen.tsx` handles import, create, and local save flows.
- `src/components/Dashboard.tsx` handles database switching, browsing, and export actions.
- `src/lib/db-cache.ts` stores imported database buffers in IndexedDB.
- `public/sw.js` enables offline app-shell caching.

## Validation Checklist

- `npm run lint`
- Open the app in Chrome and verify import, create, unlock, selector switching, and export paths.
- Confirm there are no new Next.js dev overlay warnings.
- Confirm the app still works offline after a reload.

## Pull Request Notes

- Summarize any browser-specific behavior you changed.
- Note whether the File System Access API is required or if the code falls back cleanly.
- Mention any data persistence or offline caching changes explicitly.
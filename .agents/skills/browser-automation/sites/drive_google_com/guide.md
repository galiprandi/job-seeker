---
name: google-drive
description: Download files from Google Drive with agent-browser using Chrome-managed downloads. Covers binary files in Drive preview and export/download actions for Google Docs, Sheets, and Slides. Use when saving Drive files locally. Part of the browser-automation skill.
verified: 2026-12-02
domains:
  - drive.google.com
---

# Google Drive Downloads

Task-scoped guide for downloading files. Canonical path: use Drive's real download/export control and the wrapper's managed `download` command. Do not use `fetch()`, `/uc?export=download`, base64, or ad-hoc synthetic links.

## Binary files in Drive preview

Use for PDFs, images, ZIPs, DOCX, XLSX, and other uploaded binary files.

1. Open the file preview in Drive.
2. Take a fresh interactive snapshot and locate **"Descargar"** / **"Download"** in the preview toolbar.
3. Download with the wrapper:

```bash
node .agents/skills/browser-automation/scripts/browser.js download "@eN" "<filename>"
```

A bare filename is saved as `<repo>/downloads/<filename>`. Use the file only after the command exits successfully; the wrapper verifies that it exists and is non-empty.

## Google Docs, Sheets, and Slides

Native Google Editor files are exported, not downloaded as binary Drive files.

1. Open the file in its editor.
2. Open **Archivo** / **File** → **Descargar** / **Download**.
3. Choose the required format.
4. When the format item is visible, take a fresh interactive snapshot and download that item with the same managed command:

```bash
node .agents/skills/browser-automation/scripts/browser.js download "@eN" "<filename>"
```

## Failure rule

If the download control is absent or the command fails, stop and report the exact error. Do not fall back to `fetch()`, direct export URLs, base64, or synthetic links.

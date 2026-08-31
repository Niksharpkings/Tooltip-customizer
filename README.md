# Tooltip-customizer

A VS Code extension tooltip/hinter/hover-over that can be customized on the fly.

## What it does

- Adds a hover provider for symbols/words in files.
- Shows a custom note/definition for the hovered symbol when available.
- Lets you add or edit the note directly from the hover link (`Add/Edit note`).
- Stores notes in workspace state, so they persist in that workspace.

## Usage

1. Hover any symbol/word in an editor.
2. Click **Add/Edit note** in the hover tooltip.
3. Enter a definition, note, or classification text.
4. Hover the same symbol again to see your custom note.

You can also run the command palette action:

- `Tooltip Customizer: Add/Edit Hover Note`

## Development

```bash
npm install
npm run compile
```

# Tooltip-customizer

A VS Code extension tooltip/hinter/hover-over that can be customized on the fly. Easy way to leave a custom note on every time you hover over a word.
Todo: Side menu history (with edits), leave a note on context menu (intellisence), and local and global hover notes

![1788160915145.png](./1788160915145.png)
 ![1788160980024.png](./1788160980024.png)

 ![1788161233553.png](./1788161233553.png)

 ![1788161267012.png](./1788161267012.png)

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

## Todo's:

1. Side menu history (with edits),
2. Leave a note on context menu (intellisence),
3. Local and global hover notes

## Development

```bash
npm install
npm run compile
```

## Requirements

None

## Extension Settings

* `Tooltipcustomizer.editHoverNote`: "enable" or "disable"
*  ![1788163662976.png](./1788163662976.png)
* Keybind Ctrl+Alt+N
* ![1788162165366.png](./1788162165366.png)

## Known Issues

Calling out known issues can help limit users opening duplicate issues against your extension.

## Release Notes

Users appreciate release notes as you update your extension.

### v0.0.1

Initial release of extension

### v0.0.2

Fixed issue #.

### v0.0.3

Made it work,

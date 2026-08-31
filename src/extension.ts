import * as vscode from "vscode";

const NOTE_STORAGE_KEY = "tooltipCustomizer.notes";

type NoteStore = Record<string, string>;

export function activate(context: vscode.ExtensionContext): void {
  const hoverProvider = vscode.languages.registerHoverProvider({ scheme: "file" }, {
    provideHover(document, position) {
      const range = document.getWordRangeAtPosition(position);
      if (!range) {
        return undefined;
      }

      const symbol = document.getText(range);
      const noteKey = buildNoteKey(symbol, document.languageId);
      const note = getNotes(context)[noteKey];

      const content = new vscode.MarkdownString();
      content.appendMarkdown(`**${symbol}**\n\n`);
      content.appendMarkdown(note ? `$(note) ${escapeMarkdown(note)}\n\n` : "_No custom note yet._\n\n");
      const args = encodeURIComponent(JSON.stringify([symbol, document.languageId]));
      content.appendMarkdown(`[Add/Edit note](command:tooltipCustomizer.editHoverNote?${args})`);
      content.isTrusted = true;

      return new vscode.Hover(content, range);
    }
  });

  const editCommand = vscode.commands.registerCommand("tooltipCustomizer.editHoverNote", async (symbol?: string, languageId?: string) => {
    const fallback = getSymbolFromEditor(vscode.window.activeTextEditor);
    const targetSymbol = symbol ?? fallback?.symbol;
    const targetLanguage = languageId ?? fallback?.languageId;

    if (!targetSymbol || !targetLanguage) {
      vscode.window.showInformationMessage("Tooltip Customizer: place cursor on a symbol or trigger from hover.");
      return;
    }

    const notes = getNotes(context);
    const key = buildNoteKey(targetSymbol, targetLanguage);
    const existing = notes[key] ?? "";

    const value = await vscode.window.showInputBox({
      title: `Tooltip note for "${targetSymbol}" (${targetLanguage})`,
      value: existing,
      placeHolder: "Type a note/definition. Leave empty to remove."
    });

    if (value === undefined) {
      return;
    }

    const trimmed = value.trim();
    if (!trimmed) {
      delete notes[key];
      await context.workspaceState.update(NOTE_STORAGE_KEY, notes);
      vscode.window.showInformationMessage(`Tooltip note removed for "${targetSymbol}".`);
      return;
    }

    notes[key] = trimmed;
    await context.workspaceState.update(NOTE_STORAGE_KEY, notes);
    vscode.window.showInformationMessage(`Tooltip note saved for "${targetSymbol}".`);
  });

  context.subscriptions.push(hoverProvider, editCommand);
}

export function deactivate(): void {
  // No cleanup required.
}

function getNotes(context: vscode.ExtensionContext): NoteStore {
  return context.workspaceState.get<NoteStore>(NOTE_STORAGE_KEY, {});
}

function buildNoteKey(symbol: string, languageId: string): string {
  return `${languageId}:${symbol}`;
}

function getSymbolFromEditor(editor?: vscode.TextEditor): { symbol: string; languageId: string } | undefined {
  if (!editor) {
    return undefined;
  }

  const range = editor.document.getWordRangeAtPosition(editor.selection.active);
  if (!range) {
    return undefined;
  }

  return {
    symbol: editor.document.getText(range),
    languageId: editor.document.languageId
  };
}

function escapeMarkdown(input: string): string {
  return input.replace(/[\\`*_{}[\]()#+\-.!]/g, "\\$&");
}

// Author: Nikita "Nik" Sharpio
// Description: VS Code extension for customizing tooltips with notes.
// Version: 0.0.3
// License: Apache 2.0 (https://opensource.org/licenses/Apache-2.0), MIT (https://opensource.org/licenses/Apache-2.0, https://opensource.org/licenses/MIT)
// Repository: https://github.com/Niksharpkings/Tooltip-customizer
// Keywords: VS Code, tooltip, notes, customization, hover
// Homepage: Niksharkings (https://niksharkings.github.io)

import * as vscode from 'vscode'; // Import the VS Code API

const LOCAL_NOTES_KEY = 'tooltipCustomizer.localNotes';         // Key for storing local notes in workspace state
const WORKSPACE_NOTES_KEY = 'tooltipCustomizer.workspaceNotes'; // Key for storing workspace notes in workspace state
const GLOBAL_NOTES_KEY = 'tooltipCustomizer.globalNotes';       // Key for storing global notes in global state
const USER_NOTES_SETTING = 'tooltipCustomizer.userNotes';       // Key for storing user notes in user settings
const COMMAND_ID = 'tooltipCustomizer.editHoverNote';           // Command ID for editing hover notes
const ADD_NOTE_COMMAND_ID = 'tooltipCustomizer.addNote';        // Command ID for adding a note
const EDIT_NOTE_COMMAND_ID = 'tooltipCustomizer.editNote';      // Command ID for editing a note
const DELETE_NOTE_COMMAND_ID = 'tooltipCustomizer.deleteNote';  // Command ID for deleting a note
const CLEAR_NOTES_COMMAND_ID = 'tooltipCustomizer.clearHoverNotes'; // Command ID for clearing all hover notes

type Notes = Record<string, string[]>;                                  // Represents a collection of notes, keyed by target symbols.
type NoteScope = 'local' | 'workspace' | 'user' | 'global';             // Represents the scope of a note.
type NoteTarget = { symbol: string; localKey?: string };                // Represents the target of a note, including an optional local key.
type NoteReference = { scope: NoteScope; key: string; index: number };  // Represents a reference to a specific note within a scope.

let notesTreeDataProvider: NotesTreeDataProvider | undefined;           // The tree data provider for displaying notes in the VS Code sidebar.

class NotesTreeDataProvider implements vscode.TreeDataProvider<vscode.TreeItem>, vscode.Disposable { // Provides the data for the notes tree view and handles its disposal.
    private readonly onDidChangeTreeDataEmitter = new vscode.EventEmitter<void>();                   // Event emitter for notifying changes in the tree data.
    readonly onDidChangeTreeData = this.onDidChangeTreeDataEmitter.event;                            // Event for notifying changes in the tree data.

    constructor(private readonly getNotes: (scope: NoteScope) => Notes) {} // Initializes the data provider with a function to retrieve notes for a given scope.

    refresh(): void {                           // Refreshes the tree view by firing the change event.
        this.onDidChangeTreeDataEmitter.fire(); // fire the event to notify that the tree data has changed.
    }

    dispose(): void {                              // Disposes of the tree data provider and its resources.
        this.onDidChangeTreeDataEmitter.dispose(); // Dispose of the event emitter to release resources.
    }

    getTreeItem(item: vscode.TreeItem): vscode.TreeItem { // Returns the tree item for the given item.
        return item;                                      // Return the tree item as-is.
    }

    getChildren(scopeItem?: vscode.TreeItem): vscode.TreeItem[] { // Returns the child tree items for the given scope item, or top-level scopes if no item is provided.
        if (!scopeItem) { // If no scope item is provided, return the top-level scope items.
            const scopes: NoteScope[] = ['local', 'workspace', 'user', 'global']; // Define the top-level scopes.
            return scopes.map((scope) => { // Create a tree item for each top-level scope.
                const item = new vscode.TreeItem(scopeLabel(scope), vscode.TreeItemCollapsibleState.Expanded); // Create a tree item for the scope with an expanded state.
                item.id = scope; // Set the ID of the tree item to the scope.
                item.contextValue = 'tooltipCustomizer.scope'; // Set the context value to identify this item as a scope.
                return item; // Return the tree item for the scope.
            });
        }

        const scope = scopeItem.id as NoteScope; // Get the scope from the ID of the scope item.
        return Object.entries(this.getNotes(scope)).flatMap(([target, notes]) => // For each target and its associated notes in the scope, create tree items for the notes.
            notes.map((note, index) => {
                const item = new vscode.TreeItem(
                    `${displayTarget(scope, target)}: ${note}`,
                    vscode.TreeItemCollapsibleState.None
                );
                item.id = `${scope}:${target}:${index}`;
                item.tooltip = note;
                item.contextValue = 'tooltipCustomizer.note';
                item.command = {
                    command: EDIT_NOTE_COMMAND_ID,
                    title: 'Edit Note',
                    arguments: [{ scope, key: target, index } satisfies NoteReference]
                };
                return item;
            })
        );
    }
}

export function activate(context: vscode.ExtensionContext): void {
    const notesByScope: Record<NoteScope, Notes> = {
        local: context.workspaceState.get<Notes>(LOCAL_NOTES_KEY, {}),
        workspace: context.workspaceState.get<Notes>(WORKSPACE_NOTES_KEY, {}),
        user: getUserNotes(),
        global: context.globalState.get<Notes>(GLOBAL_NOTES_KEY, {})
    };
    const treeDataProvider = new NotesTreeDataProvider((scope) => notesByScope[scope]);
    notesTreeDataProvider = treeDataProvider;

    context.subscriptions.push(
        treeDataProvider,
        vscode.window.registerTreeDataProvider('tooltipCustomizer.notes', treeDataProvider),
        vscode.commands.registerCommand(ADD_NOTE_COMMAND_ID, async (scopeOrItem?: NoteScope | vscode.TreeItem) => {
            const scope = typeof scopeOrItem === 'string' ? scopeOrItem : scopeOrItem?.id as NoteScope | undefined;
            const selectedScope = scope ?? await selectScope(false);
            if (!selectedScope) {
                return;
            }

            const symbol = await vscode.window.showInputBox({
                prompt: 'Word to annotate',
                placeHolder: 'Enter the word that this note applies to',
                validateInput: (value) => value.trim() ? undefined : 'A word cannot be empty.'
            });
            const note = await promptForNote('Add a note');
            if (!symbol || !note) {
                return;
            }

            await addNote(context, notesByScope, selectedScope, symbol.trim(), note);
            treeDataProvider.refresh();
        }),
        vscode.commands.registerCommand(EDIT_NOTE_COMMAND_ID, async (input?: NoteReference | vscode.TreeItem) => {
            const reference = resolveNoteReference(input);
            if (!reference) {
                vscode.window.showInformationMessage('Select a note in the Tooltip Notes view or a hover tooltip to edit it.');
                return;
            }

            const note = notesByScope[reference.scope][reference.key]?.[reference.index];
            if (note === undefined) {
                return;
            }

            const updatedNote = await promptForNote('Edit note', note);
            if (!updatedNote) {
                return;
            }

            notesByScope[reference.scope][reference.key][reference.index] = updatedNote;
            await persistNotes(context, reference.scope, notesByScope[reference.scope]);
            treeDataProvider.refresh();
        }),
        vscode.commands.registerCommand(DELETE_NOTE_COMMAND_ID, async (input?: NoteReference | vscode.TreeItem) => {
            const reference = resolveNoteReference(input);
            if (!reference) {
                vscode.window.showInformationMessage('Select a note in the Tooltip Notes view or a hover tooltip to delete it.');
                return;
            }

            const notes = notesByScope[reference.scope][reference.key];
            if (!notes?.[reference.index]) {
                return;
            }

            const choice = await vscode.window.showWarningMessage('Delete this note?', { modal: true }, 'Delete');
            if (choice !== 'Delete') {
                return;
            }

            notes.splice(reference.index, 1);
            if (!notes.length) {
                delete notesByScope[reference.scope][reference.key];
            }
            await persistNotes(context, reference.scope, notesByScope[reference.scope]);
            treeDataProvider.refresh();
        }),
        vscode.commands.registerCommand(CLEAR_NOTES_COMMAND_ID, async () => {
            const scopes: NoteScope[] = ['local', 'workspace', 'user', 'global'];
            const hasNotes = scopes.some((scope) => Object.keys(notesByScope[scope]).length > 0);
            if (!hasNotes) {
                vscode.window.showInformationMessage('There are no hover notes to clear.');
                return;
            }

            const choice = await vscode.window.showWarningMessage(
                'Clear all hover notes across every scope (local, workspace, user, and global)? This cannot be undone.',
                { modal: true },
                'Clear All'
            );
            if (choice !== 'Clear All') {
                return;
            }

            for (const scope of scopes) {
                notesByScope[scope] = {};
                await persistNotes(context, scope, notesByScope[scope]);
            }

            treeDataProvider.refresh();
            vscode.window.showInformationMessage('All hover notes have been cleared.');
        }),
        vscode.commands.registerCommand(
            COMMAND_ID,
            async (resourceOrSymbol?: vscode.Uri | string, range?: vscode.Range) => {
                const target = getTarget(resourceOrSymbol, range);
                if (!target) {
                    vscode.window.showInformationMessage('Right-click a word before adding a note.');
                    return;
                }

                const scope = await selectScope(target.localKey !== undefined);
                if (!scope) {
                    return;
                }

                const key = scope === 'local' ? target.localKey : target.symbol;
                if (!key) {
                    vscode.window.showInformationMessage('Local notes require an open editor position.');
                    return;
                }

                const note = await promptForNote(`Add a ${scopeLabel(scope).toLowerCase()} note for "${target.symbol}"`);
                if (!note) {
                    return;
                }

                await addNote(context, notesByScope, scope, key, note);
                treeDataProvider.refresh();
                vscode.window.showInformationMessage(`Note added for "${target.symbol}" in ${scopeLabel(scope)}.`);
            }
        ),
        vscode.languages.registerHoverProvider(
            [{ scheme: 'file' }, { scheme: 'untitled' }, { scheme: 'vscode-remote' }],
            {
                provideHover(document, position) {
                    const range = document.getWordRangeAtPosition(position);
                    if (!range) {
                        return undefined;
                    }

                    const symbol = document.getText(range);
                    const notes = getNotesForTarget(notesByScope, symbol, createLocalKey(document.uri, range));
                    const commandArgument = encodeURIComponent(JSON.stringify(symbol));
                    const markdown = new vscode.MarkdownString();
                    markdown.isTrusted = { enabledCommands: [COMMAND_ID, EDIT_NOTE_COMMAND_ID, DELETE_NOTE_COMMAND_ID] };
                    markdown.appendMarkdown(`**${escapeMarkdown(symbol)}**\n\n`);

                    if (notes.length) {
                        markdown.appendMarkdown(createNoteLinks(notes));
                    }

                    markdown.appendMarkdown(`[Add note](command:${COMMAND_ID}?${commandArgument})`);
                    return new vscode.Hover(markdown, range);
                }
            }
        )
    );
}

// Note tree items bind their NoteReference as a `command.arguments` entry so that clicking the
// item's label opens the editor. VS Code's `view/item/context` menu (used for the inline
// edit/delete icons) instead invokes the command with the raw TreeItem, so we accept either shape
// and recover the reference from the item's bound command when necessary.
function resolveNoteReference(input?: NoteReference | vscode.TreeItem): NoteReference | undefined {
    if (!input) {
        return undefined;
    }
    if (isNoteReference(input)) {
        return input;
    }

    const boundArgument = (input as vscode.TreeItem).command?.arguments?.[0];
    return isNoteReference(boundArgument) ? boundArgument : undefined;
}

function isNoteReference(value: unknown): value is NoteReference {
    return typeof value === 'object' && value !== null && 'scope' in value && 'key' in value && 'index' in value;
}

function getTarget(resourceOrSymbol?: vscode.Uri | string, range?: vscode.Range): NoteTarget | undefined {
    if (typeof resourceOrSymbol === 'string') {
        return { symbol: resourceOrSymbol };
    }

    const editor = vscode.window.activeTextEditor;
    const document = resourceOrSymbol && range
        ? vscode.workspace.textDocuments.find((candidate) => candidate.uri.toString() === resourceOrSymbol.toString())
        : editor?.document;
    const position = range?.start ?? editor?.selection.active;
    if (!document || !position) {
        return undefined;
    }

    const wordRange = document.getWordRangeAtPosition(position);
    return wordRange
        ? { symbol: document.getText(wordRange), localKey: createLocalKey(document.uri, wordRange) }
        : undefined;
}

function getNotesForTarget(notesByScope: Record<NoteScope, Notes>, symbol: string, localKey: string): Array<{ note: string; reference: NoteReference }> {
    const targets: Array<{ scope: NoteScope; key: string }> = [
        { scope: 'local', key: localKey },
        { scope: 'workspace', key: symbol },
        { scope: 'user', key: symbol },
        { scope: 'global', key: symbol }
    ];
    return targets.flatMap(({ scope, key }) =>
        (notesByScope[scope][key] ?? []).map((note, index) => ({ note, reference: { scope, key, index } }))
    );
}

function createNoteLinks(notes: Array<{ note: string; reference: NoteReference }>): string {
    return notes.map(({ note, reference }) => {
        const argument = encodeURIComponent(JSON.stringify(reference));
        const editLink = `[Edit](command:${EDIT_NOTE_COMMAND_ID}?${argument})`;
        const deleteLink = `[Delete](command:${DELETE_NOTE_COMMAND_ID}?${argument})`;
        const scope = scopeLabel(reference.scope);
        return `- ${escapeMarkdown(note)} (${editLink} / ${deleteLink}) - [${scope}]`;
    }).join('\n') + '\n\n';
}

async function promptForNote(prompt: string, value?: string): Promise<string | undefined> {
    const note = await vscode.window.showInputBox({
        prompt,
        value,
        placeHolder: 'Enter a definition, note, or classification',
        validateInput: (input) => input.trim() ? undefined : 'A note cannot be empty.'
    });
    return note?.trim() || undefined;
}

async function addNote(
    context: vscode.ExtensionContext,
    notesByScope: Record<NoteScope, Notes>,
    scope: NoteScope,
    key: string,
    note: string
): Promise<void> {
    notesByScope[scope][key] ??= [];
    notesByScope[scope][key].push(note);
    await persistNotes(context, scope, notesByScope[scope]);
}

async function selectScope(canCreateLocalNote: boolean): Promise<NoteScope | undefined> {
    const choices: Array<vscode.QuickPickItem & { scope: NoteScope }> = [
        { label: 'This word only', description: 'Local', detail: 'Only at this location in this workspace', scope: 'local' },
        { label: 'All matching words here', description: 'Workspace', detail: 'Every matching word in this workspace', scope: 'workspace' },
        { label: 'All matching words for me', description: 'User', detail: 'Saved in your VS Code user settings', scope: 'user' },
        { label: 'All matching words everywhere', description: 'Global', detail: 'Saved in this extension profile', scope: 'global' }
    ];
    const selected = await vscode.window.showQuickPick(
        canCreateLocalNote ? choices : choices.filter((choice) => choice.scope !== 'local'),
        { placeHolder: 'Where should this note apply?' }
    );
    return selected?.scope;
}

function getUserNotes(): Notes {
    return vscode.workspace.getConfiguration().get<Notes>(USER_NOTES_SETTING, {});
}

async function persistNotes(context: vscode.ExtensionContext, scope: NoteScope, notes: Notes): Promise<void> {
    if (scope === 'local') {
        await context.workspaceState.update(LOCAL_NOTES_KEY, notes);
    } else if (scope === 'workspace') {
        await context.workspaceState.update(WORKSPACE_NOTES_KEY, notes);
    } else if (scope === 'user') {
        await vscode.workspace.getConfiguration().update(USER_NOTES_SETTING, notes, vscode.ConfigurationTarget.Global);
    } else {
        await context.globalState.update(GLOBAL_NOTES_KEY, notes);
    }
}

function createLocalKey(uri: vscode.Uri, range: vscode.Range): string {
    return `${uri.toString()}:${range.start.line}:${range.start.character}:${range.end.line}:${range.end.character}`;
}

function scopeLabel(scope: NoteScope): string {
    return scope.charAt(0).toUpperCase() + scope.slice(1);
}

function displayTarget(scope: NoteScope, target: string): string {
    if (scope !== 'local') {
        return target;
    }

    const [uri, line] = target.split(':');
    const fileName = uri.split('/').pop();
    return fileName && line ? `${fileName}:${line}` : target;
}

function escapeMarkdown(value: string): string {
    return value.replace(/[\\`*_{}[\]()#+\-.!]/g, String.raw`\$&`);
}

export function deactivate(): void {
    notesTreeDataProvider?.dispose();
    notesTreeDataProvider = undefined;
}

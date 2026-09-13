// Author: Nikita "Nik" Sharpio
// Description: VS Code extension for customizing tooltips with notes.
// Version: 0.1.1
// License: Apache 2.0 (https://opensource.org/licenses/Apache-2.0), MIT (https://opensource.org/licenses/Apache-2.0, https://opensource.org/licenses/MIT)
// Repository: https://github.com/Niksharpkings/Tooltip-customizer
// Keywords: VS Code, tooltip, notes, customization, hover
// Homepage: Niksharkings (https://niksharkings.github.io)

// VS Code APIs used by the extension.
import * as vscode from 'vscode'; // Import the VS Code API.

// Persistent storage keys are grouped by note scope.
// Define persistent storage keys by note scope.
const KEYS = {
    local: 'tooltipCustomizer.localNotes', // local notes specific to the current workspace location
    workspace: 'tooltipCustomizer.workspaceNotes', // notes shared across the entire workspace
    global: 'tooltipCustomizer.globalNotes', // notes shared across all workspaces and projects
    user: 'tooltipCustomizer.userNotes' // notes specific to the current user
} as const; // End the KEYS definition.

// Command identifiers used by menus, hovers, and the tree view.
// Define command identifiers used by the extension.
const COMMANDS = {
    hover: 'tooltipCustomizer.editHoverNote', // Command for editing hover notes
    add: 'tooltipCustomizer.addNote', // Command for adding a new note
    edit: 'tooltipCustomizer.editNote', // Command for editing an existing note
    delete: 'tooltipCustomizer.deleteNote', // Command for deleting a note
    clear: 'tooltipCustomizer.clearHoverNotes', // Command for clearing hover notes
    refresh: 'tooltipCustomizer.refreshNotes' // Declare the refresh parameter.
} as const; // End the COMMANDS definition.

// Keep scope ordering consistent in the sidebar and clear-all command.
const SCOPES: NoteScope[] = ['local', 'workspace', 'user', 'global']; // Define the sidebar and clearing scope order.
// Display metadata explains where each scope applies without changing storage keys.
// Define user-facing metadata for each note scope.
const SCOPE_INFO: Record<NoteScope, { label: string; description: string; detail: string }> = {
// Describe the local note scope.
    local: {
// Configure the user-facing label for the local note scope.
        label: 'Workspace Local',
// Configure the description for the local note scope.
        description: 'Current location',
        detail: 'Only at this location in this workspace' // Configure the detail for the local note scope.
 // End the local scope metadata.
    },
// Describe the workspace note scope.
    workspace: {
// Configure the user-facing label for the workspace note scope.
        label: 'Workspace Global',
// Configure the description for the workspace note scope.
        description: 'Current workspace',
        detail: 'Every matching word in this workspace' // Configure the detail for the workspace note scope.
 // End the workspace scope metadata.
    },
// Describe the user note scope.
    user: {
// Configure the user-facing label for the user note scope.
        label: 'User',
// Configure the description for the user note scope.
        description: 'Every workspace',
        detail: 'Saved in your VS Code user settings' // Configure the detail for the user note scope.
 // End the user scope metadata.
    },
// Describe the global note scope.
    global: {
// Configure the user-facing label for the global note scope.
        label: 'Global',
// Configure the description for the global note scope.
        description: 'Extension profile',
        detail: 'Saved in this extension profile' // Configure the detail for the global note scope.
    } // End the global scope metadata.
}; // End the SCOPE_INFO definition.
// Limit hover registration to supported document schemes.
// Define document schemes eligible for hover notes.
const DOCUMENT_SELECTORS: vscode.DocumentSelector = [
// Select file-backed documents.
    { scheme: 'file' },
// Select unsaved documents.
    { scheme: 'untitled' },
    { scheme: 'vscode-remote' } // Include remote document scheme.
]; // Finish the document selector list.
// Only these commands may be invoked from trusted hover markdown.
const TRUSTED_COMMANDS = [COMMANDS.hover, COMMANDS.edit, COMMANDS.delete]; // Whitelist commands allowed in hover markdown.

type Notes = Record<string, string[]>; // Define the Notes type.
type NoteScope = keyof typeof KEYS; // Define the NoteScope type.
type NoteTarget = { symbol: string; localKey?: string }; // Define the NoteTarget type.
type NoteReference = { scope: NoteScope; key: string; index: number }; // Define the NoteReference type.
type NoteEntry = { note: string; reference: NoteReference }; // Define the NoteEntry type.
type NoteCommandInput = NoteReference | vscode.TreeItem | string; // Define the NoteCommandInput type.
type TreeScopeInput = NoteScope | vscode.TreeItem; // Define the TreeScopeInput type.

// Custom tree item preserving reference metadata for context commands.
// Define the NoteTreeItem class.
class NoteTreeItem extends vscode.TreeItem {
// Declare the tree-item constructor.
    constructor(
// Declare the tree-item label.
        label: string,
// Declare the reference parameter.
        public readonly reference: NoteReference,
// Declare the note parameter.
        note: string,
        location?: LocalLocation // Accept an optional source location.
 // Finish the constructor parameters.
    ) {
        super(label, vscode.TreeItemCollapsibleState.None); // Initialize the base tree item.
        // JSON-encoded ID guarantees that reference is always parseable.
        this.id = JSON.stringify(reference); // Encode the note reference as the tree-item ID.
        this.contextValue = 'tooltipCustomizer.note'; // Mark the tree item for note commands.
        this.description = SCOPE_INFO[reference.scope].description; // Show the note scope description.
        this.tooltip = createTreeTooltip(reference.scope, reference.key, note, location); // Build the note tooltip content.
// Handle the case where a source location is available.
        if (location) {
            // Clicking a local note opens the exact source file and range.
            this.resourceUri = location.uri; // Attach the source document URI.
// Configure the source-file opening command.
            this.command = {
// Configure the source-file command identifier.
                command: 'vscode.open',
// Configure the source-file command title.
                title: 'Open Source File',
                arguments: [location.uri, { selection: location.range }] // Configure the source-file command arguments.
            }; // End the source-file command object.
// End the conditional branch.
        } else {
            // Non-local notes have no single source file, so clicking edits them.
// Configure the note-edit command.
            this.command = {
// Configure the note-edit command identifier.
                command: COMMANDS.edit,
// Configure the note-edit command title.
                title: 'Edit Note',
                arguments: [reference] // Configure the note-edit command arguments.
            }; // End the object literal.
        } // End the local-note location branch.
    } // End the NoteTreeItem constructor.
} // End the NoteTreeItem class.

// Define the NotesTreeDataProvider class.
class NotesTreeDataProvider implements vscode.TreeDataProvider<vscode.TreeItem> {
    private readonly changeEmitter = new vscode.EventEmitter<vscode.TreeItem | undefined | void>(); // Create the tree change emitter.
    readonly onDidChangeTreeData = this.changeEmitter.event; // Expose the tree change event.

    constructor(private notesByScope: Record<NoteScope, Notes>) {} // Declare the notes provider constructor.

// Declare the refresh method.
    refresh(updatedNotes?: Record<NoteScope, Notes>): void {
// Handle the case where updated note data is provided.
        if (updatedNotes) {
            this.notesByScope = updatedNotes; // Replace the provider note data.
        } // End the conditional branch.
        this.changeEmitter.fire(); // Notify listeners that the tree changed.
    } // End the refresh method.

// Declare the dispose method.
    dispose(): void {
        this.changeEmitter.dispose(); // Dispose the tree change emitter.
    } // End the dispose method.

// Declare the getTreeItem method.
    getTreeItem(item: vscode.TreeItem): vscode.TreeItem {
        return item; // Return the created tree item.
    } // End the getTreeItem method.

// Declare the getChildren method.
    getChildren(scopeItem?: vscode.TreeItem): vscode.TreeItem[] {
// Handle the case where no scope item is provided.
        if (!scopeItem) {
            // Always show all scopes, including empty user and workspace scopes.
// Return all top-level scope items.
            return SCOPES.map((scope) => {
                const count = Object.values(this.notesByScope[scope] ?? {}).reduce((acc, arr) => acc + arr.length, 0); // Count notes in the current scope.
// Create a tree item for the current scope.
                const item = new vscode.TreeItem(
// Configure the scope tree-item label.
                    SCOPE_INFO[scope].label,
                    count > 0 ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed // Expand scopes that contain notes.
                ); // Finish the tree-item constructor.
                item.id = scope; // Identify the scope tree item.
                item.contextValue = 'tooltipCustomizer.scope'; // Mark the item for scope commands.
                item.description = `${count} note${count === 1 ? '' : 's'}`; // Display the scope note count.
                return item; // Return the created tree item.
            }); // Finish mapping scope notes to tree items.
        } // End the conditional branch.

        const scope = scopeItem.id as NoteScope; // Read the selected scope identifier.
// Handle the case where the selected scope identifier is invalid.
        if (!isNoteScope(scope)) {
            return []; // Return no children for this tree item.
        } // End the conditional branch.

        const scopeNotes = this.notesByScope[scope] ?? {}; // Read notes for the selected scope.
// Return no children when the scope is invalid.
        return Object.entries(scopeNotes).flatMap(([target, notes]) =>
 // Map each stored note to a tree item.
            notes.map((note, index) => {
                // Local keys retain the source URI and range for quick navigation.
                const location = scope === 'local' ? parseLocalKey(target) : undefined; // Resolve the local note location when applicable.
                const reference: NoteReference = { scope, key: target, index }; // Build the tree-item note reference.
// Return the note tree items for the selected scope.
                return new NoteTreeItem(
// Set the note tree-item label.
                    `${displayTarget(scope, target)}: ${note}`,
// Pass the note reference.
                    reference,
// Pass the note text.
                    note,
                    location // Pass the source location.
                ); // Finish the note tree-item constructor.
            }) // End the note tree-item callback.
        ); // Finish mapping note entries.
    } // End the getChildren method.
} // End the NotesTreeDataProvider class.

// Define the activate helper.
export function activate(context: vscode.ExtensionContext): void {
    // Load all scopes before registering the tree so the sidebar is immediately populated.
    const notesByScope = loadNotes(context); // Load persisted notes for every scope.
    const tree = new NotesTreeDataProvider(notesByScope); // Create the notes tree provider.

// Register disposables with the extension context.
    context.subscriptions.push(
// Register the tree provider for disposal.
        tree,
// Register the notes tree provider.
        vscode.window.registerTreeDataProvider('tooltipCustomizer.notes', tree),
// Register command disposables.
        registerCommands(context, notesByScope, tree),
// Register the hover provider.
        vscode.languages.registerHoverProvider(DOCUMENT_SELECTORS, createHoverProvider(notesByScope)),
// Watch for configuration changes.
        vscode.workspace.onDidChangeConfiguration((event) => {
            // Keep user notes in sync if settings are updated externally.
// Handle the case where user-note configuration changed.
            if (event.affectsConfiguration('tooltipCustomizer.userNotes')) {
                const userConfig = vscode.workspace.getConfiguration('tooltipCustomizer').get<unknown>('userNotes'); // Read configured user-scope notes.
                notesByScope.user = cloneNotes(userConfig); // Refresh user notes from configuration.
                tree.refresh(notesByScope); // Refresh the notes tree view.
            } // End the conditional branch.
        }) // End the configuration-change callback.
    ); // Finish registering the configuration listener.
} // End the activate function.

// Define the registerCommands helper.
function registerCommands(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
    tree: NotesTreeDataProvider // Declare the tree parameter.
// Declare the callback return type.
): vscode.Disposable {
    // Dispose all command registrations together with one subscription.
// Return the disposable command registrations.
    return vscode.Disposable.from(
// Register the extension command.
        vscode.commands.registerCommand(COMMANDS.add, (scopeOrItem?: TreeScopeInput) =>
            addFromTree(context, notesByScope, tree, scopeOrItem) // Run the add-from-sidebar command.
// Run the add-from-tree command.
        ),
// Register the extension command.
        vscode.commands.registerCommand(COMMANDS.edit, (input?: NoteCommandInput) =>
            editNote(context, notesByScope, tree, input) // Run the edit-note command.
// Run the edit-note command.
        ),
// Register the extension command.
        vscode.commands.registerCommand(COMMANDS.delete, (input?: NoteCommandInput) =>
            deleteNote(context, notesByScope, tree, input) // Run the delete-note command.
// Run the delete-note command.
        ),
// Register the extension command.
        vscode.commands.registerCommand(COMMANDS.clear, () => clearNotes(context, notesByScope, tree)),
// Register the extension command.
        vscode.commands.registerCommand(COMMANDS.refresh, () => {
            // Reload all note scopes from storage and trigger tree refresh.
            const reloadedNotes = loadNotes(context); // Reload notes after the refresh command.
// Iterate over the selected collection.
            for (const scope of SCOPES) {
                notesByScope[scope] = reloadedNotes[scope]; // Update the in-memory notes for the selected scope.
            } // End the iteration.
            tree.refresh(notesByScope); // Refresh the notes tree view.
            vscode.window.showInformationMessage('Tooltip notes refreshed.'); // Show an informational message.
 // End the refresh-command callback.
        }),
// Register the extension command.
        vscode.commands.registerCommand(COMMANDS.hover, (resourceOrSymbol?: vscode.Uri | string, range?: vscode.Range) =>
            addHoverNote(context, notesByScope, tree, resourceOrSymbol, range) // Run the hover-note command.
        ) // Finish the hover-note command callback.
    ); // Finish registering command disposables.
} // End the registerCommands function.

// Define the resolveTreeScope helper.
function resolveTreeScope(scopeOrItem?: TreeScopeInput): NoteScope | undefined {
    // Resolve scope from either a scope string or a tree item.
// Handle the case where scopeOrItem is a valid scope string.
    if (typeof scopeOrItem === 'string' && isNoteScope(scopeOrItem)) {
        return scopeOrItem; // Return the already-resolved scope.
    } // End the conditional branch.
    const id = scopeOrItem?.id; // Read the requested scope identifier.
    return isNoteScope(id) ? id : undefined; // Return the valid scope identifier, if present.
} // End the resolveTreeScope function.

// Define the resolveLocalWordRange helper.
function resolveLocalWordRange(editor: vscode.TextEditor, symbol: string): vscode.Range {
    // Determine the range of the symbol in the active editor.
    const cursorRange = editor.selection.isEmpty // Choose the selected range or current word.
        ? editor.document.getWordRangeAtPosition(editor.selection.active) // Use the active editor when no explicit document is supplied.
        : editor.selection; // Use the current selection when no word range exists.
// Handle the case where the cursor range contains the requested symbol.
    if (cursorRange && editor.document.getText(cursorRange) === symbol) {
        return cursorRange; // Return the resolved cursor range.
    } // End the conditional branch.

    const text = editor.document.getText(); // Read the active document text.
    const index = text.indexOf(symbol); // Find the symbol in the document text.
// Handle the case where the symbol is found in the document.
    if (index !== -1) {
// Start the range at the symbol position.
        return new vscode.Range(
// Start the range at the cursor position.
            editor.document.positionAt(index),
            editor.document.positionAt(index + symbol.length) // Convert the text offset to a document position.
        ); // Finish constructing the source range.
    } // End the conditional branch.

    return new vscode.Range(editor.selection.active, editor.selection.active); // Return a zero-width cursor range.
} // End the resolveLocalWordRange function.

// Define the addLocalTreeNote helper.
async function addLocalTreeNote(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
    tree: NotesTreeDataProvider // Declare the tree parameter.
// Declare the callback return type.
): Promise<void> {
    // Add a local note attached to the active document position.
    const editor = vscode.window.activeTextEditor; // Read the active editor for the target.
// Handle the case where no active editor is available.
    if (!editor) {
        vscode.window.showWarningMessage('Open a file in the editor to add a Workspace Local note at a specific location.'); // Show a warning or confirmation message.
        return; // Exit without producing a value.
    } // End the conditional branch.

    const defaultWord = getTarget()?.symbol ?? ''; // Use the command target as the default word.
    const symbol = await promptForValue('Word to annotate', 'Enter the word that this note applies to', defaultWord); // Prompt for the word to annotate.
// Handle the case where no symbol was provided.
    if (!symbol) {
        return; // Exit without producing a value.
    } // End the conditional branch.

    const note = await promptForNote(`Add a Workspace Local note for "${symbol}"`); // Prompt for the local note text.
// Handle the case where no note was provided.
    if (!note) {
        return; // Exit without producing a value.
    } // End the conditional branch.

    const wordRange = resolveLocalWordRange(editor, symbol); // Resolve the word range in the editor.
    const key = createLocalKey(editor.document.uri, wordRange); // Build the local note storage key.
    await addNote(context, notesByScope, 'local', key, note); // Await the asynchronous operation.
    tree.refresh(notesByScope); // Refresh the notes tree view.
    vscode.window.showInformationMessage(`Workspace Local note added for "${symbol}".`); // Show an informational message.
} // End the addLocalTreeNote function.

// Define the addStandardTreeNote helper.
async function addStandardTreeNote(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
// Declare the tree parameter.
    tree: NotesTreeDataProvider,
    scope: NoteScope // Declare the scope parameter.
// Declare the callback return type.
): Promise<void> {
    // Add a word-level note for workspace, user, or global scope.
    const symbol = await promptForValue('Word to annotate', 'Enter the word that this note applies to'); // Prompt for the word to annotate.
    const note = await promptForNote(`Add a ${scopeLabel(scope).toLowerCase()} note for "${symbol}"`); // Prompt for the hover note text.
// Handle the case where the symbol or note is missing.
    if (!symbol || !note) {
        return; // Exit without producing a value.
    } // End the conditional branch.

    await addNote(context, notesByScope, scope, symbol, note); // Await the asynchronous operation.
    tree.refresh(notesByScope); // Refresh the notes tree view.
    vscode.window.showInformationMessage(`Note added for "${symbol}" in ${scopeLabel(scope)}.`); // Show an informational message.
} // End the addStandardTreeNote function.

// Define the addFromTree helper.
async function addFromTree(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
// Declare the tree parameter.
    tree: NotesTreeDataProvider,
    scopeOrItem?: TreeScopeInput // Accept an optional tree scope selection.
// Declare the callback return type.
): Promise<void> {
    // Add a note from the sidebar using the selected scope when available.
    const selectedScope = resolveTreeScope(scopeOrItem) ?? await selectScope(); // Resolve the selected scope.
// Handle the case where no note scope was selected.
    if (!selectedScope) {
        return; // Exit without producing a value.
    } // End the conditional branch.

// Handle the case where the local scope was selected.
    if (selectedScope === 'local') {
        await addLocalTreeNote(context, notesByScope, tree); // Await the asynchronous operation.
        return; // Exit without producing a value.
    } // End the conditional branch.

    await addStandardTreeNote(context, notesByScope, tree, selectedScope); // Await the asynchronous operation.
} // End the addFromTree function.

// Define the editNote helper.
async function editNote(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
// Declare the tree parameter.
    tree: NotesTreeDataProvider,
    input?: NoteCommandInput // Accept an optional note command input.
// Declare the callback return type.
): Promise<void> {
    // Resolve the selected tree item or hover link into a stable note reference.
    const reference = resolveNoteReference(input); // Resolve the note command reference.
// Handle the case where no note reference was resolved.
    if (!reference) {
        vscode.window.showInformationMessage('Select a note in the Tooltip Notes view or a hover tooltip to edit it.'); // Show an informational message.
        return; // Exit without producing a value.
    } // End the conditional branch.

    const scopeNotes = { ...notesByScope[reference.scope] }; // Copy notes for the referenced scope.
    const notes = scopeNotes[reference.key]; // Read notes for the referenced target.
// Handle the case where the note reference is outside the available notes.
    if (!notes || reference.index < 0 || reference.index >= notes.length) {
        return; // Exit without producing a value.
    } // End the conditional branch.

    const current = notes[reference.index]; // Read the note being edited.
    const updated = await promptForNote('Edit note', current); // Prompt for the edited note text.
// Handle the case where no replacement note was provided.
    if (!updated) {
        return; // Exit without producing a value.
    } // End the conditional branch.

    const updatedNotesList = [...notes]; // Copy the note list before editing.
    updatedNotesList[reference.index] = updated; // Replace the selected note text.
    scopeNotes[reference.key] = updatedNotesList; // Store the updated notes for this target.
    notesByScope[reference.scope] = scopeNotes; // Update the in-memory notes for the selected scope.

    await persistNotes(context, reference.scope, scopeNotes); // Persist the updated notes.
    tree.refresh(notesByScope); // Refresh the notes tree view.
    await refreshActiveHover(); // Refresh the active hover after the change.
} // End the editNote function.

// Define the deleteNote helper.
async function deleteNote(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
// Declare the tree parameter.
    tree: NotesTreeDataProvider,
    input?: NoteCommandInput // Accept an optional note command input.
// Declare the callback return type.
): Promise<void> {
    // Delete only after resolving and confirming the selected note.
    const reference = resolveNoteReference(input); // Resolve the note command reference.
// Handle the case where no note reference was resolved.
    if (!reference) {
        vscode.window.showInformationMessage('Select a note in the Tooltip Notes view or a hover tooltip to delete it.'); // Show an informational message.
        return; // Exit without producing a value.
    } // End the conditional branch.

    const scopeNotes = { ...notesByScope[reference.scope] }; // Copy notes for the referenced scope.
    const notes = scopeNotes[reference.key]; // Read notes for the referenced target.
// Handle the case where the note reference is outside the available notes.
    if (!notes || reference.index < 0 || reference.index >= notes.length) {
        return; // Exit without producing a value.
    } // End the conditional branch.

// Handle the case where note deletion was not confirmed.
    if (await vscode.window.showWarningMessage('Delete this note?', { modal: true }, 'Delete') !== 'Delete') {
        return; // Exit without producing a value.
    } // End the conditional branch.

    const updatedNotesList = notes.filter((_, idx) => idx !== reference.index); // Copy the notes that remain after deletion.
// Handle the case where notes remain after deletion.
    if (updatedNotesList.length > 0) {
        scopeNotes[reference.key] = updatedNotesList; // Store the updated notes for this target.
// End the conditional branch.
    } else {
        delete scopeNotes[reference.key]; // Remove the target after its final note is deleted.
    } // End the delete-note fallback branch.
    notesByScope[reference.scope] = scopeNotes; // Update the in-memory notes for the selected scope.

    await persistNotes(context, reference.scope, scopeNotes); // Persist the updated notes.
    tree.refresh(notesByScope); // Refresh the notes tree view.
    await refreshActiveHover(); // Refresh the active hover after the change.
} // End the conditional branch.

// Define the clearNotes helper.
async function clearNotes(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
    tree: NotesTreeDataProvider // Declare the tree parameter.
// Declare the callback return type.
): Promise<void> {
    // Clear every persistence scope only after modal confirmation.
// Handle the case where no notes exist in any scope.
    if (!SCOPES.some((scope) => Object.keys(notesByScope[scope] ?? {}).length)) {
        vscode.window.showInformationMessage('There are no hover notes to clear.'); // Show an informational message.
        return; // Exit without producing a value.
    } // End the conditional branch.

 // Read the clear-notes confirmation choice.
    const choice = await vscode.window.showWarningMessage(
// Ask for confirmation before clearing notes.
        'Clear all hover notes across Workspace Local, Workspace Global, User, and Global scopes? This cannot be undone.',
// Require explicit confirmation.
        { modal: true },
        'Clear All' // Offer the destructive confirmation action.
    ); // Finish the confirmation dialog call.
// Handle the case where clearing all notes was not confirmed.
    if (choice !== 'Clear All') {
        return; // Exit without producing a value.
    } // End the conditional branch.

// Await the asynchronous operation.
    await Promise.all(SCOPES.map(async (scope) => {
        notesByScope[scope] = {}; // Update the in-memory notes for the selected scope.
        await persistNotes(context, scope, {}); // Persist the updated notes.
    })); // End the note-clearing callback.
    tree.refresh(notesByScope); // Refresh the notes tree view.
    vscode.window.showInformationMessage('All hover notes have been cleared.'); // Show an informational message.
} // End the clearNotes function.

// Define the addHoverNote helper.
async function addHoverNote(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
// Declare the tree parameter.
    tree: NotesTreeDataProvider,
// Declare the target resource or symbol parameter.
    resourceOrSymbol?: vscode.Uri | string,
    range?: vscode.Range // Accept an optional document range.
// Declare the callback return type.
): Promise<void> {
    // Add a note for the word under the editor selection or command target.
    const target = getTarget(resourceOrSymbol, range); // Resolve the hover-note target.
// Handle the case where no hover target was resolved.
    if (!target) {
        vscode.window.showInformationMessage('Right-click a word before adding a note.'); // Show an informational message.
        return; // Exit without producing a value.
    } // End the conditional branch.

    const scope = await selectScope(); // Prompt for the note scope.
// Handle the case where no note scope was selected.
    if (!scope) {
        return; // Exit without producing a value.
    } // End the conditional branch.

    let key: string; // Reserve the storage key variable.
// Handle the case where the local scope was selected.
    if (scope === 'local') {
// Handle the case where the local target has no storage key.
        if (!target.localKey) {
            vscode.window.showInformationMessage('Workspace Local notes require an open file in the editor.'); // Show an informational message.
            return; // Exit without producing a value.
        } // End the conditional branch.
        key = target.localKey; // Use the location-specific note key.
// End the conditional branch.
    } else {
        key = target.symbol; // Use the symbol as the shared-scope key.
    } // End the non-local-note branch.

    const note = await promptForNote(`Add a ${scopeLabel(scope).toLowerCase()} note for "${target.symbol}"`); // Prompt for the hover note text.
// Handle the case where no note was provided.
    if (!note) {
        return; // Exit without producing a value.
    } // End the conditional branch.

    await addNote(context, notesByScope, scope, key, note); // Await the asynchronous operation.
    tree.refresh(notesByScope); // Refresh the notes tree view.
    vscode.window.showInformationMessage(`Note added for "${target.symbol}" in ${scopeLabel(scope)}.`); // Show an informational message.
} // End the addHoverNote function.

// Define the createHoverProvider helper.
function createHoverProvider(notesByScope: Record<NoteScope, Notes>): vscode.HoverProvider {
    // Generate hover markdown for words that can be resolved in the document.
// Return the constructed object.
    return {
// Declare the provideHover method.
        provideHover(document, position) {
            const range = document.getWordRangeAtPosition(position); // Resolve the hovered word range.
// Handle the case where no word range is available.
            if (!range) {
                return undefined; // Report that no matching note or target exists.
            } // End the conditional branch.

            const symbol = document.getText(range); // Read the hovered symbol text.
            const notes = getNotesForTarget(notesByScope, symbol, createLocalKey(document.uri, range)); // Collect notes matching the hovered symbol.
            const markdown = new vscode.MarkdownString(`**${escapeMarkdown(symbol)}**\n\n`); // Start the hover markdown content.
            markdown.isTrusted = { enabledCommands: TRUSTED_COMMANDS }; // Allow only approved commands in hover markdown.
// Handle the case where matching notes exist.
            if (notes.length) {
                markdown.appendMarkdown(createNoteLinks(notes)); // Append delete links for matching notes.
            } // End the conditional branch.
            const argument = encodeURIComponent(JSON.stringify(symbol)); // Encode the delete reference.
            markdown.appendMarkdown(`[Add note](command:${COMMANDS.hover}?${argument})`); // Append the add-note command link.
            return new vscode.Hover(markdown, range); // Return the rendered hover content.
        } // End the returned object.
    }; // End the createHoverProvider function.
} // End the createHoverProvider function.

// Define the refreshActiveHover helper.
async function refreshActiveHover(): Promise<void> {
    // Re-render the current hover so a deleted note disappears immediately.
    await vscode.commands.executeCommand('editor.action.hideHover'); // Await the asynchronous operation.
    await new Promise((resolve) => setTimeout(resolve, 0)); // Await the asynchronous operation.
    await vscode.commands.executeCommand('editor.action.showHover'); // Await the asynchronous operation.
} // End the refreshActiveHover function.

// Define the cloneNotes helper.
function cloneNotes(raw?: unknown): Notes {
    // Safely create a mutable, deep-cloned copy of notes dictionary.
// Handle the case where the stored notes value is not an object.
    if (!raw || typeof raw !== 'object') {
        return {}; // Return the constructed object.
    } // End the cloneNotes function.
    const result: Notes = {}; // Create the normalized notes result.
// Iterate over the selected collection.
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
// Handle the case where the stored value is an array.
        if (Array.isArray(value)) {
            result[key] = value.map(String); // Normalize stored note values.
        } // End the conditional branch.
    } // End the iteration.
    return result; // Return the cloned notes.
} // End the cloneNotes function.

// Define the loadNotes helper.
function loadNotes(context: vscode.ExtensionContext): Record<NoteScope, Notes> {
    // Use deep-cloned copies so mutated arrays never conflict with frozen config/state objects.
    const userConfig = vscode.workspace.getConfiguration('tooltipCustomizer').get<unknown>('userNotes'); // Read configured user-scope notes.
// Return the constructed object.
    return {
// Declare the local parameter.
        local: cloneNotes(context.workspaceState.get(KEYS.local)),
// Declare the workspace parameter.
        workspace: cloneNotes(context.workspaceState.get(KEYS.workspace)),
// Declare the user parameter.
        user: cloneNotes(userConfig),
        global: cloneNotes(context.globalState.get(KEYS.global)) // Declare the global parameter.
    }; // End the returned object.
} // End the loadNotes function.

// Define the persistNotes helper.
async function persistNotes(context: vscode.ExtensionContext, scope: NoteScope, notes: Notes): Promise<void> {
    // User notes are configuration-backed; the other scopes use extension state.
// Handle the case where the user scope is selected.
    if (scope === 'user') {
        await vscode.workspace.getConfiguration('tooltipCustomizer').update('userNotes', notes, vscode.ConfigurationTarget.Global); // Await the asynchronous operation.
        return; // Exit without producing a value.
    } // End the conditional branch.
    const state = scope === 'global' ? context.globalState : context.workspaceState; // Select the state store for the scope.
    await state.update(KEYS[scope], notes); // Await the asynchronous operation.
} // End the persistNotes function.

// Define the addNote helper.
async function addNote(
// Declare the context parameter.
    context: vscode.ExtensionContext,
// Declare the notesByScope parameter.
    notesByScope: Record<NoteScope, Notes>,
// Declare the scope parameter.
    scope: NoteScope,
// Declare the key parameter.
    key: string,
    note: string // Declare the note parameter.
// Declare the callback return type.
): Promise<void> {
    // Create new array and copy object to prevent mutating frozen configuration references.
    const scopeNotes = { ...notesByScope[scope] }; // Copy notes for the referenced scope.
    const currentList = scopeNotes[key] ? [...scopeNotes[key]] : []; // Copy the existing notes for the target.
    currentList.push(note); // Append the new note to the target list.
    scopeNotes[key] = currentList; // Store the updated notes for this target.
    notesByScope[scope] = scopeNotes; // Update the in-memory notes for the selected scope.

    await persistNotes(context, scope, scopeNotes); // Persist the updated notes.
} // End the addNote function.

// Define the getNotesForTarget helper.
function getNotesForTarget(notesByScope: Record<NoteScope, Notes>, symbol: string, localKey: string): NoteEntry[] {
    // Merge location, workspace, user, and extension-profile notes.
    const entries: NoteEntry[] = []; // Create the matching note-entry list.
// Iterate through the matching values.
    for (const [scope, key] of [
// Match the local note scope.
        ['local', localKey],
// Match the workspace note scope.
        ['workspace', symbol],
// Match the user note scope.
        ['user', symbol],
        ['global', symbol] // Include global-scope notes.
 // Include the global-scope target.
    ] as const) {
// Iterate over the selected collection.
        for (const [index, note] of (notesByScope[scope][key] ?? []).entries()) {
            entries.push({ note, reference: { scope, key, index } }); // Add the note entry to the result list.
        } // End the note-entry loop.
    } // End the scope-key loop.
    return entries; // Return the collected note entries.
} // End the getNotesForTarget function.

// Define the parseJsonNoteReference helper.
function parseJsonNoteReference(value: string): NoteReference | undefined {
    // Try to parse a URL-encoded or raw JSON note reference string.
// Attempt the parsing operation.
    try {
        const decoded = decodeURIComponent(value); // Decode the command argument.
        const parsed = JSON.parse(decoded); // Parse the decoded note reference.
        return isNoteReference(parsed) ? parsed : undefined; // Return the parsed reference when valid.
 // End the parsing attempt.
    } catch {
        return undefined; // Report that no matching note or target exists.
    } // End the parse-error branch.
} // End the parseJsonNoteReference function.

// Define the extractObjectNoteReference helper.
function extractObjectNoteReference(obj: Record<string, unknown>): NoteReference | undefined {
    // Extract note reference from tree item instance, ID, or command args.
// Handle the case where the object contains a valid note reference.
    if (isNoteReference(obj.reference)) {
        return obj.reference; // Return the embedded note reference.
    } // End the conditional branch.
// Handle the case where the object contains a string identifier.
    if (typeof obj.id === 'string') {
        const parsed = parseJsonNoteReference(obj.id); // Parse the embedded note identifier.
// Handle the case where the identifier contains a valid note reference.
        if (parsed) {
            return parsed; // Return the parsed note reference.
        } // End the conditional branch.
    } // End the conditional branch.
    const cmd = obj.command as vscode.Command | undefined; // Read the command attached to the tree item.
    const firstArg = cmd?.arguments?.[0]; // Read the command reference argument.
    return isNoteReference(firstArg) ? firstArg : undefined; // Return the command argument when it is a note reference.
} // End the extractObjectNoteReference function.

// Define the resolveNoteReference helper.
function resolveNoteReference(input?: unknown): NoteReference | undefined {
    // Resolve note reference from string, NoteReference, or tree item.
// Handle the case where no note reference input was provided.
    if (!input) {
        return undefined; // Report that no matching note or target exists.
    } // End the conditional branch.
// Handle the case where the input is a serialized reference.
    if (typeof input === 'string') {
        return parseJsonNoteReference(input); // Return the JSON-decoded note reference.
    } // End the conditional branch.
// Handle the case where the input is already a valid note reference.
    if (isNoteReference(input)) {
        return input; // Return the already-validated note reference.
    } // End the conditional branch.
// Handle the case where the input is an object.
    if (typeof input === 'object') {
        return extractObjectNoteReference(input as Record<string, unknown>); // Return the reference extracted from the object.
    } // End the conditional branch.
    return undefined; // Report that no matching note or target exists.
} // End the resolveNoteReference function.

// Define the isNoteReference helper.
function isNoteReference(value: unknown): value is NoteReference {
// Handle the case where the value is not an object.
    if (!value || typeof value !== 'object') {
        return false; // Reject values that are not note references.
    } // End the conditional branch.
    const reference = value as Partial<NoteReference>; // Treat the object as a partial note reference.
    // Validate the note-reference scope, key, and index.
    return isNoteScope(reference.scope) && typeof reference.key === 'string' &&
        typeof reference.index === 'number' && Number.isInteger(reference.index) && reference.index >= 0; // Complete note-reference validation.
} // End the isNoteReference function.

// Define the getTarget helper.
function getTarget(resourceOrSymbol?: vscode.Uri | string, range?: vscode.Range): NoteTarget | undefined {
    // Resolve an explicit symbol or the word at the active editor position.
    const editor = vscode.window.activeTextEditor; // Read the active editor for the target.
    const document = (resourceOrSymbol instanceof vscode.Uri && range) // Resolve the target document.
        ? vscode.workspace.textDocuments.find(({ uri }) => uri.toString() === resourceOrSymbol.toString()) // Continue the callback expression.
        : editor?.document; // Use the active editor document as a fallback.
    const position = range?.start ?? editor?.selection.active; // Resolve the target position.

    let symbol = typeof resourceOrSymbol === 'string' ? resourceOrSymbol.trim() : undefined; // Normalize an explicitly supplied symbol.
    let localKey: string | undefined; // Reserve the local storage key.

// Handle the case where a document and position are available.
    if (document && position) {
        const wordRange = range ?? document.getWordRangeAtPosition(position); // Resolve the target word range.
// Handle the case where a word range is available.
        if (wordRange) {
            symbol = symbol || document.getText(wordRange); // Use the explicit or document-derived symbol.
            localKey = createLocalKey(document.uri, wordRange); // Record the source range as a local-note key.
        } // End the conditional branch.
    } // End the conditional branch.

// Handle the case where the symbol is missing but an explicit string was supplied.
    if (!symbol && typeof resourceOrSymbol === 'string') {
        symbol = resourceOrSymbol.trim(); // Normalize the explicit symbol.
    } // End the conditional branch.

    return symbol ? { symbol, localKey } : undefined; // Return the resolved symbol and local key.
} // End the getTarget function.

// Define the selectScope helper.
async function selectScope(): Promise<NoteScope | undefined> {
    // Build choices from shared metadata so sidebar and picker use the same labels.
// Build the scope picker choices.
    const choices: Array<vscode.QuickPickItem & { scope: NoteScope }> = SCOPES.map((scope) => ({
// Configure the scope picker label.
        label: SCOPE_INFO[scope].label,
// Configure the scope picker description.
        description: SCOPE_INFO[scope].description,
// Configure the scope picker detail.
        detail: SCOPE_INFO[scope].detail,
        scope // Attach the selected scope.
    })); // End the choices definition.

// Read the selected scope choice.
    const selected = await vscode.window.showQuickPick(choices, {
        placeHolder: 'Where should this note apply?' // Configure the scope-picker placeholder text.
    }); // End the selected definition.
    return selected?.scope; // Return the selected scope.
} // End the choices definition.

// Define the promptForNote helper.
async function promptForNote(prompt: string, value?: string): Promise<string | undefined> {
    return promptForValue(prompt, 'Enter a definition, note, or classification', value); // Reuse the input prompt for note text.
} // End the promptForNote function.

// Define the promptForValue helper.
async function promptForValue(prompt: string, placeHolder: string, value?: string): Promise<string | undefined> {
// Read the input dialog result.
    const result = await vscode.window.showInputBox({
// Configure the input prompt.
        prompt,
// Pre-fill the current value.
        value,
// Configure the input placeholder text.
        placeHolder,
        validateInput: (input) => input.trim() ? undefined : 'This value cannot be empty.' // Configure validation for non-empty input.
    }); // End the result definition.
    return result?.trim() || undefined; // Return trimmed input or undefined.
} // End the promptForValue function.

// Define the isNoteScope helper.
function isNoteScope(value: unknown): value is NoteScope {
    return typeof value === 'string' && SCOPES.includes(value as NoteScope); // Return whether the value names a valid scope.
} // End the isNoteScope function.

// Define the createLocalKey helper.
function createLocalKey(uri: vscode.Uri, range: vscode.Range): string {
    // Tie local notes to the complete document range.
    return `${uri.toString()}:${range.start.line}:${range.start.character}:${range.end.line}:${range.end.character}`; // Return the serialized local storage key.
} // End the createLocalKey function.

// Define the scopeLabel helper.
function scopeLabel(scope: NoteScope): string {
    // Return the user-facing scope name instead of exposing internal storage keys.
    return SCOPE_INFO[scope].label; // Return the display label for the scope.
} // End the scopeLabel function.

// Define the displayTarget helper.
function displayTarget(scope: NoteScope, target: string): string {
// Handle the case where the target belongs to a shared scope.
    if (scope !== 'local') {
        return target; // Return the supplied target unchanged.
    } // End the conditional branch.

    const location = parseLocalKey(target); // Parse the local note storage key.
// Handle the case where the local target location is available.
    if (location) {
        const fileName = location.uri.path.split('/').pop() || location.uri.fsPath.split('\\').pop() || target; // Derive a display name for the source file.
        const line = location.range.start.line + 1; // Convert the source line to one-based numbering.
        return `${fileName}:${line}`; // Return the file-and-line target label.
    } // End the conditional branch.

    return target; // Return the supplied target unchanged.
} // End the displayTarget function.

type LocalLocation = { uri: vscode.Uri; range: vscode.Range }; // Define the LocalLocation type.

// Define the parseLocalKey helper.
function parseLocalKey(target: string): LocalLocation | undefined {
    // The final four numeric fields encode the start and end positions.
    const match = /^(.*):(\d+):(\d+):(\d+):(\d+)$/.exec(target); // Parse the local key components.
// Handle the case where the target does not contain a valid local key.
    if (!match) {
        return undefined; // Report that no matching note or target exists.
    } // End the conditional branch.

    const [, uriText, startLine, startCharacter, endLine, endCharacter] = match; // Extract the URI and range components.
// Return the constructed object.
    return {
// Declare the uri parameter.
        uri: vscode.Uri.parse(uriText),
// Declare the range parameter.
        range: new vscode.Range(
// Convert the position component to a number.
            Number(startLine),
// Convert the position component to a number.
            Number(startCharacter),
// Convert the position component to a number.
            Number(endLine),
            Number(endCharacter) // Convert the position component to a number.
        ) // Finish constructing the source range.
    }; // End the returned object.
} // End the parseLocalKey function.

// Define the createTreeTooltip helper.
function createTreeTooltip(
// Declare the scope parameter.
    scope: NoteScope,
// Declare the target parameter.
    target: string,
// Declare the note parameter.
    note: string,
    location?: LocalLocation // Accept an optional source location.
// Declare the callback return type.
): vscode.MarkdownString {
    // Markdown provides a visible source-file link in the sidebar tooltip.
    const tooltip = new vscode.MarkdownString(); // Create the tree tooltip markdown.
    tooltip.isTrusted = true; // Allow markdown rendering in the sidebar tooltip.
    tooltip.appendMarkdown(`**${escapeMarkdown(note)}**\n\n`); // Append the note text.
    tooltip.appendMarkdown(`_${escapeMarkdown(SCOPE_INFO[scope].detail)}_`); // Append the scope description.
// Handle the case where a source location is available.
    if (location) {
        const fileLink = location.uri.toString(true); // Create the source-file link target.
        tooltip.appendMarkdown(`\n\n[Open ${escapeMarkdown(location.uri.path.split('/').pop() || 'file')}](${fileLink}) (Line ${location.range.start.line + 1})`); // Append the source-file link.
// End the conditional branch.
    } else {
        tooltip.appendMarkdown(`\n\nTarget word: **${escapeMarkdown(target)}**`); // Append the target-word fallback.
    } // End the target-word fallback.
    return tooltip; // Return the completed tooltip markdown.
} // End the createTreeTooltip function.

// Define the createNoteLinks helper.
function createNoteLinks(notes: NoteEntry[]): string {
    // Build trusted command links for editing and deleting notes.
// Create note links in the tooltip.
    return notes.map(({ note, reference }) => {
        const argument = encodeURIComponent(JSON.stringify(reference)); // Encode the delete reference.
// Encode the note reference for the delete link.
        return `- ${escapeMarkdown(note)} ([Edit](command:${COMMANDS.edit}?${argument}) / ` +
            `[Delete](command:${COMMANDS.delete}?${argument})) - [${scopeLabel(reference.scope)}]`; // Continue the delete-link text.
    }).join('\n') + '\n\n'; // End the note-link callback.
} // End the createNoteLinks function.

// Define the escapeMarkdown helper.
function escapeMarkdown(value: string): string {
    // Escape user-provided text before inserting it into Markdown.
    return value.replace(/[\\`*_{}[\]()#+\-.!]/g, String.raw`\$&`); // Return markdown with escaped special characters.
} // End the escapeMarkdown function.

// Define the deactivate helper.
export function deactivate(): void {
    // VS Code disposes subscriptions registered through ExtensionContext.
} // End the deactivate function.

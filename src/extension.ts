import * as vscode from 'vscode';
import { openDataset } from './commands/openDataset';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('openWrangler.openDataset', () => openDataset(context)),
    vscode.commands.registerCommand('openWrangler.openFromExplorer',
      (uri?: vscode.Uri) => openDataset(context, uri))
  );
}

import * as vscode from 'vscode';
import { isAbsolute } from 'node:path';
import { showDataset } from '../panels/datasetPanel';

export async function openDataset(context: vscode.ExtensionContext, selected?: vscode.Uri): Promise<void> {
  try {
    const uri = selected ?? (await vscode.window.showOpenDialog({
      title: 'Open Dataset',
      openLabel: 'Open in OpenWrangler',
      filters: { CSV: ['csv', 'CSV'] },
      canSelectFiles: true, canSelectFolders: false, canSelectMany: false
    }))?.[0];
    if (!uri) return;
    if (uri.scheme !== 'file' || uri.authority || !isAbsolute(uri.fsPath)
        || /^[\\/]{2}/.test(uri.fsPath) || !/\.csv$/i.test(uri.fsPath)) {
      await vscode.window.showErrorMessage('OpenWrangler requires a local .csv file.');
      return;
    }
    showDataset(context, uri.fsPath);
  } catch {
    await vscode.window.showErrorMessage('OpenWrangler could not open the dataset panel or file picker.');
  }
}

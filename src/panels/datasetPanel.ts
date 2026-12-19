import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';
import { basename } from 'node:path';
import { readDataset, explainError } from '../services/csvService';
import { isRequest, type PanelResponse } from '../types/dataset';

export function showDataset(context: vscode.ExtensionContext, path: string): void {
  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  const name = basename(path);
  const panel = vscode.window.createWebviewPanel(
    'openWrangler.dataset', 'OpenWrangler · ' + name, vscode.ViewColumn.Active,
    { enableScripts: true, localResourceRoots: [media] }
  );
  const view = panel.webview;
  let current: AbortController | undefined;
  let closed = false;
  const messages = view.onDidReceiveMessage(async (input: unknown) => {
    if (closed || !isRequest(input) || (current && input.type === 'refresh')) return;
    // A recreated webview sends ready again and supersedes the old request.
    current?.abort();
    const request = current = new AbortController();
    let reply: PanelResponse;
    try {
      reply = { type: 'dataset', name, dataset: await readDataset(path, request.signal) };
    } catch (error) {
      reply = { type: 'error', message: explainError(error) };
    }
    if (request.signal.aborted) return;
    current = undefined;
    try {
      await view.postMessage(reply);
    } catch {
      if (!closed) void vscode.window.showErrorMessage('OpenWrangler could not send the preview. Reopen the file.');
    }
  });
  context.subscriptions.push(panel);
  panel.onDidDispose(() => {
    closed = true;
    current?.abort();
    messages.dispose();
    const i = context.subscriptions.indexOf(panel);
    if (i >= 0) context.subscriptions.splice(i, 1);
  });
  view.html = page(view, media);
}

function page(view: vscode.Webview, media: vscode.Uri): string {
  const nonce = randomBytes(24).toString('base64');
  const asset = (file: string) => view.asWebviewUri(vscode.Uri.joinPath(media, file)).toString();
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; style-src ${view.cspSource}; script-src 'nonce-${nonce}'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="${asset('styles.css')}">
  <title>OpenWrangler</title>
</head>
<body>
  <header>
    <div class="identity">
      <span class="format">CSV</span>
      <h1 id="name">OpenWrangler</h1>
    </div>
    <button id="refresh" type="button" disabled>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
        <path d="M13.5 2v4h-4M13.3 6A5.6 5.6 0 1 0 13.5 9"/>
      </svg>Refresh
    </button>
  </header>
  <div id="summary" role="status">Reading CSV…</div>
  <div id="error" role="alert" hidden></div>
  <main tabindex="0" aria-label="Dataset preview" hidden>
    <table aria-label="CSV preview"><thead></thead><tbody></tbody></table>
  </main>
  <footer>OpenWrangler <span>Read-only</span></footer>
  <script nonce="${nonce}" src="${asset('main.js')}"></script>
</body>
</html>`;
}

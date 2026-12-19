const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { activate } = require('./load.cjs')('src/extension.ts', editor());

function editor() {
  return {
    commands: { registerCommand: (name, callback) => { commands[name] = callback; } },
    Uri: { joinPath: join },
    ViewColumn: { Active: 1 },
    window: {
      showOpenDialog: async () => selection,
      showErrorMessage: message => errors.push(message),
      createWebviewPanel: (_, title, column, options) => {
        const panel = {
          options,
          onDidDispose(cb) { this.dispose = cb; },
          webview: {
            cspSource: 'https://local.example',
            asWebviewUri: path => 'https://local.example/' + path,
            onDidReceiveMessage(cb) {
              this.send = cb;
              return { dispose: () => { delete this.send; } };
            },
            postMessage: async msg => { responses.push(msg); return true; }
          }
        };
        panels.push(panel);
        return panel;
      }
    }
  };
}
const commands = {}, panels = [], responses = [], errors = [];
let selection;
const context = { subscriptions: [], extensionUri: 'extension' };
activate(context);
const open = commands['openWrangler.openDataset'];
const fromMenu = commands['openWrangler.openFromExplorer'];

test('manifest, cancellation, remote and non-CSV inputs', async () => {
  assert.deepEqual(Object.keys(commands), require('../package.json').contributes.commands.map(x => x.command));
  await open();
  await fromMenu({ scheme: 'https', fsPath: '/a.csv' });
  await fromMenu({ scheme: 'file', authority: 'remote', fsPath: '/a.csv' });
  await fromMenu({ scheme: 'file', fsPath: '/a.txt' });
  assert.equal(errors.length, 3);
  assert.equal(panels.length, 0);
});

test('ready, refresh, failure, retry and dispose use the original path only', async t => {
  const dir = await fs.mkdtemp(join(tmpdir(), 'ow-panel-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const fsPath = join(dir, 'test.CSV');
  selection = [{ scheme: 'file', fsPath }];
  await fs.writeFile(fsPath, 'x\n<script>alert(1)</script>');
  await open();
  const panel = panels[0];
  const view = panel.webview;
  assert.deepEqual(panel.options.localResourceRoots, [join('extension','media')]);
  assert.match(view.html, /default-src 'none'.*connect-src 'none'/);
  const nonce = view.html.match(/script-src 'nonce-([^']+)'/)[1];
  assert.ok(view.html.includes('<script nonce="' + nonce + '"'));
  for (const bad of [null, 'refresh', [], {}, { type: 'open' }, { type: 'refresh', path: '/etc' }]) {
    await view.send(bad);
  }
  assert.equal(responses.length, 0);
  await view.send({ type: 'ready' });
  assert.equal(responses.pop().dataset.rows[0][0], '<script>alert(1)</script>');
  assert.doesNotMatch(view.html, /alert\(1\)/);
  await fs.unlink(fsPath);
  await view.send({ type: 'refresh' });
  assert.equal(responses.pop().type, 'error');
  await fs.writeFile(fsPath, 'x\nchanged');
  await view.send({ type: 'refresh' });
  assert.deepEqual(responses.pop().dataset.rows, [['changed']]);
  const pending = view.send({ type: 'refresh' });
  panel.dispose();
  await pending;
  assert.equal(responses.length, 0);
  assert.equal(view.send, undefined);
  assert.ok(!context.subscriptions.includes(panel));
  await fromMenu(selection[0]);
  assert.ok(!panels[1].webview.html.includes(nonce));
  panels[1].dispose();
});

(() => {
  'use strict';
  const vscode = acquireVsCodeApi();
  const button = document.querySelector('#refresh');
  const summary = document.querySelector('#summary');
  const error = document.querySelector('#error');
  const grid = document.querySelector('main');

  function row(index, values) {
    const tr = document.createElement('tr');
    const number = document.createElement('th');
    number.scope = index ? 'row' : 'col';
    number.textContent = index ? String(index) : '#';
    tr.append(number);
    for (const value of values) {
      const cell = document.createElement(index ? 'td' : 'th');
      if (!index) cell.scope = 'col';
      cell.textContent = value;
      tr.append(cell);
    }
    return tr;
  }

  button.addEventListener('click', () => {
    button.disabled = true;
    error.hidden = true;
    summary.textContent = 'Refreshing…';
    vscode.postMessage({ type: 'refresh' });
  });

  window.addEventListener('message', ({ data }) => {
    if (data?.type === 'error') {
      grid.hidden = true;
      summary.textContent = 'Preview unavailable';
      error.textContent = data.message;
      error.hidden = false;
    } else if (data?.type === 'dataset') {
      const { columns, rows, rowCount } = data.dataset;
      const name = document.querySelector('#name');
      name.textContent = data.name;
      name.title = data.name;
      const count = (n, label) => n.toLocaleString() + ' ' + label + (n === 1 ? '' : 's');
      summary.textContent = count(rowCount, 'row') + '  ·  ' + count(columns.length, 'column')
        + (rows.length < rowCount ? '  ·  Showing first ' + rows.length + ' rows' : '');
      document.querySelector('thead').replaceChildren(row(0, columns));
      document.querySelector('tbody').replaceChildren(...rows.map((values, i) => row(i + 1, values)));
      error.hidden = true;
      grid.hidden = false;
    } else {
      return;
    }
    button.disabled = false;
  });
  vscode.postMessage({ type: 'ready' });
})();

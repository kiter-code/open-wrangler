import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parse, CsvError } from 'csv-parse';
import type { Dataset } from '../types/dataset';

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_PREVIEW = 1024 * 1024;
const MAX_ROWS = 100;
const MAX_COLUMNS = 256;
const MAX_RECORD = 256 * 1024;
const tooLarge = 'This file exceeds the 25 MiB limit. Open a smaller CSV.';

class DatasetError extends Error {}

export function explainError(error: unknown): string {
  if (error instanceof DatasetError) return error.message;
  if (error instanceof CsvError) {
    if (error.code === 'CSV_MAX_RECORD_SIZE') return 'A CSV record exceeds the 256 KiB parser limit.';
    const location = error.lines ? ' near line ' + error.lines : '';
    return 'Invalid CSV' + location + '. Check quotation marks and the number of fields.';
  }
  return 'Cannot read this file. Check that it still exists and that you have read access.';
}

export async function readDataset(path: string, signal: AbortSignal): Promise<Dataset> {
  const info = await stat(path);
  signal.throwIfAborted();
  if (!info.isFile()) throw new DatasetError('Select a regular CSV file.');
  if (info.size > MAX_BYTES) throw new DatasetError(tooLarge);

  const utf8 = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  const invalidEncoding = 'Invalid UTF-8. Save a copy as UTF-8 CSV and try again.';
  const validate = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length; // Also enforce the limit if the file grows after stat.
      if (bytes > MAX_BYTES) return done(new DatasetError(tooLarge));
      try {
        utf8.decode(chunk, { stream: true });
      } catch {
        return done(new DatasetError(invalidEncoding));
      }
      done(null, chunk);
    },
    flush(done) {
      try {
        utf8.decode();
      } catch {
        return done(new DatasetError(invalidEncoding));
      }
      done();
    }
  });

  const parser = parse({
    bom: true, skip_empty_lines: true, max_record_size: MAX_RECORD,
    // Empty fields do not count toward max_record_size. Bound them before a row accumulates.
    cast(value, field) {
      if (field.index >= MAX_COLUMNS) throw new DatasetError('This CSV exceeds the 256 column limit.');
      return value;
    }
  });
  const dataset: Dataset = { columns: [], rowCount: 0, rows: [] };
  let previewBytes = 0;
  const collect = new Writable({
    objectMode: true,
    write(record: string[], _encoding, done) {
      const header = !dataset.columns.length;
      if (!header) dataset.rowCount++;
      if (dataset.rowCount <= MAX_ROWS) {
        previewBytes += Buffer.byteLength(JSON.stringify(record));
        if (previewBytes > MAX_PREVIEW) return done(new DatasetError('The preview exceeds 1 MiB. Try a CSV with smaller fields.'));
        if (header) dataset.columns = record;
        else dataset.rows.push(record);
      }
      done();
    }
  });
  await pipeline(createReadStream(path, { highWaterMark: 16384 }), validate, parser, collect, { signal });
  if (!dataset.columns.length) throw new DatasetError('This CSV is empty. A header row is required.');
  return dataset;
}

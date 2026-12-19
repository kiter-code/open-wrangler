export interface Dataset {
  columns: string[];
  rows: string[][];
  rowCount: number;
}

export type PanelResponse =
  | { type: 'dataset'; name: string; dataset: Dataset }
  | { type: 'error'; message: string };

export function isRequest(value: unknown): value is { type: 'ready' | 'refresh' } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === 1 && Object.hasOwn(value, 'type')
    && 'type' in value && (value.type === 'ready' || value.type === 'refresh');
}

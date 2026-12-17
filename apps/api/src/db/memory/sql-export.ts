import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type SqlValue = string | number | null;
export type SqlRow = Record<string, SqlValue>;

/**
 * Rows from a table export made of `INSERT INTO db.dbo.Table (cols) VALUES (…), (…);`
 * statements (DBeaver style). Strings (N'…', '…' with '' escapes) stay strings,
 * numbers become numbers, NULL becomes null.
 */
export function parseSqlInserts(sql: string): SqlRow[] {
  const rows: SqlRow[] = [];
  let i = 0;
  const n = sql.length;
  const skipSpace = () => {
    while (i < n && /\s/.test(sql[i]!)) i++;
  };

  while (true) {
    const at = sql.indexOf('INSERT INTO', i);
    if (at < 0) break;
    const open = sql.indexOf('(', at);
    const close = sql.indexOf(')', open);
    const columns = sql
      .slice(open + 1, close)
      .split(',')
      .map((c) => c.trim().replace(/^\[|\]$/g, ''));
    i = sql.indexOf('VALUES', close) + 'VALUES'.length;

    // Tuples until the statement ends.
    while (true) {
      skipSpace();
      if (sql[i] !== '(') break;
      i++;
      const values: SqlValue[] = [];
      while (true) {
        skipSpace();
        values.push(readValue());
        skipSpace();
        if (sql[i] === ',') {
          i++;
          continue;
        }
        if (sql[i] === ')') {
          i++;
          break;
        }
        throw new Error(`Unexpected "${sql[i]}" at ${i}`);
      }
      rows.push(Object.fromEntries(columns.map((c, k) => [c, values[k] ?? null])));
      skipSpace();
      if (sql[i] === ',') {
        i++;
        continue;
      }
      if (sql[i] === ';') i++;
      break;
    }
  }
  return rows;

  function readValue(): SqlValue {
    if (sql[i] === 'N' && sql[i + 1] === "'") i++;
    if (sql[i] === "'") {
      i++;
      let out = '';
      while (i < n) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += "'";
            i += 2;
            continue;
          }
          i++;
          return out;
        }
        out += sql[i++];
      }
      throw new Error('Unterminated string');
    }
    const m = /^(NULL|-?\d+(?:\.\d+)?(?:E[+-]?\d+)?)/i.exec(sql.slice(i, i + 40));
    if (!m) throw new Error(`Unexpected value at ${i}: ${sql.slice(i, i + 20)}`);
    i += m[0].length;
    return m[0].toUpperCase() === 'NULL' ? null : Number(m[0]);
  }
}

/** The newest `<Table>_<timestamp>.sql` export in a folder, parsed; empty when there is none. */
export function readTableExport(dir: string, table: string): SqlRow[] {
  const files = readdirSync(dir)
    .filter((f) => f.startsWith(`${table}_`) && f.endsWith('.sql'))
    .sort();
  const newest = files.at(-1);
  return newest ? parseSqlInserts(readFileSync(join(dir, newest), 'utf8')) : [];
}

import { parseTagClasses } from '../../annotations';
import type { Annotations, IndexEntry, IndexKind, IndexType } from '../../types';
import { balancedArgument, decodeEscapes, splitTopLevel, stripLineComment } from '../schemaText';

/**
 * Per-model structure carried by `///` doc comments: model-level annotations,
 * field-level annotations (by field name), and indexes (`@@index` / `@@unique` /
 * `@@id` / `@@fulltext`) with their own annotations.
 */
export type ModelStructure = {
  annotations?: Annotations;
  fields: Map<string, Annotations>;
  indexes: IndexEntry[];
};

const INDEX_KINDS: Record<string, IndexKind> = {
  index: 'index',
  unique: 'unique',
  id: 'id',
  fulltext: 'fulltext',
};

// Strip the leading `///` from each doc line and join — feed to parseTagClasses.
const docText = (lines: string[]): string =>
  lines.map((line) => line.replace(/^\s*\/\/\//, '').trim()).join('\n');

const INDEX_TYPES = new Set<string>(['BTree', 'Hash', 'Gist', 'Gin', 'SpGist', 'Brin']);

// `key: value` → [key, value]; a positional argument → [undefined, argument].
const splitArgument = (argument: string): [string | undefined, string] => {
  const named = argument.match(/^(\w+)\s*:\s*([\s\S]*)$/);
  return named ? [named[1], named[2].trim()] : [undefined, argument];
};

// The value of a `"…"` literal, escapes decoded. Undefined for anything else.
const stringLiteral = (text: string): string | undefined => {
  const quoted = text.trim().match(/^"((?:[^"\\]|\\.)*)"$/);
  return quoted ? decodeEscapes(quoted[1]) : undefined;
};

// The text of a `raw("…")` value. Undefined for anything else.
const rawText = (value: string): string | undefined => {
  if (!/^raw\s*\(/.test(value)) return undefined;
  const inner = balancedArgument(value, value.indexOf('('));
  return inner === undefined ? undefined : stringLiteral(inner);
};

// A column's `ops:` value: `raw("…")` unwrapped, or a named class such as `JsonbPathOps`.
const operatorClass = (value: string): string | undefined =>
  /^\w+$/.test(value) && value !== 'raw' ? value : rawText(value);

// The arguments of an `@@index(…)`-style attribute, read at the top level only, so a `type:` or a
// bracket inside a string, a `where:` or a column's modifiers is never taken for the index's own.
const parseIndexArguments = (kind: IndexKind, args: string): Omit<IndexEntry, 'annotations'> => {
  const named = new Map<string, string>();
  let columnList: string | undefined;
  for (const argument of splitTopLevel(args)) {
    const [key, value] = splitArgument(argument);
    if (key === undefined && columnList === undefined) columnList = value;
    else if (key !== undefined) named.set(key, value);
  }
  const list = named.get('fields') ?? columnList;
  const columns = list?.startsWith('[') ? splitTopLevel(balancedArgument(list, 0) ?? '') : [];

  const fields: string[] = [];
  const ops: Record<string, string> = {};
  for (const column of columns) {
    const field = column.match(/^\w+/)?.[0];
    if (!field) continue;
    fields.push(field);
    const open = column.indexOf('(');
    const modifiers = open === -1 ? [] : splitTopLevel(balancedArgument(column, open) ?? '');
    for (const modifier of modifiers) {
      const [key, value] = splitArgument(modifier);
      const opsValue = key === 'ops' ? operatorClass(value) : undefined;
      if (opsValue !== undefined) ops[field] = opsValue;
    }
  }

  const name = stringLiteral(named.get('name') ?? '') ?? stringLiteral(named.get('map') ?? '');
  const type = named.get('type');
  const where = named.get('where');
  return {
    kind,
    fields,
    ...(name !== undefined ? { name } : {}),
    ...(type && INDEX_TYPES.has(type) ? { type: type as IndexType } : {}),
    ...(Object.keys(ops).length ? { ops } : {}),
    ...(where !== undefined ? { where: rawText(where) ?? where } : {}),
  };
};

/**
 * Extract the doc-comment-bearing structure of every model from schema text.
 *
 * A run of `///` lines binds to whatever declaration immediately follows it (the
 * model header, a field, or an index attribute). A blank line or a plain `//`
 * comment breaks the binding.
 */
export const parseSchemaStructure = (schema: string): Map<string, ModelStructure> => {
  const result = new Map<string, ModelStructure>();

  // Capture optional leading `///` lines, the model name, and the body.
  // [^\S\n] is horizontal whitespace only, so the doc run stays adjacent to `model`.
  const modelRe =
    /((?:^[^\S\n]*\/\/\/[^\n]*\n)*)^[^\S\n]*model\s+(\w+)\s*\{([\s\S]*?)^[^\S\n]*\}/gm;

  for (const modelMatch of schema.matchAll(modelRe)) {
    const leadingDocs = modelMatch[1];
    const modelName = modelMatch[2];
    const body = modelMatch[3];

    const structure: ModelStructure = { fields: new Map(), indexes: [] };

    const modelAnno = parseTagClasses(leadingDocs);
    if (modelAnno) structure.annotations = modelAnno;

    let pending: string[] = [];
    for (const rawLine of body.split('\n')) {
      const line = rawLine.trim();

      if (!line) {
        pending = [];
        continue;
      }
      if (line.startsWith('///')) {
        pending.push(line);
        continue;
      }
      if (line.startsWith('//')) {
        pending = [];
        continue;
      }

      const anno = parseTagClasses(docText(pending));

      const statement = stripLineComment(line).trim();
      const indexMatch = statement.match(/^@@(index|unique|id|fulltext)\s*\(/);
      if (indexMatch) {
        const args = balancedArgument(statement, statement.indexOf('(')) ?? '';
        const entry: IndexEntry = {
          ...parseIndexArguments(INDEX_KINDS[indexMatch[1]], args),
          ...(anno ? { annotations: anno } : {}),
        };
        structure.indexes.push(entry);
        pending = [];
        continue;
      }
      if (line.startsWith('@@')) {
        pending = [];
        continue;
      }

      const fieldMatch = line.match(/^(\w+)\s+[A-Za-z_]/);
      if (fieldMatch && anno) structure.fields.set(fieldMatch[1], anno);
      pending = [];
    }

    result.set(modelName, structure);
  }

  return result;
};

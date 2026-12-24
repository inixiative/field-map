import { isEnumField, isScalarField } from './identifiers';
import { fieldOf } from './own';
import type { Annotations, FieldEntry, FieldMap } from './types';

/** The types a value inside JSON has. JSON keeps a date as text. */
const JSON_SCALAR_TYPES = ['String', 'Boolean', 'Int', 'Float', 'DateTime'] as const;

export type JsonScalarType = (typeof JSON_SCALAR_TYPES)[number];

/** A type's name: `String`, or `String[]` for a list. `String?` may be null, and `String?[]` is a list
 *  whose items may be. */
export type JsonTypeName = `${JsonScalarType}${'' | '?'}${'' | '[]'}`;

/** What a Json value holds: one value, or a list of them. `isNullable` says whether a value may be
 *  null: the one value, or an item of the list. */
export type JsonType = {
  readonly type: JsonScalarType;
  readonly isList: boolean;
  readonly isNullable: boolean;
};

/** What a Json column's tag says. With `typeBy`, that column of the same model decides each row's
 *  type, and `isList` says whether every row is a list: the type is then the items'. */
export type JsonTag = JsonType | { readonly typeBy: string; readonly isList: boolean };

const LIST = '[]';
const NULLABLE = '?';
const JSON_TAG = /(?<!\w)@json(?:Array)?\b/g;
const WELL_FORMED_TAG = /(?<!\w)@json(?:Array)?\(\s*(?:type|typeBy)\s*:\s*[^\s,()"]+\s*\)/g;
const TAG_FORMS =
  'write @json(typeBy: column), @jsonArray(type: String) or @jsonArray(typeBy: column)';

const withoutEnd = (name: string, end: string): string =>
  name.endsWith(end) ? name.slice(0, -end.length) : name;

const valueName = (name: string): string => withoutEnd(name, LIST);
const scalarName = (name: string): string => withoutEnd(valueName(name), NULLABLE);

/** Whether a name is a type JSON holds: `String`, `String[]`, or either with a `?`. */
export const isJsonTypeName = (name: unknown): name is JsonTypeName =>
  typeof name === 'string' && (JSON_SCALAR_TYPES as readonly string[]).includes(scalarName(name));

/** The type a name such as `String[]` stands for. In a column whose rows are all lists (`isList`),
 *  the name is the items': `String`. */
export const parseJsonType = (name: string, isList = false): JsonType => {
  if (!isJsonTypeName(name) || (isList && name.endsWith(LIST)))
    throw new Error(
      `'${name}' is not a type ${isList ? 'a list in JSON' : 'JSON'} holds: use ${JSON_SCALAR_TYPES.join(', ')}${isList ? '' : ", or a list of one ('String[]')"}, with '?' where a value may be null ('String?')`,
    );
  return {
    type: scalarName(name) as JsonScalarType,
    isList: isList || name.endsWith(LIST),
    isNullable: valueName(name).endsWith(NULLABLE),
  };
};

/** The name `parseJsonType` reads as this type. */
export const formatJsonType = ({ type, isList, isNullable }: JsonType): JsonTypeName =>
  `${type}${isNullable ? NULLABLE : ''}${isList ? LIST : ''}`;

/**
 * What a column's `@json(typeBy: key)`, `@jsonArray(type: String)` or `@jsonArray(typeBy: key)` says
 * it holds; null without a tag. Every reader asks here, so they agree on what the tag means.
 *
 * @throws when the tag is malformed, or sits on anything but a Json column.
 */
export const jsonTagOf = (field: FieldEntry | undefined): JsonTag | null => {
  const { json, jsonArray } = field?.annotations ?? {};
  const tag = json ?? jsonArray;
  if (!field || !tag) return null;
  if (!isScalarField(field) || field.type !== 'Json' || field.isList)
    throw new Error('@json and @jsonArray sit on a Json column');
  const isList = jsonArray !== undefined;
  const { type, typeBy } = tag;
  if ((json && jsonArray) || Object.keys(tag).length !== 1) throw new Error(TAG_FORMS);
  if (typeof typeBy === 'string') return { typeBy, isList };
  if (isList && typeof type === 'string') return parseJsonType(type, isList);
  throw new Error(TAG_FORMS);
};

/** Refuse a doc comment whose `@json` or `@jsonArray` the tag parser would skip or read in part. */
export const assertJsonTagText = (text: string): void => {
  const tags = text.match(JSON_TAG)?.length ?? 0;
  if (tags > 1 || tags !== (text.match(WELL_FORMED_TAG)?.length ?? 0))
    throw new Error(`${TAG_FORMS}, once: ${text.trim()}`);
};

/** Refuse a `@json` or `@jsonArray` tag on a model or an index: it describes a column. */
export const assertNoJsonTag = (annotations: Annotations | undefined, place: string): void => {
  if (annotations?.json ?? annotations?.jsonArray)
    throw new Error(`${place}: @json and @jsonArray sit on a Json column`);
};

/** Refuse a field's tag that is malformed, or whose `typeBy` names no text column beside it. */
export const assertJsonTag = (map: FieldMap, modelName: string, fieldName: string): void => {
  try {
    const tag = jsonTagOf(fieldOf(map, modelName, fieldName));
    if (!tag || !('typeBy' in tag)) return;
    const by = fieldOf(map, modelName, tag.typeBy);
    const isText = by && (isEnumField(by) || (isScalarField(by) && by.type === 'String'));
    if (!isText || by.isList)
      throw new Error(`typeBy: ${tag.typeBy} names no String or enum column of ${modelName}`);
  } catch (error) {
    throw new Error(`${modelName}.${fieldName}: ${(error as Error).message}`);
  }
};

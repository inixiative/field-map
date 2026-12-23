import { hasColumn, isScalarField } from './identifiers';
import { fieldOf } from './own';
import type { FieldEntry, FieldMap } from './types';

/** The types a value inside JSON has: JSON itself knows strings, numbers and booleans. */
export const JSON_VALUE_TYPES = ['String', 'Boolean', 'Int', 'Float'] as const;

export type JsonValueType = (typeof JSON_VALUE_TYPES)[number];

/** A type as `@json(type: ...)` names it: `String`, or `String[]` for a list. */
export type JsonTypeName = JsonValueType | `${JsonValueType}[]`;

/** What a Json value holds: one value, or a list of them. */
export type JsonType = { readonly type: JsonValueType; readonly isList: boolean };

/** What a Json column's `@json` tag says: its type, or the column of its model that decides it. */
export type JsonTag = JsonType | { readonly typeBy: string };

const isJsonValueType = (type: string): type is JsonValueType =>
  (JSON_VALUE_TYPES as readonly string[]).includes(type);

/** The type a name such as `String[]` stands for. */
export const parseJsonType = (name: string): JsonType => {
  const isList = name.endsWith('[]');
  const type = isList ? name.slice(0, -2) : name;
  if (!isJsonValueType(type))
    throw new Error(
      `'${name}' is not a type JSON holds: use ${JSON_VALUE_TYPES.join(', ')}, or a list of one ('String[]')`,
    );
  return { type, isList };
};

/**
 * What a column's `/// @json(type: "String[]")` or `/// @json(typeBy: key)` says it holds; null
 * without the tag. Every reader asks here, so they agree on what the tag means.
 *
 * @throws when the tag is malformed, or sits on anything but a Json column.
 */
export const jsonTagOf = (field: FieldEntry | undefined): JsonTag | null => {
  const tag = field?.annotations?.json;
  if (!field || !tag) return null;
  if (!isScalarField(field) || field.type !== 'Json' || field.isList)
    throw new Error('@json sits on a Json column');
  const { type, typeBy, ...others } = tag;
  const [unknown] = Object.keys(others);
  if (unknown !== undefined) throw new Error(`@json takes type or typeBy, not '${unknown}'`);
  if (typeof type === 'string' && typeBy === undefined) return parseJsonType(type);
  if (typeof typeBy === 'string' && type === undefined) return { typeBy };
  throw new Error('@json takes one of type or typeBy, as a name');
};

/** Refuse a field's `@json` tag that is malformed, or whose `typeBy` names no other column. */
export const assertJsonTag = (map: FieldMap, modelName: string, fieldName: string): void => {
  const fail = (problem: string): never => {
    throw new Error(`${modelName}.${fieldName}: ${problem}`);
  };
  let tag: JsonTag | null = null;
  try {
    tag = jsonTagOf(fieldOf(map, modelName, fieldName));
  } catch (error) {
    fail((error as Error).message);
  }
  if (!tag || !('typeBy' in tag)) return;
  const column = fieldOf(map, modelName, tag.typeBy);
  if (tag.typeBy === fieldName || !column || !hasColumn(column))
    fail(`@json(typeBy: ${tag.typeBy}) names no other column of ${modelName}`);
};

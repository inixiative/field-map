import { isScalarField } from './identifiers';
import { fieldOf } from './own';
import type { FieldEntry, FieldMap } from './types';
import { hasModelColumn } from './walk';

/** The types a value inside JSON has: JSON itself knows strings, numbers and booleans. */
const JSON_SCALAR_TYPES = ['String', 'Boolean', 'Int', 'Float'] as const;

export type JsonScalarType = (typeof JSON_SCALAR_TYPES)[number];

/** A type as `@json(type: ...)` names it: `String`, or `String[]` for a list. */
export type JsonTypeName = JsonScalarType | `${JsonScalarType}[]`;

/** What a Json value holds: one value, or a list of them. */
export type JsonType = { readonly type: JsonScalarType; readonly isList: boolean };

/** What a Json column's `@json` tag says: its type, or the column of its model that decides it. */
export type JsonTag = JsonType | { readonly typeBy: string };

const LIST = '[]';

const scalarName = (name: string): string =>
  name.endsWith(LIST) ? name.slice(0, -LIST.length) : name;

/** Whether a name is a type JSON holds: `String`, or `String[]`. */
export const isJsonTypeName = (name: unknown): name is JsonTypeName =>
  typeof name === 'string' && (JSON_SCALAR_TYPES as readonly string[]).includes(scalarName(name));

/** The type a name such as `String[]` stands for. */
export const parseJsonType = (name: string): JsonType => {
  if (!isJsonTypeName(name))
    throw new Error(
      `'${name}' is not a type JSON holds: use ${JSON_SCALAR_TYPES.join(', ')}, or a list of one ('String[]')`,
    );
  return { type: scalarName(name) as JsonScalarType, isList: name.endsWith(LIST) };
};

/** The name `parseJsonType` reads as this type. */
export const formatJsonType = ({ type, isList }: JsonType): JsonTypeName =>
  isList ? `${type}${LIST}` : type;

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
  if (tag.typeBy === fieldName || !hasModelColumn(map, modelName, tag.typeBy))
    fail(`@json(typeBy: ${tag.typeBy}) names no other column of ${modelName}`);
};

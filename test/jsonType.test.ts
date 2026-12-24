import { describe, expect, test } from 'bun:test';
import {
  formatJsonType,
  isJsonTypeName,
  jsonTagOf,
  parseJsonType,
  parseTagClasses,
} from '../src/index';
import { readPrismaSchema } from '../src/prisma/index';

const settingWith = (tag: string, field = 'value Json?') =>
  readPrismaSchema(`
model Setting {
  id    String @id
  key   String
  position Int
  /// ${tag}
  ${field}
  owner Owner? @relation(fields: [key], references: [id])
}
model Owner {
  id       String @id
  settings Setting[]
}
`).map;

const tagOn = (tag: string) => jsonTagOf(settingWith(tag).models.Setting?.fields.value);

describe('@json and @jsonArray: what a Json column holds', () => {
  test('a list of one type, or the column that decides the type', () => {
    expect(tagOn('@jsonArray(type: String)')).toEqual({
      type: 'String',
      isList: true,
      isNullable: false,
    });
    expect(tagOn('@jsonArray(typeBy: key)')).toEqual({ typeBy: 'key', isList: true });
    expect(tagOn('@json(typeBy: key)')).toEqual({ typeBy: 'key', isList: false });
    expect(tagOn('What it holds. @json( typeBy : key ) @search(fuzzy: true)')).toEqual({
      typeBy: 'key',
      isList: false,
    });
  });

  test('is null without a tag, on no field, and where the word is part of another', () => {
    expect(tagOn('@search(fuzzy: true)')).toBeNull();
    expect(tagOn('Ask ops@json.example first.')).toBeNull();
    expect(jsonTagOf(undefined)).toBeNull();
  });

  test('a map with a bad tag is never read', () => {
    const cases: Array<[string, string, string?]> = [
      ['@jsonArray(type: Text)', "Setting.value: 'Text' is not a type a list in JSON holds"],
      ['@jsonArray(type: String[])', "'String[]' is not a type a list in JSON holds"],
      ['@jsonArray(type: Decimal)', "'Decimal' is not a type"],
      ['@jsonArray(type: constructor)', "'constructor' is not a type"],
      ['@json(type: String)', 'write @json(typeBy: column)'],
      ['@jsonArray(type: true)', 'write @json(typeBy: column)'],
      ['@jsonArray(type: String, typeBy: key)', 'write @json(typeBy: column)'],
      ['@jsonArray(type: String | Int)', 'write @json(typeBy: column)'],
      ['@jsonArray(type: "String")', 'write @json(typeBy: column)'],
      ['@jsonArray(type: String', 'write @json(typeBy: column)'],
      ['@jsonArray(of: String)', 'write @json(typeBy: column)'],
      ['@jsonArray', 'write @json(typeBy: column)'],
      ['@json(typeBy: key) @jsonArray(type: String)', 'once'],
      ['@jsonArray(type: String) @jsonArray(type: Int)', 'once'],
      ['@jsonArray(type: String)', 'sit on a Json column', 'value String?'],
      ['@jsonArray(type: String)', 'sit on a Json column', 'value Json[]'],
      ['@jsonArray(type: String)', 'Setting: @json and @jsonArray sit on', '@@index([key])'],
      ['@json(typeBy: kind)', 'typeBy: kind names no String or enum column of Setting'],
      ['@json(typeBy: value)', 'names no String or enum column'],
      ['@json(typeBy: owner)', 'names no String or enum column'],
      ['@json(typeBy: position)', 'names no String or enum column'],
    ];
    for (const [tag, message, field] of cases)
      expect(() => settingWith(tag, field), tag).toThrow(message);
    expect(() =>
      readPrismaSchema('/// @json(typeBy: id)\nmodel Setting {\n  id String @id\n}\n'),
    ).toThrow('Setting: @json and @jsonArray sit on a Json column');
  });

  test('a hand-written map is held to the same forms', () => {
    const field = (annotations: object) =>
      ({ kind: 'scalar', type: 'Json', isList: false, annotations }) as never;
    expect(() => jsonTagOf(field({ json: { typeBy: 'key' }, jsonArray: { type: 'Int' } }))).toThrow(
      'write @json',
    );
    expect(() => jsonTagOf(field({ jsonArray: { type: 'Int', typeBy: 'key' } }))).toThrow(
      'write @json',
    );
    expect(parseTagClasses('@order(by: title)')).toEqual({ order: { by: 'title' } });
  });

  test('a ? says a value may be null, on every type', () => {
    for (const type of ['String', 'Boolean', 'Int', 'Float', 'DateTime'] as const) {
      const items = { type, isList: true, isNullable: true };
      expect(tagOn(`@jsonArray(type: ${type}?)`)).toEqual(items);
      expect(parseJsonType(`${type}?[]`)).toEqual(items);
      expect(parseJsonType(`${type}?`, true)).toEqual(items);
      expect(parseJsonType(`${type}?`)).toEqual({ ...items, isList: false });
    }
    expect(['Int??', '?', 'Int[]?', '?Int', 'Int ?'].map(isJsonTypeName)).toEqual(
      Array(5).fill(false),
    );
    expect(() => settingWith('@jsonArray(type: String[]?)')).toThrow('is not a type');
  });

  test('parseJsonType reads the names an app gives per key', () => {
    expect(parseJsonType('DateTime')).toEqual({
      type: 'DateTime',
      isList: false,
      isNullable: false,
    });
    expect(parseJsonType('Boolean', true)).toEqual({
      type: 'Boolean',
      isList: true,
      isNullable: false,
    });
    expect(['Int', 'Int[]', 'Int[][]', '[]', 'Json', 'toString', null].map(isJsonTypeName)).toEqual(
      [true, true, false, false, false, false, false],
    );
    expect(() => parseJsonType('Json')).toThrow('is not a type JSON holds');
    expect(() => parseJsonType('Int[]', true)).toThrow('is not a type a list in JSON holds');
    for (const name of ['Int', 'String[]', 'Int?', 'String?[]'])
      expect(formatJsonType(parseJsonType(name))).toBe(name as never);
  });
});

import { describe, expect, test } from 'bun:test';
import { formatJsonType, isJsonTypeName, jsonTagOf, parseJsonType } from '../src/index';
import { readPrismaSchema } from '../src/prisma/index';

const settingWith = (tag: string, field = 'value Json?') =>
  readPrismaSchema(`
model Setting {
  id    String @id
  key   String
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

describe('@json: what a Json column holds', () => {
  test('a type, a list of one, or the column that decides it', () => {
    expect(tagOn('@json(type: String)')).toEqual({ type: 'String', isList: false });
    expect(tagOn('@json(type: "String[]")')).toEqual({ type: 'String', isList: true });
    expect(tagOn('@json(type: Int[])')).toEqual({ type: 'Int', isList: true });
    expect(tagOn('@json(typeBy: key)')).toEqual({ typeBy: 'key' });
  });

  test('is null without the tag, and on no field', () => {
    expect(tagOn('@search(fuzzy: true)')).toBeNull();
    expect(jsonTagOf(undefined)).toBeNull();
  });

  test('a map with a bad tag is never read', () => {
    const cases: Array<[string, string, string?]> = [
      ['@json(type: Text)', "Setting.value: 'Text' is not a type JSON holds"],
      ['@json(type: "String[][]")', "'String[][]' is not a type JSON holds"],
      ['@json(type: constructor)', "'constructor' is not a type JSON holds"],
      ['@json(type: String, typeBy: key)', 'one of type or typeBy'],
      ['@json(type: true)', 'one of type or typeBy'],
      ['@json(of: String)', "not 'of'"],
      ['@json(type: String)', 'sits on a Json column', 'value String?'],
      ['@json(type: String)', 'sits on a Json column', 'value Json[]'],
      ['@json(typeBy: kind)', '@json(typeBy: kind) names no other column of Setting'],
      ['@json(typeBy: value)', 'names no other column'],
      ['@json(typeBy: owner)', 'names no other column'],
    ];
    for (const [tag, message, field] of cases)
      expect(() => settingWith(tag, field)).toThrow(message);
  });

  test('parseJsonType reads the names an app gives per key', () => {
    expect(parseJsonType('Boolean')).toEqual({ type: 'Boolean', isList: false });
    expect(['Int', 'Int[]', 'Int[][]', '[]', 'Json', 'toString', null].map(isJsonTypeName)).toEqual(
      [true, true, false, false, false, false, false],
    );
    expect(() => parseJsonType('Json')).toThrow('is not a type JSON holds');
    for (const name of ['Int', 'String[]'])
      expect(formatJsonType(parseJsonType(name))).toBe(name as never);
  });
});

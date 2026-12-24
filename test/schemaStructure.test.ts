import { describe, expect, it } from 'bun:test';
import { parseSchemaStructure } from '../src/prisma/v7/schemaStructure';
import type { IndexEntry } from '../src/types';

describe('parseSchemaStructure', () => {
  it('binds a /// annotation to the field directly below it', () => {
    const schema = `
model Category {
  id       String    @id
  parentId String?
  /// @tree(parent: true)
  parent   Category? @relation("tree", fields: [parentId], references: [id])
  children Category[] @relation("tree")
}
`;
    const structure = parseSchemaStructure(schema);
    const category = structure.get('Category');
    expect(category?.fields.get('parent')).toEqual({ tree: { parent: true } });
    // back-relation has no annotation
    expect(category?.fields.get('children')).toBeUndefined();
  });

  it('binds /// above the model to model-level annotations', () => {
    const schema = `
/// @domain(area: auth)
model Session {
  id String @id
}
`;
    expect(parseSchemaStructure(schema).get('Session')?.annotations).toEqual({
      domain: { area: 'auth' },
    });
  });

  it('parses indexes and binds /// above an index', () => {
    const schema = `
model Article {
  id     String @id
  title  String
  author String

  /// @search(fuzzy: true)
  @@index([title, author], name: "article_title_idx")
  @@unique([title])
}
`;
    const article = parseSchemaStructure(schema).get('Article');
    expect(article?.indexes).toEqual([
      {
        kind: 'index',
        fields: ['title', 'author'],
        name: 'article_title_idx',
        annotations: { search: { fuzzy: true } },
      },
      { kind: 'unique', fields: ['title'] },
    ]);
  });

  it('breaks the binding on a blank line or a plain // comment', () => {
    const schema = `
model Thing {
  id String @id

  /// @tree(parent: true)

  parent Thing? @relation(fields: [pid], references: [id])
  pid    String?

  /// @tree(root: true)
  // plain comment intervenes
  other  String
}
`;
    const thing = parseSchemaStructure(schema).get('Thing');
    expect(thing?.fields.get('parent')).toBeUndefined();
    expect(thing?.fields.get('other')).toBeUndefined();
  });

  it("records an index's type and each column's operator class", () => {
    const schema = `
model User {
  id    String @id
  email String
  data  Json
  title String

  @@index([email(ops: raw("gin_trgm_ops"))], type: Gin, map: "User_email_trgm_idx")
  @@index([data(ops: JsonbPathOps), title], type: Gin)
  @@index([title], type: Hash)
}
`;
    expect(parseSchemaStructure(schema).get('User')?.indexes).toEqual([
      {
        kind: 'index',
        fields: ['email'],
        name: 'User_email_trgm_idx',
        type: 'Gin',
        ops: { email: 'gin_trgm_ops' },
      },
      { kind: 'index', fields: ['data', 'title'], type: 'Gin', ops: { data: 'JsonbPathOps' } },
      { kind: 'index', fields: ['title'], type: 'Hash' },
    ]);
  });

  it('keeps a column whole when its modifiers hold commas', () => {
    const schema = `
model Post {
  id    String @id
  email String
  name  String

  @@index([email(sort: Desc, length: 10), name])
}
`;
    expect(parseSchemaStructure(schema).get('Post')?.indexes).toEqual([
      { kind: 'index', fields: ['email', 'name'] },
    ]);
  });

  it('reads only the top-level arguments of an index, after stripping a trailing comment', () => {
    const cases: [string, IndexEntry][] = [
      [
        '@@index([lane, attempts, id]) // backs the drain fetch: "this lane, oldest first"',
        { kind: 'index', fields: ['lane', 'attempts', 'id'] },
      ],
      [
        '@@index([email(ops: raw("gin_trgm_ops"))], type: Gin) // trigram search',
        { kind: 'index', fields: ['email'], type: 'Gin', ops: { email: 'gin_trgm_ops' } },
      ],
      ['@@index([email]) // (was type: Hash)', { kind: 'index', fields: ['email'] }],
      [
        '@@index([email(ops: raw ("gin_trgm_ops"))], type: Gin)',
        { kind: 'index', fields: ['email'], type: 'Gin', ops: { email: 'gin_trgm_ops' } },
      ],
      [
        '@@index([email(ops : raw("gin_trgm_ops"))], type : Gin)',
        { kind: 'index', fields: ['email'], type: 'Gin', ops: { email: 'gin_trgm_ops' } },
      ],
      [
        '@@index([email(ops: raw("a\\"b")), name], type: Gist)',
        { kind: 'index', fields: ['email', 'name'], type: 'Gist', ops: { email: 'a"b' } },
      ],
      [
        '@@index([email(ops: raw("a]b")), name(ops: raw("c)d"))], type: Gist)',
        {
          kind: 'index',
          fields: ['email', 'name'],
          type: 'Gist',
          ops: { email: 'a]b', name: 'c)d' },
        },
      ],
      [
        '@@index([email(ops: raw("gin_trgm_ops"))], where: { type: null, kind: "a, b" }, type: Gin)',
        {
          kind: 'index',
          fields: ['email'],
          type: 'Gin',
          ops: { email: 'gin_trgm_ops' },
          where: '{ type: null, kind: "a, b" }',
        },
      ],
      [
        '@@index([email], map: "by type: Hash")',
        { kind: 'index', fields: ['email'], name: 'by type: Hash' },
      ],
      [
        `@@index(where: raw("tags[1] = 'x'"), fields: [email(ops: raw("gin_trgm_ops"))], type: Gin)`,
        {
          kind: 'index',
          fields: ['email'],
          type: 'Gin',
          ops: { email: 'gin_trgm_ops' },
          where: "tags[1] = 'x'",
        },
      ],
      [
        '@@index(map: "idx[1]", fields: [email])',
        { kind: 'index', fields: ['email'], name: 'idx[1]' },
      ],
      [
        '@@unique([email], where: { name: "x" })',
        { kind: 'unique', fields: ['email'], where: '{ name: "x" }' },
      ],
    ];
    for (const [line, expected] of cases) {
      const schema = `model M {\n  id String @id\n  ${line}\n}\n`;
      expect([line, parseSchemaStructure(schema).get('M')?.indexes]).toEqual([line, [expected]]);
    }
  });

  it('handles @@id and @@fulltext index kinds', () => {
    const schema = `
model Pair {
  a String
  b String
  @@id([a, b])
  @@fulltext([a])
}
`;
    const pair = parseSchemaStructure(schema).get('Pair');
    expect(pair?.indexes).toEqual([
      { kind: 'id', fields: ['a', 'b'] },
      { kind: 'fulltext', fields: ['a'] },
    ]);
  });
});

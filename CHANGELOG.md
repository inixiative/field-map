## 0.4.1 — a Json value that may be null

A type's name takes a `?`: `Int?` may be null, and `Int?[]` is a list whose items may be. It works on
every type, in `@jsonArray(type: Int?)` and in the names an app gives per key for `typeBy`.
`JsonType` has a new `isNullable`.

Why: `contains: null` on a list means "has a null item" only where an item may be null. Anywhere else
a null in a rule is a value nobody gave.

## 0.4.0 — what a Json column holds

`/// @jsonArray(type: String)` says every row of a Json column holds a list of `String`.
`/// @json(typeBy: key)` and `/// @jsonArray(typeBy: key)` name the column that decides the type: one
value or a list, or always a list. `jsonTagOf(field)` reads the tag, `parseJsonType(name)` a type's
name, `formatJsonType(type)` writes it and `isJsonTypeName(name)` checks it. A tag in any other form
throws. `ScalarPath` allows no sub-path into a `@jsonArray` column. New types: `JsonTag`,
`JsonType`, `JsonTypeName`, `JsonScalarType`.

Why: a rule on a Json column had to look for text and for a list member at once, and an index on
the list can't answer both. The tag lives here, not in json-rules, so that every library reading the
map gets one answer. A single fixed type has no tag, because a plain column holds one better.

An `IndexEntry` now carries a partial index's `where:` as `where`, so a check can tell an index over
some rows from one over all of them.

## 0.3.0 — index type and operator classes

An `IndexEntry` now carries an explicit `type:` (`BTree`, `Hash`, `Gist`, `Gin`, `SpGist`, `Brin`) as
`type`, and each column's operator class as `ops`, keyed by field: a `raw("…")` value unwrapped, or
Prisma's named class (`JsonbPathOps`). Both Prisma readers set them. New type: `IndexType`.

Fixes, read at the top level of the index's arguments after stripping a trailing comment:
- An index line ending in a `//` comment was dropped (or the comment read as arguments). A
  regenerated map now lists those indexes; template, Kingdom, Tribe and veil-td each gain
  `JobOutbox`'s.
- A column whose modifiers hold a comma (`email(sort: Desc, length: 10)`) was read as two columns.
- A `name:`, `map:` or `type:`, or a bracket, inside a string, a `where:` or a column's modifiers was
  taken for the index's own.

Why: an index's method and operator class say what queries it serves. Template's trigram search
kept a hand list of the 25 columns with a `gin_trgm_ops` GIN index, and its attribute check re-read
the `.prisma` files with its own regex to find `type: Gin`; both restated what the schema says
because the map dropped it.

## 0.2.0 — hasToOneRelation and hasModelColumn

Adds `hasToOneRelation(map, model, field)` and `hasModelColumn(map, model, field)` so callers can
check whether a model declares a to-one relation or a scalar/enum column without open-coding
`fieldOf` + `kind`/`isList`/`hasColumn` checks.

## 0.1.3 — KEY_SEPARATOR, separatedKey and separatedKeyParts

Adds `KEY_SEPARATOR` (`'\u0000'`), `separatedKey(...parts)`, and `separatedKeyParts(key)` so
in-memory composite keys built from schema name parts (resources, actions, fields, paths) share one
helper and one separator instead of hand-rolling raw `\u0000` string interpolation across `field-map`,
`json-rules`, and `permissions`. Nullish parts normalize to `''`; arbitrary row data that may
contain NUL bytes still goes through a row-key encoding first.

## 0.1.2 — isUnique on scalar and enum fields, and uniqueKeysOf

A field-level `@unique` now sets `isUnique: true` on its scalar or enum field. Both Prisma readers
set it on every scalar and enum field. A key over several fields stays an `indexes` entry of kind
`unique` and marks none of its fields, the same split as `isId` and `@@id`.

`uniqueKeysOf(map, model)` returns every unique key of a model as its field names: the field-level
`@id` and `@unique` keys in map order, then each `@@id` and `@@unique` index. A field of a compound
`@@id` carries `isId` but is not a key on its own, so it appears only inside its index; reading
`isId` field by field gets that wrong.

Why: the template's factory contract test checks that every unique key a factory fills changes with
the sequence (a faker-only default collides by chance; it held a Zealot production deploy). It
needs every unique key of a model. The map recorded `@@unique` and not `@unique`, Prisma 7 ships no
runtime data model to read instead, and each consumer was stitching the keys together itself.

## 0.1.1 — modelOf / fieldOf over a literal map

Fix: over a literal map (`typeof prismaMap`, no index signature), `modelOf` and `fieldOf` typed
their result `{}`, because `M['models'][string]` doesn't index an object with known keys. They now
type it as the union of the map's models, and of their fields. Found moving template onto 0.1.0
(`Object.entries(modelOf(prismaMap, model)?.fields ?? {})`).

## 0.1.0 — the schema map in one package, with compile-time paths

Unreleased. Why: the map every building block reads was written twice (prisma-map's `PrismaMap`
and json-rules' `FieldMap`, "structurally compatible" by comment), every app cast between them
(`as unknown as FieldMap`), four app scripts finished prisma-map's output by hand, and four
converters read JSON Schema or OpenAPI into a map. Aron, 2026-11-18: one package, "with prisma-map
folded into it as the Prisma reader", plus typed paths. Plan: inixiative
`docs/plans/field-map-package.md`, after an adversarial review and a duplication audit.

- **The types**, from prisma-map and json-rules: `FieldMap` (`{ models, enums }`), `ModelEntry`,
  `ScalarField` / `EnumField` / `RelationField` (`FieldEntry`), indexes, annotations, defaults, the
  `DbIdentifier` / `DbValue` brands. Readonly throughout, so a generated `as const` map needs no
  cast; `FieldMapDraft` to build one in place. A scalar's `type` is a `ScalarType`.
- **The Prisma readers** (`@inixiative/field-map/prisma`): `readPrismaClientV7`,
  `readPrismaClientV6`, `readPrismaSchema` return `{ map, unsupportedColumns }`: sorted, enums
  registered, `@ignore` / `@@ignore` left out, `Unsupported(...)` columns apart, an unknown scalar
  type refused. Were prisma-map's `buildPrismaMapV7` / `V6`, which returned a bare `PrismaMap`.
- **`field-map generate`**: the CLI that replaces the apps' `generatePrismaMap.ts`, writing
  `fieldMapModuleSource` (`as const satisfies FieldMap`, its type, `unsupportedColumns`).
- **Readers**: `own`, `ownEntry`, `modelOf`, `fieldOf` (from json-rules), `fieldAtPath`,
  `relationTarget`, `relationTargetOf`; prisma-map's `getRelations` → `relationsOf` (`RelationInfo`
  gains `isRequired`; `relationName`, which held the field name, is `field`), `getColumns` →
  `columnsOf`, `pickColumns`, `relationForeignKey`, `tableName`, `columnName`, `storedValue`,
  `hasColumn`, `isScalarField`, `isEnumField`, `parseTagClasses`. All own-property only.
- **`fieldMapFromJsonSchema(schema, { model, document? })`**: json-rules #45's `lensFromJsonSchema`,
  returning the map, and resolving any local pointer (OpenAPI `#/components/schemas/…`) against
  `document`.
- **Path types**: `ModelNameOf`, `FieldNameOf`, `ScalarFieldNameOf`, `RelationFieldNameOf`,
  `RelationTargetOf`, `RelationPathTarget`, `IsToMany`, `ScalarPath`, `RelationPath`; `string` over
  a non-literal map. Held to a type budget in the check.

import { describe, expect, test } from 'bun:test';
import { KEY_SEPARATOR, separatedKey, separatedKeyParts } from '../src/index';

describe('separatedKey & separatedKeyParts', () => {
  test('joins schema name parts with KEY_SEPARATOR without colliding on : or .', () => {
    expect(KEY_SEPARATOR).toBe('\u0000');
    expect(separatedKey('db:User', 'user.rotateJwts')).not.toBe(
      separatedKey('db:User:user', 'rotateJwts'),
    );
    expect(separatedKey('db:User', 'read')).toBe(`db:User${KEY_SEPARATOR}read`);
    expect(separatedKey('a', 'b', 'c')).not.toBe(separatedKey('a', 'b.c'));
  });

  test('normalizes undefined and null parts to empty strings while preserving arity', () => {
    expect(separatedKey('db:Space', 'read', undefined, '')).toBe(
      separatedKey('db:Space', 'read', null, ''),
    );
    expect(separatedKey('db:Space', 'read')).not.toBe(separatedKey('db:Space', 'read', undefined));
    expect(separatedKey()).toBe('');
    expect(separatedKey('only')).toBe('only');
  });

  test('separatedKeyParts is the exact inverse of separatedKey for non-empty part lists', () => {
    expect(separatedKeyParts(separatedKey('db:User', 'user.rotateJwts'))).toEqual([
      'db:User',
      'user.rotateJwts',
    ]);
    expect(separatedKeyParts(separatedKey('db:Space', 'read', undefined, 'a.b'))).toEqual([
      'db:Space',
      'read',
      '',
      'a.b',
    ]);
    expect(separatedKeyParts(separatedKey('only'))).toEqual(['only']);
  });
});

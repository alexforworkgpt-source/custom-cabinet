/**
 * Create/edit pages must be guarded by the same permission the backend checks
 * when the form is submitted (`require_permission(...)` in app/cabinet/routes/admin_*.py);
 * otherwise a role with only `:read` opens the form and gets 403 on save.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { EXPECTED } from './test/adminWritePermissions';

function routePermission(src: string, path: string): string | null {
  const at = src.indexOf(`path="${path}"`);
  if (at < 0) return null;
  const m = /<PermissionRoute\s+permission="([^"]+)"/.exec(src.slice(at, at + 400));
  return m ? m[1] : null;
}

describe('admin create/edit route permissions', () => {
  const app = readFileSync(resolve(__dirname, 'App.tsx'), 'utf8');

  it('each route requires the permission of its save endpoint', () => {
    const actual = Object.fromEntries(
      Object.keys(EXPECTED).map((p) => [p, routePermission(app, p)]),
    );
    expect(actual).toEqual(EXPECTED);
  });
});

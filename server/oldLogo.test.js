// The old SUNSKY logos (the blue S with the orange sun, and the sun with "Vliegvakanties") were taken
// out of the platform on 23 Dec 2026 and may never come back. This fails the test run when one of the
// files returns under any name, or when code points at its old address.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OLD_LOGOS = new Map([
  ['cec5b99e04eb10cebd95f57b86a30e2717068bc0fa0550ef0614b8bca9868d43', 'logo.png'],
  ['5e36caf73a5042647231f93d8ab948653a998438c9b9ea6cadc7321324c5ba44', 'sunsky-vakanties-logo.png'],
  ['e06daa4a1a010a377fe1773d9f7951d902737b3fa2f6fd1f0e83ddd46fc6fe00', 'favicon.svg'],
  ['43ee9c6848b997d5c66966d00ddb1e3d51d106d3103638ffa231fa32b4c4c0ee', 'logo.png'],
  ['59747f752ef7a15e26a736d95f7e60de9c204933c4bbaddfcc1a002599ede7fa', 'voucher_logo.png'],
  ['1168a21b53e39605c26da5f67a1ca78f337f0a85ce55862aac1390511d8b1479', 'sunsky-icon.png'],
]);
const files = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name));

describe('the old logo', () => {
  it('is no file of the website', () => {
    const found = ['public', 'src/assets'].flatMap(files)
      .filter((f) => OLD_LOGOS.has(crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')));
    expect(found).toEqual([]);
  });

  it('is named by no code; only the server knows its old address, to send it on', () => {
    const found = [path.join(ROOT, 'index.html'), ...files('src'), ...files('server')]
      .filter((f) => /\.(js|jsx|html|css|json)$/.test(f) && !f.endsWith('oldLogo.test.js') && /sunsky-icon/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(ROOT, f).replace(/\\/g, '/'));
    expect(found).toEqual(['server/index.js']);
  });
});

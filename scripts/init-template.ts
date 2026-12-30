import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stdin as input, stdout as output } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const EMAIL_RE = /^[^\s@<>"'&{}]+@[^\s@<>"'&{}]+\.[^\s@<>"'&{}]+$/;
const DEFAULT_DESCRIPTION =
  'Local-first Svelte 5 PWA with OPFS SQLite WASM self-hosted with Docker and Caddy.';

function toSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toDefaultShortName(value: string): string {
  if (value.length <= 12) return value;
  const sliced = value.slice(0, 12);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace >= 3 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function toMonogram(value: string): string {
  const words = value
    .trim()
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`.toUpperCase();
  }
  const single = words[0] ?? '';
  return (single.slice(0, 2) || 'AP').toUpperCase();
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function escapeJsSingle(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

function replaceInFile(relPath: string, replacements: ReadonlyArray<[string, string]>): boolean {
  const fullPath = join(ROOT, relPath);
  if (!existsSync(fullPath)) return false;

  const original = readFileSync(fullPath, 'utf8');
  let updated = original;

  for (const [pattern, replacement] of replacements) {
    updated = updated.replaceAll(pattern, () => replacement);
  }

  if (updated === original) return false;
  writeFileSync(fullPath, updated, 'utf8');
  return true;
}

async function main(): Promise<void> {
  const rl = createInterface({ input, output });

  try {
    console.log('\nSelf-Hosted 2-Local-SQLite Template Initializer\n');

    const rawName = (await rl.question('App display name (e.g. My SQLite App): ')).trim();
    if (!rawName) {
      throw new Error('App display name is required.');
    }
    if (/[<>{}]/.test(rawName)) {
      throw new Error('App display name cannot contain <, >, {, or }.');
    }

    const rawDescription = (
      await rl.question(`Short app description [${DEFAULT_DESCRIPTION}]: `)
    ).trim();
    const description = rawDescription || DEFAULT_DESCRIPTION;
    if (/[<>{}]/.test(description)) {
      throw new Error('App description cannot contain <, >, {, or }.');
    }

    const defaultShortName = toDefaultShortName(rawName);
    const rawShortName = (await rl.question(`PWA short name [${defaultShortName}]: `)).trim();
    const shortName = rawShortName || defaultShortName;
    if (/[<>{}]/.test(shortName)) {
      throw new Error('PWA short name cannot contain <, >, {, or }.');
    }

    const defaultSlug = toSlug(rawName).slice(0, 57).replace(/-+$/, '');
    const rawSlug = (await rl.question(`Package / Compose slug [${defaultSlug}]: `)).trim();
    const slug = toSlug(rawSlug || defaultSlug);
    if (!slug || slug.length > 57) {
      throw new Error('Slug must be 1–57 lowercase alphanumeric/hyphen characters.');
    }

    const rawDomain = (await rl.question('Production domain (e.g. myapp.com): ')).trim();
    const domain =
      rawDomain
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/[/?#].*$/, '')
        .replace(/\.+$/, '') || 'example.com';

    if (!DOMAIN_RE.test(domain)) {
      throw new Error(`Invalid domain "${domain}". Use a bare hostname like myapp.com.`);
    }

    const defaultSupportEmail = `support@${domain}`;
    const rawSupportEmail = (
      await rl.question(`Support / contact email [${defaultSupportEmail}]: `)
    ).trim();
    const supportEmail =
      (rawSupportEmail || defaultSupportEmail).replace(/^mailto:/i, '').trim() ||
      defaultSupportEmail;
    if (!EMAIL_RE.test(supportEmail)) {
      throw new Error(`Invalid support email address "${supportEmail}".`);
    }

    const defaultSecurityEmail = `security@${domain}`;
    const rawSecurityEmail = (
      await rl.question(`Security disclosure email [${defaultSecurityEmail}]: `)
    ).trim();
    const securityEmail =
      (rawSecurityEmail || defaultSecurityEmail).replace(/^mailto:/i, '').trim() ||
      defaultSecurityEmail;
    if (!EMAIL_RE.test(securityEmail)) {
      throw new Error(`Invalid security email address "${securityEmail}".`);
    }

    const rawOwner = (await rl.question('Copyright / owner name [App Starter]: ')).trim();
    const owner = rawOwner || 'App Starter';
    if (/[<>{}]/.test(owner)) {
      throw new Error('Owner name cannot contain <, >, {, or }.');
    }

    const now = new Date();
    const todayIso = now.toISOString().slice(0, 10);
    const currentYear = String(now.getUTCFullYear());
    const expiresDate = new Date(
      Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate()),
    );
    const securityExpires = `${expiresDate.toISOString().slice(0, 10)}T00:00:00Z`;

    const htmlName = escapeHtml(rawName);
    const monogram = escapeHtml(toMonogram(rawName));
    const htmlDescription = escapeHtml(description);
    const htmlOwner = escapeHtml(owner);
    const xmlName = escapeXml(rawName);
    const xmlDescription = escapeXml(description);
    const envEscapedName = rawName.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
    const jsEscapedName = escapeJsSingle(rawName);
    const jsEscapedShortName = escapeJsSingle(shortName);
    const jsEscapedDescription = escapeJsSingle(description);
    const isOriginalAuthor = owner.trim().toLowerCase() === 'pravin raja r';
    const originalCopyright =
      currentYear === '2026'
        ? 'Copyright (c) 2026 Pravin Raja R'
        : `Copyright (c) 2026-${currentYear} Pravin Raja R`;
    const licenseCopyright = isOriginalAuthor
      ? originalCopyright
      : `Copyright (c) ${currentYear} ${owner}\nCopyright (c) 2026 Pravin Raja R`;

    const supportSecurityLinkOld = [
      '      <a',
      '        href="mailto:security@example.com?subject=%5BSECURITY%5D%20Vulnerability%20Report"',
      '        class="rounded-sm font-medium text-accent hover:underline"',
      '      >',
      '        security@example.com',
      '      </a>',
    ].join('\n');

    const supportSecurityLinkNew = [
      '      <a',
      `        href="mailto:${securityEmail}?subject=%5BSECURITY%5D%20Vulnerability%20Report"`,
      '        class="rounded-sm font-medium text-accent hover:underline"',
      '      >',
      `        ${securityEmail}`,
      '      </a>',
    ].join('\n');

    const targets: ReadonlyArray<[string, ReadonlyArray<[string, string]>]> = [
      ['package.json', [['"name": "app-self-hosted-2-local-sqlite"', `"name": "${slug}"`]]],
      [
        'docker-compose.yml',
        [
          ['name: app-self-hosted-2-local-sqlite', `name: ${slug}`],
          ['App Self-Hosted SQLite', envEscapedName],
        ],
      ],
      ['Dockerfile', [['App Self-Hosted SQLite', envEscapedName]]],
      ['infra/caddy/Caddyfile', [['yourdomain.com', domain]]],
      [
        '.github/workflows/deploy.yml',
        [
          ['App Self-Hosted SQLite', envEscapedName],
          ['example.com', domain],
        ],
      ],
      [
        '.devcontainer/devcontainer.json',
        [['"name": "app-self-hosted-2-local-sqlite"', `"name": "${slug}"`]],
      ],
      [
        'index.html',
        [
          ['App Self-Hosted SQLite', htmlName],
          [DEFAULT_DESCRIPTION, htmlDescription],
          ['example.com', domain],
        ],
      ],
      [
        'vite.config.ts',
        [
          ["name: 'App Self-Hosted SQLite'", `name: '${jsEscapedName}'`],
          ["short_name: 'App SQLite'", `short_name: '${jsEscapedShortName}'`],
          [`'${DEFAULT_DESCRIPTION}'`, `'${jsEscapedDescription}'`],
        ],
      ],
      [
        'src/client/pages/Landing.svelte',
        [
          ['App Self-Hosted SQLite', htmlName],
          [DEFAULT_DESCRIPTION, htmlDescription],
        ],
      ],
      [
        'src/client/shared/components/SideNav.svelte',
        [
          ['App Starter', htmlName],
          ['<span aria-hidden="true">AS</span>', `<span aria-hidden="true">${monogram}</span>`],
          ['\n            AS\n', `\n            ${monogram}\n`],
        ],
      ],
      [
        'src/client/shared/storage/backup.ts',
        [["filenamePrefix = 'local-backup'", `filenamePrefix = '${slug}-backup'`]],
      ],
      [
        'src/client/shared/storage/opfs-storage.ts',
        [
          ["filenamePrefix = 'local-sqlite-backup'", `filenamePrefix = '${slug}-sqlite'`],
          [
            "filenamePrefix = 'local-sqlite-encrypted'",
            `filenamePrefix = '${slug}-sqlite-encrypted'`,
          ],
        ],
      ],
      [
        'src/client/shared/db/sqlite.ts',
        [
          [
            "const SYNC_CHANNEL = 'app-sqlite-sync';",
            `const SYNC_CHANNEL = '${slug}-sqlite-sync';`,
          ],
          [
            "const LEADER_LOCK_NAME = 'app-self-hosted-sqlite-opfs-lock';",
            `const LEADER_LOCK_NAME = '${slug}-opfs-lock';`,
          ],
        ],
      ],
      [
        'src/client/pages/Support.svelte',
        [
          [supportSecurityLinkOld, supportSecurityLinkNew],
          ['support@example.com', supportEmail],
        ],
      ],
      ['src/client/pages/Refunds.svelte', [['support@example.com', supportEmail]]],
      ['src/client/pages/Terms.svelte', [['App Starter', htmlOwner]]],
      ['LICENSE', [['Copyright (c) 2026 Pravin Raja R', licenseCopyright]]],
      ['README.md', [['© 2026 Pravin Raja R', `© ${currentYear} ${owner}`]]],
      ['CODE_OF_CONDUCT.md', [['support@example.com', supportEmail]]],
      ['SUPPORT.md', [['support@example.com', supportEmail]]],
      ['SECURITY.md', [['security@example.com', securityEmail]]],
      [
        'src/client/router.ts',
        [
          [
            "export const APP_TITLE = 'App Self-Hosted SQLite';",
            `export const APP_TITLE = '${jsEscapedName}';`,
          ],
        ],
      ],
      [
        '.env.example',
        [
          ['App Self-Hosted SQLite', envEscapedName],
          ['myapp.com', domain],
        ],
      ],
      ['public/robots.txt', [['example.com', domain]]],
      ['public/sitemap.xml', [['example.com', domain]]],
      [
        'public/rss.xml',
        [
          ['example.com', domain],
          ['App Self-Hosted SQLite', xmlName],
          ['Local-first web application.', xmlDescription],
        ],
      ],
      [
        'public/llms.txt',
        [
          ['App Self-Hosted SQLite', rawName],
          ['Local-first web application.', description],
        ],
      ],
      [
        'public/llms-full.txt',
        [
          ['App Self-Hosted SQLite', rawName],
          ['Local-first web application.', description],
        ],
      ],
      [
        'public/humans.txt',
        [['Role: Maintainer', `Maintainer: ${owner}\nContact: ${supportEmail}`]],
      ],
      [
        'public/.well-known/gpc.json',
        [['"lastUpdate": "2026-12-12"', `"lastUpdate": "${todayIso}"`]],
      ],
      [
        'public/.well-known/security.txt',
        [
          ['security@example.com', securityEmail],
          ['Expires: 2027-12-01T00:00:00Z', `Expires: ${securityExpires}`],
          ['example.com', domain],
        ],
      ],
    ];

    const changed: string[] = [];
    for (const [file, rules] of targets) {
      if (replaceInFile(file, rules)) {
        changed.push(file);
      }
    }

    console.log(`\nUpdated ${changed.length} file(s):`);
    for (const file of changed) {
      console.log(`  - ${file}`);
    }
    console.log('\nNext: run `bun run lint:fix && bun run check && bun run build`.\n');
  } finally {
    rl.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nTemplate init failed: ${message}`);
  process.exit(1);
});

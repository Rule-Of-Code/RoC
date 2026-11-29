/**
 * Laws that quote an expression or a URL in a finding keep the quote, and
 * replace only the parts shaped like a secret with <redacted>: the userinfo
 * of a URL, the value of a query parameter named like a key, token, secret,
 * password, signature, sig or auth, and a match of the secret patterns. A
 * quote without such a part is byte for byte what it was.
 *
 * The three places: codeExcerpt (five laws), Proxy Target Keeps Origin Host
 * (TypeScript and Python), and the hardcoded-URL finding of Environment
 * Security Enforcement.
 */
import fs from 'fs';
import path from 'path';

import { StartupRequestFanOutLaw } from '../../src/checkers/client-deploy-laws/startup-request-fan-out';
import { ProxyTargetKeepsOriginHostLaw } from '../../src/checkers/edge-deploy-laws/proxy-target-keeps-origin-host';
import { EnvironmentSecurityEnforcementLaw } from '../../src/checkers/security-laws/environment-security-enforcement';
import { codeExcerpt } from '../../src/utils/code-excerpt';
import { FileUtils } from '../../src/utils/file-utils';
import { redactSecrets } from '../../src/utils/security/secret-matches';
import {
  ctx,
  manifest,
  project,
  removeProjects,
} from '../checkers/toolkit-fixture';
import { makeTempDir } from '../helpers/temp-dirs';

afterAll(removeProjects);

/** Invented for this test; shaped like no real key. */
const INVENTED = 'qzinvented0042xx';

/** codeExcerpt as it was: whitespace collapsed, cut to 60 with "...". */
const excerptBefore = (code: string): string => {
  const text = code.replace(/\s+/g, ' ');
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
};

describe('redactSecrets', () => {
  it.each([
    [
      'a query parameter named api_key',
      `https://api.example.dev/v1/items?api_key=${INVENTED}&page=2`,
      'https://api.example.dev/v1/items?api_key=<redacted>&page=2',
    ],
    [
      'the userinfo of a URL',
      `https://admin:${INVENTED}@db.example.dev/app`,
      'https://<redacted>@db.example.dev/app',
    ],
    [
      'a query parameter named X-Amz-Signature',
      `https://cdn.example.dev/f.png?X-Amz-Signature=${INVENTED}`,
      'https://cdn.example.dev/f.png?X-Amz-Signature=<redacted>',
    ],
    [
      'query parameters named sig and auth',
      `https://hooks.example.dev/in?sig=${INVENTED}&auth=${INVENTED}`,
      'https://hooks.example.dev/in?sig=<redacted>&auth=<redacted>',
    ],
    [
      'a password assignment, name and quotes kept',
      `fetch(url, { headers: { password: "${INVENTED}" } })`,
      'fetch(url, { headers: { password: "<redacted>" } })',
    ],
    [
      'a bearer token, the word kept',
      `headers: { Authorization: 'Bearer ${INVENTED}${INVENTED}' }`,
      "headers: { Authorization: 'Bearer <redacted>' }",
    ],
  ])('redacts %s', (_label, text, expected) => {
    expect(redactSecrets(text)).toBe(expected);
  });

  it.each([
    'https://api.example.dev/v1/items?page=2&sort=name',
    'https://www.w3.org/2000/svg',
    'new URL(incoming.pathname + incoming.search, env.ORIGIN)',
    'fetch(`${base}/author?author=ann&page=1`)',
    'href={user.profileUrl}',
  ])('leaves a text without a secret-shaped part as it is: %s', text => {
    expect(redactSecrets(text)).toBe(text);
  });
});

describe('codeExcerpt keeps the quote, not the secret-shaped part', () => {
  it('a token in a query string is redacted, the rest kept', () => {
    expect(
      codeExcerpt(`fetch("https://api.example.dev?token=${INVENTED}")`)
    ).toBe('fetch("https://api.example.dev?token=<redacted>")');
  });

  it.each([
    'fetch(`${API}/users/${id}`)',
    'router.push(searchParams.get("next") ?? "/")',
    '<div dangerouslySetInnerHTML={{ __html: marked(post.body) }} />',
    `const   a =\n  "${'x'.repeat(80)}"`,
  ])('a quote without such a part is what it was: %s', code => {
    expect(codeExcerpt(code)).toBe(excerptBefore(code));
  });
});

describe('Proxy Target Keeps Origin Host keeps the secret-shaped part out of its quote', () => {
  it('TypeScript: a key in the resolved input is redacted', () => {
    const worker = [
      'export default {',
      '  async fetch(request: Request, env: { ORIGIN: string }) {',
      '    const incoming = new URL(request.url);',
      `    const target = new URL(incoming.pathname + "?api_key=${INVENTED}", env.ORIGIN);`,
      '    return fetch(target);',
      '  },',
      '};',
      '',
    ].join('\n');
    const [finding = ''] =
      ProxyTargetKeepsOriginHostLaw.check(
        ctx(project({ 'src/worker.ts': worker }))
      ).violations ?? [];
    expect(finding).toContain('(incoming.pathname + "?api_key=<redacted>")');
    expect(finding).not.toContain(INVENTED);
  });

  it('Python: a key in the joined path is redacted', () => {
    const py = [
      'from urllib.parse import urljoin',
      'import httpx',
      '',
      '@app.api_route("/{path:path}")',
      'async def proxy(request: Request, path: str):',
      `    target = urljoin(ORIGIN, path + "?token=${INVENTED}")`,
      '    async with httpx.AsyncClient() as client:',
      '        return await client.get(target)',
      '',
    ].join('\n');
    const [finding = ''] =
      ProxyTargetKeepsOriginHostLaw.check(ctx(project({ 'app/proxy.py': py })))
        .violations ?? [];
    expect(finding).toMatch(/^app\/proxy\.py:6:/);
    expect(finding).not.toContain(INVENTED);
  });
});

describe('the hardcoded-URL finding keeps the secret-shaped part out', () => {
  const urlFindings = (source: string): string[] => {
    const dir = makeTempDir('roc-url-redact-');
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'url-redact', version: '1.0.0' })
    );
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src', 'api.ts'), source);
    return (
      EnvironmentSecurityEnforcementLaw.check({
        projectRoot: dir,
        config: FileUtils.getMinimalDefaultConfig(),
      }).violations?.filter(v => /Hardcoded URL/.test(v)) ?? []
    );
  };

  // A URL with userinfo is not reported as a hardcoded URL by this analyzer;
  // the userinfo case is covered by redactSecrets above.
  it('a key in the query is redacted, the rest of the URL kept', () => {
    const found = urlFindings(
      `export const api = 'https://api.example.dev/app?page=2&apikey=${INVENTED}';\n`
    );
    expect(found).toEqual([
      'src/api.ts: Hardcoded URL detected: https://api.example.dev/app?page=2&apikey=<redacted>',
    ]);
  });

  it('a URL without such a part is quoted as before (control)', () => {
    const found = urlFindings(
      "export const api = 'https://api.example.dev/v1?page=2';\n"
    );
    expect(found).toEqual([
      expect.stringContaining(
        'Hardcoded URL detected: https://api.example.dev/v1?page=2'
      ),
    ]);
  });
});

describe('Startup Request Fan-Out quotes a literal URL with its secret-shaped part redacted', () => {
  const page = (first: string): string =>
    [
      "import { Component, OnInit, inject } from '@angular/core';",
      "import { HttpClient } from '@angular/common/http';",
      "@Component({ selector: 'app-profile', template: '<p>profile</p>' })",
      'export class ProfilePage implements OnInit {',
      '  private http = inject(HttpClient);',
      '  ngOnInit(): void {',
      `    this.http.get('${first}').subscribe();`,
      "    this.http.get('/api/stats').subscribe();",
      "    this.http.get('/api/friends').subscribe();",
      "    this.http.get('/api/badges').subscribe();",
      "    this.http.post('/api/seen', {}).subscribe();",
      "    this.http.get('/api/feed').subscribe();",
      '  }',
      '}',
    ].join('\n');
  const run = (first: string) =>
    StartupRequestFanOutLaw.check(
      ctx(
        project({
          'package.json': manifest({
            '@angular/core': '20.0.0',
            '@angular/common': '20.0.0',
          }),
          'src/app/profile.page.ts': page(first),
        })
      )
    );

  it('a key in the query of a literal URL is redacted; the verdict and the counts are the same', () => {
    const plain = run('/api/part1?page=2');
    const keyed = run(`/api/part1?api_key=${INVENTED}`);
    expect(keyed.passed).toBe(plain.passed);
    expect(keyed.violations).toHaveLength(plain.violations?.length ?? 0);
    expect(keyed.violationDetails).toHaveLength(
      plain.violationDetails?.length ?? 0
    );
    const text = JSON.stringify([keyed.violations, keyed.violationDetails]);
    expect(text).toContain("'/api/part1?api_key=<redacted>'");
    expect(text).not.toContain(INVENTED);
  });

  it('a literal URL without such a part is quoted as before (control)', () => {
    const result = run('/api/me');
    const text = JSON.stringify([result.violations, result.violationDetails]);
    expect(text).toContain("'/api/me'");
    expect(text).toContain("'/api/stats'");
  });
});

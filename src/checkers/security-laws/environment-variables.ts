/**
 * Environment Variables Security Law
 * Ensures no production secrets are committed to version control
 */

import type { LawCheckContext, LawResult } from '../../types/law.types';
import { FileUtils } from '../../utils/file-utils';
import { readPublishableFiles } from '../../utils/git/git-layout';
import { PathOperations } from '../../utils/path-operations';
import { SecretManagementAnalyzer } from '../../utils/security/secret-management';
import {
  describeSecretMatch,
  secretMatches,
  type SecretPattern,
} from '../../utils/security/secret-matches';
import { SecurityLawBase } from './security-law-base';

const SECRET_PATTERNS: readonly SecretPattern[] = [
  {
    kind: 'api key assignment',
    pattern: /api[_-]?key\s*[=:]\s*["'][^"']{10,}["']/gi,
  },
  {
    kind: 'password assignment',
    pattern: /password\s*[=:]\s*["'][^"']{5,}["']/gi,
  },
  {
    kind: 'secret assignment',
    pattern: /secret\s*[=:]\s*["'][^"']{10,}["']/gi,
  },
  { kind: 'token assignment', pattern: /token\s*[=:]\s*["'][^"']{20,}["']/gi },
  { kind: 'Google API key', pattern: /AIza[0-9A-Za-z\\-_]{35}/gi },
  { kind: 'OpenAI key', pattern: /sk-[a-zA-Z0-9]{20,50}/gi },
];

/** A match these patterns find in is a placeholder, not a secret. */
const PLACEHOLDERS: readonly RegExp[] = [
  /YOUR_[A-Z_]+/gi,
  /PLACEHOLDER_[A-Z_]+/gi,
  /your-[a-z-]+/gi,
  /<.*>/gi, // <YOUR_API_KEY>
  /example[_-]?[a-z]*/gi,
];

export class EnvironmentVariablesLaw {
  static check(context: LawCheckContext): LawResult {
    const violations: string[] = [];
    const suggestions: string[] = [];

    // Environment files to check
    const envFiles = [
      'environment.ts',
      'environment.prod.ts',
      'environment.development.ts',
      '.env',
      '.env.local',
      '.env.production',
      'config.ts',
      'config.json',
    ];

    // A secret is a finding where git can publish it: tracked (read from the
    // index), or present and not ignored. An ignored local `.env` — or an
    // ignored `environment.ts` generated from a committed template — is the
    // setup this law asks for, not a leak.
    for (const { file, content } of readPublishableFiles(
      context.projectRoot,
      envFiles
    )) {
      this.checkFileForSecrets(content, file, violations, suggestions);
    }

    // Check if proper template files exist
    const templateFiles = [
      'environment.template.ts',
      'config.template.ts',
      '.env.example',
      '.env.template',
    ];

    let hasTemplate = false;
    for (const templateFile of templateFiles) {
      if (
        FileUtils.exists(PathOperations.join(context.projectRoot, templateFile))
      ) {
        hasTemplate = true;
        break;
      }
    }

    if (
      !hasTemplate &&
      envFiles.some(f =>
        FileUtils.exists(PathOperations.join(context.projectRoot, f))
      )
    ) {
      violations.push(
        'No environment template file found (e.g., environment.template.ts, .env.example)'
      );
      suggestions.push('Create environment template files for documentation');
    }

    return SecurityLawBase.createResult(
      violations,
      'Environment Variables Policy',
      'SECURITY',
      suggestions
    );
  }

  private static checkFileForSecrets(
    content: string,
    envFile: string,
    violations: string[],
    suggestions: string[]
  ): void {
    const matches = secretMatches(content, SECRET_PATTERNS, PLACEHOLDERS);
    for (const match of matches) {
      violations.push(
        `Potential secret found in ${describeSecretMatch(envFile, match)}`
      );
    }
    // The advice once per kind of pattern found in the file, as before.
    for (const _kind of new Set(matches.map(match => match.kind))) {
      suggestions.push(
        ...SecretManagementAnalyzer.getSecretManagementRecommendations()
      );
      suggestions.push(`Move secrets from ${envFile} to environment variables`);
    }
  }
}

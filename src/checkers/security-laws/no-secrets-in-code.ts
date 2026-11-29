/**
 * No Secrets in Code Law
 * Prevents hardcoded secrets, API keys, passwords in source code
 */

import type {
  LawCheckContext,
  LawResult,
  RuleOfCodeConfig,
} from '../../types/law.types';
import { CheckerUtils } from '../../utils/checker-utils';
import { FileFilterUtils } from '../../utils/file-filter-utils';
import { FileUtils } from '../../utils/file-utils';
import { GlobUtils } from '../../utils/glob-utils';
import { PathOperations } from '../../utils/path-operations';
import { SecretManagementAnalyzer } from '../../utils/security/secret-management';
import {
  describeSecretMatch,
  SECRET_PATTERNS,
  secretMatches,
  type SecretPattern,
} from '../../utils/security/secret-matches';
import { SecurityLawBase } from './security-law-base';

interface ScanParams {
  violations: string[];
  suggestions: string[];
  secretPatterns: readonly SecretPattern[];
  safePatterns: RegExp[];
}

export class NoSecretsInCodeLaw {
  static check(context: LawCheckContext): LawResult {
    const violations: string[] = [];
    const suggestions: string[] = [];

    // Safe patterns to ignore
    const safePatterns = [
      /YOUR_[A-Z_]+/gi,
      /PLACEHOLDER_[A-Z_]+/gi,
      /your-[a-z-]+/gi,
      /<.*>/gi,
      /example[_-]?[a-z]*/gi,
      /test[_-]?(secret|password|token|key)/gi,
      /demo[_-]?(secret|password|token|key)/gi,
      /fake[_-]?(secret|password|token|key)/gi,
    ];

    // Files to scan
    const sourceFiles = this.getSourceFiles(
      context.projectRoot,
      context.config
    );

    for (const file of sourceFiles) {
      try {
        const content = FileUtils.readFile(file);
        this.scanFileForSecrets(content, file, context, {
          violations,
          suggestions,
          secretPatterns: SECRET_PATTERNS,
          safePatterns,
        });
      } catch (_error) {
        // Skip files that can't be read
        continue;
      }
    }

    suggestions.push(
      ...SecretManagementAnalyzer.getSecretManagementRecommendations()
    );

    return SecurityLawBase.createResult(
      violations,
      'No Secrets in Code Policy',
      'SECURITY',
      suggestions
    );
  }

  private static getSourceFiles(
    projectRoot: string,
    config: RuleOfCodeConfig | undefined
  ): string[] {
    // Create a basic config if none provided
    const patterns = GlobUtils.getFilePatterns();
    const defaultConfig: Partial<RuleOfCodeConfig> = {
      ignorePatterns: config
        ? FileFilterUtils.getIgnorePatterns(config)
        : ['node_modules/**', 'dist/**', 'build/**'],
      includePatterns: [
        ...patterns.typescript,
        ...patterns.javascript,
        ...patterns.config,
      ],
    };

    const safeConfig = config ?? (defaultConfig as RuleOfCodeConfig);

    // Use CheckerUtils to find source files with proper ignore handling
    const tsFiles = CheckerUtils.findTypeScriptFiles(projectRoot, safeConfig);
    const jsFiles = CheckerUtils.findFilesByExtension(
      projectRoot,
      CheckerUtils.getCommonExtensions().JAVASCRIPT,
      safeConfig
    );
    const jsonFiles = CheckerUtils.findFilesByExtension(
      projectRoot,
      ['.json'], // Only JSON files for secrets scanning
      safeConfig
    );
    const yamlFiles = CheckerUtils.findFilesByExtension(
      projectRoot,
      ['.yml', '.yaml'], // YAML config files for secrets scanning
      safeConfig
    );

    return [...tsFiles, ...jsFiles, ...jsonFiles, ...yamlFiles];
  }

  private static scanFileForSecrets(
    content: string,
    file: string,
    context: LawCheckContext,
    params: ScanParams
  ): void {
    const matches = secretMatches(
      content,
      params.secretPatterns,
      params.safePatterns
    );
    const relativePath = PathOperations.getRelative(context.projectRoot, file);
    for (const match of matches) {
      params.violations.push(
        `Potential secret in ${describeSecretMatch(relativePath, match)}`
      );
    }
    // The advice once per kind of pattern found in the file, as before.
    for (const _kind of new Set(matches.map(match => match.kind))) {
      params.suggestions.push(
        ...SecretManagementAnalyzer.getSecretManagementRecommendations()
      );
    }
  }
}

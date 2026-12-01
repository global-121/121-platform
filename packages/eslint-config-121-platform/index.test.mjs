import { Linter } from 'eslint';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import prettier from 'prettier';
import tsEslint from 'typescript-eslint';

import eslintConfig121Platform from './index.mjs';

const fix = ({ source, filename = 'example.ts', includePrettier = false }) => {
  const linter = new Linter();

  return linter.verifyAndFix(
    source,
    [
      ...eslintConfig121Platform.configs.base,
      ...eslintConfig121Platform.configs.recommended,
      ...(includePrettier ? eslintConfig121Platform.configs.final : []),
      {
        files: ['**/*.{mjs,ts}'],
        languageOptions: {
          parser: tsEslint.parser,
          parserOptions: { projectService: false },
        },
      },
    ],
    { filename },
  );
};

describe('Statement padding', () => {
  for (const extension of ['mjs', 'ts']) {
    it(`separates a return from preceding statements in ${extension} files`, () => {
      // Arrange
      const source =
        'export function result() {\n  const value = 1;\n  return value;\n}\n';

      // Act
      const result = fix({ source, filename: `example.${extension}` });

      // Assert
      assert.deepEqual(result.messages, []);
      assert.equal(
        result.output,
        'export function result() {\n  const value = 1;\n\n  return value;\n}\n',
      );
    });
  }

  it('separates control flow from following statements without splitting clauses', async () => {
    // Arrange
    const statements = [
      'if (value) {\n  value++;\n} else {\n  value--;\n}',
      'for (let index = 0; index < value; index++) {\n  value--;\n}',
      'for (const item of [value]) {\n  value += item;\n}',
      'while (value) {\n  value--;\n}',
      'switch (value) {\n  default:\n    value++;\n}',
      'try {\n  value.toString();\n} catch {\n  value.toString();\n} finally {\n  value.toString();\n}',
    ];

    for (const statement of statements) {
      const source = await prettier.format(
        `export function update() {\nlet value = 1;\n${statement}\nvalue.toString();\n}\n`,
        { parser: 'typescript' },
      );

      // Act
      const result = fix({ source });

      // Assert
      assert.deepEqual(result.messages, []);
      assert.equal(
        result.output,
        source.replace(/(\n {2}}\n)( {2}value\.toString\(\);)/, '$1\n$2'),
      );
    }
  });

  it('preserves grouped imports, declarations, properties and single-statement bodies', () => {
    // Arrange
    const source =
      "import 'first';\nimport 'second';\nexport class Example {\n  first = 1;\n  second = 2;\n}\nexport function result() {\n  const first = 1;\n  const second = 2;\n  if (first === second) {\n    return first;\n  }\n}\n";

    // Act
    const result = fix({ source });

    // Assert
    assert.deepEqual(result.messages, []);
    assert.equal(result.output, source);
  });

  it('keeps comments attached and converges with Prettier after autofixing', async () => {
    // Arrange
    const options = await prettier.resolveConfig(import.meta.filename);
    const source = await prettier.format(
      'export function result() {\nconst value = 1;\n// Explain the result.\nreturn value;\n}\n',
      { ...options, parser: 'typescript' },
    );

    // Act
    const result = fix({ source, includePrettier: true });
    const formatted = await prettier.format(result.output, {
      ...options,
      parser: 'typescript',
    });

    // Assert
    assert.deepEqual(result.messages, []);
    assert.ok(
      result.output.includes('1;\n\n  // Explain the result.\n  return'),
    );
    assert.equal(formatted, result.output);
    assert.equal(
      fix({ source: formatted, includePrettier: true }).fixed,
      false,
    );
  });
});

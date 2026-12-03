import {
  getOriginsFromUrlList,
  shouldBeEnabled,
} from 'scripts/lib/env.utils.mjs';
import { describe, expect, it } from 'vitest';

describe('Utils: shouldBeEnabled', () => {
  it('should return a boolean true for select ENV-variable values', () => {
    // Arrange
    const testValues = [
      '1',
      'enable',
      'Enable',
      'enabled',
      'Enabled',
      'on',
      'On',
      'true',
      'True',
      'TRUE',
      'y',
      'Y',
      'yep',
      'yes',
      'Yes',
      'YES',
    ];

    // Act
    testValues.forEach((value) => {
      const result = shouldBeEnabled(value);

      // Assert
      expect(result).toBe(true);
    });
  });

  it('should return a boolean false for other possible ENV-variable values', () => {
    // Arrange
    const testValues = [
      ' ',
      '!',
      '!true',
      '?',
      '',
      '[]',
      '0',
      'disable',
      'disabled',
      'false',
      'FALSE',
      'n',
      'no',
      'No',
      'nope',
      'null',
      'off',
      'random value',
      'undefined',
    ];

    // Act
    testValues.forEach((value) => {
      const result = shouldBeEnabled(value);

      // Assert
      expect(result).toBe(false);
    });
  });
});

describe('Extracting origins from URL lists', () => {
  it('should return an empty array when no value is provided', () => {
    // Act
    const result = getOriginsFromUrlList(undefined);

    // Assert
    expect(result).toEqual([]);
  });

  it('should return the origin of a single URL', () => {
    // Act
    const result = getOriginsFromUrlList(
      'https://example.my.connect.aws/ccp-v2/',
    );

    // Assert
    expect(result).toEqual(['https://example.my.connect.aws']);
  });

  it('should return unique origins of comma-separated URLs, ignoring whitespace and empty entries', () => {
    // Act
    const result = getOriginsFromUrlList(
      ' https://one.my.connect.aws/ccp-v2/ , https://two.my.connect.aws,,https://one.my.connect.aws/other ',
    );

    // Assert
    expect(result).toEqual([
      'https://one.my.connect.aws',
      'https://two.my.connect.aws',
    ]);
  });
});

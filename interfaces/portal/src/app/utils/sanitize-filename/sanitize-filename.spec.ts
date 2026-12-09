import { describe, expect, it } from 'vitest';

import {
  sanitizeFilename,
  sanitizeFilenameKeepingExtension,
} from '~/utils/sanitize-filename/sanitize-filename';

describe('Sanitizing a name for use in a download filename', () => {
  it('should keep readable names unchanged', () => {
    // Arrange
    const name = 'Payment 1';

    // Act
    const result = sanitizeFilename({ name });

    // Assert
    expect(result).toBe('Payment 1');
  });

  it('should replace reserved characters from the default date title', () => {
    // Arrange
    const name = 'Payment 12/1/26, 9:58 AM';

    // Act
    const result = sanitizeFilename({ name });

    // Assert
    expect(result).toBe('Payment 12-1-26 9-58 AM');
  });

  it('should remove path separators and control characters', () => {
    // Arrange
    const name = '../..\\evil\u0000name';

    // Act
    const result = sanitizeFilename({ name });

    // Assert
    expect(result).toBe('-..-evil-name');
  });

  it('should never return an unsafe reserved filename', () => {
    // Arrange
    const name = 'con';

    // Act
    const result = sanitizeFilename({ name });

    // Assert
    expect(result).not.toBe('con');
  });
});

describe('Sanitizing a complete download filename', () => {
  it('should sanitize the base name and keep the extension', () => {
    // Arrange
    const filename = 'Payment 12/1/26, 9:58 AM-2026-12-07.xlsx';

    // Act
    const result = sanitizeFilenameKeepingExtension({ filename });

    // Assert
    expect(result).toBe('Payment 12-1-26 9-58 AM-2026-12-07.xlsx');
  });

  it('should keep the extension when the base name is very long', () => {
    // Arrange
    const filename = `${'a'.repeat(200)}.csv`;

    // Act
    const result = sanitizeFilenameKeepingExtension({ filename });

    // Assert
    expect(result.endsWith('.csv')).toBe(true);
  });

  it('should sanitize filenames without an extension', () => {
    // Arrange
    const filename = 'a/b';

    // Act
    const result = sanitizeFilenameKeepingExtension({ filename });

    // Assert
    expect(result).toBe('a-b');
  });
});

describe('Keeping filenames distinct for long payment titles', () => {
  it('should keep the configuration suffix that tells files apart', () => {
    // Arrange
    const paymentTitle = 'P'.repeat(60);
    const configurationNames = [
      'RegionalDistributionPartnerZone-A',
      'RegionalDistributionPartnerZone-B',
    ];

    // Act
    const filenames = configurationNames.map((configurationName) =>
      sanitizeFilenameKeepingExtension({
        filename: `payment#1-${paymentTitle}-${configurationName}-fsp-instructions-2026-12-07.xlsx`,
      }),
    );

    // Assert
    expect(new Set(filenames).size).toBe(2);
    expect(filenames[0]).toContain('Zone-A-fsp-instructions');
  });
});

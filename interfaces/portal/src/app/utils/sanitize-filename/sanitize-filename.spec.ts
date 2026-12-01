import { describe, expect, it } from 'vitest';

import { sanitizeFilename } from '~/utils/sanitize-filename/sanitize-filename';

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

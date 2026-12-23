import { getEffectiveRegistrationAttributeType } from '@121-service/src/programs/helpers/get-effective-registration-attribute-type.helper';
import { RegistrationAttributeTypes } from '@121-service/src/registration/enum/registration-attribute.enum';

describe('Resolving the effective registration attribute type', () => {
  it('should prefer an explicit user type', () => {
    // Arrange
    const type = RegistrationAttributeTypes.numeric;
    const koboInferredType = RegistrationAttributeTypes.text;

    // Act
    const result = getEffectiveRegistrationAttributeType({
      type,
      koboInferredType,
    });

    // Assert
    expect(result).toBe(RegistrationAttributeTypes.numeric);
  });

  it('should use the Kobo inferred type without an explicit override', () => {
    // Arrange
    const koboInferredType = RegistrationAttributeTypes.text;

    // Act
    const result = getEffectiveRegistrationAttributeType({
      type: null,
      koboInferredType,
    });

    // Assert
    expect(result).toBe(RegistrationAttributeTypes.text);
  });

  it('should reject an attribute with no available type', () => {
    // Act & Assert
    expect(() =>
      getEffectiveRegistrationAttributeType({
        type: null,
        koboInferredType: null,
      }),
    ).toThrow('Registration attribute has no effective type');
  });
});

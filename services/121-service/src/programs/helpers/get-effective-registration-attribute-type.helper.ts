import { RegistrationAttributeTypes } from '@121-service/src/registration/enum/registration-attribute.enum';

export function getEffectiveRegistrationAttributeType({
  type,
  koboInferredType,
}: {
  type: RegistrationAttributeTypes | null;
  koboInferredType?: RegistrationAttributeTypes | null;
}): RegistrationAttributeTypes {
  const effectiveType = type ?? koboInferredType;
  if (!effectiveType) {
    throw new Error('Registration attribute has no effective type');
  }
  return effectiveType;
}

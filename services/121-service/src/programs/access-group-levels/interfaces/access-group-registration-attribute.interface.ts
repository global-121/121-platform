import { RegistrationAttributeTypes } from '@121-service/src/registration/enum/registration-attribute.enum';

export interface AccessGroupRegistrationAttribute {
  readonly id: number;
  readonly name: string;
  readonly type: RegistrationAttributeTypes | null;
  readonly koboInferredType?: RegistrationAttributeTypes | null;
  readonly options: readonly { readonly option: string }[] | null;
}

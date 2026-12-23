import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';

export interface AuthenticatingUserRequest {
  readonly method: string;
  readonly route: { readonly path: string };
  readonly params: { readonly programId?: string };
  readonly authenticationParameters: AuthenticatedUserParameters;
}

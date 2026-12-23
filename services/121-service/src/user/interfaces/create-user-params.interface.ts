import { UserType } from '@121-service/src/user/enum/user-type-enum';

export interface CreateUserParams {
  readonly username: string;
  readonly displayName?: string | null;
  readonly password: string;
  readonly userType: UserType;
  readonly isEntraUser?: boolean;
  readonly hashedApiKey?: string;
}

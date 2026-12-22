import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

export interface GetPermittedProgramAccessParams {
  readonly permissions: PermissionEnum[];
  readonly programId: string | number;
  readonly userId: number;
}

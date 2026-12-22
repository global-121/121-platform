import { HttpException, HttpStatus } from '@nestjs/common';

import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { UserRequestData } from '@121-service/src/user/user.interface';
import { UserAccess, UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';

type ProgramAccess = Pick<UserRequestData, 'scope' | 'accessGroups'>;

export async function getPermittedProgramAccessOrThrow({
  authParams,
  programId,
  userId,
  isAdmin,
  isOrganizationAdmin,
  userService,
}: {
  authParams: AuthenticatedUserParameters;
  programId: string | undefined;
  userId: number;
  isAdmin: boolean;
  isOrganizationAdmin: boolean;
  userService: Pick<UserService, 'getPermittedProgramAccess'>;
}): Promise<ProgramAccess | undefined> {
  if (authParams.permissions) {
    if (!programId) {
      throw new HttpException(
        'Endpoint is missing programId parameter',
        HttpStatus.BAD_REQUEST,
      );
    }
    const permittedProgramAccess = await userService.getPermittedProgramAccess({
      permissions: authParams.permissions,
      programId,
      userId,
    });
    if (!permittedProgramAccess) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
    return permittedProgramAccess;
  } else if (authParams.isAdmin) {
    if (!isAdmin) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
  } else if (authParams.isOrganizationAdmin) {
    if (!isOrganizationAdmin) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
  }
}

export function getProgramAccessOfUser({
  user,
  programId,
  userService,
  userAccessGroupAssignmentsService,
}: {
  user: Pick<UserAccess, 'programAssignments'>;
  programId: string | undefined;
  userService: Pick<UserService, 'getScopeForUser'>;
  userAccessGroupAssignmentsService: Pick<
    UserAccessGroupAssignmentsService,
    'getAccessGroupsForUser'
  >;
}): ProgramAccess {
  if (!programId) {
    return { scope: '', accessGroups: [] };
  }

  return {
    scope: userService.getScopeForUser(user, Number(programId)),
    accessGroups: userAccessGroupAssignmentsService.getAccessGroupsForUser({
      programAssignments: user.programAssignments,
      programId,
    }),
  };
}

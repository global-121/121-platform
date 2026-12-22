import { HttpException, HttpStatus } from '@nestjs/common';

import { AuthenticatedUserParameters } from '@121-service/src/guards/authenticated-user.decorator';
import { UserRequestData } from '@121-service/src/user/user.interface';
import { UserAccess, UserService } from '@121-service/src/user/user.service';
import { UserAccessGroupAssignmentsService } from '@121-service/src/user/user-access-group-assignments/user-access-group-assignments.service';

export async function throwIfNotAuthorizedForEndpoint({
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
  userService: Pick<UserService, 'canActivate'>;
}): Promise<void> {
  if (authParams.permissions) {
    if (!programId) {
      throw new HttpException(
        'Endpoint is missing programId parameter',
        HttpStatus.BAD_REQUEST,
      );
    }
    const hasPermission = await userService.canActivate(
      authParams.permissions,
      programId,
      userId,
    );
    if (!hasPermission) {
      throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
    }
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

export function getProgramAccessOfUserOrThrow({
  authParams,
  user,
  programId,
  userService,
  userAccessGroupAssignmentsService,
}: {
  authParams: AuthenticatedUserParameters;
  user: Pick<UserAccess, 'programAssignments'>;
  programId: string | undefined;
  userService: Pick<UserService, 'getScopeForUser'>;
  userAccessGroupAssignmentsService: Pick<
    UserAccessGroupAssignmentsService,
    'getAccessGroupsForUser'
  >;
}): Pick<UserRequestData, 'scope' | 'accessGroups'> {
  if (!programId) {
    return { scope: '', accessGroups: [] };
  }

  throwIfProgramAccessWouldBeUnrestrictedByMissingAssignment({
    authParams,
    user,
    programId,
  });

  return {
    scope: userService.getScopeForUser(user, Number(programId)),
    accessGroups: userAccessGroupAssignmentsService.getAccessGroupsForUser({
      programAssignments: user.programAssignments,
      programId,
    }),
  };
}

function throwIfProgramAccessWouldBeUnrestrictedByMissingAssignment({
  authParams,
  user,
  programId,
}: {
  authParams: AuthenticatedUserParameters;
  user: Pick<UserAccess, 'programAssignments'>;
  programId: string;
}): void {
  const isAssignedToProgram = user.programAssignments.some(
    (programAssignment) => programAssignment.programId === Number(programId),
  );
  if (authParams.permissions && !isAssignedToProgram) {
    throw new HttpException('Forbidden', HttpStatus.FORBIDDEN);
  }
}

import { HttpStatus } from '@nestjs/common';
import * as request from 'supertest';

import { AssignedAccessGroupDto } from '@121-service/src/user/dto/assigned-access-group.dto';
import {
  createUser,
  generateUniqueTestId,
  getAccessToken,
  getServer,
  setUserPassword,
} from '@121-service/test/helpers/utility.helper';

export async function getUserRoles(
  accessToken: string,
): Promise<request.Response> {
  return getServer().get('/roles').set('Cookie', [accessToken]).send();
}

export async function getAllUsers(
  accessToken: string,
): Promise<request.Response> {
  return getServer().get('/users').set('Cookie', [accessToken]).send();
}

export async function getAllUsersByProgramId({
  accessToken,
  programId,
}: {
  accessToken: string;
  programId: number;
}): Promise<request.Response> {
  return getServer()
    .get(`/programs/${programId}/users`)
    .set('Cookie', [accessToken])
    .send();
}

export async function getUserProgramAssignment({
  programId,
  userId,
  accessToken,
}: {
  programId: number;
  userId: number;
  accessToken: string;
}): Promise<request.Response> {
  return await getServer()
    .get(`/programs/${programId}/users/${userId}`)
    .set('Cookie', [accessToken]);
}

export async function createUserProgramAssignment({
  programId,
  userId,
  roles,
  scope,
  accessGroups,
  accessToken,
}: {
  programId: number;
  userId: number;
  roles?: string[];
  scope?: string;
  accessGroups?: AssignedAccessGroupDto[];
  accessToken: string;
}): Promise<request.Response> {
  return await getServer()
    .put(`/programs/${programId}/users/${userId}`)
    .set('Cookie', [accessToken])
    .send({
      roles,
      scope,
      accessGroups,
    });
}

export async function updateUserProgramAssignment({
  programId,
  userId,
  roles,
  scope,
  accessGroups,
  accessToken,
}: {
  programId: number;
  userId: number;
  roles?: string[];
  scope?: string;
  accessGroups?: AssignedAccessGroupDto[];
  accessToken: string;
}): Promise<request.Response> {
  return await getServer()
    .patch(`/programs/${programId}/users/${userId}`)
    .set('Cookie', [accessToken])
    .send({
      rolesToAdd: roles,
      scope,
      accessGroups,
    });
}

export function requestLoginOneTimePassword({
  username,
}: {
  username: string;
}): Promise<request.Response> {
  return getServer().post('/users/one-time-password').send({ username });
}

export function loginWithOneTimePassword({
  username,
  oneTimePassword,
}: {
  username: string;
  oneTimePassword: string;
}): Promise<request.Response> {
  return getServer().post('/users/login/one-time-password').send({ username, oneTimePassword });
}

export async function getCurrentUser({
  accessToken,
}: {
  accessToken: string;
}): Promise<request.Response> {
  return await getServer().get('/users/current').set('Cookie', [accessToken]);
}

export async function updateUser({
  userId,
  isOrganizationAdmin,
  displayName,
  accessToken,
}: {
  userId: number;
  isOrganizationAdmin?: boolean;
  displayName?: string;
  accessToken: string;
}): Promise<request.Response> {
  return await getServer()
    .patch(`/users/${userId}`)
    .set('Cookie', [accessToken])
    .send({
      isOrganizationAdmin,
      displayName,
    });
}

export async function getAccessTokenOrganizationAdmin({
  adminAccessToken,
}: {
  adminAccessToken: string;
}): Promise<string> {
  const uniqueId = generateUniqueTestId();
  const username = `organization_admin_${uniqueId}@example.org`;
  const password = `organization_admin_${uniqueId}_password`;

  await createUser({
    username,
    displayName: 'Organization Admin',
    adminAccessToken,
  });
  const { id: userId } = await setUserPassword({
    username,
    newPassword: password,
    adminAccessToken,
  });
  const updateUserResponse = await updateUser({
    userId,
    isOrganizationAdmin: true,
    accessToken: adminAccessToken,
  });
  if (updateUserResponse.status !== HttpStatus.OK) {
    throw new Error(
      `Failed to make user organization admin: ${updateUserResponse.status} - ${JSON.stringify(updateUserResponse.body)}`,
    );
  }

  return await getAccessToken(username, password);
}

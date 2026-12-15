import { TestBed } from '@angular/core/testing';

import {
  provideTanStackQuery,
  QueryClient,
} from '@tanstack/angular-query-experimental';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ProgramApiService } from '~/domains/program/program.api.service';
import { AuthService } from '~/services/auth.service';
import { HttpWrapperService } from '~/services/http-wrapper.service';
import { PaginateQueryService } from '~/services/paginate-query.service';
import { TranslatableStringService } from '~/services/translatable-string.service';

describe('assigned program lookup', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(queryClient),
        {
          provide: AuthService,
          useValue: { getAssignedProgramIds: () => [1, 2, 3] },
        },
        {
          provide: HttpWrapperService,
          useValue: {
            perform121ServiceRequest: ({ endpoint }: { endpoint: string }) => {
              const id = Number(endpoint.split('/').at(-1));
              if (id === 2) {
                return Promise.reject(new Error('Program not found'));
              }

              return Promise.resolve({ id });
            },
          },
        },
        { provide: PaginateQueryService, useValue: {} },
        { provide: TranslatableStringService, useValue: {} },
      ],
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('retains successfully fetched programs when another lookup fails', async () => {
    // Arrange
    const programApiService = TestBed.inject(ProgramApiService);

    // Act
    const assignedPrograms = await queryClient.query(
      programApiService.getAssignedPrograms()(),
    );

    // Assert
    expect(assignedPrograms).toEqual({
      1: { id: 1 },
      3: { id: 3 },
    });
  });
});

import { TestBed } from '@angular/core/testing';

import {
  provideTanStackQuery,
  QueryClient,
  queryOptions,
} from '@tanstack/angular-query-experimental';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProgramApiService } from '~/domains/program/program.api.service';
import { Program } from '~/domains/program/program.model';
import { ProgramsOverviewPageComponent } from '~/pages/programs-overview/programs-overview.page';
import { AuthService } from '~/services/auth.service';

type ProgramWithDates = Pick<Program, 'created' | 'id' | 'startDate'>;

describe('Programs overview order', () => {
  let assignedProgramIds: number[];
  let getAssignedPrograms: () => Promise<Record<number, ProgramWithDates>>;
  let queryClient: QueryClient;

  beforeEach(() => {
    assignedProgramIds = [1, 2, 3];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  const createFixture = async () => {
    TestBed.overrideComponent(ProgramsOverviewPageComponent, {
      set: {
        imports: [],
        template: '',
      },
    });
    await TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(queryClient),
        {
          provide: ProgramApiService,
          useValue: {
            getAssignedPrograms: () => () =>
              queryOptions({
                queryKey: ['assignedPrograms', assignedProgramIds],
                queryFn: getAssignedPrograms,
              }),
          },
        },
        {
          provide: AuthService,
          useValue: {
            isOrganizationAdmin: false,
            getAssignedProgramIds: () => assignedProgramIds,
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ProgramsOverviewPageComponent);
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(fixture.componentInstance.assignedPrograms.isPending()).toBe(
        false,
      );
    });
    return fixture;
  };

  it('shows the most recently created program first, regardless of start date', async () => {
    // Arrange
    getAssignedPrograms = () =>
      Promise.resolve({
        1: {
          id: 1,
          created: '2026-03-01T00:00:00.000Z',
          startDate: '2025-01-01T00:00:00.000Z',
        },
        2: {
          id: 2,
          created: '2025-01-01T00:00:00.000Z',
          startDate: '2026-03-01T00:00:00.000Z',
        },
        3: {
          id: 3,
          created: '2026-01-01T00:00:00.000Z',
          startDate: undefined,
        },
      });
    const fixture = await createFixture();

    // Act
    const programIds =
      fixture.componentInstance.assignedProgramIdsSortedByCreatedDate();

    // Assert
    expect(programIds).toEqual([1, 3, 2]);
  });

  it('keeps unavailable programs before programs with a creation date', async () => {
    // Arrange
    getAssignedPrograms = () =>
      Promise.resolve({
        1: {
          id: 1,
          created: '2026-01-01T00:00:00.000Z',
          startDate: undefined,
        },
      });
    const fixture = await createFixture();

    // Act
    const programIds =
      fixture.componentInstance.assignedProgramIdsSortedByCreatedDate();

    // Assert
    expect(programIds).toEqual([2, 3, 1]);
  });

  it('keeps the assigned order when the programs cannot be loaded', async () => {
    // Arrange
    getAssignedPrograms = () => Promise.reject(new Error('Not found'));
    const fixture = await createFixture();

    // Act
    const programIds =
      fixture.componentInstance.assignedProgramIdsSortedByCreatedDate();

    // Assert
    expect(programIds).toEqual([1, 2, 3]);
  });
});

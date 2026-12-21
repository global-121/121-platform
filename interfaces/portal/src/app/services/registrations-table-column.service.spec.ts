import { LOCALE_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  QueryClient,
  queryOptions,
} from '@tanstack/angular-query-experimental';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CurrencyCode } from '@121-service/src/exchange-rates/enums/currency-code.enum';

import { QueryTableColumnType } from '~/components/query-table/query-table.types';
import { ProgramApiService } from '~/domains/program/program.api.service';
import { Program } from '~/domains/program/program.model';
import { Registration } from '~/domains/registration/registration.model';
import { RegistrationAttributeService } from '~/services/registration-attribute.service';
import { RegistrationsTableColumnService } from '~/services/registrations-table-column.service';
import { TranslatableStringService } from '~/services/translatable-string.service';
import { Locale } from '~/utils/locale';

import '@angular/common/locales/global/en-GB';
import '@angular/common/locales/global/nl';

describe('registration table currency formatting', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    {
      locale: Locale.en,
      savedLocale: Locale.sv,
      expected: '1\u00a0234,50\u00a0£',
    },
    { locale: Locale.nl, savedLocale: Locale.en, expected: '£1,234.50' },
    { locale: Locale.nl, savedLocale: 'en', expected: '£1,234.50' },
    { locale: Locale.nl, savedLocale: null, expected: '£\u00a01.234,50' },
    { locale: Locale.en, savedLocale: 'invalid', expected: '£1,234.50' },
  ])(
    'formats with active locale $locale and saved locale $savedLocale',
    async ({ locale, savedLocale, expected }) => {
      // Arrange
      vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(savedLocale);
      const program = {
        id: 2,
        currency: CurrencyCode.GBP,
        programFspConfigurations: [],
        filterableAttributes: [
          {
            group: 'financial',
            filters: [
              { name: 'transferValue', isInteger: true, allowedOperators: [] },
            ],
          },
        ],
      } satisfies Partial<Program>;
      const queryClient = new QueryClient();
      TestBed.configureTestingModule({
        providers: [
          { provide: LOCALE_ID, useValue: locale },
          { provide: QueryClient, useValue: queryClient },
          {
            provide: ProgramApiService,
            useValue: {
              getProgram: () => () =>
                queryOptions({ queryKey: ['program'], queryFn: () => program }),
            },
          },
          {
            provide: RegistrationAttributeService,
            useValue: {
              getRegistrationAttributes: () => () =>
                queryOptions({
                  queryKey: ['attributes'],
                  queryFn: () => [],
                }),
            },
          },
          { provide: TranslatableStringService, useValue: {} },
        ],
      });
      const service = TestBed.inject(RegistrationsTableColumnService);
      const columns = await queryClient.query(service.getColumns(signal(2))());
      const transferValueColumn = columns.find(
        (column) => column.field === 'transferValue',
      );
      if (transferValueColumn?.type !== QueryTableColumnType.NUMERIC) {
        throw new Error('Expected a numeric transfer value column');
      }

      // Act
      const text = transferValueColumn.getCellText?.({
        transferValue: 1234.5,
      } as Registration);

      // Assert
      expect(text).toBe(expected);
    },
  );
});

import { FspAttributes } from '@121-service/src/fsp-integrations/shared/enum/fsp-attributes.enum';
import { TransactionStatusEnum } from '@121-service/src/payments/transactions/enums/transaction-status.enum';
import { TransactionEventDescription } from '@121-service/src/payments/transactions/transaction-events/enum/transaction-event-description.enum';
import { ImportStatus } from '@121-service/src/registration/dto/bulk-import.dto';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import {
  getTransactionsByPaymentIdPaginated,
  importFspReconciliationData,
  waitForPaymentAndTransactionsToComplete,
} from '@121-service/test/helpers/program.helper';
import {
  getTransactionEventDescriptions,
  seedPaidRegistrations,
} from '@121-service/test/helpers/registration.helper';
import {
  getAccessToken,
  resetDB,
} from '@121-service/test/helpers/utility.helper';
import {
  programIdWesteros,
  registrationWesteros1,
  registrationWesteros2,
  registrationWesteros3,
} from '@121-service/test/registrations/pagination/pagination-data';

describe('Do payment with Excel FSP', () => {
  let accessToken: string;
  // Payment info
  const transferValue = 10;

  let pamymentIdWesteros: number;

  // Registrations
  const registrationsWesteros = [
    registrationWesteros1,
    registrationWesteros2,
    registrationWesteros3,
  ];
  const phoneNumbersWesteros = registrationsWesteros.map(
    (registration) => registration.phoneNumber,
  );

  const matchColumn = FspAttributes.phoneNumber;
  beforeEach(async () => {
    await resetDB({ seedScript: SeedScript.testMultiple });
    accessToken = await getAccessToken();
  });

  describe('Import FSP reconciliation data', () => {
    it('Should update transaction status based on imported reconciliation data', async () => {
      // Arrange
      const errorMessage = 'FSP reported failure for registrationWesteros2';

      pamymentIdWesteros = await seedPaidRegistrations({
        registrations: registrationsWesteros,
        programId: programIdWesteros,
        transferValue,
        completeStatuses: [TransactionStatusEnum.waiting],
      });

      // construct reconciliation-file here
      const reconciliationDataIronbank = [
        {
          [matchColumn]: registrationWesteros1.phoneNumber,
          status: TransactionStatusEnum.success,
        },
        {
          [matchColumn]: registrationWesteros2.phoneNumber,
          status: TransactionStatusEnum.error,
          errorMessage,
        },
        { [matchColumn]: '123456789', status: TransactionStatusEnum.error },
      ];

      // Act
      const importResult = await importFspReconciliationData({
        programId: programIdWesteros,
        paymentId: pamymentIdWesteros,
        accessToken,
        reconciliationData: reconciliationDataIronbank,
      });
      const importResultRecords = JSON.parse(importResult.text).importResult;

      await waitForPaymentAndTransactionsToComplete({
        programId: programIdWesteros,
        paymentReferenceIds: [
          registrationWesteros1.referenceId,
          registrationWesteros2.referenceId,
        ], // Only wait for the transactions that should change
        accessToken,
        maxWaitTimeMs: 10_000,
        completeStatuses: [
          TransactionStatusEnum.success,
          TransactionStatusEnum.error,
        ],
      });
      const transactionsResponse = await getTransactionsByPaymentIdPaginated({
        programId: programIdWesteros,
        paymentId: pamymentIdWesteros,
        registrationReferenceId: null,
        accessToken,
      });

      // Assert
      // Check per import record if it is imported or not found
      for (const importResultRecord of importResultRecords) {
        if (phoneNumbersWesteros.includes(importResultRecord[matchColumn])) {
          // eslint-disable-next-line jest/no-conditional-expect -- Not all records are expected to be found
          expect(importResultRecord.importStatus).not.toBe(
            ImportStatus.notFound,
          );
        } else {
          // eslint-disable-next-line jest/no-conditional-expect -- Only some records are expected not to be found
          expect(importResultRecord.importStatus).toBe(ImportStatus.notFound);
        }
      }

      // Check for updated transaction if the status matches the imported status
      const transactions = transactionsResponse.body.data;
      const transactionSuccess = transactions.find(
        (t) => t.registrationReferenceId === registrationWesteros1.referenceId,
      );
      expect(transactionSuccess.status).toBe(TransactionStatusEnum.success);
      expect(transactionSuccess.errorMessage).toBeNull();

      const transactionError = transactions.find(
        (t) => t.registrationReferenceId === registrationWesteros2.referenceId,
      );
      expect(transactionError.status).toBe(TransactionStatusEnum.error);
      expect(transactionError.errorMessage).toBe(errorMessage);

      const transactionWaiting = transactions.find(
        (t) => t.registrationReferenceId === registrationWesteros3.referenceId,
      );
      expect(transactionWaiting.status).toBe(TransactionStatusEnum.waiting);
    });

    it('Should overwrite previous reconciliation data upload and create events', async () => {
      // Arrange
      pamymentIdWesteros = await seedPaidRegistrations({
        registrations: [registrationWesteros1],
        programId: programIdWesteros,
        transferValue,
        completeStatuses: [TransactionStatusEnum.waiting],
      });

      const reconciliationDataIronbank = [
        {
          [matchColumn]: registrationWesteros1.phoneNumber,
          status: TransactionStatusEnum.success,
        },
      ];

      // First import
      await importFspReconciliationData({
        programId: programIdWesteros,
        paymentId: pamymentIdWesteros,
        accessToken,
        reconciliationData: reconciliationDataIronbank,
      });

      // Re-import with different status

      const reconciliationDataIronbankOverwrite = [
        {
          [matchColumn]: registrationWesteros1.phoneNumber,
          status: TransactionStatusEnum.error,
        },
      ];

      await importFspReconciliationData({
        programId: programIdWesteros,
        paymentId: pamymentIdWesteros,
        accessToken,
        reconciliationData: reconciliationDataIronbankOverwrite,
      });

      const transactionsResponse = await getTransactionsByPaymentIdPaginated({
        programId: programIdWesteros,
        paymentId: pamymentIdWesteros,
        registrationReferenceId: null,
        accessToken,
      });
      const transactions = transactionsResponse.body.data;
      const transaction = transactions.find(
        (t) => t.registrationReferenceId === registrationWesteros1.referenceId,
      );

      const transactionEvents = await getTransactionEventDescriptions({
        programId: programIdWesteros,
        transactionId: transaction.id,
        accessToken,
      });

      // Assert
      expect(transaction.status).toBe(TransactionStatusEnum.error);
      expect(transactionEvents).toEqual([
        TransactionEventDescription.created,
        TransactionEventDescription.approval,
        TransactionEventDescription.initiated,
        TransactionEventDescription.excelPreparationForExport,
        TransactionEventDescription.excelReconciliationFileUpload,
        TransactionEventDescription.excelReconciliationFileUpload,
      ]);
    });
  });
});

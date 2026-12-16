import { type Mocked, TestBed } from '@suites/unit';

import { TransactionStatusEnum } from '@121-service/src/payments/transactions/enums/transaction-status.enum';
import { TransactionRepository } from '@121-service/src/payments/transactions/transaction.repository';
import { TransactionEventEntity } from '@121-service/src/payments/transactions/transaction-events/entities/transaction-event.entity';
import { TransactionEventDescription } from '@121-service/src/payments/transactions/transaction-events/enum/transaction-event-description.enum';
import { TransactionEventsScopedRepository } from '@121-service/src/payments/transactions/transaction-events/repositories/transaction-events.scoped.repository';
import { TransactionEventsService } from '@121-service/src/payments/transactions/transaction-events/transaction-events.service';
import { TransactionsService } from '@121-service/src/payments/transactions/transactions.service';

const context = {
  transactionId: 1,
  userId: 2,
  programFspConfigurationId: 3,
};

describe('TransactionsService', () => {
  let transactionsService: TransactionsService;
  let transactionRepository: Mocked<TransactionRepository>;
  let transactionEventsService: Mocked<TransactionEventsService>;
  let transactionEventsScopedRepository: Mocked<TransactionEventsScopedRepository>;

  beforeEach(async () => {
    const { unit, unitRef } =
      await TestBed.solitary(TransactionsService).compile();

    transactionsService = unit;
    transactionRepository = unitRef.get(TransactionRepository);
    transactionEventsService = unitRef.get(TransactionEventsService);
    transactionEventsScopedRepository = unitRef.get(
      TransactionEventsScopedRepository,
    );
  });

  describe('saving initial-message progress', () => {
    it('should not create an event when a failed transaction cannot be set to waiting', async () => {
      // Arrange
      transactionRepository.updateStatusUnlessIn.mockResolvedValue(false);
      transactionRepository.getStatusByIdOrThrow.mockResolvedValue(
        TransactionStatusEnum.error,
      );

      // Act
      await transactionsService.saveProgressUnlessTransactionSucceededOrFailed({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        newTransactionStatus: TransactionStatusEnum.waiting,
      });

      // Assert
      expect(transactionRepository.updateStatusUnlessIn).toHaveBeenCalledWith({
        transactionId: context.transactionId,
        newTransactionStatus: TransactionStatusEnum.waiting,
        excludedStatuses: [
          TransactionStatusEnum.success,
          TransactionStatusEnum.error,
        ],
      });
      expect(transactionEventsService.createEvent).not.toHaveBeenCalled();
    });

    it('should still create an event when a succeeded transaction cannot be set to waiting', async () => {
      // Arrange
      transactionRepository.updateStatusUnlessIn.mockResolvedValue(false);
      transactionRepository.getStatusByIdOrThrow.mockResolvedValue(
        TransactionStatusEnum.success,
      );

      // Act
      await transactionsService.saveProgressUnlessTransactionSucceededOrFailed({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        newTransactionStatus: TransactionStatusEnum.waiting,
      });

      // Assert
      expect(transactionEventsService.createEvent).toHaveBeenCalledWith({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
      });
    });

    it('should not create an error event when a succeeded transaction cannot be set to error', async () => {
      // Arrange
      transactionRepository.updateStatusUnlessIn.mockResolvedValue(false);
      transactionRepository.getStatusByIdOrThrow.mockResolvedValue(
        TransactionStatusEnum.success,
      );

      // Act
      await transactionsService.saveProgressUnlessTransactionSucceededOrFailed({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        newTransactionStatus: TransactionStatusEnum.error,
        errorMessage: 'send failed',
      });

      // Assert
      expect(transactionEventsService.createEvent).not.toHaveBeenCalled();
    });

    it('should create an event when the waiting status was set', async () => {
      // Arrange
      transactionRepository.updateStatusUnlessIn.mockResolvedValue(true);

      // Act
      await transactionsService.saveProgressUnlessTransactionSucceededOrFailed({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        newTransactionStatus: TransactionStatusEnum.waiting,
      });

      // Assert
      expect(transactionEventsService.createEvent).toHaveBeenCalledWith({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        errorMessage: undefined,
      });
    });

    it('should create an event when an error status was set', async () => {
      // Arrange
      transactionRepository.updateStatusUnlessIn.mockResolvedValue(true);

      // Act
      await transactionsService.saveProgressUnlessTransactionSucceededOrFailed({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        newTransactionStatus: TransactionStatusEnum.error,
        errorMessage: 'send failed',
      });

      // Assert
      expect(transactionRepository.updateStatusUnlessIn).toHaveBeenCalledWith({
        transactionId: context.transactionId,
        newTransactionStatus: TransactionStatusEnum.error,
        excludedStatuses: [
          TransactionStatusEnum.success,
          TransactionStatusEnum.error,
        ],
      });
      expect(transactionEventsService.createEvent).toHaveBeenCalledWith({
        context,
        description:
          TransactionEventDescription.intersolveVoucherInitialMessageSent,
        errorMessage: 'send failed',
      });
    });
  });

  describe('saving an error from an external source', () => {
    it('should not create an event when the transaction already succeeded', async () => {
      // Arrange
      transactionRepository.updateStatusUnlessIn.mockResolvedValue(false);

      // Act
      await transactionsService.saveErrorFromExternalSourceUnlessTransactionSucceeded(
        {
          transactionId: context.transactionId,
          description:
            TransactionEventDescription.intersolveVoucherMessageCallback,
          errorMessage: 'send failed',
        },
      );

      // Assert
      expect(transactionRepository.updateStatusUnlessIn).toHaveBeenCalledWith({
        transactionId: context.transactionId,
        newTransactionStatus: TransactionStatusEnum.error,
        excludedStatuses: [TransactionStatusEnum.success],
      });
      expect(transactionEventsService.createEvent).not.toHaveBeenCalled();
    });

    it('should create an error event when the transaction was set to error', async () => {
      // Arrange
      transactionRepository.updateStatusUnlessIn.mockResolvedValue(true);
      transactionEventsScopedRepository.findLatestEventByTransactionId.mockResolvedValue(
        {
          programFspConfigurationId: context.programFspConfigurationId,
        } as TransactionEventEntity,
      );

      // Act
      await transactionsService.saveErrorFromExternalSourceUnlessTransactionSucceeded(
        {
          transactionId: context.transactionId,
          description:
            TransactionEventDescription.intersolveVoucherMessageCallback,
          errorMessage: 'send failed',
        },
      );

      // Assert
      expect(transactionEventsService.createEvent).toHaveBeenCalledWith({
        context: {
          transactionId: context.transactionId,
          userId: null,
          programFspConfigurationId: context.programFspConfigurationId,
        },
        description:
          TransactionEventDescription.intersolveVoucherMessageCallback,
        errorMessage: 'send failed',
      });
    });
  });
});

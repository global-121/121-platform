import { TestBed } from '@automock/jest';
import { HttpStatus } from '@nestjs/common';

import { PaymentEmailsService } from '@121-service/src/payments/payment-emails/payment-emails.service';
import { PaymentEvent } from '@121-service/src/payments/payment-events/enums/payment-event.enum';
import { PaymentEventAttributeKey } from '@121-service/src/payments/payment-events/enums/payment-event-attribute-key.enum';
import { PaymentEventsService } from '@121-service/src/payments/payment-events/payment-events.service';
import { PaymentsHelperService } from '@121-service/src/payments/services/payments-helper.service';
import { PaymentsManagementService } from '@121-service/src/payments/services/payments-management.service';
import { PaymentsProgressService } from '@121-service/src/payments/services/payments-progress.service';
import { TransactionViewScopedRepository } from '@121-service/src/payments/transactions/repositories/transaction.view.scoped.repository';
import { TransactionsService } from '@121-service/src/payments/transactions/transactions.service';
import { ProgramApprovalThresholdEntity } from '@121-service/src/programs/program-approval-thresholds/program-approval-threshold.entity';
import { ProgramApprovalThresholdRepository } from '@121-service/src/programs/program-approval-thresholds/program-approval-threshold.repository';
import { RegistrationsBulkService } from '@121-service/src/registration/services/registrations-bulk.service';
import { RegistrationsPaginationService } from '@121-service/src/registration/services/registrations-pagination.service';
import { AzureLogService } from '@121-service/src/shared/services/azure-log.service';
import { UserEntity } from '@121-service/src/user/entities/user.entity';
import { UserType } from '@121-service/src/user/enum/user-type-enum';

import '@121-service/src/utils/test-helpers/matchers/httpExceptionMatcher';

describe('PaymentsManagementService', () => {
  let service: PaymentsManagementService;
  let paymentsProgressService: PaymentsProgressService;
  let paymentsHelperService: PaymentsHelperService;
  let paymentEventsService: PaymentEventsService;
  let transactionsService: TransactionsService;
  let registrationsBulkService: RegistrationsBulkService;
  let registrationsPaginationService: RegistrationsPaginationService;
  let programApprovalThresholdRepository: ProgramApprovalThresholdRepository;
  let transactionViewScopedRepository: TransactionViewScopedRepository;
  let azureLogService: AzureLogService;
  let paymentEmailsService: PaymentEmailsService;

  const basePaymentParams = {
    userId: 1,
    programId: 2,
    transferValue: 100,
    query: { path: 'test' },
    dryRun: false,
    name: 'Payment 1',
    note: 'test',
  };

  beforeEach(async () => {
    const { unit, unitRef } = TestBed.create(
      PaymentsManagementService,
    ).compile();
    service = unit;
    paymentsProgressService = unitRef.get(PaymentsProgressService);
    paymentsHelperService = unitRef.get(PaymentsHelperService);
    paymentEventsService = unitRef.get(PaymentEventsService);
    transactionsService = unitRef.get(TransactionsService);
    registrationsBulkService = unitRef.get(RegistrationsBulkService);
    registrationsPaginationService = unitRef.get(
      RegistrationsPaginationService,
    );
    programApprovalThresholdRepository = unitRef.get(
      ProgramApprovalThresholdRepository,
    );
    transactionViewScopedRepository = unitRef.get(
      TransactionViewScopedRepository,
    );
    azureLogService = unitRef.get(AzureLogService);
    paymentEmailsService = unitRef.get(PaymentEmailsService);
    (service as any).paymentRepository = {
      save: jest.fn().mockImplementation((entity) => {
        return Promise.resolve({ ...entity, id: 123 });
      }),
    };
    registrationsBulkService.getBaseQuery = jest
      .fn()
      .mockReturnValue({ andWhere: jest.fn().mockReturnThis() });
  });

  it('should handle dryRun scenario and not call write function', async () => {
    // Arrange
    jest
      .spyOn(
        programApprovalThresholdRepository as any,
        'getThresholdsForPaymentAmount',
      )
      .mockResolvedValue([{ id: 1, thresholdAmount: 0 }]);
    jest
      .spyOn(
        registrationsPaginationService as any,
        'getRegistrationViewsNoLimit',
      )
      .mockResolvedValue([
        {
          referenceId: 'ref1',
          paymentAmountMultiplier: 1,
          programFspConfigurationName: 'fspA',
          duplicateStatus: 'unique',
        },
      ]);
    const params = { ...basePaymentParams, dryRun: true };

    // Act
    const result = await service.createPayment(params);

    // Assert
    expect(
      paymentsProgressService.checkAndLockPaymentProgressOrThrow,
    ).not.toHaveBeenCalled();
    expect(
      paymentsProgressService.unlockPaymentsForProgram,
    ).not.toHaveBeenCalled();
    expect(paymentEventsService.createEvent).not.toHaveBeenCalled();
    expect(
      transactionsService.createTransactionsAndEvents,
    ).not.toHaveBeenCalled();
    expect(result).toEqual({
      sumPaymentAmountMultiplier: 1,
      programFspConfigurationNames: ['fspA'],
      duplicateCount: 0,
    });
  });

  it('should return duplicateCount in dryRun when registrations have duplicate status', async () => {
    // Arrange
    jest
      .spyOn(
        programApprovalThresholdRepository as any,
        'getThresholdsForPaymentAmount',
      )
      .mockResolvedValue([{ id: 1, thresholdAmount: 0 }]);
    jest
      .spyOn(
        registrationsPaginationService as any,
        'getRegistrationViewsNoLimit',
      )
      .mockResolvedValue([
        {
          referenceId: 'ref1',
          paymentAmountMultiplier: 1,
          programFspConfigurationName: 'fspA',
          duplicateStatus: 'duplicate',
        },
        {
          referenceId: 'ref2',
          paymentAmountMultiplier: 1,
          programFspConfigurationName: 'fspA',
          duplicateStatus: 'unique',
        },
        {
          referenceId: 'ref3',
          paymentAmountMultiplier: 1,
          programFspConfigurationName: 'fspA',
          duplicateStatus: 'duplicate',
        },
      ]);
    const params = { ...basePaymentParams, dryRun: true };

    // Act
    const result = await service.createPayment(params);

    // Assert
    expect(result.duplicateCount).toBe(2);
  });

  it('should successfully run with dryRun=false and call all helpers', async () => {
    // Arrange
    jest
      .spyOn(service as any, 'getPaymentDryRunDetailsOrThrow')
      .mockResolvedValue({
        bulkActionResultPaymentDto: {
          sumPaymentAmountMultiplier: 1,
          programFspConfigurationNames: ['fspA'],
          duplicateCount: 0,
        },
        registrationsForPayment: [
          {
            referenceId: 'ref1',
            paymentAmountMultiplier: 1,
            programFspConfigurationName: 'fspA',
          },
        ],
        programFspConfigurationNames: ['fspA'],
        thresholds: [{ id: 1, thresholdAmount: 0 }],
      });
    (
      paymentsHelperService.checkFspConfigurationsOrThrow as jest.Mock
    ).mockResolvedValue(undefined);
    (service as any).getTransactionCreationDetails = jest
      .fn()
      .mockResolvedValue([{ detail: 'test' }]);
    (
      transactionsService.createTransactionsAndEvents as jest.Mock
    ).mockResolvedValue(undefined);

    // Act
    const result = await service.createPayment({
      ...basePaymentParams,
      dryRun: false,
    });

    // Assert
    expect(
      paymentsProgressService.unlockPaymentsForProgram,
    ).toHaveBeenCalledWith(basePaymentParams.programId);
    expect(paymentEventsService.createEvent).toHaveBeenCalledWith({
      userId: 1,
      paymentId: 123,
      type: PaymentEvent.created,
    });
    expect(
      transactionsService.createTransactionsAndEvents,
    ).toHaveBeenCalledWith({
      transactionCreationDetails: [{ detail: 'test' }],
      paymentId: 123,
      userId: 1,
    });
    expect(result).toEqual({
      sumPaymentAmountMultiplier: 1,
      programFspConfigurationNames: ['fspA'],
      duplicateCount: 0,
      id: 123,
    });
  });

  it('should call finally block even if error is thrown in try', async () => {
    // Arrange
    (
      registrationsBulkService.getBulkActionResult as jest.Mock
    ).mockResolvedValue({});
    jest
      .spyOn(service as any, 'getPaymentDryRunDetailsOrThrow')
      .mockImplementation(() => {
        throw new Error('Simulated error');
      });

    // Act & Assert
    await expect(service.createPayment(basePaymentParams)).rejects.toThrow(
      'Simulated error',
    );
    expect(
      paymentsProgressService.unlockPaymentsForProgram,
    ).toHaveBeenCalledWith(basePaymentParams.programId);
  });

  it('should return early if no transferValue', async () => {
    // Arrange
    (
      registrationsBulkService.getBulkActionResult as jest.Mock
    ).mockResolvedValue({
      sumPaymentAmountMultiplier: 0,
      programFspConfigurationNames: [],
    });
    jest
      .spyOn(service as any, 'getPaymentDryRunDetailsOrThrow')
      .mockResolvedValue({
        bulkActionResultPaymentDto: {
          sumPaymentAmountMultiplier: 0,
          programFspConfigurationNames: [],
        },
        registrationsForPayment: [
          {
            referenceId: 'ref1',
            paymentAmountMultiplier: 1,
            programFspConfigurationName: 'fspA',
          },
        ],
        programFspConfigurationNames: [],
        thresholds: [],
      });
    const params = { ...basePaymentParams, transferValue: undefined };

    // Act
    const result = await service.createPayment(params);

    // Assert
    expect(result).toEqual({
      sumPaymentAmountMultiplier: 0,
      programFspConfigurationNames: [],
    });
    expect(
      paymentsProgressService.unlockPaymentsForProgram,
    ).toHaveBeenCalledWith(basePaymentParams.programId);
  });

  describe('create payment', () => {
    it('should correctly calculate thresholds based on total payment amount', async () => {
      // This is done inside of a private function, so we call createPayment and
      // see if _it_ calls another function with the correct thresholds based on
      // the total payment amount calculated from the registrations and transfer
      // value.

      // Arrange
      const transferValue = 50;
      const registrations = [
        {
          referenceId: 'ref1',
          paymentAmountMultiplier: 2,
          programFspConfigurationName: 'fspA',
        },
        {
          referenceId: 'ref2',
          paymentAmountMultiplier: 3,
          programFspConfigurationName: 'fspA',
        },
      ];
      // totalPaymentAmount = (2 + 3) * 50 = 250
      const expectedTotalPaymentAmount = 250;

      (
        registrationsBulkService.getBulkActionResult as jest.Mock
      ).mockResolvedValue({});
      jest
        .spyOn(
          registrationsPaginationService as any,
          'getRegistrationViewsNoLimit',
        )
        .mockResolvedValue(registrations);
      jest
        .spyOn(paymentsHelperService as any, 'checkFspConfigurationsOrThrow')
        .mockResolvedValue(undefined);
      const getThresholdsForPaymentAmountSpy = jest
        .spyOn(
          programApprovalThresholdRepository as any,
          'getThresholdsForPaymentAmount',
        )
        .mockResolvedValue([
          { id: 1, thresholdAmount: 0, approverAssignments: [] },
        ]);
      (
        transactionsService.createTransactionsAndEvents as jest.Mock
      ).mockResolvedValue(undefined);
      jest
        .spyOn(
          registrationsPaginationService as any,
          'getRegistrationViewsByReferenceIds',
        )
        .mockResolvedValue(
          registrations.map((r, i) => ({
            id: i + 1,
            paymentAmountMultiplier: r.paymentAmountMultiplier,
            programFspConfigurationId: 1,
          })),
        );

      // Act
      await service.createPayment({
        ...basePaymentParams,
        transferValue,
        dryRun: false,
      });

      // Assert
      expect(getThresholdsForPaymentAmountSpy).toHaveBeenCalledWith({
        programId: basePaymentParams.programId,
        totalPaymentAmount: expectedTotalPaymentAmount,
      });
    });
  });

  describe('createPaymentAndEventsEntities', () => {
    it('should assign correct rank based on thresholdAmount in createPaymentAndEventsEntities', async () => {
      // Arrange
      const thresholds = [
        { id: 1, thresholdAmount: 100, approverAssignments: [] },
        { id: 2, thresholdAmount: 0, approverAssignments: [] },
        { id: 3, thresholdAmount: 500, approverAssignments: [] },
      ] as unknown as ProgramApprovalThresholdEntity[];

      // Act
      await (service as any).createPaymentAndEventsEntities({
        userId: 2,
        programId: 3,
        thresholds,
      });

      // Assert
      const expectedApprovals = [
        expect.objectContaining({
          rank: 1,
          approved: false,
        }),
        expect.objectContaining({
          rank: 2,
          approved: false,
        }),
        expect.objectContaining({
          rank: 3,
          approved: false,
        }),
      ];
      expect((service as any).paymentRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          approvals: expectedApprovals,
        }),
      );
    });
  });

  describe('approvePayment', () => {
    let paymentApprovalRepository: any;

    beforeEach(() => {
      paymentApprovalRepository = {
        getCurrentApprovalStep: jest.fn(),
        save: jest.fn(),
        count: jest.fn(),
      };
      (service as any).paymentApprovalRepository = paymentApprovalRepository;
      (
        transactionViewScopedRepository.getByStatusOfIncludedRegistrations as jest.Mock
      ).mockResolvedValue([]);
    });

    it('should throw if payment is already fully approved', async () => {
      // Arrange
      paymentApprovalRepository.getCurrentApprovalStep.mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.approvePayment({ userId: 1, programId: 2, paymentId: 3 }),
      ).rejects.toMatchObject({
        message: 'Payment is already fully approved, cannot approve it',
        status: 400,
      });
    });

    it('should throw if user is not assigned to the current approval step', async () => {
      // Arrange
      paymentApprovalRepository.getCurrentApprovalStep.mockResolvedValue({
        id: 1,
        rank: 1,
        approved: false,
        approverAssignments: [],
      });

      // Act & Assert
      await expect(
        service.approvePayment({ userId: 1, programId: 2, paymentId: 3 }),
      ).rejects.toMatchObject({
        message:
          'User is not assigned to the current approval step and cannot approve it',
        status: 403,
      });
    });

    it('should approve the current step and save', async () => {
      // Arrange
      const currentStep = {
        id: 1,
        approved: false,
        rank: 1,
        approverAssignments: [
          {
            userId: 1,
            user: {
              username: 'approver@example.org',
              displayName: 'Test Approver',
            },
          },
        ],
      };
      paymentApprovalRepository.getCurrentApprovalStep.mockResolvedValue(
        currentStep,
      );
      paymentApprovalRepository.count
        .mockResolvedValueOnce(2) // totalApprovals
        .mockResolvedValueOnce(1); // notCompletedApprovals > 0, no final approval
      jest
        .spyOn(paymentEventsService, 'createApprovedEvent')
        .mockResolvedValue(undefined);

      // Act
      await service.approvePayment({ userId: 1, programId: 2, paymentId: 3 });

      // Assert
      expect(currentStep.approved).toBe(true);
      expect(paymentApprovalRepository.save).toHaveBeenCalledWith(currentStep);
      expect(paymentEventsService.createApprovedEvent).toHaveBeenCalled();
    });

    it('should call processFinalApproval if all steps are approved', async () => {
      // Arrange
      const currentStep = {
        id: 1,
        approved: false,
        rank: 1,
        approverAssignments: [{ userId: 1 }],
      };
      paymentApprovalRepository.getCurrentApprovalStep.mockResolvedValue(
        currentStep,
      );
      paymentApprovalRepository.count
        .mockResolvedValueOnce(1) // totalApprovals
        .mockResolvedValueOnce(0); // notCompletedApprovals = 0, triggers final approval
      jest
        .spyOn(paymentEventsService, 'createApprovedEvent')
        .mockResolvedValue(undefined);
      const processFinalApprovalSpy = jest
        .spyOn(service as any, 'processFinalApproval')
        .mockResolvedValue(undefined);
      jest
        .spyOn(service as any, 'sendApprovalConfirmationToPaymentCreator')
        .mockResolvedValue(undefined);

      // Act
      await service.approvePayment({ userId: 1, programId: 2, paymentId: 3 });

      // Assert
      expect(processFinalApprovalSpy).toHaveBeenCalled();
    });

    it('should not send a confirmation email after the final approval when the payment creator is a machine user', async () => {
      // Arrange
      paymentApprovalRepository.getCurrentApprovalStep.mockResolvedValue({
        id: 1,
        approved: false,
        rank: 1,
        approverAssignments: [{ userId: 1 }],
      });
      paymentApprovalRepository.count
        .mockResolvedValueOnce(1) // totalApprovals
        .mockResolvedValueOnce(0); // notCompletedApprovals = 0, triggers final approval
      (
        transactionViewScopedRepository.getByStatusOfIncludedRegistrations as jest.Mock
      ).mockResolvedValue([{ id: 10, programFspConfigurationId: 5 }]);
      jest.spyOn(paymentEventsService, 'getPaymentCreator').mockResolvedValue({
        id: 7,
        username: 'espo-connector',
        userType: UserType.machine,
      } as UserEntity);
      (service as any).paymentRepository.findOneOrFail = jest
        .fn()
        .mockResolvedValue({ created: new Date() });

      // Act
      await service.approvePayment({ userId: 1, programId: 2, paymentId: 3 });

      // Assert
      expect(
        paymentEmailsService.sendApprovalConfirmationToCreator,
      ).not.toHaveBeenCalled();
    });
  });

  describe('sendApprovalConfirmationToPaymentCreator', () => {
    it('should log error and not send confirmation email when payment creator is not found', async () => {
      // Arrange
      jest
        .spyOn(paymentEventsService, 'getPaymentCreator')
        .mockResolvedValue(undefined);
      const logErrorSpy = jest
        .spyOn(azureLogService, 'logError')
        .mockImplementation(() => undefined);

      // Act
      await (service as any).sendApprovalConfirmationToPaymentCreator({
        paymentId: 3,
        programId: 2,
      });

      // Assert
      expect(logErrorSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('Payment creator not found'),
        }),
        true,
      );
    });

    it('should throw when payment creator has no email address', async () => {
      // Arrange
      jest.spyOn(paymentEventsService, 'getPaymentCreator').mockResolvedValue({
        id: 1,
        username: null,
        displayName: 'No Email',
      } as any);

      // Act & Assert
      await expect(
        (service as any).sendApprovalConfirmationToPaymentCreator({
          paymentId: 3,
          programId: 2,
        }),
      ).rejects.toThrow('Payment creator does not have an email address');
    });
  });

  describe('deletePayment', () => {
    const deleteParams = { programId: 2, paymentId: 5 };

    beforeEach(() => {
      (service as any).paymentRepository.findOne = jest
        .fn()
        .mockResolvedValue({ id: 5, programId: 2 });
      (service as any).paymentRepository.remove = jest
        .fn()
        .mockResolvedValue(undefined);
      (
        paymentsProgressService.isPaymentInProgress as jest.Mock
      ).mockResolvedValue(false);
      (
        transactionViewScopedRepository.hasBeenStarted as jest.Mock
      ).mockResolvedValue(false);
    });

    it('should throw NOT_FOUND if payment does not exist', async () => {
      // Arrange
      (service as any).paymentRepository.findOne = jest
        .fn()
        .mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.deletePayment(deleteParams),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.NOT_FOUND);
    });

    it('should throw if payment is in progress', async () => {
      // Arrange
      (
        paymentsProgressService.isPaymentInProgress as jest.Mock
      ).mockResolvedValue(true);

      // Act & Assert
      await expect(
        service.deletePayment(deleteParams),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
    });

    it('should throw if payment has already been started', async () => {
      // Arrange
      (
        transactionViewScopedRepository.hasBeenStarted as jest.Mock
      ).mockResolvedValue(true);

      // Act & Assert
      await expect(
        service.deletePayment(deleteParams),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.BAD_REQUEST);
    });

    it('should delete the related transactions and remove the payment when it has not been started', async () => {
      // Act
      await service.deletePayment(deleteParams);

      // Assert
      expect(
        transactionsService.deleteTransactionsByPaymentId,
      ).toHaveBeenCalledWith({ paymentId: 5 });
      expect((service as any).paymentRepository.remove).toHaveBeenCalledWith({
        id: 5,
        programId: 2,
      });
    });
  });

  describe('renamePayment', () => {
    const renameParams = {
      programId: 2,
      paymentId: 5,
      name: 'New name',
      userId: 1,
    };

    beforeEach(() => {
      (service as any).paymentRepository.findOne = jest
        .fn()
        .mockResolvedValue({ id: 5, programId: 2, name: 'Old name' });
      (service as any).paymentRepository.save = jest
        .fn()
        .mockResolvedValue(undefined);
      (service as any).paymentEventsService.createEvent = jest
        .fn()
        .mockResolvedValue(undefined);
    });

    it('should throw NOT_FOUND if payment does not exist', async () => {
      // Arrange
      (service as any).paymentRepository.findOne = jest
        .fn()
        .mockResolvedValue(null);

      // Act & Assert
      await expect(
        service.renamePayment(renameParams),
      ).rejects.toBeHttpExceptionWithStatus(HttpStatus.NOT_FOUND);
    });

    it('should update the payment name and save', async () => {
      // Act
      await service.renamePayment(renameParams);

      // Assert
      expect((service as any).paymentRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'New name' }),
      );

      expect(
        (service as any).paymentEventsService.createEvent,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentId: 5,
          userId: 1,
          type: PaymentEvent.renamed,
          attributes: [
            {
              key: PaymentEventAttributeKey.oldValue,
              value: 'Old name',
            },
            {
              key: PaymentEventAttributeKey.newValue,
              value: 'New name',
            },
          ],
        }),
      );
    });

    it('should not save or create event when new name equals old name', async () => {
      // Arrange
      (service as any).paymentRepository.findOne = jest
        .fn()
        .mockResolvedValue({ id: 5, programId: 2, name: 'Same name' });

      // Act
      await service.renamePayment({
        ...renameParams,
        name: 'Same name',
      });

      // Assert
      expect((service as any).paymentRepository.save).not.toHaveBeenCalled();
      expect(
        (service as any).paymentEventsService.createEvent,
      ).not.toHaveBeenCalled();
    });
  });
});

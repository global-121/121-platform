import { Injectable } from '@nestjs/common';

import { FSP_SETTINGS } from '@121-service/src/fsp-integrations/settings/fsp-settings.const';
import { FspAttributes } from '@121-service/src/fsp-integrations/shared/enum/fsp-attributes.enum';
import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';
import { AirtelTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/airtel-transaction-job.dto';
import { AlFouadTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/al-fouad-transaction-job.dto';
import { CommercialBankEthiopiaTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/commercial-bank-ethiopia-transaction-job.dto';
import { CooperativeBankOfOromiaTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/cooperative-bank-of-oromia-transaction-job.dto';
import { ExcelTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/excel-transaction-job.dto';
import { IntersolveVisaTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/intersolve-visa-transaction-job.dto';
import { IntersolveVoucherTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/intersolve-voucher-transaction-job.dto';
import { MtnTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/mtn-transaction-job.dto';
import { NedbankTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/nedbank-transaction-job.dto';
import { OnafriqTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/onafriq-transaction-job.dto';
import { SafaricomTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/safaricom-transaction-job.dto';
import { SharedTransactionJobDto } from '@121-service/src/fsp-integrations/transaction-queues/dto/shared-transaction-job.dto';
import { TransactionQueuesService } from '@121-service/src/fsp-integrations/transaction-queues/transaction-queues.service';
import { TransactionJobDetails } from '@121-service/src/payments/interfaces/transaction-job-details.interface';
import { MappedPaginatedRegistrationDto } from '@121-service/src/registration/dto/mapped-paginated-registration.dto';
import { RegistrationViewEntity } from '@121-service/src/registration/entities/registration-view.entity';
import { RegistrationsPaginationService } from '@121-service/src/registration/services/registrations-pagination.service';
import { formatDateYYMMDD } from '@121-service/src/utils/formatDate';
import { generateRandomNumerics } from '@121-service/src/utils/random-value.helper';

@Injectable()
export class TransactionJobsCreationService {
  constructor(
    private readonly registrationsPaginationService: RegistrationsPaginationService,
    private readonly transactionQueuesService: TransactionQueuesService,
  ) {}

  /**
   * Generic method to create FSP-specific transaction jobs based on FSP name
   */
  public async addTransactionJobsForFsp({
    fspName,
    transactionJobDetails,
    programId,
    userId,
    isRetry,
  }: {
    fspName: string;
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
  }): Promise<void> {
    switch (fspName) {
      case Fsps.intersolveVisa:
        return await this.createAndAddIntersolveVisaTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.intersolveVoucherWhatsapp:
        return await this.createAndAddIntersolveVoucherTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
          useWhatsapp: true,
        });
      case Fsps.intersolveVoucherPaper:
        return await this.createAndAddIntersolveVoucherTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
          useWhatsapp: false,
        });
      case Fsps.safaricom:
        return await this.createAndAddSafaricomTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.airtel:
        return await this.createAndAddAirtelTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.cooperativeBankOfOromia:
        return await this.createAndAddCooperativeBankOfOromiaTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.nedbank:
        return await this.createAndAddNedbankTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.onafriq:
        return await this.createAndAddOnafriqTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.commercialBankEthiopia:
        return await this.createAndAddCommercialBankEthiopiaTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.excel:
        return await this.createAndAddExcelTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.mtn:
        return await this.createAndAddMtnTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      case Fsps.alFouad:
        return await this.createAndAddAlFouadTransactionJobs({
          transactionJobDetails,
          programId,
          userId,
          isRetry,
          fspName,
        });
      default:
        // For FSPs that don't have a specific implementation
        console.log(`No specific transaction job handler for FSP: ${fspName}`);

        return;
    }
  }

  /**
   * Creates and adds Intersolve Visa transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Intersolve Visa. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @param {Object} params - The parameters for creating transaction jobs.
   * @param {TransactionJobDetails[]} params.transactionJobDetails - Array of transaction job details (referenceId, transactionId, transferValue).
   * @param {number} params.programId - The ID of the program.
   * @param {number} params.userId - The user ID initiating the transaction.
   * @param {boolean} params.isRetry - Whether this is a retry.
   * @param {Fsps} params.fspName - The FSP name.
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   */
  private async createAndAddIntersolveVisaTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const intersolveVisaTransactionJobs: IntersolveVisaTransactionJobDto[] =
      registrationViews.map(
        (registrationView): IntersolveVisaTransactionJobDto => {
          const base = sharedJobsByReferenceId.get(
            registrationView.referenceId,
          );

          return {
            ...base!,
            // FSP-specific additions:
            name: registrationView[FspAttributes.fullName]!, // Fullname is a required field if a registration has visa as FSP
            addressStreet: registrationView[FspAttributes.addressStreet],
            addressHouseNumber:
              registrationView[FspAttributes.addressHouseNumber],
            addressHouseNumberAddition:
              registrationView[FspAttributes.addressHouseNumberAddition],
            addressPostalCode:
              registrationView[FspAttributes.addressPostalCode],
            addressCity: registrationView[FspAttributes.addressCity],
            phoneNumber: registrationView[FspAttributes.phoneNumber], // Phonenumber is a required field if a registration has visa as FSP
          };
        },
      );

    await this.transactionQueuesService.addIntersolveVisaTransactionJobs(
      intersolveVisaTransactionJobs,
    );
  }

  /**
   * Creates and adds Intersolve Voucher transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Intersolve Voucher. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @param {Object} params - The parameters for creating transaction jobs.
   * @param {TransactionJobDetails[]} params.transactionJobDetails - Array of transaction job details (referenceId, transactionId, transferValue).
   * @param {number} params.programId - The ID of the program.
   * @param {number} params.userId - The user ID initiating the transaction.
   * @param {boolean} params.isRetry - Whether this is a retry.
   * @param {boolean} params.useWhatsapp - Whether to use WhatsApp for voucher delivery.
   * @param {Fsps} params.fspName - The FSP name.
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   */
  private async createAndAddIntersolveVoucherTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    useWhatsapp,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    useWhatsapp: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const intersolveVoucherTransferJobs: IntersolveVoucherTransactionJobDto[] =
      registrationViews.map(
        (registrationView): IntersolveVoucherTransactionJobDto => {
          const base = sharedJobsByReferenceId.get(
            registrationView.referenceId,
          );

          return {
            ...base!,
            // FSP-specific additions:
            useWhatsapp,
            whatsappPhoneNumber: useWhatsapp
              ? registrationView[FspAttributes.whatsappPhoneNumber]!
              : null,
          };
        },
      );
    await this.transactionQueuesService.addIntersolveVoucherTransactionJobs(
      intersolveVoucherTransferJobs,
    );
  }

  /**
   * Creates and adds safaricom transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Safaricom. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   *
   */
  private async createAndAddSafaricomTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const safaricomTransferJobs: SafaricomTransactionJobDto[] =
      registrationViews.map((registrationView): SafaricomTransactionJobDto => {
        const base = sharedJobsByReferenceId.get(registrationView.referenceId);

        return {
          ...base!,
          // FSP-specific additions:
          phoneNumber: registrationView[FspAttributes.phoneNumber], // Phonenumber is a required field if a registration has safaricom as FSP
          idNumber: registrationView[FspAttributes.nationalId],
        };
      });
    await this.transactionQueuesService.addSafaricomTransactionJobs(
      safaricomTransferJobs,
    );
  }

  /**
   * Creates and adds Airtel transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Airtel. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   *
   */
  private async createAndAddAirtelTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const airtelTransferJobs: AirtelTransactionJobDto[] = registrationViews.map(
      (registrationView): AirtelTransactionJobDto => {
        const base = sharedJobsByReferenceId.get(registrationView.referenceId);

        return {
          ...base!,
          // FSP-specific additions:
          phoneNumber: registrationView[FspAttributes.phoneNumber]!,
        };
      },
    );
    await this.transactionQueuesService.addAirtelTransactionJobs(
      airtelTransferJobs,
    );
  }

  /**
   * Creates and adds Cooperative Bank of Oromia transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Cooperative Bank of Oromia. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   *
   */
  private async createAndAddCooperativeBankOfOromiaTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const cooperativeBankOfOromiaTransferJobs: CooperativeBankOfOromiaTransactionJobDto[] =
      registrationViews.map(
        (registrationView): CooperativeBankOfOromiaTransactionJobDto => {
          const base = sharedJobsByReferenceId.get(
            registrationView.referenceId,
          );

          return {
            ...base!,
            // FSP-specific additions:
            bankAccountNumber:
              registrationView[FspAttributes.bankAccountNumber]!,
          };
        },
      );
    await this.transactionQueuesService.addCooperativeBankOfOromiaTransactionJobs(
      cooperativeBankOfOromiaTransferJobs,
    );
  }

  /**
   * Creates and adds Nedbank transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Nedbank. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   *
   */
  private async createAndAddNedbankTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const nedbankTransferJobs: NedbankTransactionJobDto[] =
      registrationViews.map((registrationView): NedbankTransactionJobDto => {
        const base = sharedJobsByReferenceId.get(registrationView.referenceId);

        return {
          ...base!,
          // FSP-specific additions:
          phoneNumber: registrationView[FspAttributes.phoneNumber]!,
        };
      });
    await this.transactionQueuesService.addNedbankTransactionJobs(
      nedbankTransferJobs,
    );
  }

  /**
   * Creates and adds onafriq transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Onafriq. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   *
   */
  private async createAndAddOnafriqTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const onafriqTransactionJobs: OnafriqTransactionJobDto[] =
      registrationViews.map((registrationView): OnafriqTransactionJobDto => {
        const base = sharedJobsByReferenceId.get(registrationView.referenceId);

        return {
          ...base!,
          // FSP-specific additions:
          phoneNumberPayment:
            registrationView[FspAttributes.phoneNumberPayment],
          firstName: registrationView[FspAttributes.firstName],
          lastName: registrationView[FspAttributes.lastName],
        };
      });
    await this.transactionQueuesService.addOnafriqTransactionJobs(
      onafriqTransactionJobs,
    );
  }

  /**
   * Creates and adds Excel-FSP transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Excel-FSP. It fetches necessary PA data and maps it to a FSP specific DTO.
   * It then adds these jobs to the transaction queue.
   *
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   *
   */
  private async createAndAddExcelTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const excelTransactionJobs: ExcelTransactionJobDto[] =
      registrationViews.map((registrationView): ExcelTransactionJobDto => {
        const base = sharedJobsByReferenceId.get(registrationView.referenceId);

        return {
          ...base!,
          // FSP-specific additions: none for Excel
        };
      });
    await this.transactionQueuesService.addExcelTransactionJobs(
      excelTransactionJobs,
    );
  }

  /**
   * Creates and adds Commercial Bank of Ethiopia transaction jobs.
   *
   * This method is responsible for creating transaction jobs for Commercial Bank of Ethiopia.
   * It fetches necessary PA data and maps it to a FSP-specific DTO, then adds these jobs to the transaction queue.
   *
   * @returns {Promise<void>} A promise that resolves when the transaction jobs have been created and added.
   */
  private async createAndAddCommercialBankEthiopiaTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    // Build the job DTOs
    const cbeTransferJobs: CommercialBankEthiopiaTransactionJobDto[] =
      registrationViews.map(
        (registrationView): CommercialBankEthiopiaTransactionJobDto => {
          const base = sharedJobsByReferenceId.get(
            registrationView.referenceId,
          );

          return {
            ...base!,
            // FSP-specific additions:
            bankAccountNumber:
              registrationView[FspAttributes.bankAccountNumber]!,
            fullName: registrationView[FspAttributes.fullName]!,
          };
        },
      );

    // debitTheirRef is the idempotency key used by CBE
    // When payment is not retry it is generated before the jobs are put into the queue
    // If a 'job retry' happens because the service crashes while processing the queue,
    // the same debitTheirRef will be used to attempt a transaction
    // When payment is retried the debitTheirRef is already stored in the (failed) transaction entity
    // During job processing, the previous debitTheirRef will be retrieved from the transaction entity and used to create call CBE api
    if (!isRetry) {
      cbeTransferJobs.forEach((job) => {
        job.debitTheirRef =
          `${formatDateYYMMDD(new Date())}${generateRandomNumerics(10)}`.substring(
            0,
            16,
          );
      });
    }

    await this.transactionQueuesService.addCommercialBankOfEthiopiaTransactionJobs(
      cbeTransferJobs,
    );
  }

  private async createAndAddMtnTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const mtnTransferJobs: MtnTransactionJobDto[] = registrationViews.map(
      (registrationView): MtnTransactionJobDto => {
        const base = sharedJobsByReferenceId.get(registrationView.referenceId);

        return {
          ...base!,
          // FSP-specific additions:
          phoneNumberPayment:
            registrationView[FspAttributes.phoneNumberPayment]!,
        };
      },
    );
    await this.transactionQueuesService.addMtnTransactionJobs(mtnTransferJobs);
  }

  private async createAndAddAlFouadTransactionJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<void> {
    const { registrationViews, sharedJobsByReferenceId } =
      await this.createSharedJobs({
        transactionJobDetails,
        programId,
        userId,
        isRetry,
        fspName,
      });

    const alFouadTransactionJobs: AlFouadTransactionJobDto[] =
      registrationViews.map(
        (registrationView): AlFouadTransactionJobDto => {
          const base = sharedJobsByReferenceId.get(
            registrationView.referenceId,
          );

          return {
            ...base!,
            registrationFullName: registrationView[FspAttributes.fullName]!,
            registrationPhoneNumber:
              registrationView[FspAttributes.phoneNumber]!,
          };
        },
      );

    await this.transactionQueuesService.addAlFouadTransactionJobs(
      alFouadTransactionJobs,
    );
  }

  /**
   * Get registration views with FSP-specific attributes
   * @param {Object} params - The parameters for fetching registration views.
   * @param {TransactionJobDetails[]} params.transactionJobDetails - Array of transaction job details (referenceId, transactionId, transferValue).
   * @param {string[]} params.fspAttributeNames - Names of attributes to fetch.
   * @param {number} params.programId - Program ID.
   * @returns {Promise<MappedPaginatedRegistrationDto[]>} Registration views with FSP-specific data.
   */
  private async getRegistrationViews({
    transactionJobDetails,
    fspAttributeNames,
    programId,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    fspAttributeNames: string[];
    programId: number;
  }): Promise<MappedPaginatedRegistrationDto[]> {
    const referenceIds = transactionJobDetails.map((r) => r.referenceId);

    const defaultSelect: (keyof RegistrationViewEntity)[] = [
      'referenceId',
      'programFspConfigurationId',
      'fspName',
    ];

    const selectForPayment = [...defaultSelect, ...fspAttributeNames];

    const registrationViews =
      await this.registrationsPaginationService.getRegistrationViewsByReferenceIds(
        {
          programId,
          referenceIds,
          select: selectForPayment,
        },
      );

    return registrationViews;
  }

  /**
   * Creates shared transaction job data.
   *
   * Fetches registration views (including required FSP attribute fields), builds a lookup map
   * from referenceId to transfer value and transactionId, and constructs the common
   * SharedTransactionJobDto objects used as the base for all FSP-specific job DTOs.
   *
   * Provides:
   * - registrationViews: enriched registration records (used to append FSP-specific fields later)
   * - sharedJobsByReferenceId: O(1) lookup map for shared job data keyed by referenceId
   *
   * @param transactionJobDetails Input items containing referenceId, transactionId, and transferValue
   * @param programId Program identifier
   * @param userId User initiating the payment flow
   * @param isRetry Indicates whether this is a retry execution
   * @param fspName FSP whose attribute set determines which registration fields are loaded
   * @returns Promise resolving to { registrationViews, sharedJobsByReferenceId }
   */
  private async createSharedJobs({
    transactionJobDetails,
    programId,
    userId,
    isRetry,
    fspName,
  }: {
    transactionJobDetails: TransactionJobDetails[];
    programId: number;
    userId: number;
    isRetry: boolean;
    fspName: Fsps;
  }): Promise<{
    registrationViews: MappedPaginatedRegistrationDto[];
    sharedJobsByReferenceId: Map<string, SharedTransactionJobDto>;
  }> {
    const fspAttributes = FSP_SETTINGS[fspName].attributes;
    const fspAttributeNames = fspAttributes.map((q) => q.name);
    const registrationViews = await this.getRegistrationViews({
      transactionJobDetails,
      fspAttributeNames,
      programId,
    });

    const transactionDataByReferenceId = new Map(
      transactionJobDetails.map((item) => [
        item.referenceId,
        {
          transferValue: item.transferValue,
          transactionId: item.transactionId,
        },
      ]),
    );
    const sharedJobs: SharedTransactionJobDto[] = registrationViews.map(
      (registrationView): SharedTransactionJobDto => {
        return {
          programId,
          userId,
          referenceId: registrationView.referenceId,
          programFspConfigurationId: registrationView.programFspConfigurationId,
          transferValue: transactionDataByReferenceId.get(
            registrationView.referenceId,
          )!.transferValue,
          transactionId: transactionDataByReferenceId.get(
            registrationView.referenceId,
          )!.transactionId,
          isRetry,
          bulkSize: transactionJobDetails.length,
        };
      },
    );
    const sharedJobsByReferenceId = new Map(
      sharedJobs.map((j) => [j.referenceId, j]),
    );

    return { registrationViews, sharedJobsByReferenceId };
  }
}

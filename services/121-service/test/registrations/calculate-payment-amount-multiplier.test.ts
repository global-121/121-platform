import { HttpStatus } from '@nestjs/common';

import { TransactionStatusEnum } from '@121-service/src/payments/transactions/enums/transaction-status.enum';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { getTransactionsByPaymentIdPaginated } from '@121-service/test/helpers/program.helper';
import {
  doPaymentAndWaitForCompletion,
  importRegistrations,
  searchRegistrationByReferenceId,
  seedIncludedRegistrations,
  updateRegistration,
} from '@121-service/test/helpers/registration.helper';
import {
  getAccessToken,
  resetDB,
} from '@121-service/test/helpers/utility.helper';
import {
  programIdPV,
  programIdWesteros,
  registrationPV5,
  registrationWesteros1,
} from '@121-service/test/registrations/pagination/pagination-data';

describe('Set/calculate payment amount multiplier', () => {
  let accessToken: string;

  beforeEach(async () => {
    accessToken = await getAccessToken();
  });

  it('should automatically calculate payment amount based on formula', async () => {
    // Arrange
    await resetDB({ seedScript: SeedScript.testMultiple });
    const nrOfDragons = 2.5; // We are using half a dragon here to ensure decimal calculations also work
    const transferValue = 10;
    const registrationWesterosCopy = { ...registrationWesteros1 };
    registrationWesterosCopy.dragon = nrOfDragons;

    // Act
    await seedIncludedRegistrations(
      [registrationWesterosCopy],
      programIdWesteros,
      accessToken,
    );
    const searchRegistrationResponse = await searchRegistrationByReferenceId(
      registrationWesterosCopy.referenceId,
      programIdWesteros,
      accessToken,
    );
    const importedRegistration = searchRegistrationResponse.body.data[0];

    const paymentId = await doPaymentAndWaitForCompletion({
      programId: programIdWesteros,
      referenceIds: [importedRegistration.referenceId],
      transferValue,
      accessToken,
      completeStatuses: [
        TransactionStatusEnum.success,
        TransactionStatusEnum.waiting,
        TransactionStatusEnum.error,
      ],
    });

    const transactionsResponse = await getTransactionsByPaymentIdPaginated({
      programId: programIdWesteros,
      paymentId,
      registrationReferenceId: importedRegistration.referenceId,
      accessToken,
    });
    const transactions = transactionsResponse.body.data;
    const transaction = transactions[0];
    // Assert

    expect(importedRegistration.paymentAmountMultiplier).toBe(nrOfDragons + 1);
    expect(transaction.transferValue).toBe(transferValue * (nrOfDragons + 1));
  });

  it('should error if paymentAmountMultiplier is set while program has a formula', async () => {
    await resetDB({ seedScript: SeedScript.testMultiple });
    // Arrange
    const registrationWesterosCopy = {
      ...registrationWesteros1,
      ...{ paymentAmountMultiplier: 3 },
    };

    // Act
    const responseImport = await importRegistrations(
      programIdWesteros,
      [registrationWesterosCopy],
      accessToken,
    );

    const searchRegistrationResponse = await searchRegistrationByReferenceId(
      registrationWesterosCopy.referenceId,
      programIdWesteros,
      accessToken,
    );
    // Assert
    expect(responseImport.statusCode).toBe(HttpStatus.BAD_REQUEST);
    expect(searchRegistrationResponse.body).toMatchSnapshot();
  });

  it('should set paymentAmountMultiplier to 1 if program has no formula and paymentAmountMultiplier in import is not set', async () => {
    // Arrange
    await resetDB({ seedScript: SeedScript.nlrcMultiple });
    const registrationPvCopy = {
      ...registrationPV5,
    };

    // Act
    const responseImport = await importRegistrations(
      programIdPV,
      [registrationPvCopy],
      accessToken,
    );

    const searchRegistrationResponse = await searchRegistrationByReferenceId(
      registrationPvCopy.referenceId,
      programIdPV,
      accessToken,
    );
    const importedRegistration = searchRegistrationResponse.body.data[0];
    // Assert
    expect(responseImport.statusCode).toBe(HttpStatus.CREATED);
    expect(searchRegistrationResponse.body.data.length).toBe(1);
    expect(importedRegistration.paymentAmountMultiplier).toBe(1);
  });

  it('should set paymentAmountMultiplier based paymentAmountMultiplier if program has no formula', async () => {
    // Arrange
    await resetDB({ seedScript: SeedScript.nlrcMultiple });
    const paymentAmountMultiplier = 3;
    const registrationPvCopy = {
      ...registrationPV5,
      ...{ paymentAmountMultiplier },
    };
    // Act
    const responseImport = await importRegistrations(
      programIdPV,
      [registrationPvCopy],
      accessToken,
    );

    const searchRegistrationResponse = await searchRegistrationByReferenceId(
      registrationPvCopy.referenceId,
      programIdPV,
      accessToken,
    );
    const importedRegistration = searchRegistrationResponse.body.data[0];
    // Assert
    expect(responseImport.statusCode).toBe(HttpStatus.CREATED);
    expect(importedRegistration.paymentAmountMultiplier).toBe(
      paymentAmountMultiplier,
    );
  });

  it('should return transferValue on the registration view calculated from paymentAmountMultiplier and the program fixedTransferValue', async () => {
    // Arrange
    await resetDB({ seedScript: SeedScript.testMultiple });
    const nrOfDragons = 2;
    const registrationWesterosCopy = { ...registrationWesteros1 };
    registrationWesterosCopy.dragon = nrOfDragons;

    // Act
    await seedIncludedRegistrations(
      [registrationWesterosCopy],
      programIdWesteros,
      accessToken,
    );
    const searchRegistrationResponse = await searchRegistrationByReferenceId(
      registrationWesterosCopy.referenceId,
      programIdWesteros,
      accessToken,
    );
    const importedRegistration = searchRegistrationResponse.body.data[0];

    // Assert
    // Program Westeros has fixedTransferValue 10 and formula "1 + 1 * dragon"
    const expectedMultiplier = nrOfDragons + 1;
    expect(importedRegistration.paymentAmountMultiplier).toBe(
      expectedMultiplier,
    );
    expect(importedRegistration.transferValue).toBe(expectedMultiplier * 10);
  });

  it('should recalculate paymentAmountMultiplier when an attribute in the formula is updated', async () => {
    // Arrange
    await resetDB({ seedScript: SeedScript.testMultiple });
    const registrationWesterosCopy = { ...registrationWesteros1, dragon: 2 };
    const updatedNrOfDragons = 5;
    await importRegistrations(
      programIdWesteros,
      [registrationWesterosCopy],
      accessToken,
    );

    // Act
    const updateResponse = await updateRegistration(
      programIdWesteros,
      registrationWesterosCopy.referenceId,
      { dragon: updatedNrOfDragons },
      'automated test',
      accessToken,
    );

    // Assert
    const searchRegistrationResponse = await searchRegistrationByReferenceId(
      registrationWesterosCopy.referenceId,
      programIdWesteros,
      accessToken,
    );
    // Program Westeros has formula "1 + 1 * dragon"
    expect(updateResponse.status).toBe(HttpStatus.OK);
    expect(searchRegistrationResponse.body.data[0].paymentAmountMultiplier).toBe(
      updatedNrOfDragons + 1,
    );
  });
});

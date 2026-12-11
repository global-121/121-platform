import { expect } from '@playwright/test';
import { format } from 'date-fns';
import { Locator, Page } from 'playwright';

import { CurrencyCode } from '@121-service/src/exchange-rates/enums/currency-code.enum';

import DataListComponent from '../components/DataListComponent';
import { PrimeNGDatePicker } from '../components/PrimeNGDatePicker';
import { formatValueBasedOnCurrency } from '../helpers/formatValueBasedOnCurrency';
import BasePage from './BasePage';

class ProgramSettingsPage extends BasePage {
  readonly saveButton: Locator;
  readonly programDescriptionInput: Locator;
  readonly dateRangeStartInput: PrimeNGDatePicker;
  readonly dateRangeEndInput: PrimeNGDatePicker;
  readonly basicInformationDataList: DataListComponent;
  readonly financeDataList: DataListComponent;
  readonly currencyDropdown: Locator;

  constructor(page: Page) {
    super(page);
    this.saveButton = this.page.getByRole('button', { name: 'Save' });
    this.programDescriptionInput = this.page.getByLabel('Program description');
    this.dateRangeStartInput = new PrimeNGDatePicker({
      page: this.page,
      datePicker: this.page.getByLabel('Start date'),
    });
    this.dateRangeEndInput = new PrimeNGDatePicker({
      page: this.page,
      datePicker: this.page.getByLabel('End date'),
    });
    this.basicInformationDataList = new DataListComponent(
      this.page.getByTestId('program-basic-information-data-list'),
    );
    this.financeDataList = new DataListComponent(
      this.page.getByTestId('program-finance-data-list'),
    );
    this.currencyDropdown = this.page.locator(`[formControlName="currency"]`);
  }

  async selectDateRange({ start, end }: { start: Date; end: Date }) {
    // We need to clear dates first, because the date picker
    // will limit the selectable dates based on the current value
    // (e.g. if the start date is set to 2024-06-15, you cannot select
    // an end date before that date, so if you want to select a start
    // date after the current end date, you need to clear the end date first)
    await this.dateRangeStartInput.clearDate();
    await this.dateRangeEndInput.clearDate();

    await this.dateRangeStartInput.selectDate({ targetDate: start });
    await this.dateRangeEndInput.selectDate({ targetDate: end });
  }

  async selectCurrency(currency: string) {
    await this.currencyDropdown.click();
    await this.page
      .getByRole('option', { name: currency, exact: true })
      .click();
  }

  async changeFspSelectionForProgram({ fspNames }: { fspNames: string[] }) {
    await this.clickEditProgramInformationCardByTitle('Finance');
    await this.selectMultiselectOptions({
      dropdownTestId: 'fsp-multiselect',
      optionsToClick: fspNames,
    });

    await this.saveChanges();
    await this.validateToastMessageAndClose(
      'Finance details saved successfully.',
    );
  }

  async clickProgramInformation() {
    await this.page.getByRole('link', { name: 'Program information' }).click();
  }

  async clickEditGeneralInformationCard() {
    await this.clickEditProgramInformationCardByTitle('General');
  }

  async clickEditProgramInformationCardByTitle(title: 'General' | 'Finance') {
    const editLabelMap = {
      General: 'Edit general information',
      Finance: 'Edit finance',
    };

    await this.page.getByLabel(editLabelMap[title]).click();
  }

  async editInformationFieldByLabel(label: string, value: string) {
    const field = this.page.getByLabel(label);
    await field.fill(value);
    // PrimeNG inputNumber only commits its value to the form control on blur
    await field.blur();
  }

  async validateProgramDetails({
    programData,
    programName,
  }: {
    programData: {
      name: string;
      description: string;
      dateRange: { start: Date; end: Date };
      location: string;
      targetRegistrations: string;
      fundsAvailable: string;
      currency: CurrencyCode;
      defaultNumberOfTransactions: string;
      fixedTransferValue: string;
      fsps?: string[];
    };
    programName?: string;
  }) {
    const basicInformationData = await this.basicInformationDataList.getData();
    expect(basicInformationData).toEqual({
      'Program name': programName ?? programData.name,
      'Program description': programData.description,
      'Start date': format(programData.dateRange.start, 'd MMMM yyyy'),
      'End date': format(programData.dateRange.end, 'd MMMM yyyy'),
      Location: programData.location,
      'Target registrations': programData.targetRegistrations,
      'Enable validation': 'No',
      'Enable scope': 'No',
    });

    const financeData = await this.financeDataList.getData();

    expect(financeData).toEqual({
      'Funds available': formatValueBasedOnCurrency({
        value: programData.fundsAvailable,
        currency: programData.currency,
      }),
      Currency: programData.currency,
      'Number of distributions per registration':
        programData.defaultNumberOfTransactions,
      'Fixed transfer value': formatValueBasedOnCurrency({
        value: programData.fixedTransferValue,
        currency: programData.currency,
      }),
      'Financial service providers': programData.fsps?.join(''),
    });
  }

  async saveChanges() {
    await this.saveButton.click();
  }
}

export default ProgramSettingsPage;

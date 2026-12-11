import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { MenuItem } from '@openng/optimus-ui/api';
import { ButtonModule } from '@openng/optimus-ui/button';
import { CheckboxModule } from '@openng/optimus-ui/checkbox';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import {
  injectMutation,
  injectQuery,
} from '@tanstack/angular-query-experimental';

import { PermissionEnum } from '@121-service/src/user/enum/permission.enum';

import { FormDialogComponent } from '~/components/form-dialog/form-dialog.component';
import { FormErrorComponent } from '~/components/form-error/form-error.component';
import { FormFieldWrapperComponent } from '~/components/form-field-wrapper/form-field-wrapper.component';
import { PageLayoutMonitoringComponent } from '~/components/page-layout-monitoring/page-layout-monitoring.component';
import { QueryTableComponent } from '~/components/query-table/query-table.component';
import {
  QueryTableColumn,
  QueryTableColumnType,
} from '~/components/query-table/query-table.types';
import { ProgramApiService } from '~/domains/program/program.api.service';
import {
  PROGRAM_ATTACHMENT_FILE_TYPE_ICONS,
  PROGRAM_ATTACHMENT_FILE_TYPE_LABELS,
  programHasAccessGroups,
} from '~/domains/program/program.helper';
import {
  ProgramAttachment,
  ProgramAttachmentFileType,
} from '~/domains/program/program.model';
import { MonitoringUploadFileDialogComponent } from '~/pages/program-monitoring-files/components/monitoring-upload-file-dialog/monitoring-upload-file-dialog.component';
import { AccessGroupLabelService } from '~/services/access-group-label.service';
import { AuthService } from '~/services/auth.service';
import { DownloadService } from '~/services/download.service';
import { ToastService } from '~/services/toast.service';
import { generateFieldErrors } from '~/utils/form-validation';
import { getUniqueUserOptions } from '~/utils/unique-users';

type ProgramAttachmentTableRow = {
  accessGroupLabel: string;
} & ProgramAttachment;

@Component({
  selector: 'app-program-monitoring-files',
  imports: [
    QueryTableComponent,
    ButtonModule,
    FormDialogComponent,
    CheckboxModule,
    FormErrorComponent,
    ReactiveFormsModule,
    MonitoringUploadFileDialogComponent,
    PageLayoutMonitoringComponent,
    FormFieldWrapperComponent,
    InputTextModule,
  ],
  templateUrl: './program-monitoring-files.page.html',
  styles: ``,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ToastService],
})
export class ProgramMonitoringFilesPageComponent {
  readonly programId = input.required<string>();

  readonly authService = inject(AuthService);
  readonly downloadService = inject(DownloadService);
  readonly programApiService = inject(ProgramApiService);
  readonly toastService = inject(ToastService);
  readonly accessGroupLabelService = inject(AccessGroupLabelService);

  program = injectQuery(this.programApiService.getProgram(this.programId));
  readonly enableScope = computed(() => this.program.data()?.enableScope);
  readonly accessGroupLevels = injectQuery(() => ({
    ...this.programApiService.getAccessGroupLevels({
      programId: this.programId,
    })(),
    enabled: this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.ProgramREAD,
    }),
  }));
  readonly hasAccessGroups = computed(() =>
    programHasAccessGroups({
      accessGroupRegistrationAttributeNames:
        this.accessGroupLevels.data()?.accessGroupRegistrationAttributeNames,
    }),
  );

  programAttachments = injectQuery(
    this.programApiService.getProgramAttachments(this.programId),
  );

  readonly attachmentTableRows = computed<ProgramAttachmentTableRow[]>(() =>
    (this.programAttachments.data() ?? []).map((attachment) => ({
      ...attachment,
      accessGroupLabel:
        this.accessGroupLabelService.getAccessGroupLabel({
          programRegistrationAttributes:
            this.program.data()?.programRegistrationAttributes ?? [],
          accessGroups: attachment.accessGroups,
        }) ?? '',
    })),
  );

  readonly selectedFile = signal<null | ProgramAttachment>(null);

  readonly selectedFilenameWithoutExtension = computed(() => {
    const filename = this.selectedFile()?.filename;
    if (!filename) {
      return undefined;
    }
    const lastDotIndex = filename.lastIndexOf('.');
    // If there's no dot in the filename, return the whole filename, otherwise return the filename without the extension
    return lastDotIndex >= 0 ? filename.substring(0, lastDotIndex) : filename;
  });

  readonly deleteFileConfirmationDialog =
    viewChild.required<FormDialogComponent>('deleteFileConfirmationDialog');

  deleteFileFormGroup = new FormGroup({
    confirmAction: new FormControl(false, {
      nonNullable: true,
      // eslint-disable-next-line @typescript-eslint/unbound-method -- https://github.com/typescript-eslint/typescript-eslint/issues/1929#issuecomment-618695608
      validators: [Validators.requiredTrue],
    }),
  });

  deleteFileFormFieldErrors = generateFieldErrors(this.deleteFileFormGroup);

  deleteFileMutation = injectMutation(() => ({
    mutationFn: (attachmentId: number) =>
      this.programApiService.removeProgramAttachment({
        programId: this.programId,
        attachmentId,
      }),
    onSuccess: () => {
      this.toastService.showToast({
        detail: $localize`File deleted successfully`,
      });
    },
  }));

  readonly editFileDialog =
    viewChild.required<FormDialogComponent>('editFileDialog');

  editFileFormGroup = new FormGroup({
    updateFileName: new FormControl('', {
      nonNullable: true,
      // eslint-disable-next-line @typescript-eslint/unbound-method -- https://github.com/typescript-eslint/typescript-eslint/issues/1929#issuecomment-618695608
      validators: [Validators.required],
    }),
  });

  dialogFormFieldErrors = generateFieldErrors(this.editFileFormGroup, {
    updateFileName: (control) => {
      if (control.errors?.required) {
        return $localize`Please enter file name.`;
      }
      return undefined;
    },
  });

  editFileMutation = injectMutation(() => ({
    mutationFn: (data: { id: number; updateFileName: string }) =>
      this.programApiService.updateProgramAttachment({
        programId: this.programId,
        attachmentId: data.id,
        newFilename: data.updateFileName.includes('.')
          ? data.updateFileName.slice(0, data.updateFileName.lastIndexOf('.'))
          : data.updateFileName,
      }),
    onSuccess: () => {
      this.toastService.showToast({
        detail: $localize`File name change successful`,
      });
    },
  }));

  readonly columns = computed(() => {
    const scopeColumns: QueryTableColumn<ProgramAttachmentTableRow>[] = [
      {
        field: 'scope',
        header: $localize`:@@attribute-label-scope:Scope`,
      },
    ];

    const baseColumns: QueryTableColumn<ProgramAttachmentTableRow>[] = [
      {
        field: 'fileType',
        header: $localize`File type`,
        type: QueryTableColumnType.MULTISELECT,
        options: Object.values(ProgramAttachmentFileType).map((type) => ({
          label: PROGRAM_ATTACHMENT_FILE_TYPE_LABELS[type],
          value: type,
          icon: PROGRAM_ATTACHMENT_FILE_TYPE_ICONS[type],
        })),
      },
      {
        field: 'filename',
        header: $localize`File name`,
      },
      {
        field: 'user.username',
        header: $localize`Imported by`,
        type: QueryTableColumnType.MULTISELECT,
        options: getUniqueUserOptions(this.programAttachments.data() ?? []),
        displayAsChip: true,
      },

      {
        field: 'created',
        header: $localize`Date and time`,
        type: QueryTableColumnType.DATE,
      },
    ];

    if (this.hasAccessGroups()) {
      baseColumns.push({
        field: 'accessGroupLabel',
        header: $localize`Access group`,
      });
    }

    if (this.enableScope()) {
      return [...baseColumns, ...scopeColumns];
    }

    return baseColumns;
  });

  downloadAttachmentMutation = injectMutation(() => ({
    mutationFn: (file: ProgramAttachment) =>
      this.programApiService.downloadProgramAttachment({
        programId: this.programId,
        attachmentId: file.id,
      }),
    onSuccess: (file, { filename }) => {
      this.downloadService.downloadFile({ file, filename });
    },
  }));

  readonly contextMenuItems = computed<MenuItem[]>(() => [
    {
      label: $localize`:@@generic-change-name:Change name`,
      icon: 'pi pi-pencil',
      command: () => {
        const selectedFile = this.selectedFile();
        if (!selectedFile) {
          // Should never happen, but keeps TS happy
          return;
        }
        this.editFileDialog().show({
          resetMutation: true,
        });
        this.editFileFormGroup.reset({
          updateFileName: this.selectedFilenameWithoutExtension() ?? '',
        });
      },
      visible: this.authService.hasPermission({
        programId: this.programId(),
        requiredPermission: PermissionEnum.ProgramAttachmentsUPDATE,
      }),
    },
    {
      label: $localize`:@@generic-download:Download`,
      icon: 'pi pi-download',
      command: () => {
        const selectedFile = this.selectedFile();
        if (!selectedFile) {
          // Should never happen, but keeps TS happy
          return;
        }

        this.toastService.showToast({
          severity: 'info',
          summary: $localize`Downloading file`,
          showSpinner: true,
        });

        this.downloadAttachmentMutation.mutate(selectedFile);
      },
    },
    {
      label: $localize`:@@generic-delete:Delete`,
      icon: 'pi pi-trash text-red-500',
      command: () => {
        this.deleteFileFormGroup.reset();
        this.deleteFileConfirmationDialog().show({
          resetMutation: true,
        });
      },
      visible: this.authService.hasPermission({
        programId: this.programId(),
        requiredPermission: PermissionEnum.ProgramAttachmentsDELETE,
      }),
    },
  ]);

  readonly canUploadFiles = computed(() =>
    this.authService.hasPermission({
      programId: this.programId(),
      requiredPermission: PermissionEnum.ProgramAttachmentsCREATE,
    }),
  );
}

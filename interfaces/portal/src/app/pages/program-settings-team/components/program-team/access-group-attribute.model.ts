export interface AccessGroupAttribute {
  level: number;
  name: string;
  label: string | undefined;
  options: { option: string; label: string | undefined }[] | undefined;
}

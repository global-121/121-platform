import filenamify from 'filenamify/browser';

const COMMA_WITH_TRAILING_SPACES = /,\s*/g;

export const sanitizeFilename = ({ name }: { name: string }): string =>
  filenamify(name.replace(COMMA_WITH_TRAILING_SPACES, ' '), {
    replacement: '-',
  });

export const sanitizeFilenameKeepingExtension = ({
  filename,
}: {
  filename: string;
}): string => {
  const extensionStart = filename.lastIndexOf('.');

  if (extensionStart <= 0) {
    return sanitizeFilename({ name: filename });
  }

  const baseName = filename.slice(0, extensionStart);
  const extension = sanitizeFilename({ name: filename.slice(extensionStart) });

  return `${sanitizeFilename({ name: baseName })}${extension}`;
};

import filenamify from 'filenamify/browser';

const COMMA_WITH_TRAILING_SPACES = /,\s*/g;

// Higher than filenamify's default (100), so suffixes that tell files apart are not truncated.
// Stays below the common 255 filesystem limit, leaving room for the date and extension added afterwards.
const MAX_FILENAME_LENGTH = 200;

export const sanitizeFilename = ({ name }: { name: string }): string =>
  filenamify(name.replace(COMMA_WITH_TRAILING_SPACES, ' '), {
    replacement: '-',
    maxLength: MAX_FILENAME_LENGTH,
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

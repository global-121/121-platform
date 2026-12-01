import filenamify from 'filenamify/browser';

const COMMA_WITH_TRAILING_SPACES = /,\s*/g;

export const sanitizeFilename = ({ name }: { name: string }): string =>
  filenamify(name.replace(COMMA_WITH_TRAILING_SPACES, ' '), {
    replacement: '-',
  });

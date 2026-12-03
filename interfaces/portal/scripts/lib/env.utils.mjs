/**
 * Determines if a given environment variable/"feature flag" should be considered enabled.
 *
 * @param {string | undefined} envVariable - The environment variable to check.
 * @returns {boolean} - Returns `true` if the environment variable matches any of the enabled values, otherwise `false`.
 */
export const shouldBeEnabled = (envVariable) => {
  const enabledValues = [
    'true',
    '1',
    'y',
    'yes',
    'yep',
    'on',
    'enabled',
    'enable',
  ];
  return !!envVariable && enabledValues.includes(envVariable.toLowerCase());
};

/**
 * Extracts the unique origins from a comma-separated list of URLs.
 *
 * @param {string | undefined} value - The environment variable containing comma-separated URLs.
 * @returns {string[]} - The unique origins of all URLs in the list.
 */
export const getOriginsFromUrlList = (value) => {
  if (!value) {
    return [];
  }

  const origins = value
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
    .map((url) => new URL(url).origin);

  return [...new Set(origins)];
};

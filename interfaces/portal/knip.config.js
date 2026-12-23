/** @type {import('knip').KnipConfig} */
module.exports = {
  ignoreDependencies: [
    // Known issues with "Unused devDependencies":
    'autoprefixer',
    // Known issues with "Unlisted dependencies":
    '@angular-eslint/builder',
  ],
  ignoreFiles: [
    'lint-staged.config.mjs', // Exception for 'global' lint-staged use
  ],
  includeEntryExports: true,
  entry: [
    'src/auth/bridge.js', // Static page for single sign-on, see: src/auth/README.md
    'src/auth/relay.js', // Static page for single sign-on, see: src/auth/README.md
    'src/logout/logout.js', // Specific "manual override"/escape-hatch to log-out
  ],
  project: [
    '**/*.{mjs,js,ts,mts}', // All is in-scope to check
  ],
  rules: {
    binaries: 'error',
    dependencies: 'error',
    devDependencies: 'error',
    enumMembers: 'error',
    exports: 'error',
    types: 'error',
    unlisted: 'error',
  },

  // Plugin-specific:
  typescript: {
    config: ['tsconfig.json', 'tsconfig.app.json', 'tsconfig.spec.json'],
  },
};

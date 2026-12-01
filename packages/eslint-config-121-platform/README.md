# Shared ESLint Configuration for the 121 Platform

This package provides a shared ESLint configuration for all other parts/packages in this mono-repo.
It includes a baseline configuration, as well as recommended rules for both JavaScript- and TypeScript-files.

## Usage

See the other packages' `eslint.config.mjs` files for examples on how to use and extend from this shared configuration.

## Development

### Getting started

Make sure to install the dependencies of this package by running: `npm install`

### Changing rules and options

To make changes to this shared configuration (adding/removing rules, changing options etc.) you can edit the configuration file `index.mjs` in this folder; It will be automatically used by all other packages that extend from it.

### Blank lines between statements

The recommended configuration uses [`@stylistic/padding-line-between-statements`](https://eslint.style/rules/padding-line-between-statements) for MJS and TypeScript files:

- Require a blank line before a `return` when another statement precedes it.
- Require a blank line after an `if`, `for`, `while`, `switch` or `try` statement when another statement follows it.

Grouped declarations and imports remain unchanged. Single-statement bodies do not need padding.
The rule does not insert blank lines between `if`/`else` or `try`/`catch`/`finally` clauses.

This complements [Prettier's empty-line handling](https://prettier.io/docs/rationale/#empty-lines): Prettier preserves these blank lines but does not insert them.
Other spacing and line-wrapping decisions remain with Prettier.
Run `npm test` in this package to check autofixing and Prettier compatibility.

## Adding/removing plugins and dependencies

When making changes that involve changes to the installed (dev-)dependencies, please make sure to not only update 'its own' `package(-lock).json` file, but **_ALSO_** update the `package(-lock).json` files of all other packages that depend on it.

To do so, run `npm run install:local:all` from the root of this repository. And commit all changes to the `package(-lock).json` files in the same PR.

### Code style and linting

The code inside this folder also follows its [own lint-configuration.](./eslint.config.mjs)  
So make sure too run `npm run lint` (or `npm run fix`) in this folder to check/fix linting errors when making changes to the code.

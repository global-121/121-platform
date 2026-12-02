---
name: External integration compatibility review
description: Warn on potentially breaking changes to documented external consumers of the 121 REST API.
on:
  pull_request_target:
    types: [opened, reopened, synchronize, ready_for_review, labeled]
    branches: [main]
    paths: ['services/121-service/**']
    forks: []
    acknowledge-risk: true
  roles: [admin, maintainer, write]
if: >-
  !github.event.pull_request.draft &&
  ((github.event.action == 'labeled' && github.event.label.name == 'review-external-integrations') ||
   (github.event.action != 'labeled' && (vars.EXTERNAL_INTEGRATION_REVIEW_AUTOMATIC == 'true' ||
    contains(github.event.pull_request.labels.*.name, 'review-external-integrations'))))
permissions:
  contents: read
  pull-requests: read
  copilot-requests: write
engine:
  id: copilot
  agent: external-integrations-reviewer
checkout: false
timeout-minutes: 10
network:
  allowed: [github]
tools:
  bash: false
  edit: false
  cli-proxy: false
  github:
    mode: local
    toolsets: [repos]
    read-only: true
    allowed-repos: ${{ github.repository }}
    min-integrity: none
    allowed: [get_file_contents, search_code]
safe-outputs:
  add-comment:
    target: triggering
    max: 1
    replace-older-comments: true
  noop:
    max: 1
    report-as-issue: false
  report-incomplete:
    max: 1
    create-issue: false
  report-missing-data: false
  report-missing-tool: false
  report-failure-as-issue: false
  report-failed-jobs: false
  threat-detection:
    continue-on-error: false
    report-as-issue: false
pre-agent-steps:
  - name: Read PR scope and external integration inventory
    uses: actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3 # v9.0.0
    with:
      script: |
        const { mkdir, writeFile } = require('node:fs/promises');
        const { number, base, head } = context.payload.pull_request;
        const incomplete = async ({ reason }) => {
          core.setFailed(`Review incomplete: ${reason}`);
          await core.summary.addRaw(`**Review incomplete:** ${reason}`).write();
        };
        const query = `query($owner: String!, $repo: String!, $number: Int!, $cursor: String) {
          repository(owner: $owner, name: $repo) {
            pullRequest(number: $number) {
              baseRefOid
              headRefOid
              files(first: 100, after: $cursor) {
                nodes { path changeType }
                pageInfo { endCursor hasNextPage }
              }
            }
          }
        }`;
        const paths = [];
        let cursor = null;
        do {
          const { repository } = await github.graphql(query, { ...context.repo, number, cursor }).catch(async (error) => {
            await incomplete({ reason: 'Could not retrieve the changed paths from GitHub.' });
            throw error;
          });
          const pullRequest = repository.pullRequest;
          if (pullRequest.baseRefOid !== base.sha || pullRequest.headRefOid !== head.sha) {
            return incomplete({ reason: 'The pull request revisions changed while gathering review evidence.' });
          }
          const { nodes, pageInfo } = pullRequest.files;
          paths.push(...nodes.filter(({ path, changeType }) =>
            !path.split('/').some((part) => part.startsWith('.env')) &&
            (path.startsWith('services/121-service/') || changeType === 'RENAMED')
          ));
          cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null;
        } while (cursor);
        const inventoryUrl = 'https://raw.githubusercontent.com/wiki/global-121/121-platform/Integrations-with-external-systems.md';
        const response = await fetch(inventoryUrl, { redirect: 'error', signal: AbortSignal.timeout(10_000) }).catch(async (error) => {
          await incomplete({ reason: 'Could not download the live integration inventory.' });
          throw error;
        });
        if (!response.ok) {
          return incomplete({ reason: `The integration inventory returned HTTP ${response.status}.` });
        }
        const wiki = await response.text();
        const section = wiki.split(/^# API endpoints used by external systems\s*$/m)[1]?.split(/^# /m)[0].trim();
        if (!section) {
          return incomplete({ reason: 'The API endpoints section of the integration inventory is missing or empty.' });
        }
        const directory = '/tmp/gh-aw/agent';
        await mkdir(directory, { recursive: true });
        await writeFile(`${directory}/external-integration-review.json`, JSON.stringify({
          number, base: base.sha, head: head.sha, paths, inventory: section,
        }));
---

Run the external integrations reviewer on the triggering pull request. Read `/tmp/gh-aw/agent/external-integration-review.json` for the fixed revisions, changed backend paths (without patches), and live inventory. Use GitHub read tools to compare relevant files at those revisions and report incomplete if essential evidence cannot be resolved, including for a rename you cannot trace.

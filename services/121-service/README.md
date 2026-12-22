# 121-Service

The 121-Service is the backend where 121-programs can be created and monitored, etc.

---

## Getting started / Installation

See instructions to get started in the main [`README`](../../README.md#getting-started).

## Database

This service uses [TypeORM](https://typeorm.io/) with a PostgreSQL database.

### Seed the database

You can seed the database by using the `api/reset` endpoint from the Swagger UI.

### API Sign-up/Log-in

- If you have no users in your database yet, start with running one of the [reset/seed-scripts above](#seed-the-database).
- If you have already created the above user earlier, make a request: `POST /users/login`'. Change the example-value where necessary, and execute.
- The 121-service will respond with a (httpOnly-)Cookie containing the users's details and permissions, the cookie will be used automatically on subsequent requests.
- This will give access to each API-endpoint for which a `Permission` is specified and a matching `Permission` is present in the users' token/cookie.

## API

- Access the Swagger UI via: <http://localhost:3000/docs/>
- A JSON-document will be generated at [`swagger.json`](./swagger.json). You can use it to get a 'diff' view API changes between different version of the platform.
- A graph will be generated when run in development-mode at [`module-dependencies.md`](./module-dependencies.md).
  It can be viewed with <https://mermaid.live/> or in VSCode Markdown Preview-mode.

### Updating/adding Node.js dependencies

Make sure to update any dependencies from _within_ the Docker-container, with:

    docker compose exec 121-service  npm install --save <package-name>

---

## External services

### Telemetry

The compiled [telemetry bootstrap](./src/telemetry-bootstrap.ts) is preloaded in the API process before NestJS loads.
It initializes Microsoft's OpenTelemetry distribution only when the validated `APPLICATIONINSIGHTS_CONNECTION_STRING` is configured.
Automatic instrumentation and the service's custom logs and events are exported to the associated Application Insights resource.

The Microsoft distribution enables HTTP instrumentation explicitly and filters its own Azure Monitor export requests.
Register only the Express plugin separately; a second HTTP instrumentation instance can replace that filter.
Live Metrics is disabled while the QuickPulse response parsing issue persists. Regular telemetry remains enabled.

An uncaught exception is logged to the console. When telemetry is configured, the service reports the error and waits up to five seconds for telemetry shutdown before exiting with code 1. Without telemetry it exits with code 1 without waiting.

For matched routes, Application Insights uses the HTTP method and Express route template for both `name` and `operation_Name` (for example, `GET /api/health/health`).
Route parameters stay as placeholders, and query strings are excluded from the name. Unmatched requests can still have a method-only name.
The `x-121-interface` request header is recorded separately as `customDimensions.interface`.

To check request names in the Application Insights resource, open **Logs** and run:

```kusto
requests
| where timestamp > ago(30m)
| project timestamp, name, operation_Name, interfaceName = customDimensions.interface, resultCode, url
| order by timestamp desc
```

To verify ingestion in Application Insights, open **Logs** and query recent traces:

```kusto
AppTraces
| where TimeGenerated > ago(1h)
| project TimeGenerated, SeverityLevel, Message, Properties
| order by TimeGenerated desc
```

Custom events are available in `AppEvents`; replace the event name with one emitted by the service:

```kusto
AppEvents
| where TimeGenerated > ago(1h)
| where Name == "YourEventName"
| project TimeGenerated, Name, Properties
| order by TimeGenerated desc
```

### FSP-specific instructions

For FSP-specific instructions, see the README.md in each individual FSP-folder, e.g. for [Intersolve](./src/fsp-integrations/integrations/intersolve/README.md)

## Development

### Scoped repositories and request scope

Scoped repositories (see [scoped.repository.ts](./src/scoped.repository.ts)) are
`Scope.REQUEST` providers that read the user from the injected `REQUEST`.
Do not mark them `durable`: for a controller whose dependency tree is purely
durable, NestJS injects the context-id payload (which is `undefined` without a
`ContextIdStrategy`) instead of the HTTP request, so scope filtering is silently
skipped. Without a strategy, `durable` gives no caching benefit either.

### Testing

To run the Unit-tests: (replace `:all` with `:watch` to run during development)

    docker exec 121-service  npm run test:unit:all

To run the API/Integration tests: (replace `:all` with `:watch` to run during development)

    docker exec 121-service  npm run test:integration:all

To run a single test suite, amend the name of the test file, for example:

    docker exec 121-service  npm run test:integration:base update-program.test.ts

To update snapshots, amend the `-- -u` option, for example:

    docker exec 121-service  npm run test:integration:all -- -u

If you want all the color output Jest can give set the [`FORCE_COLOR`](https://force-color.org/) environment variable to `true` in your local development environment via the [`services/.env`](../.env.example)-file.

#### Test coverage

For the sake of this section of the documentation, it is assumed that you understand how unit testing and integration testing are setup on the 121-service.

##### Unit test coverage

```bash
cd services/121-service
docker exec 121-service npm run test:unit:coverage
# (optional) open the report in your browser
npm run coverage:open:unit
```

##### Integration test coverage

Integration test coverage is slightly more complex. On a conceptual level, we are following the [steps laid out in this GitHub comment](https://github.com/istanbuljs/nyc/issues/548#issuecomment-304352525).

In practice, for us, this looks like this:

1. Instrumenting the 121-service code manually by running the service using `nyc`
   - This happens whenever you start the dev server, so long as you have set the `COVERAGE_DEV_STARTUP_SUFFIX` env variable accordingly in your `.env` file
2. Running the relevant integration tests
3. Killing the server
   - This is necessary because `nyc` generates the code coverage information into the `.nyc_output` directory whenever the server receives a `SIGINT`.
   - You can do this two ways:
     1. Manually killing the server
     2. Saving a file in the `121-service/src` folder will trigger a recompilation, which will implicitly kill the server
4. Generate a coverage report based on the data in `.nyc_output`

Which translates to these commands (after setting `COVERAGE_DEV_STARTUP_SUFFIX` accordingly in your `.env` file):

```bash
# step #1
cd 121-platform
npm run start:services:detach
# step #2
cd services/121-service
docker exec 121-service  npm run test:integration:all
# step #3, option a) manually kill the server
curl --data '{"secret":"fill_in_secret"}' --header "Content-Type: application/json" --request POST 'http://localhost:3000/api/test/kill-service'
# step #4
# note: this will not work if the previous steps, for whatever reason, did not generate coverage data in .nyc_output
docker compose exec 121-service npm run coverage:report:integration
# (optional) open the report in your browser
npm run coverage:open:integration
```

##### Combined test coverage

Test coverage is collected for unit and integration tests separately, and then combined in CI by QLTY.

You can, however, manually do this on your local machine by following a few steps. This assumes that you have already followed the steps for unit and integration tests. You can verify this by trying to open the two relevant reports in your browser, as outlined above.

```bash
# generate a single report that combines unit & integration coverage reports
npm run coverage:report:combined
# (optional) open the combined report in your browser
npm run coverage:open:combined
```

### Debugging

To enter the 121-service in the terminal use: (Or use the "Exec"-tab inside Docker Desktop)

    docker exec -it 121-service  /bin/sh

You can use the debugger in Visual Studio Code to set breakpoints and do step-through debugging. This works for the 121 Service, Mock Service and Integration Tests that run via jest. To make this work, the code contains configurations in launch.json, package.json of 121-service and mock-service and docker-compose.development.

For the 121 Service and Mock Service start the debugger from Visual Studio Code by following these steps:

1. Start the services with npm run start:services.
2. Open the Run and Debug section in Visual Studio Code by clicking the play arrow with bug icon in the left vertical bar of icons.
3. In the dropdown next to the green play button select what you want to debug: 121 Service or Mock Service.
4. Press the green play button. This attaches the Debugger to the node process in the respective Docker container. You can debug both Services at the same time by attaching both.
5. Now you can for example set a breakpoint in your code by right mouse clicking to the left of the line number and select Add breakpoint.

For the Integration Tests it works a bit differently:

1. Start the services with npm run start:services.
2. Run the integration tests with the command: docker exec 121-service npm run test:integration:debug (you can add filters like normal)
3. Open the Run and Debug section in Visual Studio Code by clicking the play arrow with bug icon in the left vertical bar of icons.
4. In the dropdown next to the green play button select Integration Tests.
5. Press the green play button. This attaches the Debugger to the jest node process in the 121-service Docker container.
6. Set a breakpoint in the test code where you want it.
7. Now press the |> continue button (or press F5) so the code runs until your breakpoint.

Reason that it works differently for Integration Tests: the test start to run automatically immediately after the node process starts, as opposed to the Services that wait for an API request. So therefore the script is set to break immediately after start-up, and you have time to attach the debugger to the jest node process.

---

### Refactoring

Steps to rename a database table:

1. Rename table name in the Entity decorator:
   @Entity('new_table_name')
2. Generate migrate script.
3. Change generated migration script:
4. Use the generated DROP FK CONSTRAINTS queries.
5. Manually add a query to change the name of the table.
6. Remove the query that creates a new table.
7. Use the generated CREATE FK CONSTRAINTS queries.
8. Caveats: if there is a related "cross table" that TypeORM automatically generated, then there is a bit of manual editing of the generated query involved.
9. See for an example: <https://github.com/global-121/121-platform/pull/4985/files#diff-9d32e210b9db0795ae71d28aaad421f3bb58bc8e3b263bbf54be13429239397c>
10. In principle there is no renaming of table name in queries in the code needed, as they are dynamically filled by TypeORM. However, we do have some hard-coded SQL scripts for creating mock data. Check if it is needed to update these queries: they are in .sql files.
11. Test the migration script:
12. Incremental, given an existing (filled) database, like on production.
13. New instance, like when installing a fresh local dev environment.
14. Run unit tests and API tests. Any problems/bugs are likely due to an incomplete/incorrect migration script.
15. Generate a "test" migration script.
16. In case this actually creates a script with queries, it means the migration script you created earlier is not yet complete.
17. Copy/paste (mindfully) the created queries into your migration script, edit them if needed, and re-do from step 11.
18. Caveat: TypeORM "randomly" names things like indexes and constraints, and these names need to be changed as well as TypeORM expects these new names, even though technically for PostgreSQL it does not matter. Just copy-paste the generated drop and create queries.
19. Rinse and repeat until step 15 does not create a migration script anymore (it will "complain" that there are no changes).
20. Do a smoke test on local dev: walk through happy flow main functions via the Portal.
21. We chose not to implement the down function of the migration script for table renames.

---

## License

Released under the Apache 2.0 License. See [LICENSE](LICENSE).

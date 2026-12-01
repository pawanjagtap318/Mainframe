# CoreVista — Mainframe Banking Operations Lab

**Advanced Mainframe Technology project**  
An educational banking system that connects a modern MERN web channel to a
modeled z/OS banking core. The project is designed to be easy to demonstrate:
sign in, inspect an account, post a controlled transfer, submit a batch job,
and then follow the matching COBOL/DB2/JCL source.

> **Scope:** This is a local learning simulation, not production banking
> software. The Node API can connect to an IBM Db2 Community (LUW) database for
> the banking ledger. The COBOL, CICS, JES, and JCL members are z/OS examples;
> Db2 Community does not execute those mainframe programs. Portal sign-ons,
> audit events, and notes remain in MongoDB or the local JSON fallback.

## Technical stack

| Submission field | Technology used |
|---|---|
| Primary languages | **COBOL** (CICS online and batch programs), **JCL** (JES job streams), **REXX** (operator tools), JavaScript (React and Node.js) |
| Database / storage | **IBM Db2 LUW** for live ledger data when enabled, or local JSON ledger for offline demos; **MongoDB** collections for portal users, audit, and notes |
| Open-source elements | **Node.js**, **Express**, **React**, **Vite**, **MongoDB Node driver**, **Recharts**, **Lucide React**, and **Zowe CLI** command examples |

The application has a React channel and Express/Node.js API bridge. With
`DB2_ENABLED=true`, customer, account, transaction, and batch-run ledger rows
are read from and written to IBM Db2 LUW. With Db2 disabled, the same API uses
the local JSON ledger. MongoDB remains the optional portal store; it does not
hold account balances or transaction postings.

## What to demonstrate

1. Sign in as a teller and open **Accounts**. Add a fictional bank customer
   (stored with pending KYC), then open an account to see the account master
   row and opening-credit transaction created together.
2. Use **Fund transfer**. The API validates both accounts, KYC, account status,
   minimum balance, and role; it then writes debit and credit rows and commits
   them as one unit of work. Try an invalid transfer to show the rollback path.
3. Open an account's details and read its CICS response and SQL trace.
4. Sign in as an operator and use **Batch operations** to run `EODINT`,
   `STMTGEN`, and `DB2COPY`. Inspect the return code, job history, and spool.
   `EODINT` accrues simple interest once per date; `STMTGEN` is read-only.
5. In **DB2 data catalog**, inspect the schema and run the preset query.
   The simulated workbench accepts a restricted, read-only `SELECT` subset.
6. In **Mainframe library**, browse the COBOL programs, DB2 DDL, JCL, and REXX
   members that correspond to the actions in the UI.
7. As operator, open **Audit trail** to show successful and rejected
   sign-ons and business actions.

## Run locally (Windows)

Requirements: Node.js 20 or newer and npm. MongoDB is optional; the application
uses a JSON portal fallback when MongoDB is unavailable. The Db2 driver is
included for the optional direct Db2 LUW connection.

```powershell
npm install
npm run sql
npm run check
npm run dev
```

Open the Vite URL printed in the terminal (normally `http://localhost:5173`).
The React development server proxies `/api` to Express on port `4000`.

To run a production-style local build:

```powershell
npm run build
npm start
```

Then open `http://localhost:4000`. The generated database files are written to
`server/data/` and are excluded from source control. To reset the demo ledger
and portal, stop the server and run:

```powershell
npm run reset --workspace server
```

### Enable IBM Db2 Community (LUW)

The connection defaults are `127.0.0.1:25000`, database `COREDB`, user
`db2admin`, and schema `AETHR`. Copy `.env.example` to `.env`. Either set
`DB2_PASSWORD` or set `DB2_CONNECTION_STRING` to your complete local connection
string (the latter takes precedence). Keep `.env` private; it is ignored by
Git. Set `DB2_ENABLED=true` to select Db2 as the ledger. When enabled, the
server intentionally fails to start if the connection, driver, or schema
tables are unavailable; it will not silently switch to the JSON ledger.

Create the schema and tables once while connected to your database, then load
the sample rows:

```powershell
db2 "CREATE SCHEMA AETHR"
db2 -tvf mainframe\db2\DDL.sql
db2 -tvf mainframe\db2\SEED.sql
```

Skip `CREATE SCHEMA` if it already exists, and change `DB2_SCHEMA` plus the
schema qualifier in the SQL files if you choose a different schema. The Node
bridge reads and writes `CUSTOMER`, `ACCOUNT`, `TXN`, and `BATCH_RUN`. Teller
customer onboarding allocates an ID from `CUSTOMER_SEQ` and writes `CUSTOMER`
with pending KYC; transfers and account opening commit their account and
transaction changes together.
`EODINT` updates balances and inserts interest transaction rows in one
transaction. `STMTGEN` reads Db2 and records its job report. In the local app,
`DB2COPY` submits a simulation and records the report in `BATCH_RUN`; it does
not make a Db2 backup. The supplied `DB2COPY.jcl` is a z/OS `DSNUTILB` example
and can run only on an authorized z/OS system.

The COBOL and JCL examples use a z/OS Db2 subsystem and require the z/OS
compiler, CICS/JES environment, precompile/bind setup, and site-specific
datasets. They are not executable by the local Db2 LUW installation or the
Node bridge. On z/OS, `CBKINT01` updates the Db2 tables when the authorized
`EODINT.jcl` job is submitted; the local bridge separately implements that
business operation in Node.

Optional MongoDB: start MongoDB locally on port `27017` before the server. The
portal selects the `corevista` database and creates `users`, `audit`, and
`notes` collections. Account and transaction rows remain in the local DB2
model unless Db2 is enabled, in which case they are stored in the Db2 ledger.
Configure `MONGO_URI` if using a different local URI. For any shared
deployment, set a private `TOKEN_SECRET`; the development fallback is not a
production secret.

## Demo sign-ons

| Role | User ID | Password | Demonstrates |
|---|---|---|---|
| Teller | `EMP0142` | `Ledger@142` | Accounts, inquiry, opening and transfers |
| Operator | `OPS1001` | `Batch@142` | Batch jobs, catalog, source and audit |
| Customer | `CUST1001` | `Arun@142` | Own-account inquiry and transfer controls |

All names, identifiers, and balances are fictional teaching data. The demo
passwords are intentionally public and must never be reused.

To enable sign-in for another existing customer, sign in as the teller, open
**Accounts**, find the customer in **Customer master**, and select **Set up
login**. The customer ID is their login ID; the teller sets an initial password
of at least 8 characters and shares it securely with that customer. Passwords
are hashed in the portal store. Each customer can have only one login, and
customers can access only accounts linked to their own customer ID. A pending
KYC status does not prevent sign-in, but it does prevent debiting that
customer's account.

Tellers can complete fictional training KYC from **Accounts → Customer
master → Verify KYC** after checking the training records. The action updates
`AETHR.CUSTOMER.KYC_STATUS` in Db2 and is recorded in the portal audit trail.
The Db2 application user needs permission to update the `KYC_STATUS` column;
the table owner can grant it with
`GRANT UPDATE (KYC_STATUS) ON TABLE AETHR.CUSTOMER TO USER DB2ADMIN`.

## Architecture

```text
React + Vite channel (client/)
        │ HTTP / JSON, bearer token
        ▼
Express API bridge (server/src/app.js)
        ├── Portal adapter ── MongoDB users / audit / notes
        │                    └─ JSON fallback for offline demos
        └── Ledger adapter ── IBM Db2 LUW (when enabled)
                              └─ JSON snapshot fallback
                              │
                              └─ mirrored learning artifacts:
                                 COBOL + embedded SQL, JCL, REXX, DB2 DDL
```

| Channel action | API / model | Mainframe teaching member |
|---|---|---|
| Customer onboarding | `POST /api/customers` | `CBKCUS01` CICS COBOL |
| Account inquiry | `GET /api/accounts/:acctNo` | `CBKINQ01` CICS COBOL |
| Transfer | `POST /api/transfers` | `CBKXFR01` CICS COBOL |
| Open account | `POST /api/accounts` | `CBKOPN01` CICS COBOL |
| Daily interest | `POST /api/jobs/EODINT` | `EODINT.jcl` → `CBKINT01` |
| Statements | `POST /api/jobs/STMTGEN` | `STMTGEN.jcl` → `CBKSTM01` |
| Image copy report | `POST /api/jobs/DB2COPY` | `DB2COPY.jcl` → DSNUTILB example |

`server/src/programs.js` maps API operations to program names and paragraphs.
`server/src/check.js` checks those paragraph references and tests the main
business rules. The model uses integer paise arithmetic to avoid binary
floating-point currency drift. A failed transfer does not save its working
copy; a successful transfer saves both transaction legs together.

## Source map

```text
client/                 React operations UI
server/src/              Express API, portal adapter, ledger and checks
mainframe/cobol/         CICS inquiry, transfer, open and batch programs
mainframe/db2/DDL.sql    Db2 tables, keys, constraints and indexes
mainframe/db2/SEED.sql   Generated Db2-compatible teaching load
mainframe/jcl/           EODINT, STMTGEN and DB2COPY job streams
mainframe/rexx/          Operator menu and job-status examples
mainframe/zowe/          Zowe CLI learning commands (not executed locally)
```

## Mainframe concepts covered

- **CICS** transaction IDs, COMMAREA request/response, `RESP`, return and
  transaction-level rollback.
- **COBOL** program structure, paragraphized processing, packed-decimal
  amounts and embedded SQL host variables.
- **Db2** relational design, primary/foreign keys, check constraints, indexes,
  cursors, SQLCODE handling and `COMMIT` / `ROLLBACK`.
- **JCL / JES** job steps, DD statements, `IKJEFT01`, Db2 attachment, utility
  execution and spool/return-code inspection.
- **Batch processing** cursor fetch, date-based interest, restart/idempotency
  behavior in the simulator, and a read-only statement extract.
- **REXX / SDSF / Zowe** operator workflow and a bridge to commands that can be
  adapted for an authorized training LPAR.
- **Modern integration** API-to-program mapping, role-based channel access,
  auditability, JSON transport, and separation of portal identity from ledger
  data.

## Important adaptation notes

The members are instructional examples and need site-specific work before
compilation or execution on z/OS: CICS translator and compiler settings,
Db2 precompile/bind and package/plan setup, table-space and storage names,
dataset/HLQ names, RACF access, and local standards. Review `mainframe/zowe/
commands.txt` and replace placeholders only in an authorized environment.
`DB2COPY.jcl` also needs a correctly defined table space and image-copy data
set. No Zowe command is invoked by this web app.

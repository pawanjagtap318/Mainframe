import { Ledger } from './ledger.js';
import { fail } from './errors.js';

const ACCOUNT_COLUMNS = [
  'ACCT_NO', 'CUST_ID', 'ACCT_TYPE', 'BALANCE', 'RATE', 'STATUS',
  'BRANCH_CODE', 'OPEN_DATE', 'LAST_INT_DATE', 'MATURITY_DATE'
];
const CUSTOMER_COLUMNS = [
  'CUST_ID', 'FULL_NAME', 'PAN_NO', 'CITY', 'PHONE', 'KYC_STATUS', 'OPEN_DATE', 'EMAIL'
];
const TXN_COLUMNS = [
  'TXN_ID', 'ACCT_NO', 'TXN_TS', 'DR_CR', 'AMOUNT', 'BAL_AFTER',
  'NARRATIVE', 'CHANNEL', 'RELATED_ACCT', 'PROGRAM_ID', 'TELLER_ID'
];
const BATCH_COLUMNS = [
  'RUN_ID', 'JOB_NAME', 'JOB_ID', 'STATUS', 'RETURN_CODE',
  'SUBMITTED_AT', 'ENDED_AT', 'PROGRAM_ID', 'SPOOL'
];

function safeSchema(schema) {
  const value = String(schema || '').toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,7}$/.test(value)) {
    throw new Error('DB2_SCHEMA must be 1-8 letters, digits, or underscores and start with a letter.');
  }
  return value;
}

function connectionString(config) {
  if (config.connectionString) return config.connectionString;
  const value = (text) => `{${String(text).replace(/}/g, '}}')}}`;
  return [
    `DATABASE=${value(config.database)}`,
    `HOSTNAME=${value(config.host)}`,
    `PORT=${config.port}`,
    'PROTOCOL=TCPIP',
    `UID=${value(config.user)}`,
    `PWD=${value(config.password)}`
  ].join(';');
}

function asDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value == null ? null : String(value).slice(0, 10);
}

function asTimestamp(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 19).replace('T', ' ');
  return value == null ? '' : String(value).replace('T', ' ').slice(0, 19);
}

function numberFields(row, fields) {
  for (const field of fields) row[field] = Number(row[field]);
  return row;
}

function normalizeState(rows) {
  return {
    customer: rows.customer.map((row) => ({
      ...row,
      OPEN_DATE: asDate(row.OPEN_DATE)
    })),
    account: rows.account.map((row) => ({
      ...numberFields(row, ['BALANCE', 'RATE']),
      OPEN_DATE: asDate(row.OPEN_DATE),
      LAST_INT_DATE: asDate(row.LAST_INT_DATE),
      MATURITY_DATE: asDate(row.MATURITY_DATE)
    })),
    txn: rows.txn.map((row) => ({
      ...numberFields(row, ['AMOUNT', 'BAL_AFTER']),
      TXN_TS: asTimestamp(row.TXN_TS),
      RELATED_ACCT: row.RELATED_ACCT || ''
    })),
    batch_run: rows.batch_run.map((row) => ({
      ...numberFields(row, ['RUN_ID', 'RETURN_CODE']),
      SUBMITTED_AT: asTimestamp(row.SUBMITTED_AT),
      ENDED_AT: asTimestamp(row.ENDED_AT),
      SPOOL: row.SPOOL == null ? '' : String(row.SPOOL)
    }))
  };
}

export async function openDb2Ledger(config) {
  if (!config.connectionString && (!config.user || !config.password)) {
    throw new Error('DB2_USER and DB2_PASSWORD are required when DB2_ENABLED=true.');
  }
  if (!config.connectionString && (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535)) {
    throw new Error('DB2_PORT must be a valid TCP port.');
  }
  const schema = safeSchema(config.schema);
  let driver;
  try {
    ({ default: driver } = await import('ibm_db'));
  } catch (error) {
    throw new Error(`The IBM Db2 Node.js driver is unavailable. Install server dependencies before enabling Db2. ${error.message}`);
  }

  const ledger = new Db2Ledger(driver, config, schema);
  await ledger.withConnection(async (connection) => {
    await ledger.execute(connection, 'SELECT 1 AS CONNECTED FROM SYSIBM.SYSDUMMY1');
    await ledger.loadState(connection);
  });
  console.log(`Ledger store: IBM Db2 ${config.database} / ${schema}`);
  return ledger;
}

class Db2Ledger {
  constructor(driver, config, schema) {
    this.driver = driver;
    this.connectionString = connectionString(config);
    this.schema = schema;
    this.mode = 'db2';
  }

  table(name) {
    return `${this.schema}.${name}`;
  }

  async withConnection(work) {
    const connection = await new Promise((resolve, reject) => {
      this.driver.open(this.connectionString, (error, conn) => error ? reject(error) : resolve(conn));
    });
    try {
      return await work(connection);
    } finally {
      await new Promise((resolve, reject) => {
        connection.close((error) => error ? reject(error) : resolve());
      });
    }
  }

  execute(connection, sql, params = []) {
    return new Promise((resolve, reject) => {
      connection.query(sql, params, (error, rows) => error ? reject(error) : resolve(rows));
    });
  }

  transaction(connection, method) {
    return new Promise((resolve, reject) => {
      connection[method]((error) => error ? reject(error) : resolve());
    });
  }

  async loadState(connection) {
    const customer = await this.execute(connection, `SELECT * FROM ${this.table('CUSTOMER')} ORDER BY CUST_ID`);
    const account = await this.execute(connection, `SELECT * FROM ${this.table('ACCOUNT')} ORDER BY ACCT_NO`);
    const txn = await this.execute(connection, `SELECT * FROM ${this.table('TXN')} ORDER BY TXN_TS, TXN_ID`);
    const batch_run = await this.execute(connection, `SELECT * FROM ${this.table('BATCH_RUN')} ORDER BY RUN_ID`);
    return normalizeState({ customer, account, txn, batch_run });
  }

  async withLedger(method, args, write = false, prepareArgs) {
    return this.withConnection(async (connection) => {
      if (write) {
        await this.transaction(connection, 'beginTransaction');
      }
      try {
        if (write) {
          for (const name of ['CUSTOMER', 'ACCOUNT', 'TXN', 'BATCH_RUN']) {
            await this.execute(connection, `LOCK TABLE ${this.table(name)} IN EXCLUSIVE MODE`);
          }
        }
        const state = await this.loadState(connection);
        const before = structuredClone(state);
        const ledger = Ledger.fromState(state);
        const methodArgs = prepareArgs ? await prepareArgs(connection, args) : args;
        const result = await ledger[method](...methodArgs);
        if (write) {
          await this.persistChanges(connection, before, ledger.state);
          await this.transaction(connection, 'commitTransaction');
        }
        return result;
      } catch (error) {
        if (write) {
          await this.transaction(connection, 'rollbackTransaction').catch((rollbackError) => {
            console.error('Db2 rollback failed', rollbackError);
          });
        }
        throw error;
      }
    });
  }

  async persistChanges(connection, before, after) {
    const oldCustomerIds = new Set(before.customer.map((row) => row.CUST_ID));
    const oldCustomers = new Map(before.customer.map((row) => [row.CUST_ID, row]));
    for (const row of after.customer) {
      const old = oldCustomers.get(row.CUST_ID);
      if (!oldCustomerIds.has(row.CUST_ID)) {
        await this.insert(connection, 'CUSTOMER', CUSTOMER_COLUMNS, row);
      } else if (old.KYC_STATUS !== row.KYC_STATUS) {
        await this.execute(connection,
          `UPDATE ${this.table('CUSTOMER')} SET KYC_STATUS = ? WHERE CUST_ID = ?`,
          [row.KYC_STATUS, row.CUST_ID]);
      }
    }

    const oldAccounts = new Map(before.account.map((row) => [row.ACCT_NO, row]));
    for (const row of after.account) {
      const old = oldAccounts.get(row.ACCT_NO);
      if (old && JSON.stringify(old) === JSON.stringify(row)) continue;
      if (old) {
        const updates = ACCOUNT_COLUMNS.slice(1).map((column) => `${column} = ?`).join(', ');
        await this.execute(connection,
          `UPDATE ${this.table('ACCOUNT')} SET ${updates} WHERE ACCT_NO = ?`,
          [...ACCOUNT_COLUMNS.slice(1).map((column) => row[column]), row.ACCT_NO]);
      } else {
        await this.insert(connection, 'ACCOUNT', ACCOUNT_COLUMNS, row);
      }
    }

    const oldTxnIds = new Set(before.txn.map((row) => row.TXN_ID));
    for (const row of after.txn) {
      if (!oldTxnIds.has(row.TXN_ID)) await this.insert(connection, 'TXN', TXN_COLUMNS, row);
    }

    const oldRunIds = new Set(before.batch_run.map((row) => row.RUN_ID));
    for (const row of after.batch_run) {
      if (!oldRunIds.has(row.RUN_ID)) await this.insert(connection, 'BATCH_RUN', BATCH_COLUMNS, row);
    }
  }

  insert(connection, table, columns, row) {
    const names = columns.join(', ');
    const placeholders = columns.map(() => '?').join(', ');
    return this.execute(connection,
      `INSERT INTO ${this.table(table)} (${names}) VALUES (${placeholders})`,
      columns.map((column) => row[column] === '' && column === 'RELATED_ACCT' ? null : row[column]));
  }

  dashboard(user) { return this.withLedger('dashboard', [user]); }
  listAccounts(user) { return this.withLedger('listAccounts', [user]); }
  listCustomers() { return this.withLedger('listCustomers', []); }
  createCustomer(input, user) {
    return this.withLedger('createCustomer', [input, user], true, async (connection, args) => {
      const rows = await this.execute(connection,
        `SELECT 'CUST' || DIGITS(DECIMAL(NEXT VALUE FOR ${this.table('CUSTOMER_SEQ')}, 4, 0)) AS CUST_ID FROM SYSIBM.SYSDUMMY1`);
      return [{ ...args[0], customerId: rows[0].CUST_ID }, args[1]];
    });
  }
  verifyCustomerKyc(custId, user) { return this.withLedger('verifyCustomerKyc', [custId, user], true); }
  inquire(acctNo, user) { return this.withLedger('inquire', [acctNo, user]); }
  transfer(input, user) { return this.withLedger('transfer', [input, user], true); }
  openAccount(input, user) { return this.withLedger('openAccount', [input, user], true); }
  runJob(jobName, user) {
    if (user.role === 'operator' && String(jobName || '').toUpperCase() === 'DB2COPY') {
      throw fail('E07', 'DB2COPY uses the z/OS DSNUTILB utility and cannot run against Db2 Community. Submit mainframe/jcl/DB2COPY.jcl on an authorized z/OS system.');
    }
    return this.withLedger('runJob', [jobName, user], true);
  }
  listJobs() { return this.withLedger('listJobs', []); }
  catalog() { return this.withLedger('catalog', []); }
  query(sql) { return this.withLedger('query', [sql]); }
}

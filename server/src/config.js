import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: path.join(projectRoot, '.env') });

export const config = {
  port: Number(process.env.PORT || 4000),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/corevista',
  tokenSecret: process.env.TOKEN_SECRET || 'corevista-lab-secret',
  db2: {
    enabled: process.env.DB2_ENABLED === 'true',
    connectionString: process.env.DB2_CONNECTION_STRING || '',
    host: process.env.DB2_HOST || '127.0.0.1',
    port: Number(process.env.DB2_PORT || 25000),
    database: process.env.DB2_DATABASE || 'COREDB',
    schema: process.env.DB2_SCHEMA || 'AETHR',
    user: process.env.DB2_USER || 'db2admin',
    password: process.env.DB2_PASSWORD || ''
  },
  /**
   * Lab runtime. On a real LPAR the same routes would call Zowe instead of the ledger adapter:
   *   zowe zos-jobs submit local-file mainframe/jcl/EODINT.jcl --wait-for-output
   *   zowe db2 execute sql --query "SELECT ..."
   * See mainframe/zowe/commands.txt.
   */
  runtime: process.env.DB2_ENABLED === 'true' ? 'db2-luw' : 'lab-bridge'
};

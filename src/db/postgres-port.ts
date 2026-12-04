export function postgresPort(value = process.env.SQL_PORT): number {
  if (value === undefined || value === '') return 5432;

  const port = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SQL_PORT must be an integer from 1 to 65535.');
  }
  return port;
}

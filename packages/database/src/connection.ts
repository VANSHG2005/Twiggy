import mongoose, { type ClientSession } from "mongoose";

export async function connectDatabase(mongoUri: string): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: true,
  });
  return mongoose;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

function isStandaloneTransactionError(err: unknown): boolean {
  const e = err as { code?: number; message?: string };
  return (
    e?.code === 20 ||
    (typeof e?.message === "string" &&
      /Transaction numbers are only allowed on a replica set|transactions are not supported/i.test(
        e.message
      ))
  );
}

/**
 * Executes multi-document checkout operations inside a MongoDB ACID transaction
 * when running on a replica set / mongos. If connected to a standalone MongoDB
 * instance (e.g. local dev without rs.initiate()), invokes `fallback` cleanly
 * so callers can run atomic conditional updates with compensating rollback.
 */
export async function runInTransactionOrFallback<T>(
  txFn: (session: ClientSession) => Promise<T>,
  fallbackFn: () => Promise<T>
): Promise<{ result: T; transactional: boolean }> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await txFn(session);
    });
    return { result, transactional: true };
  } catch (err) {
    if (isStandaloneTransactionError(err)) {
      const result = await fallbackFn();
      return { result, transactional: false };
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export { mongoose, type ClientSession };

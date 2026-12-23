import type { Db } from ".";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Runs a transaction where `fail` undoes everything and returns its value. */
export async function inTransaction<T>(
  db: Db,
  run: (tx: Tx, fail: (value: T) => never) => Promise<T>,
): Promise<T> {
  class Undo extends Error {
    constructor(readonly value: T) {
      super("Transaction undone");
    }
  }
  try {
    return await db.transaction((tx) =>
      run(tx, (value) => {
        throw new Undo(value);
      }),
    );
  } catch (error) {
    if (error instanceof Undo) return error.value;
    throw error;
  }
}

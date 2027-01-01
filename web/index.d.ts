import * as rhumb from "./all.js";

export * from "./all.js";
/** The same calls, plus the fields that some pages set on the library itself. */
declare const library: typeof rhumb & {
  accessToken: string;
  baseApiUrl: string;
  workerCount: number;
  maxParallelImageRequests: number;
  workerUrl: string;
  /** Calls back later, with no error, because nothing is stored here. */
  clearStorage(callback?: (error: Error | null) => void): void;
};
export default library;

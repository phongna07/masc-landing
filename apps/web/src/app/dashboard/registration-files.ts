export function proofFileIdentity(file: File) {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
}

type UploadFileFailure = "FILE_EMPTY" | "FILE_TOO_LARGE";
export type RegistrationUploadKind = "cv" | "proof";
type RegistrationFileContext = {
  kind: RegistrationUploadKind;
  memberIndex: number;
  filename: string;
};

export class RegistrationFileUploadError extends Error {
  constructor(
    readonly reason: UploadFileFailure,
    readonly kind: RegistrationUploadKind,
    readonly memberIndex: number,
    readonly filename: string,
  ) {
    super(reason);
    this.name = "RegistrationFileUploadError";
  }
}

export function uploadFileFailure(cause: unknown): UploadFileFailure | null {
  if (!(cause instanceof Error)) return null;
  return cause.message === "FILE_EMPTY" || cause.message === "FILE_TOO_LARGE"
    ? cause.message
    : null;
}

export async function withRegistrationFileContext<Result>(promise: Promise<Result>, context: RegistrationFileContext) {
  try {
    return await promise;
  } catch (cause) {
    const reason = uploadFileFailure(cause);
    if (reason) {
      throw new RegistrationFileUploadError(reason, context.kind, context.memberIndex, context.filename);
    }
    throw cause;
  }
}

export async function mapWithConcurrency<Item, Result>(items: Item[], concurrency: number,
  mapper: (item: Item) => Promise<Result>) {
  const results = new Array<Result>(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(items[index]!);
    }
  }));
  return results;
}

export function formatUploadLimit(bytes: number) {
  return `${bytes / 1024 / 1024} MiB`;
}

export function selectedFileLabel(file: File | null | undefined) {
  return file ? `${file.name} · ${formatBytes(file.size)}` : null;
}

export function formatBytes(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KiB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

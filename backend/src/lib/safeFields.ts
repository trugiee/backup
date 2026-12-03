/**
 * Field lists that are safe to send to other users. Use these in Prisma
 * `select`/`include` instead of `true`, which would also send the password hash,
 * phone and home address.
 */
export const publicExhibitorSelect = {
  id: true,
  name: true,
  email: true,
  profilePicture: true,
  bio: true,
} as const;

export const publicCollectorSelect = {
  id: true,
  name: true,
  profilePicture: true,
  bio: true,
} as const;

/** Artwork relations as the artwork screens expect them. */
export const artworkIncludes = {
  exhibitor: { select: publicExhibitorSelect },
  contributors: { include: { exhibitor: { select: { id: true, name: true } } } },
};

/**
 * Copies only the listed keys from a request body, so a client cannot set
 * fields such as `password`, `exhibitorId` or `isVerified` by adding them.
 * Keys that are missing or `undefined` are left out.
 */
export function pick<K extends string>(body: unknown, keys: readonly K[]): Partial<Record<K, unknown>> {
  const out: Partial<Record<K, unknown>> = {};
  if (!body || typeof body !== 'object') return out;
  const source = body as Record<string, unknown>;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      out[key] = source[key];
    }
  }
  return out;
}

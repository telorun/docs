import semver from "semver";

/** `/next/` exists only for a candidate of a version later than `current`. */
export function previewRelease(current: string, next: string | undefined): string | null {
  if (!next) return null;
  const candidate = semver.parse(next);
  if (!candidate || candidate.prerelease.length === 0) return null;
  const release = `${candidate.major}.${candidate.minor}.${candidate.patch}`;
  return semver.gt(release, current) ? release : null;
}

/** The server returns the authoritative closure state; missing state fails closed. */
export function setupReadOnly(readOnly: boolean, year: { status?: unknown } | undefined) {
  return readOnly || !year || !["current", "preparing"].includes(String(year.status));
}

export function discountVisible(schoolId: string, schoolIds: string[]) {
  return schoolIds.length === 0 || schoolIds.includes(schoolId);
}

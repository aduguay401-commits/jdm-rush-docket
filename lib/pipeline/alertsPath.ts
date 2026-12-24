// A receipt ID only. Never accept a return URL from the query string.
export function alertPath(id: string | null) {
  return id?.length === 36 && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
    ? "/agent/alert/" + id : null;
}

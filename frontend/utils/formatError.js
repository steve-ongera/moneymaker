// Turns any error shape (string, Error, DRF error object, array) into a
// plain string that is safe to render in React.
//
// Handles e.g.:
//   "Bad credentials"
//   { non_field_errors: ["Unable to log in with provided credentials."] }
//   { email: ["Enter a valid email."], password: ["Too short."] }
//   { detail: "Not found." }
//   err.message / err.response.data holding any of the above
export function formatError(err, fallback = "Something went wrong.") {
  const flatten = (value, key) => {
    if (value == null) return [];
    if (typeof value === "string") return [value];
    if (typeof value === "number" || typeof value === "boolean") return [String(value)];
    if (Array.isArray(value)) return value.flatMap((v) => flatten(v, key));
    if (typeof value === "object") {
      return Object.entries(value).flatMap(([k, v]) => {
        const msgs = flatten(v, k);
        // Show the field name for field errors, but not for generic keys
        const generic = ["non_field_errors", "detail", "message", "error", "errors"];
        return generic.includes(k) ? msgs : msgs.map((m) => `${k.replace(/_/g, " ")}: ${m}`);
      });
    }
    return [];
  };

  const source =
    err?.response?.data ??
    (err && typeof err === "object" && "message" in err ? err.message : err);

  const messages = flatten(source);
  return messages.length ? messages.join(" ") : fallback;
}
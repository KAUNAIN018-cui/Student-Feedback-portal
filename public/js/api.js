// Thin fetch wrapper for the portal's REST API (see the shared API contract).
const TIMEOUT_MS = 10000

export class ApiError extends Error {
  constructor(message, status = 0, fields = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

// The contract leaves `fields` loose: accept {name: msg} or [{field|path|name, message}].
function normalizeFields(fields) {
  if (!fields) return {}
  if (Array.isArray(fields)) {
    return Object.fromEntries(fields.map((f) => [f.field || f.path || f.name, f.message || String(f)]))
  }
  return fields
}

export async function request(path, { method = "GET", body, headers = {}, timeout = TIMEOUT_MS } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  let res
  try {
    res = await fetch(path, {
      method,
      headers: { Accept: "application/json", ...(body !== undefined && { "Content-Type": "application/json" }), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch (err) {
    throw new ApiError(
      err.name === "AbortError"
        ? "The server took too long to respond. Please try again."
        : "Could not reach the server. Check your connection and try again.",
    )
  } finally {
    clearTimeout(timer)
  }

  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const message = data?.error?.message || (res.status >= 500 ? "Something went wrong on our side. Please try again." : `Request failed (${res.status}).`)
    throw new ApiError(message, res.status, normalizeFields(data?.error?.fields))
  }
  return data
}

const bearer = (token) => (token ? { Authorization: `Bearer ${token}` } : {})

export const api = {
  listFeedback({ search = "", rating = "", sort = "newest", page = 1, limit = 10 } = {}) {
    const qs = new URLSearchParams({ sort, page: String(page), limit: String(limit) })
    if (search) qs.set("search", search)
    if (rating) qs.set("rating", rating)
    return request(`/api/feedback?${qs}`)
  },
  stats: () => request("/api/feedback/stats"),
  createFeedback: (data) => request("/api/feedback", { method: "POST", body: data }),
  updateFeedback: (id, data, editToken) =>
    request(`/api/feedback/${encodeURIComponent(id)}`, { method: "PUT", body: data, headers: { "X-Edit-Token": editToken } }),
  deleteFeedback: (id, { editToken, adminToken } = {}) =>
    request(`/api/feedback/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: editToken ? { "X-Edit-Token": editToken } : bearer(adminToken),
    }),
  sendContact: (data) => request("/api/contact", { method: "POST", body: data }),
  login: (email, password) => request("/api/auth/login", { method: "POST", body: { email, password } }),
  listContacts: (adminToken) => request("/api/contact", { headers: bearer(adminToken) }),
}

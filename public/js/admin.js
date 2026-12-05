// Admin page: log in, read contact messages, delete any feedback. JWT lives in sessionStorage.
import { api } from "./api.js"
import { escapeHtml, debounce, formatDate, feedbackCardHtml, stateHtml, toast, setLoading, showFieldErrors, clearFieldErrors, showFormAlert, validate } from "./ui.js"

const TOKEN_KEY = "sfp.adminToken"
const PAGE_SIZE = 10
const $ = (id) => document.getElementById(id)
const loginSection = $("login-section")
const dashboard = $("dashboard")
const loginForm = $("login-form")
const state = { page: 1, total: 0, items: [], seq: 0 }

const getToken = () => sessionStorage.getItem(TOKEN_KEY)

function showView() {
  const loggedIn = Boolean(getToken())
  loginSection.hidden = loggedIn
  dashboard.hidden = !loggedIn
  if (loggedIn) {
    loadContacts()
    loadFeedback()
  }
}

function logout(message) {
  sessionStorage.removeItem(TOKEN_KEY)
  showView()
  if (message) showFormAlert(loginForm, message)
  loginForm.elements.email.focus()
}

// Any 401 means the token expired or is invalid.
function handleAuthError(err) {
  if (err.status === 401) {
    logout("Your session has expired. Please sign in again.")
    return true
  }
  return false
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault()
  const f = loginForm.elements
  const data = { email: f.email.value.trim(), password: f.password.value }
  clearFieldErrors(loginForm)
  const errors = validate(data, {
    email: (v) => (!v ? "Enter your email." : ""),
    password: (v) => (!v ? "Enter your password." : ""),
  })
  if (showFieldErrors(loginForm, errors)) return
  const button = loginForm.querySelector('[type="submit"]')
  setLoading(button, true, "Logging in…")
  try {
    const { token } = await api.login(data.email, data.password)
    sessionStorage.setItem(TOKEN_KEY, token)
    loginForm.reset()
    showView()
    $("dashboard-title").focus()
  } catch (err) {
    showFormAlert(loginForm, err.status === 401 ? "Email or password is incorrect." : err.message)
  } finally {
    setLoading(button, false)
  }
})

$("logout").addEventListener("click", () => {
  logout()
  toast("Signed out.")
})

/* ---------- Contact messages ---------- */
const SUBJECT_LABELS = {
  general: "General inquiry",
  support: "Technical support",
  feedback: "Platform feedback",
  partnership: "Partnership",
  bug: "Bug report",
  feature: "Feature request",
  other: "Other",
}

async function loadContacts() {
  const box = $("contacts")
  box.innerHTML = stateHtml("loading", "Loading messages…")
  try {
    const data = await api.listContacts(getToken())
    const rows = Array.isArray(data) ? data : data?.items || []
    $("contacts-count").textContent = `(${rows.length})`
    if (!rows.length) {
      box.innerHTML = stateHtml("empty", "No messages yet", "Messages sent from the contact page appear here.")
      return
    }
    box.innerHTML = `
      <div class="table-wrap" tabindex="0" role="region" aria-label="Contact messages">
        <table class="table">
          <thead><tr><th scope="col">Received</th><th scope="col">From</th><th scope="col">Subject</th><th scope="col">Message</th><th scope="col">Newsletter</th></tr></thead>
          <tbody>${rows
            .map(
              (m) => `<tr>
                <td class="nowrap">${escapeHtml(formatDate(m.createdAt))}</td>
                <td><strong>${escapeHtml(`${m.firstName} ${m.lastName}`)}</strong><br>
                  <a href="mailto:${encodeURIComponent(m.email).replace(/%40/g, "@")}">${escapeHtml(m.email)}</a>${m.phone ? `<br><span class="muted">${escapeHtml(m.phone)}</span>` : ""}</td>
                <td>${escapeHtml(SUBJECT_LABELS[m.subject] || m.subject)}</td>
                <td class="table__message">${escapeHtml(m.message)}</td>
                <td>${m.newsletter ? "Yes" : "No"}</td>
              </tr>`,
            )
            .join("")}</tbody>
        </table>
      </div>`
  } catch (err) {
    if (handleAuthError(err)) return
    box.innerHTML = stateHtml("error", "Couldn't load messages", err.message, '<button type="button" class="btn btn-secondary" data-retry="contacts">Try again</button>')
  }
}

/* ---------- Feedback moderation ---------- */
async function loadFeedback() {
  const list = $("admin-feedback")
  const seq = ++state.seq
  list.innerHTML = stateHtml("loading", "Loading feedback…")
  try {
    const { items, total } = await api.listFeedback({ search: $("admin-search").value.trim(), sort: "newest", page: state.page, limit: PAGE_SIZE })
    if (seq !== state.seq) return
    if (!items.length && total > 0 && state.page > 1) {
      state.page = Math.ceil(total / PAGE_SIZE)
      return loadFeedback()
    }
    state.items = items
    state.total = total
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
    $("admin-pager").hidden = pages <= 1
    $("admin-page-info").textContent = `Page ${state.page} of ${pages}`
    $("admin-prev").disabled = state.page <= 1
    $("admin-next").disabled = state.page >= pages
    $("feedback-count").textContent = `(${total})`
    list.innerHTML = items.length
      ? items
          .map((item) =>
            feedbackCardHtml(item, `<button type="button" class="btn btn-ghost btn-sm btn-ghost--danger" data-delete aria-label="Delete feedback on ${escapeHtml(item.courseName)}">Delete</button>`),
          )
          .join("")
      : stateHtml("empty", "No feedback found")
  } catch (err) {
    if (seq !== state.seq || handleAuthError(err)) return
    $("admin-pager").hidden = true
    list.innerHTML = stateHtml("error", "Couldn't load feedback", err.message, '<button type="button" class="btn btn-secondary" data-retry="feedback">Try again</button>')
  }
}

$("admin-feedback").addEventListener("click", async (e) => {
  if (!e.target.closest("[data-delete]")) return
  const id = e.target.closest("[data-id]").dataset.id
  const item = state.items.find((i) => String(i.id) === id)
  if (!item) return
  if (!confirm(`Permanently delete feedback by ${item.fullName} on “${item.courseName}”?`)) return
  try {
    await api.deleteFeedback(id, { adminToken: getToken() })
    toast("Feedback deleted.")
  } catch (err) {
    if (handleAuthError(err)) return
    toast(err.status === 404 ? "That feedback was already deleted." : err.message, "error")
  }
  loadFeedback()
})

dashboard.addEventListener("click", (e) => {
  const retry = e.target.closest("[data-retry]")?.dataset.retry
  if (retry === "contacts") loadContacts()
  if (retry === "feedback") loadFeedback()
})
$("admin-search").addEventListener(
  "input",
  debounce(() => {
    state.page = 1
    loadFeedback()
  }),
)
$("admin-prev").addEventListener("click", () => {
  state.page--
  loadFeedback()
})
$("admin-next").addEventListener("click", () => {
  state.page++
  loadFeedback()
})
$("refresh-contacts").addEventListener("click", loadContacts)

showView()

// Shared UI helpers: escaping, site chrome, toasts, form errors, dialogs, feedback cards.

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

export function scrollToEl(el) {
  el?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" })
}

export function debounce(fn, ms = 300) {
  let t
  return (...args) => {
    clearTimeout(t)
    t = setTimeout(() => fn(...args), ms)
  }
}

// localStorage-backed object with a safe fallback when storage is unavailable or corrupt.
export function storedObject(key) {
  let data = {}
  try {
    data = JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    data = {}
  }
  return {
    data,
    save() {
      try {
        localStorage.setItem(key, JSON.stringify(data))
      } catch {
        /* storage full or blocked: keep working in memory */
      }
    },
  }
}

export function formatDate(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
}

export function starsHtml(rating) {
  const n = Math.min(5, Math.max(0, Math.round(Number(rating) || 0)))
  const stars = Array.from({ length: 5 }, (_, i) => `<span class="${i < n ? "on" : ""}" aria-hidden="true">★</span>`).join("")
  return `<span class="rating"><span class="stars" aria-hidden="true">${stars}</span><span class="rating__value"><span class="visually-hidden">Rated </span>${n}/5</span></span>`
}

// `actions` is trusted markup built by the caller; every item field is escaped here.
export function feedbackCardHtml(item, actions = "") {
  const edited = item.updatedAt && item.updatedAt !== item.createdAt ? " · edited" : ""
  return `
    <article class="feedback-card" data-id="${escapeHtml(item.id)}">
      <header class="feedback-card__header">
        <div>
          <h3 class="feedback-card__course">${escapeHtml(item.courseName)}</h3>
          <p class="feedback-card__meta">${escapeHtml(item.instructorName)} · by ${escapeHtml(item.fullName)}</p>
        </div>
        ${starsHtml(item.rating)}
      </header>
      <p class="feedback-card__body">${escapeHtml(item.feedback)}</p>
      <footer class="feedback-card__footer">
        <time class="feedback-card__date" datetime="${escapeHtml(item.createdAt)}">${escapeHtml(formatDate(item.createdAt))}${edited}</time>
        ${actions ? `<div class="feedback-card__actions">${actions}</div>` : ""}
      </footer>
    </article>`
}

export function stateHtml(kind, title, text = "", extra = "") {
  const role = kind === "error" ? ' role="alert"' : ""
  const spinner = kind === "loading" ? '<span class="spinner" aria-hidden="true"></span>' : ""
  return `<div class="state state--${kind}"${role}>${spinner}<p class="state__title">${escapeHtml(title)}</p>${
    text ? `<p class="state__text">${escapeHtml(text)}</p>` : ""
  }${extra}</div>`
}

/* ---------- Toasts ---------- */
function toastRegion() {
  let region = document.getElementById("toast-region")
  if (!region) {
    region = document.createElement("div")
    region.id = "toast-region"
    region.className = "toast-region"
    region.setAttribute("role", "status")
    region.setAttribute("aria-live", "polite")
    document.body.append(region)
  }
  return region
}

export function toast(message, type = "success") {
  const el = document.createElement("div")
  el.className = `toast toast--${type}`
  el.textContent = message
  toastRegion().append(el)
  setTimeout(() => el.remove(), 5000)
}

/* ---------- Forms ---------- */
export function setLoading(button, loading, loadingText) {
  if (loading) {
    button.dataset.label = button.textContent
    button.disabled = true
    button.setAttribute("aria-busy", "true")
    button.innerHTML = `<span class="spinner spinner--sm" aria-hidden="true"></span> ${escapeHtml(loadingText)}`
  } else {
    button.disabled = false
    button.removeAttribute("aria-busy")
    button.textContent = button.dataset.label
  }
}

function errorEl(input) {
  return document.getElementById(`${input.id}-error`)
}

export function setFieldError(input, message) {
  const el = errorEl(input)
  if (el) el.textContent = message || ""
  if (message) input.setAttribute("aria-invalid", "true")
  else input.removeAttribute("aria-invalid")
}

export function showFieldErrors(form, errors) {
  let first = null
  for (const [name, message] of Object.entries(errors)) {
    const input = form.elements[name]
    if (!input) continue
    setFieldError(input, message)
    first ??= input
  }
  first?.focus()
  return Boolean(first)
}

export function clearFieldErrors(form) {
  for (const input of form.elements) if (input.id) setFieldError(input, "")
  const alert = form.querySelector(".form-alert")
  if (alert) alert.hidden = true
}

export function showFormAlert(form, message) {
  const alert = form.querySelector(".form-alert")
  if (!alert) return toast(message, "error")
  alert.textContent = message
  alert.hidden = false
}

// validators: {name: (value, data) => errorMessage | ""}
export function validate(data, validators) {
  const errors = {}
  for (const [name, check] of Object.entries(validators)) {
    const msg = check(data[name] ?? "", data)
    if (msg) errors[name] = msg
  }
  return errors
}

// Validate a single field on blur, clear its error as the user types.
export function liveValidate(form, validators, read) {
  for (const name of Object.keys(validators)) {
    const input = form.elements[name]
    if (!input) continue
    input.addEventListener("blur", () => {
      if (input.value === "" && !input.hasAttribute("aria-invalid")) return // don't nag on tab-through
      setFieldError(input, validators[name](read()[name] ?? "", read()))
    })
    input.addEventListener("input", () => setFieldError(input, ""))
  }
}

export function charCounter(textarea, output, max) {
  const update = () => {
    output.textContent = `${textarea.value.length}/${max}`
    output.classList.toggle("is-near-limit", textarea.value.length > max * 0.9)
  }
  textarea.addEventListener("input", update)
  textarea.form?.addEventListener("reset", () => setTimeout(update))
  update()
}

/* ---------- Dialogs (native <dialog>: focus is contained and Esc closes) ---------- */
export function setupDialog(dialog) {
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog || e.target.closest("[data-close]")) dialog.close()
  })
  return dialog
}

/* ---------- Site chrome ---------- */
function setupNav() {
  const toggle = document.querySelector(".nav-toggle")
  const menu = document.getElementById("nav-menu")
  if (!toggle || !menu) return
  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open))
    menu.classList.toggle("active", open)
  }
  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"))
  menu.addEventListener("click", (e) => e.target.closest("a") && setOpen(false))
  document.addEventListener("click", (e) => {
    if (!toggle.contains(e.target) && !menu.contains(e.target)) setOpen(false)
  })
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.classList.contains("active")) {
      setOpen(false)
      toggle.focus()
    }
  })
}

setupNav()
document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()))

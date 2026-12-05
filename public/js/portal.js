// Feedback portal page (index.html): submit, browse, edit/delete own feedback, favorites.
import { api } from "./api.js"
import { loadStats } from "./stats.js"
import {
  escapeHtml,
  debounce,
  storedObject,
  feedbackCardHtml,
  stateHtml,
  toast,
  setLoading,
  showFieldErrors,
  clearFieldErrors,
  showFormAlert,
  validate,
  liveValidate,
  charCounter,
  setupDialog,
  scrollToEl,
} from "./ui.js"

const PAGE_SIZE = 10
const FEEDBACK_MAX = 1000

// Edit tokens are returned once by POST and prove this browser wrote the item.
const tokens = storedObject("sfp.editTokens")
// shortcut: favorites keep a snapshot of the item (no GET /api/feedback/:id); snapshots refresh whenever the item is listed again.
const favorites = storedObject("sfp.favorites")

const $ = (id) => document.getElementById(id)
const els = {
  form: $("feedback-form"),
  list: $("feedback-list"),
  summary: $("results-summary"),
  pager: $("pager"),
  prev: $("page-prev"),
  next: $("page-next"),
  pageInfo: $("page-info"),
  search: $("search-feedback"),
  rating: $("rating-filter"),
  sort: $("sort-feedback"),
  favToggle: $("show-favorites"),
  editDialog: setupDialog($("edit-modal")),
  editForm: $("edit-form"),
  favDialog: setupDialog($("favorites-dialog")),
  favList: $("favorites-list"),
}

const state = { page: 1, total: 0, items: [], showFavorites: false, seq: 0 }

const has = (store, id) => Object.hasOwn(store.data, id)

const validators = {
  fullName: (v) => (!v ? "Enter your full name." : v.length < 2 ? "Name must be at least 2 characters." : ""),
  courseName: (v) => (!v ? "Enter the course name." : ""),
  instructorName: (v) => (!v ? "Enter the instructor's name." : ""),
  rating: (v) => (!v ? "Choose a rating." : ""),
  feedback: (v) =>
    !v
      ? "Write your feedback."
      : v.length < 10
        ? "Feedback must be at least 10 characters."
        : v.length > FEEDBACK_MAX
          ? `Feedback must be at most ${FEEDBACK_MAX} characters.`
          : "",
}

function readForm(form) {
  const f = form.elements
  return {
    fullName: f.fullName.value.trim(),
    courseName: f.courseName.value.trim(),
    instructorName: f.instructorName.value.trim(),
    rating: f.rating.value ? Number(f.rating.value) : "",
    feedback: f.feedback.value.trim(),
  }
}

function updateFavoriteCounts() {
  const n = Object.keys(favorites.data).length
  document.querySelectorAll("[data-favorite-count]").forEach((el) => (el.textContent = n))
}

/* ---------- List ---------- */
function actionsHtml(item) {
  const fav = has(favorites, item.id)
  const course = escapeHtml(item.courseName)
  let html = `<button type="button" class="btn btn-ghost btn-sm btn-favorite${fav ? " favorited" : ""}" data-action="favorite" aria-pressed="${fav}" aria-label="Favorite feedback on ${course}">${fav ? "♥" : "♡"} Favorite</button>`
  if (has(tokens, item.id)) {
    html += `<button type="button" class="btn btn-ghost btn-sm btn-edit" data-action="edit" aria-label="Edit feedback on ${course}">Edit</button>
      <button type="button" class="btn btn-ghost btn-sm btn-ghost--danger btn-delete" data-action="delete" aria-label="Delete feedback on ${course}">Delete</button>`
  }
  return html
}

const renderCards = (items) => items.map((item) => feedbackCardHtml(item, actionsHtml(item))).join("")

function render() {
  if (state.showFavorites) {
    const favs = Object.values(favorites.data).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    els.summary.textContent = `Showing your ${favs.length} favorite${favs.length === 1 ? "" : "s"}.`
    els.pager.hidden = true
    els.list.innerHTML = favs.length
      ? renderCards(favs)
      : stateHtml("empty", "No favorites yet", "Use “Favorite” on any feedback to keep it here.")
    return
  }

  const pages = Math.max(1, Math.ceil(state.total / PAGE_SIZE))
  if (!state.items.length) {
    const filtered = els.search.value || els.rating.value
    els.summary.textContent = ""
    els.pager.hidden = true
    els.list.innerHTML = filtered
      ? stateHtml("empty", "No feedback matches your filters", "Try a different search term or rating.")
      : stateHtml("empty", "No feedback yet", "Be the first to share your thoughts.", '<a class="btn btn-primary" href="#submit-feedback">Write feedback</a>')
    return
  }
  const from = (state.page - 1) * PAGE_SIZE + 1
  els.summary.textContent = `Showing ${from}–${from + state.items.length - 1} of ${state.total}`
  els.list.innerHTML = renderCards(state.items)
  els.pager.hidden = pages <= 1
  els.pageInfo.textContent = `Page ${state.page} of ${pages}`
  els.prev.disabled = state.page <= 1
  els.next.disabled = state.page >= pages
}

async function loadList() {
  if (state.showFavorites) return render()
  const seq = ++state.seq
  els.list.setAttribute("aria-busy", "true")
  els.list.innerHTML = stateHtml("loading", "Loading feedback…")
  try {
    const { items, total } = await api.listFeedback({
      search: els.search.value.trim(),
      rating: els.rating.value,
      sort: els.sort.value,
      page: state.page,
      limit: PAGE_SIZE,
    })
    if (seq !== state.seq) return // a newer request superseded this one
    state.items = items
    state.total = total
    // A page past the end (e.g. after a delete) falls back to the last page.
    if (!items.length && total > 0 && state.page > 1) {
      state.page = Math.ceil(total / PAGE_SIZE)
      return loadList()
    }
    let changed = false
    for (const item of items) {
      if (has(favorites, item.id)) {
        favorites.data[item.id] = item
        changed = true
      }
    }
    if (changed) favorites.save()
    render()
  } catch (err) {
    if (seq !== state.seq) return
    els.summary.textContent = ""
    els.pager.hidden = true
    els.list.innerHTML = stateHtml("error", "Couldn't load feedback", err.message, '<button type="button" class="btn btn-secondary" data-action="retry">Try again</button>')
  } finally {
    if (seq === state.seq) els.list.removeAttribute("aria-busy")
  }
}

function refreshAll() {
  loadList()
  loadStats()
}

/* ---------- Actions ---------- */
function findItem(id) {
  return state.items.find((i) => String(i.id) === id) || favorites.data[id]
}

function toggleFavorite(item) {
  if (has(favorites, item.id)) {
    delete favorites.data[item.id]
    toast("Removed from favorites.")
  } else {
    favorites.data[item.id] = item
    toast("Added to favorites.")
  }
  favorites.save()
  updateFavoriteCounts()
  render()
  if (els.favDialog.open) renderFavoritesDialog()
}

function forget(id) {
  delete tokens.data[id]
  delete favorites.data[id]
  tokens.save()
  favorites.save()
  updateFavoriteCounts()
}

function openEdit(item) {
  const f = els.editForm.elements
  clearFieldErrors(els.editForm)
  els.editForm.dataset.id = item.id
  for (const name of ["fullName", "courseName", "instructorName", "rating", "feedback"]) f[name].value = item[name]
  f.feedback.dispatchEvent(new Event("input"))
  els.editDialog.showModal()
}

async function deleteItem(item) {
  if (!confirm(`Delete your feedback on “${item.courseName}”? This can't be undone.`)) return
  try {
    await api.deleteFeedback(item.id, { editToken: tokens.data[item.id] })
    forget(item.id)
    toast("Feedback deleted.")
  } catch (err) {
    if (err.status === 404) forget(item.id)
    toast(err.status === 404 ? "That feedback was already deleted." : err.message, "error")
  }
  refreshAll()
}

async function handleAction(e) {
  const btn = e.target.closest("[data-action]")
  if (!btn) return
  if (btn.dataset.action === "retry") return loadList()
  const id = btn.closest("[data-id]")?.dataset.id
  const item = id && findItem(id)
  if (!item) return
  if (btn.dataset.action === "favorite") toggleFavorite(item)
  if (btn.dataset.action === "edit") {
    els.favDialog.close()
    openEdit(item)
  }
  if (btn.dataset.action === "delete") {
    els.favDialog.close()
    deleteItem(item)
  }
}

function renderFavoritesDialog() {
  const favs = Object.values(favorites.data)
  els.favList.innerHTML = favs.length
    ? renderCards(favs)
    : stateHtml("empty", "No favorites yet", "Use “Favorite” on any feedback to keep it here.")
}

/* ---------- Forms ---------- */
async function submitFeedback(e) {
  e.preventDefault()
  const form = els.form
  const data = readForm(form)
  clearFieldErrors(form)
  if (showFieldErrors(form, validate(data, validators))) return

  const button = form.querySelector('[type="submit"]')
  setLoading(button, true, "Submitting…")
  try {
    const { item, editToken } = await api.createFeedback(data)
    tokens.data[item.id] = editToken
    tokens.save()
    form.reset()
    toast("Thanks! Your feedback was submitted.")
    state.showFavorites = false
    syncFavToggle()
    state.page = 1
    els.sort.value = "newest"
    refreshAll()
    scrollToEl($("view-feedback"))
  } catch (err) {
    showFieldErrors(form, err.fields)
    showFormAlert(form, err.message)
  } finally {
    setLoading(button, false)
  }
}

async function submitEdit(e) {
  e.preventDefault()
  const form = els.editForm
  const id = form.dataset.id
  const data = readForm(form)
  clearFieldErrors(form)
  if (showFieldErrors(form, validate(data, validators))) return

  const button = form.querySelector('[type="submit"]')
  setLoading(button, true, "Saving…")
  try {
    const res = await api.updateFeedback(id, data, tokens.data[id])
    const updated = res?.item || res
    if (has(favorites, id) && updated?.id) {
      favorites.data[id] = updated
      favorites.save()
    }
    els.editDialog.close()
    toast("Feedback updated.")
    refreshAll()
  } catch (err) {
    if (err.status === 404) {
      forget(id)
      els.editDialog.close()
      toast("That feedback no longer exists.", "error")
      refreshAll()
      return
    }
    showFieldErrors(form, err.fields)
    showFormAlert(form, err.status === 401 || err.status === 403 ? "This browser is no longer allowed to edit this feedback." : err.message)
  } finally {
    setLoading(button, false)
  }
}

function syncFavToggle() {
  els.favToggle.setAttribute("aria-pressed", String(state.showFavorites))
}

/* ---------- Wire up ---------- */
liveValidate(els.form, validators, () => readForm(els.form))
liveValidate(els.editForm, validators, () => readForm(els.editForm))
charCounter($("feedback"), $("char-count"), FEEDBACK_MAX)
charCounter($("edit-feedback"), $("edit-char-count"), FEEDBACK_MAX)
els.form.addEventListener("submit", submitFeedback)
els.editForm.addEventListener("submit", submitEdit)

const resetAndLoad = () => {
  state.page = 1
  loadList()
}
els.search.addEventListener("input", debounce(resetAndLoad, 300))
els.rating.addEventListener("change", resetAndLoad)
els.sort.addEventListener("change", resetAndLoad)
els.prev.addEventListener("click", () => {
  state.page--
  loadList()
  scrollToEl($("view-feedback"))
})
els.next.addEventListener("click", () => {
  state.page++
  loadList()
  scrollToEl($("view-feedback"))
})
els.favToggle.addEventListener("click", () => {
  state.showFavorites = !state.showFavorites
  syncFavToggle()
  loadList()
})

els.list.addEventListener("click", handleAction)
els.favList.addEventListener("click", handleAction)
document.querySelectorAll("[data-open-favorites]").forEach((btn) =>
  btn.addEventListener("click", () => {
    renderFavoritesDialog()
    els.favDialog.showModal()
  }),
)

updateFavoriteCounts()
loadList() // stats.js loads the stats on import

// Home, About and portal pages: live platform stats and (home only) the latest feedback.
import { api } from "./api.js"
import { feedbackCardHtml, stateHtml } from "./ui.js"

export async function loadStats() {
  const fields = document.querySelectorAll("[data-stat]")
  if (!fields.length) return
  const box = fields[0].closest(".stats")
  box?.setAttribute("aria-busy", "true")
  try {
    const s = await api.stats()
    for (const el of fields) {
      if (el.dataset.stat === "total") el.textContent = Number(s.total).toLocaleString()
      if (el.dataset.stat === "average") el.textContent = s.total > 0 && s.averageRating != null ? Number(s.averageRating).toFixed(1) : "—"
    }
  } catch {
    fields.forEach((el) => (el.textContent = "—"))
    document.getElementById("stats-error")?.removeAttribute("hidden")
  } finally {
    box?.removeAttribute("aria-busy")
  }
}

async function loadRecent() {
  const list = document.getElementById("recent-feedback")
  if (!list) return
  list.innerHTML = stateHtml("loading", "Loading recent feedback…")
  try {
    const { items } = await api.listFeedback({ sort: "newest", limit: 3 })
    list.innerHTML = items.length
      ? items.map((item) => feedbackCardHtml(item)).join("")
      : stateHtml("empty", "No feedback yet", "Be the first to share your thoughts.", '<a class="btn btn-primary" href="index.html#submit-feedback">Write feedback</a>')
  } catch (err) {
    list.innerHTML = stateHtml("error", "Couldn't load recent feedback", err.message)
  }
}

loadStats()
loadRecent()

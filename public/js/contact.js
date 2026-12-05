// Contact page: validated contact form posting to /api/contact.
import { api } from "./api.js"
import { setLoading, showFieldErrors, clearFieldErrors, showFormAlert, validate, liveValidate, charCounter } from "./ui.js"

const MESSAGE_MAX = 1000
const SUBJECTS = ["general", "support", "feedback", "partnership", "bug", "feature", "other"]
const form = document.getElementById("contact-form")
const success = document.getElementById("contact-alert-container")

const validators = {
  firstName: (v) => (!v ? "Enter your first name." : ""),
  lastName: (v) => (!v ? "Enter your last name." : ""),
  email: (v) => (!v ? "Enter your email address." : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "Enter a valid email address, like name@example.com." : ""),
  phone: (v) => (v && !/^[+\d][\d\s().-]{5,}$/.test(v) ? "Enter a valid phone number or leave it empty." : ""),
  subject: (v) => (!SUBJECTS.includes(v) ? "Choose a subject." : ""),
  message: (v) =>
    !v ? "Write a message." : v.length < 10 ? "Message must be at least 10 characters." : v.length > MESSAGE_MAX ? `Message must be at most ${MESSAGE_MAX} characters.` : "",
}

function readForm() {
  const f = form.elements
  const data = {
    firstName: f.firstName.value.trim(),
    lastName: f.lastName.value.trim(),
    email: f.email.value.trim(),
    phone: f.phone.value.trim(),
    subject: f.subject.value,
    message: f.message.value.trim(),
    newsletter: f.newsletter.checked,
  }
  return data
}

form.addEventListener("submit", async (e) => {
  e.preventDefault()
  const data = readForm()
  clearFieldErrors(form)
  success.textContent = ""
  if (showFieldErrors(form, validate(data, validators))) return
  if (!data.phone) delete data.phone

  const button = form.querySelector('[type="submit"]')
  setLoading(button, true, "Sending…")
  try {
    await api.sendContact(data)
    form.reset()
    success.textContent = "Message sent. Thanks for getting in touch, we'll reply by email."
  } catch (err) {
    showFieldErrors(form, err.fields)
    showFormAlert(form, err.message)
  } finally {
    setLoading(button, false)
  }
})

liveValidate(form, validators, readForm)
charCounter(document.getElementById("message"), document.getElementById("message-char-count"), MESSAGE_MAX)

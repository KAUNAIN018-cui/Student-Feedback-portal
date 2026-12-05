# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Node.js + Express backend with a REST API for feedback, contact messages and admin login.
- PostgreSQL database with migrations (local Postgres in development, Supabase in production).
- Anonymous edit tokens, so only the browser that wrote a feedback (or the admin) can edit or delete it.
- Admin login (JWT) and admin-only list of contact messages.
- Playwright end-to-end tests (desktop and mobile viewports) and GitHub Actions CI.
- Render deployment blueprint (`render.yaml`) and deployment guide.
- README, contributing guide and MIT license.

### Changed
- Frontend moved to `public/` and switched from localStorage to the API. Favorites stay in localStorage.

## [0.1.0] - 2025-06-15

### Added
- Static site (home, submit/view feedback, about, contact) storing feedback in localStorage, built as a 5th-semester Web Technologies course project.

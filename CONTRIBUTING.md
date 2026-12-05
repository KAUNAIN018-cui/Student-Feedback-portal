# Contributing

Thanks for helping improve the Student Feedback Portal.

## Setup

Follow **Run locally** in the [README](README.md): Node.js 22.9+, a PostgreSQL database, and a `.env` copied from `.env.example`.

## Workflow

1. Create a branch from `main`: `feat/<short-name>`, `fix/<short-name>` or `docs/<short-name>`.
2. Keep changes focused; one topic per pull request.
3. Before you push, run the same checks as CI:

   ```powershell
   npm run lint
   ```

   ```powershell
   npm test
   ```

   ```powershell
   npm run test:e2e
   ```

4. Write commit messages in the imperative (`Add rating filter to API`), with a short body when the why is not obvious.
5. Open a pull request against `main` and describe what changed and how you tested it. CI must pass.

## Code guidelines

- API changes must keep the contract in the README's **API** section, or update it in the same pull request.
- Validate every input on the server; the frontend checks are only for user experience.
- Use parameterised SQL queries only; never build SQL from strings.
- Render user text with `textContent` (or escape it); never insert it as HTML.
- Never commit `.env` files, keys or passwords. Add new variables to `.env.example` with a placeholder value.
- Add or update tests for behaviour you change.

## Reporting bugs

Open an issue with the steps to reproduce, what you expected and what happened, and your browser/OS. Report security problems privately to the maintainer instead of in a public issue.

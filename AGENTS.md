# Rules for AI coding agents

## Git

- Author and committer of every commit must be `LLM <llm@example.org>`.
  Set them per command instead of changing the git config:

      GIT_AUTHOR_NAME=LLM GIT_AUTHOR_EMAIL=llm@example.org \
      GIT_COMMITTER_NAME=LLM GIT_COMMITTER_EMAIL=llm@example.org \
      git commit ...

- Commit messages must follow
  [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
  (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `build:`, `feat(emacs):`, ...).

- Never add `Co-Authored-By:` trailers or any other AI attribution
  (e.g. "Generated with ...") to commit messages or pull request descriptions.

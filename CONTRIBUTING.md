# Contributing to Pelita

Pelita is a template: people clone it and change it. So the best changes are small, clear and easy to remove.

## Set up

You need Docker and `make`. Nothing else.

```bash
git clone https://github.com/khaled-saiful-islam/pelita.git && cd pelita
cp .env.example .env     # then set LLM_API_KEY, or point it at another provider
make up                  # http://localhost:8080, sign in with admin / admin
make dev                 # hot reload on both sides, while you code
```

If a port is taken, change `WEB_PORT`, `API_PORT` or `POSTGRES_PORT` in `.env`.

The tests use a fake model, so they need no key and cost nothing.

## Find something to do

- Issues marked [good first issue](https://github.com/khaled-saiful-islam/pelita/labels/good%20first%20issue) are small and say where to look.
- Every document in [docs/features/](docs/features/) ends with its known limits. Any of those can be a good change.
- For something bigger, open an issue first, so we can agree on it before you spend time.

## Three rules

1. **Logic never imports FastAPI.** `api/` holds HTTP, everything else holds logic. A test fails the build if that drifts.
2. **Everything pluggable is a Protocol plus a registry.** A new provider, guard, tool or artifact is one new file and one registry line. If you have to edit three existing files, ask first.
3. **Failure degrades, it never breaks the turn.** If search, memory or suggestions fail, the answer gets worse, but it still arrives.

[CLAUDE.md](CLAUDE.md) explains them, with the code conventions. It's written for AI assistants, but it's just as useful for people.

## Send a change

1. Make a branch from `main`.
2. Write a test. Service tests use fakes, not mocks ([backend/tests/fakes.py](backend/tests/fakes.py)).
3. Run `make test` and `make lint`. Both must pass. They don't run on GitHub yet, so please run them yourself.
4. Update the document in `docs/features/` if the behaviour changed, its known limits too.
5. Open a pull request that says what changed and why. Add a screenshot if it's something people see.

Commit messages look like `fix(search): say when the quota is used up`.

## Found a security problem?

Please don't open a public issue. Write to the owner privately through their [GitHub profile](https://github.com/khaled-saiful-islam).

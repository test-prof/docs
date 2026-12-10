# TestProf documentation

The source of [test-prof.evilmartians.io](https://test-prof.evilmartians.io), built with [VitePress](https://vitepress.dev).

The site lives in the `docs/` folder: the guide in `docs/guide`, the TestPro pages in `docs/pro`, and the theme and config in `docs/.vitepress`. The guide pages mirror the docs in [the main repo](https://github.com/test-prof/test-prof/tree/master/docs).

To run the site locally:

```sh
cd docs
npm ci
npm run dev
```

## Contributing

The quickest way to fix a typo or propose a small change is to use GitHub web interface (open a file, click on "Edit", create a PR).

If you want to propose a bigger change, you might want to use a common flow:

1. Fork it.
1. Create a new branch (`git checkout -b feat/my-proposal`).
1. Commit and push changes.
1. Open new Pull Request.

## Translations

Each localization lives in its own folder of this repo:

- Russian: `docs/ru`, served at [/ru/](https://test-prof.evilmartians.io/ru/)
- Chinese: `docs/zh-cn`, served at [/zh-cn/](https://test-prof.evilmartians.io/zh-cn/)
- Japanese: `docs/ja`, served at [/ja/](https://test-prof.evilmartians.io/ja/)

See [the guide on working on translations](TRANSLATIONS.md).

### Linters

We try to keep our documentation both correct and _stylish_ using the following tools:

- [mdl](https://github.com/markdownlint/markdownlint)—Markdown linter, Ruby edition.
- [lychee](https://github.com/lycheeverse/lychee)—links linter.
- [forspell](https://github.com/kkuprikov/forspell)—spelling checker.
- RuboCop with [rubocop-md](https://github.com/rubocop-hq/rubocop-md) and [standard](https://github.com/testdouble/standard)—Ruby code snippets style checking.

To run these tools locally we use [Lefthook](https://github.com/evilmartians/lefthook) (runs linters automatically for every commit).

To sum up:

- Install `mdl`:

```sh
gem install mdl
```

- Install `lychee`:

```sh
# for MacOS (for other OS see lychee documentation)
brew install lychee
```

- Install Hunspell and Forspell:

```sh
# for MacOS (for other OS see Forspell documentation)
brew install hunspell

gem install forspell
```

- Install StandardRB and `rubocop-md`:

```sh
gem install standard
gem install rubocop-md
```

- Install `lefthook`:

```sh
# for MacOS (for other OS see Lefthook documentation)
brew install lefthook
```

- Initialize `lefthook`:

```sh
lefthook install
```

Or you can skip all of these and rely on our CI, which can do all the checks for you!

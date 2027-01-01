# okforest

The OKForest CLI: validate, inventory, and scaffold
[Open Knowledge Format (OKF)](https://github.com/open-knowledge-format/open-knowledge-format)
trees, 0.2 and 0.3.

```sh
npx okforest validate .                 # check a tree; exit codes below
npx okforest validate . --format json   # for CI and tools
npx okforest inventory .                # types, tags, keys, near-duplicates
npx okforest init sales-knowledge                # a repository with an empty tree in okf/
npx okforest rule okf/type              # why a rule exists, and how to fix it
npx okforest types init .               # draft a JSON Schema for each type
```

It exits 0 when all is well (warnings never fail), 1 when `validate` finds
errors, and 2 when the command couldn't run, such as a mistyped option or a
path that doesn't exist, with the reason on stderr.

`npx` runs it without installing anything. It needs Node.js 22 or later. To
run `okforest` directly, install it globally; in a repository, add it as a
development dependency instead, so everyone and CI run the same version:

```sh
npm install --global okforest
npm install --save-dev okforest
```

To also check D2 and Mermaid diagram syntax, install the optional packages
alongside it:

```sh
npx -p okforest -p @d2lang/d2 -p mermaid okforest validate .
npm install --save-dev okforest @d2lang/d2 mermaid   # or in a repository
```

In GitHub Actions, use
[OKForest Validate](https://github.com/okforest/validate-action)
(`uses: okforest/validate-action@v2`): the same rules, with annotations on the
pull request and the diagram checks included.

Rules, options, and what counts as a concept: see the
[OKForest CLI README](https://github.com/okforest/cli#readme).

Apache-2.0 · © Preneur LLC · [okforest.ai](https://www.okforest.ai)

import { buildInventory, editDistance, findNearDuplicates, parseTree } from "../src/index.js"

const concept = (path: string, fm: string) => ({ path, text: `---\n${fm}\n---\n` })

describe("buildInventory", () => {
  const tree = parseTree([
    concept(
      "a.md",
      "type: Customer\ntags: [sales, sales, SaaS]\nstatus: draft\nverified: { by: human:jane, at: 2026-01-01T00:00:00Z }",
    ),
    concept("b.md", "type: Customer\ntags: [saas]\nOwner: jane\nstale_after: 2026-01-01T00:00:00Z"),
    concept(
      "c.md",
      "type: customers\nowner: raj\nverified: [{ by: process:nightly, at: 2026-01-01T00:00:00Z }]",
    ),
    concept("d.md", "title: No type"),
    { path: "index.md", text: "# Index\n" },
  ])
  const inventory = buildInventory(tree, { now: new Date("2026-06-01T00:00:00Z") })

  it("counts types, tags (once per concept), and keys, most used first", () => {
    expect(inventory.concepts).toBe(4)
    expect(inventory.untyped).toBe(1)
    expect(inventory.types).toEqual([
      { value: "Customer", count: 2 },
      { value: "customers", count: 1 },
    ])
    expect(inventory.tags).toEqual([
      { value: "SaaS", count: 1 },
      { value: "saas", count: 1 },
      { value: "sales", count: 1 },
    ])
    expect(inventory.keys[0]).toEqual({ value: "type", count: 3 })
  })

  it("counts statuses, trust tiers, and stale concepts", () => {
    expect(inventory.statuses).toEqual({ draft: 1, stable: 3, deprecated: 0, unrecognized: 0 })
    expect(inventory.trustTiers).toEqual({
      unverified: 2,
      "machine-confirmed": 1,
      "human-reviewed": 1,
    })
    expect(inventory.stale).toBe(1)
  })

  it("groups near-duplicates per field", () => {
    expect(inventory.nearDuplicates).toEqual([
      {
        field: "type",
        values: [
          { value: "Customer", count: 2 },
          { value: "customers", count: 1 },
        ],
        reasons: ["plural"],
      },
      {
        field: "tag",
        values: [
          { value: "SaaS", count: 1 },
          { value: "saas", count: 1 },
        ],
        reasons: ["case-or-punctuation"],
      },
      {
        field: "key",
        values: [
          { value: "Owner", count: 1 },
          { value: "owner", count: 1 },
        ],
        reasons: ["case-or-punctuation"],
      },
    ])
  })

  it("defaults to the current time for staleness", () => {
    expect(buildInventory(tree).stale).toBe(1)
  })
})

describe("findNearDuplicates", () => {
  const values = (...names: string[]) => names.map((value) => ({ value, count: 1 }))
  const groups = (...names: string[]) =>
    findNearDuplicates(values(...names), "tag").map((g) => [
      g.values.map((v) => v.value),
      g.reasons,
    ])

  it("matches case and punctuation variants", () => {
    expect(groups("SaaS Application", "saas-application", "saas_application")).toEqual([
      [["SaaS Application", "saas-application", "saas_application"], ["case-or-punctuation"]],
    ])
  })

  it("matches plurals", () => {
    expect(groups("Policy", "Policies", "Box", "Boxes", "Class", "Classes", "Tag", "Tags")).toEqual(
      [
        [["Policy", "Policies"], ["plural"]],
        [["Box", "Boxes"], ["plural"]],
        [["Class", "Classes"], ["plural"]],
        [["Tag", "Tags"], ["plural"]],
      ],
    )
  })

  it("matches small spelling differences scaled to length", () => {
    expect(groups("colour", "color")).toEqual([[["colour", "color"], ["spelling"]]])
    expect(groups("organisation", "organizatiom")).toEqual([
      [["organisation", "organizatiom"], ["spelling"]],
    ])
    expect(groups("cat", "car")).toEqual([])
    expect(groups("organisation", "orgxnixatixn")).toEqual([])
    expect(groups("abc", "abcdefghijkl")).toEqual([])
  })

  it("counts two letters swapped as one edit", () => {
    expect(groups("Metric", "Metirc")).toEqual([[["Metric", "Metirc"], ["spelling"]]])
    expect(groups("receive", "recieve")).toEqual([[["receive", "recieve"], ["spelling"]]])
    // A swap and another edit is two: too many for a short value.
    expect(groups("Metric", "Mteirc")).toEqual([])
  })

  it("never treats another number as a misspelling", () => {
    expect(groups("q1-goals", "q2-goals", "fy2025-plan", "fy2026-plan")).toEqual([])
  })

  it("never treats containment as a misspelling", () => {
    expect(groups("active-users", "inactive-users")).toEqual([])
  })

  it("records every reason that joined a group", () => {
    expect(groups("Colour", "colour", "colours", "color")).toEqual([
      [
        ["Colour", "colour", "colours", "color"],
        ["case-or-punctuation", "plural", "spelling"],
      ],
    ])
  })

  it("ignores values with no letters or digits", () => {
    expect(groups("--", "__")).toEqual([])
  })
})

describe("findNearDuplicates, by spelling", () => {
  // It passes over most pairs without measuring them: none that's near.
  it("finds every pair that's near enough, and no other", () => {
    const words = ["policies", "onboarding", "straße-nord", "q1-goals", "𝒳𝒴-metrics", "résumé"]
    // Each word with one letter dropped, doubled, swapped with the next, or
    // replaced: by one it has, one it lacks, and one that shares a bit (ÿ, ß).
    const variants = words.flatMap((word) =>
      Array.from({ length: word.length }, (_, i) => {
        const [before, letter, after] = [word.slice(0, i), word.charAt(i), word.slice(i + 1)]
        return [
          before + after,
          before + letter + letter + after,
          before + after.charAt(0) + letter + after.slice(1),
          ...["o", "w", "ß", "ÿ"].map((other) => before + other + after),
        ]
      }).flat(),
    )
    const fold = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")
    const digits = (word: string) => word.replace(/\D/g, "")
    for (const word of words) {
      for (const variant of variants) {
        const [a, b] = [fold(word), fold(variant)]
        const shortest = Math.min(a.length, b.length)
        const allowed = shortest >= 10 ? 2 : shortest >= 5 ? 1 : 0
        const near =
          editDistance(a, b, 20) <= allowed &&
          digits(a) === digits(b) &&
          !a.includes(b) &&
          !b.includes(a)
        const found = findNearDuplicates(
          [word, variant].map((value) => ({ value, count: 1 })),
          "tag",
        )
        // Case, punctuation, and plurals are found first, and said as such.
        const other = found.some((group) => !group.reasons.includes("spelling"))
        expect(found.length > 0, `${word}, ${variant}`).toBe(near || other)
      }
    }
  })
})

describe("editDistance", () => {
  it("counts insertions, deletions, substitutions, and swaps as one edit each", () => {
    expect(editDistance("metric", "metric", 2)).toBe(0)
    expect(editDistance("metric", "metrc", 2)).toBe(1)
    expect(editDistance("metric", "metrik", 2)).toBe(1)
    expect(editDistance("metric", "metirc", 2)).toBe(1)
    expect(editDistance("ab", "ba", 2)).toBe(1)
    expect(editDistance("abcdef", "badcfe", 5)).toBe(3)
  })

  it("swaps only neighbours, and never edits a swapped pair again", () => {
    expect(editDistance("ca", "abc", 5)).toBe(3)
    expect(editDistance("abc", "cab", 5)).toBe(2)
  })

  it("compares long words that are nearly the same in time with their length", () => {
    const long = "a".repeat(15_000)
    const start = performance.now()
    expect(editDistance(`${long}bc`, `${long}cb`, 2)).toBe(1)
    expect(editDistance(`x${long}`, `${long}y`, 2)).toBe(2)
    expect(performance.now() - start).toBeLessThan(1000)
  })

  it("stops past the limit, swaps or not", () => {
    expect(editDistance("metric", "mteirc", 1)).toBe(2)
    expect(editDistance("abcdef", "badcfe", 2)).toBe(3)
    expect(editDistance("a", "abcd", 1)).toBe(2)
  })
})

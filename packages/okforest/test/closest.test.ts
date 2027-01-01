import { closest } from "../src/closest.js"

describe("closest", () => {
  it("picks the nearest candidate, and the first of two as near", () => {
    expect(closest("inventry", ["inventories", "inventors", "inventory"])).toBe("inventory")
    expect(closest("validata", ["validate", "validats"])).toBe("validate")
    expect(closest("something", ["validate"])).toBeUndefined()
  })
})

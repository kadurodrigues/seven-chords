import { describe, expect, it } from "vitest";

import { parseEmails } from "./shares";

describe("parseEmails", () => {
  it("splits on commas, semicolons, spaces and new lines, lower-cased and once each", () => {
    expect(parseEmails(" Ana@Band.com, joe@band.com;\nana@band.com  bob@x.io ")).toEqual({
      valid: ["ana@band.com", "joe@band.com", "bob@x.io"],
      invalid: [],
    });
  });

  it("keeps apart what doesn't look like an email", () => {
    expect(parseEmails("ana@band.com, joe, bob@")).toEqual({
      valid: ["ana@band.com"],
      invalid: ["joe", "bob@"],
    });
  });

  it("is empty for an empty box", () => {
    expect(parseEmails("  ,  ")).toEqual({ valid: [], invalid: [] });
  });
});

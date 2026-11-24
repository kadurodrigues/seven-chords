import { describe, expect, test } from "vitest";

import { cleanName, fullName, initials } from "./profiles";

describe("fullName", () => {
  test("joins whichever parts are set", () => {
    expect(fullName({ first_name: "Ana", last_name: "Silva" })).toBe("Ana Silva");
    expect(fullName({ first_name: "Ana", last_name: "" })).toBe("Ana");
    expect(fullName({ first_name: " ", last_name: "Silva" })).toBe("Silva");
  });

  test("is null with no name at all", () => {
    expect(fullName({ first_name: "", last_name: "" })).toBeNull();
    expect(fullName(null)).toBeNull();
  });
});

describe("cleanName", () => {
  test("trims, and makes runs of spaces single", () => {
    expect(cleanName("  Maria   do  Carmo ")).toBe("Maria do Carmo");
  });

  test("cuts to fit without leaving a space at the end", () => {
    expect(cleanName(`${"a".repeat(59)} b`)).toBe("a".repeat(59));
  });
});

describe("initials", () => {
  test("first and last", () => {
    expect(initials("Ana Maria Silva")).toBe("AS");
    expect(initials("ana")).toBe("A");
    expect(initials(null)).toBe("");
  });
});

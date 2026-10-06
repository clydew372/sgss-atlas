import { describe, expect, test } from "bun:test";
import { isArchivesHttpsUrl } from "./bulbagarden-url";

describe("Archives HTTPS URL policy", () => {
  test.each([
    { input: "https://archives.bulbagarden.net/image.png", expected: true },
    { input: "http://archives.bulbagarden.net/image.png", expected: false },
    { input: "https://sub.archives.bulbagarden.net/image.png", expected: false },
    { input: "https://archives.bulbagarden.net.evil.example/image.png", expected: false },
    { input: "https://archives.bulbagarden.net./image.png", expected: false },
    { input: "https://ARCHIVES.BULBAGARDEN.NET/image.png", expected: true },
    { input: "https://archives.bulbagarden.net:8443/image.png", expected: true },
    { input: "https://user:pass@archives.bulbagarden.net/image.png", expected: true },
    { input: "https://archives.bulbagarden.net@evil.example/image.png", expected: false },
  ])("classifies $input as $expected", ({ input, expected }) => {
    expect(isArchivesHttpsUrl(new URL(input))).toBe(expected);
  });
});

// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { submitGeneration } from "../src/generation";
import { input } from "./fixtures";
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
it("reuses an idempotency key after a network interruption without storing the request text", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("network error"))
    .mockResolvedValueOnce({
      ok: true,
      status: 202,
      json: async () => ({ id: "1", status: "generating" }),
    });
  vi.stubGlobal("fetch", fetcher);
  await expect(submitGeneration(input)).rejects.toThrow("network error");
  const stored = sessionStorage.getItem("coursecraft-generation")!;
  expect(stored).not.toContain("TypeScript");
  await expect(submitGeneration(input)).resolves.toEqual({
    id: "1",
    status: "generating",
  });
  const key1 = new Headers(fetcher.mock.calls[0][1].headers).get(
    "Idempotency-Key",
  );
  const key2 = new Headers(fetcher.mock.calls[1][1].headers).get(
    "Idempotency-Key",
  );
  expect(key1).toBe(key2);
  expect(sessionStorage.getItem("coursecraft-generation")).toBeNull();
});
it("reuses the in-memory key when session storage is unavailable", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("unavailable");
  });
  const write = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new Error("unavailable");
    });
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("network error"))
    .mockResolvedValueOnce({
      ok: true,
      status: 202,
      json: async () => ({ id: "1", status: "generating" }),
    });
  vi.stubGlobal("fetch", fetcher);
  await expect(submitGeneration(input)).rejects.toThrow("network error");
  await submitGeneration(input);
  expect(
    new Headers(fetcher.mock.calls[0][1].headers).get("Idempotency-Key"),
  ).toBe(new Headers(fetcher.mock.calls[1][1].headers).get("Idempotency-Key"));
  read.mockRestore();
  write.mockRestore();
});

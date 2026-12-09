import { describe, expect, it, vi } from "vitest";
import { deployRender } from "../scripts/deploy-render.mjs";
const sha = "a".repeat(40);
const ok = (value: unknown) => ({ ok: true, json: async () => value });
describe("Render deploy gate", () => {
  it("deploys the validated commit and waits for its live status", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(ok({ id: "dep-123" }))
      .mockResolvedValueOnce(ok({ status: "build_in_progress" }))
      .mockResolvedValueOnce(ok({ status: "live", commit: { id: sha } }));
    await deployRender({
      apiKey: "secret",
      serviceId: "srv-123",
      sha,
      fetcher,
      wait: async () => {},
    });
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
      commitId: sha,
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("fails closed on a failed deploy or an unexpected commit", async () => {
    for (const state of [
      { status: "build_failed" },
      { status: "live" },
      { status: "live", commit: { id: "b".repeat(40) } },
    ]) {
      const fetcher = vi
        .fn()
        .mockResolvedValueOnce(ok({ id: "dep-123" }))
        .mockResolvedValueOnce(ok(state));
      await expect(
        deployRender({
          apiKey: "secret",
          serviceId: "srv-123",
          sha,
          fetcher,
          wait: async () => {},
        }),
      ).rejects.toThrow();
    }
  });
  it("fails closed on malformed config and timeout", async () => {
    const fetcher = vi.fn();
    await expect(
      deployRender({ apiKey: "secret", serviceId: "../wrong", sha, fetcher }),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    fetcher
      .mockResolvedValueOnce(ok({ id: "dep-123" }))
      .mockResolvedValueOnce(ok({ status: "created" }));
    await expect(
      deployRender({
        apiKey: "secret",
        serviceId: "srv-123",
        sha,
        fetcher,
        wait: async () => {},
        maxPolls: 1,
      }),
    ).rejects.toThrow(/Timed out/);
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  BEGINNER_CHOICE_STORAGE_KEY,
  readPersistedBeginnerApplicationId,
  resolveStudioResumeApplicationId,
} from "./integrationStudioLaunchpadResume";

describe("integrationStudioLaunchpadResume", () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it("reads persisted beginner application id from sessionStorage", () => {
    window.sessionStorage.setItem(
      BEGINNER_CHOICE_STORAGE_KEY,
      JSON.stringify({ choice: "existing", appId: "app-persisted-1" }),
    );
    expect(readPersistedBeginnerApplicationId()).toBe("app-persisted-1");
  });

  it("prefers url and selected ids over persisted storage for resume", () => {
    window.sessionStorage.setItem(
      BEGINNER_CHOICE_STORAGE_KEY,
      JSON.stringify({ choice: "existing", appId: "app-from-storage" }),
    );
    expect(
      resolveStudioResumeApplicationId({
        urlApplicationId: "app-from-url",
        beginnerSelectedApplicationId: "app-selected",
      }),
    ).toBe("app-from-url");
    expect(
      resolveStudioResumeApplicationId({
        beginnerSelectedApplicationId: "app-selected",
      }),
    ).toBe("app-selected");
    expect(resolveStudioResumeApplicationId({})).toBe("app-from-storage");
  });
});
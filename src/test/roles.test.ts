import { describe, expect, it } from "vitest";
import { DB_ROLES, ROLE_OPTIONS, roleLabel } from "@/lib/types";

describe("app roles", () => {
  it("only offers roles the database's app_users_roles_check allows", () => {
    for (const option of ROLE_OPTIONS) expect(DB_ROLES).toContain(option.id);
    expect(ROLE_OPTIONS.map((r) => r.id)).not.toContain("recruiter");
  });
  it("shows the sender role as Recruiter", () => {
    expect(roleLabel("sender")).toBe("Recruiter");
    expect(roleLabel("admin")).toBe("Admin");
  });
});

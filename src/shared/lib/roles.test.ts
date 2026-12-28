import { expect, it } from "vitest";
import { UserRole } from "@/generated/prisma/enums";
import { isStaff } from "./roles";

it("counts only admins and editors as staff", () => {
	expect(Object.values(UserRole).filter(isStaff).toSorted()).toEqual([
		"ADMIN",
		"EDITOR",
	]);
	expect(isStaff(undefined)).toBe(false);
});

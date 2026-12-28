import { expect, it } from "vitest";
import { initials, personName } from "./person-name";

it.each([
	[{ firstName: "Ada", lastName: "Lovelace" }, "Ada Lovelace", "AL"],
	[{ firstName: "ada", lastName: null }, "ada", "A"],
	[{ firstName: " ", lastName: " Lovelace " }, "Lovelace", "L"],
	[{ firstName: null, lastName: null }, "", ""],
	[{}, "", ""],
])("names %j as %j, %j", (person, name, letters) => {
	expect(personName(person)).toBe(name);
	expect(initials(person)).toBe(letters);
});

it("a missing person has no name", () => {
	expect(personName(null)).toBe("");
});
